import { Router, Request, Response } from 'express';
import { PipelineOrchestrator } from '../pipeline/orchestrator';
import { ContentPieceRepository } from '../models/content-piece.repository';
import { InfographicRepository } from '../models/infographic.repository';
import { SEORepository } from '../models/seo.repository';
import { ContentPieceStatus } from '../types';

// ─── Dependency types ───────────────────────────────────────────────────────

export interface ContentPiecesRouterDeps {
  orchestrator: PipelineOrchestrator;
  contentPieceRepo: ContentPieceRepository;
  infographicRepo: InfographicRepository;
  seoRepo: SEORepository;
}

// ─── Factory ────────────────────────────────────────────────────────────────

export function createContentPiecesRouter(deps: ContentPiecesRouterDeps): Router {
  const router = Router();
  const { orchestrator, contentPieceRepo, infographicRepo, seoRepo } = deps;

  // ── GET /api/content-pieces — list pieces with status filter & pagination ─

  router.get('/', async (req: Request, res: Response) => {
    try {
      const status = req.query.status as string | undefined;
      const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string, 10) || 20));

      // Validate status if provided
      if (status && !Object.values(ContentPieceStatus).includes(status as ContentPieceStatus)) {
        res.status(400).json({
          error: `Invalid status filter. Must be one of: ${Object.values(ContentPieceStatus).join(', ')}`,
        });
        return;
      }

      const allPieces = await contentPieceRepo.findByStatus(status as ContentPieceStatus);

      // Apply pagination
      const total = allPieces.length;
      const totalPages = Math.ceil(total / limit);
      const offset = (page - 1) * limit;
      const pieces = allPieces.slice(offset, offset + limit);

      res.json({
        pieces,
        pagination: { page, limit, total, totalPages },
      });
    } catch (err) {
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // ── GET /api/content-pieces/:id — get full piece with infographics & SEO ──

  router.get('/:id', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;

      const piece = await contentPieceRepo.findById(id);
      if (!piece) {
        res.status(404).json({ error: `Content piece ${id} not found` });
        return;
      }

      const [infographics, seoElements] = await Promise.all([
        infographicRepo.findByContentPieceId(id),
        seoRepo.findByContentPieceId(id),
      ]);

      res.json({ piece, infographics, seoElements });
    } catch (err) {
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // ── POST /api/content-pieces/:id/approve — approve with selected infographics

  router.post('/:id/approve', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const { selectedInfographicIds } = req.body;

      if (!Array.isArray(selectedInfographicIds)) {
        res.status(400).json({ error: 'selectedInfographicIds must be an array' });
        return;
      }

      const piece = await contentPieceRepo.findById(id);
      if (!piece) {
        res.status(404).json({ error: `Content piece ${id} not found` });
        return;
      }

      await orchestrator.approvePiece(id, selectedInfographicIds);

      res.json({ message: `Content piece ${id} approved` });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (message.includes('Cannot approve')) {
        res.status(409).json({ error: message });
        return;
      }
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // ── POST /api/content-pieces/:id/reject — reject piece ───────────────────

  router.post('/:id/reject', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;

      const piece = await contentPieceRepo.findById(id);
      if (!piece) {
        res.status(404).json({ error: `Content piece ${id} not found` });
        return;
      }

      if (piece.status !== ContentPieceStatus.InReview) {
        res.status(409).json({
          error: `Cannot reject: piece is in "${piece.status}" status, expected "in_review"`,
        });
        return;
      }

      await contentPieceRepo.transitionStatus(id, ContentPieceStatus.Rejected);

      res.json({ message: `Content piece ${id} rejected` });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (message.includes('Invalid status transition')) {
        res.status(409).json({ error: message });
        return;
      }
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // ── POST /api/content-pieces/:id/revise — request revision with notes ────

  router.post('/:id/revise', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const { notes } = req.body;

      if (!notes || typeof notes !== 'string' || notes.trim().length === 0) {
        res.status(400).json({ error: 'notes is required and must be a non-empty string' });
        return;
      }

      const piece = await contentPieceRepo.findById(id);
      if (!piece) {
        res.status(404).json({ error: `Content piece ${id} not found` });
        return;
      }

      await orchestrator.requestRevision(id, notes);

      res.json({ message: `Revision requested for content piece ${id}` });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (message.includes('Cannot request revision')) {
        res.status(409).json({ error: message });
        return;
      }
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // ── PATCH /api/content-pieces/:id/seo — edit SEO elements ────────────────

  router.patch('/:id/seo', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;

      const piece = await contentPieceRepo.findById(id);
      if (!piece) {
        res.status(404).json({ error: `Content piece ${id} not found` });
        return;
      }

      const seoElements = await seoRepo.findByContentPieceId(id);
      if (!seoElements) {
        res.status(404).json({ error: `SEO elements for content piece ${id} not found` });
        return;
      }

      const updatedSeo = await seoRepo.update(seoElements.id, {
        ...req.body,
        reviewerEdited: true,
      });

      res.json({ seoElements: updatedSeo });
    } catch (err) {
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return router;
}
