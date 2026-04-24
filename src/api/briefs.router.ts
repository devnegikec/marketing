import { Router, Request, Response } from 'express';
import { PipelineOrchestrator } from '../pipeline/orchestrator';
import { BriefRepository } from '../models/brief.repository';
import * as batchParserModule from '../services/batch-parser';
import { BriefStatus, ContentBriefInput } from '../types';

// ─── Dependency types ───────────────────────────────────────────────────────

export interface BriefsRouterDeps {
  orchestrator: PipelineOrchestrator;
  briefRepo: BriefRepository;
  batchParser: typeof batchParserModule;
}

// ─── Factory ────────────────────────────────────────────────────────────────

export function createBriefsRouter(deps: BriefsRouterDeps): Router {
  const router = Router();
  const { orchestrator, briefRepo, batchParser } = deps;

  // ── POST /api/briefs — submit a single brief ─────────────────────────────

  router.post('/', async (req: Request, res: Response) => {
    try {
      const input = req.body as ContentBriefInput;

      // Validate using the batch parser's single-entry validator
      const validationError = batchParser.validateBriefInput(input, 0);
      if (validationError) {
        res.status(400).json({ error: 'Validation failed', details: validationError.errors });
        return;
      }

      // Create the brief record first
      const brief = await briefRepo.create({
        topic: input.topic,
        targetAudience: input.targetAudience,
        targetKeywords: input.targetKeywords,
        tone: input.tone,
        instructions: input.instructions ?? '',
        sourceType: 'manual',
        status: BriefStatus.Pending,
        reviewerId: (req.body.reviewerId as string) ?? '',
      });

      // Submit to orchestrator
      const piece = await orchestrator.submitBrief(brief);

      res.status(201).json({ brief, piece });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (message.startsWith('Invalid brief:')) {
        res.status(400).json({ error: message });
        return;
      }
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // ── POST /api/briefs/batch — upload CSV or JSON batch ─────────────────────

  router.post('/batch', async (req: Request, res: Response) => {
    try {
      const contentType = req.headers['content-type'] ?? '';
      let inputs: ContentBriefInput[];

      if (contentType.includes('text/csv')) {
        // Body is raw CSV string
        const csvContent = typeof req.body === 'string' ? req.body : String(req.body);
        inputs = batchParser.parseCSV(csvContent);
      } else if (contentType.includes('application/json')) {
        // Body is already parsed JSON (or raw string)
        if (typeof req.body === 'string') {
          inputs = batchParser.parseJSON(req.body);
        } else if (Array.isArray(req.body)) {
          inputs = req.body as ContentBriefInput[];
        } else {
          res.status(400).json({ error: 'JSON body must be an array of brief objects' });
          return;
        }
      } else {
        res.status(400).json({
          error: 'Unsupported Content-Type. Use application/json or text/csv.',
        });
        return;
      }

      if (inputs.length === 0) {
        res.status(400).json({ error: 'Batch is empty — no briefs to process' });
        return;
      }

      // Validate entire batch
      const validation = batchParser.validateBatch(inputs);
      if (!validation.valid) {
        res.status(400).json({ error: 'Batch validation failed', details: validation.errors });
        return;
      }

      // Create brief records
      const briefs = await Promise.all(
        inputs.map((input) =>
          briefRepo.create({
            topic: input.topic,
            targetAudience: input.targetAudience,
            targetKeywords: input.targetKeywords,
            tone: input.tone,
            instructions: input.instructions ?? '',
            sourceType: 'batch',
            status: BriefStatus.Pending,
            reviewerId: '',
          }),
        ),
      );

      // Submit batch to orchestrator
      const result = await orchestrator.submitBatch(briefs);

      res.status(201).json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: 'Internal server error', details: message });
    }
  });

  // ── GET /api/briefs — list briefs with status filtering & pagination ──────

  router.get('/', async (req: Request, res: Response) => {
    try {
      const status = req.query.status as string | undefined;
      const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string, 10) || 20));

      // Validate status if provided
      if (status && !Object.values(BriefStatus).includes(status as BriefStatus)) {
        res.status(400).json({
          error: `Invalid status filter. Must be one of: ${Object.values(BriefStatus).join(', ')}`,
        });
        return;
      }

      const filter = status ? { status: status as BriefStatus } : undefined;
      const allBriefs = await briefRepo.findAll(filter);

      // Apply pagination
      const total = allBriefs.length;
      const totalPages = Math.ceil(total / limit);
      const offset = (page - 1) * limit;
      const briefs = allBriefs.slice(offset, offset + limit);

      res.json({
        briefs,
        pagination: { page, limit, total, totalPages },
      });
    } catch (err) {
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // ── DELETE /api/briefs/:id — cancel a brief (pre-review only) ─────────────

  router.delete('/:id', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;

      // Verify the brief exists
      const brief = await briefRepo.findById(id);
      if (!brief) {
        res.status(404).json({ error: `Brief ${id} not found` });
        return;
      }

      // Delegate cancellation to orchestrator (enforces pre-review constraint)
      await orchestrator.cancelBrief(id);

      res.json({ message: `Brief ${id} cancelled successfully` });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (message.includes('Cannot cancel brief')) {
        res.status(409).json({ error: message });
        return;
      }
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return router;
}
