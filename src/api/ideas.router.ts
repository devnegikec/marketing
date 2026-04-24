import { Router, Request, Response } from 'express';
import { IdeaGeneratorInterface, convertIdeaToBrief, sortIdeas } from '../services/idea-generator';
import { IdeaRepository } from '../models/idea.repository';
import { BriefRepository } from '../models/brief.repository';

// ─── Dependency types ───────────────────────────────────────────────────────

export interface IdeasRouterDeps {
  ideaGenerator: IdeaGeneratorInterface;
  ideaRepo: IdeaRepository;
  briefRepo: BriefRepository;
}

// ─── Valid sort fields ──────────────────────────────────────────────────────

const VALID_SORT_FIELDS = ['relevanceScore', 'createdAt', 'category'] as const;
type SortField = (typeof VALID_SORT_FIELDS)[number];

// ─── Factory ────────────────────────────────────────────────────────────────

export function createIdeasRouter(deps: IdeasRouterDeps): Router {
  const router = Router();
  const { ideaGenerator, ideaRepo, briefRepo } = deps;

  // ── POST /api/ideas/generate — request idea suggestions ───────────────────

  router.post('/generate', async (req: Request, res: Response) => {
    try {
      const { userId } = req.body;

      if (!userId || typeof userId !== 'string' || userId.trim().length === 0) {
        res.status(400).json({ error: 'userId is required and must be a non-empty string' });
        return;
      }

      const ideas = await ideaGenerator.generateIdeas(userId.trim());
      res.status(201).json({ ideas });
    } catch (err) {
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // ── GET /api/ideas — list ideas with optional sorting ─────────────────────

  router.get('/', async (req: Request, res: Response) => {
    try {
      const sortBy = req.query.sortBy as string | undefined;

      if (sortBy && !VALID_SORT_FIELDS.includes(sortBy as SortField)) {
        res.status(400).json({
          error: `Invalid sortBy value. Must be one of: ${VALID_SORT_FIELDS.join(', ')}`,
        });
        return;
      }

      // Map query param to repository sort column
      const repoSortMap: Record<SortField, 'relevance_score' | 'created_at' | 'category'> = {
        relevanceScore: 'relevance_score',
        createdAt: 'created_at',
        category: 'category',
      };

      const ideas = await ideaRepo.findIdeas({
        sortBy: sortBy ? repoSortMap[sortBy as SortField] : undefined,
      });

      // Apply in-memory sort as well for consistency with the pure function
      const sorted = sortBy
        ? sortIdeas(ideas, sortBy as SortField)
        : ideas;

      res.json({ ideas: sorted });
    } catch (err) {
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // ── POST /api/ideas/:id/create-brief — convert idea to brief ─────────────

  router.post('/:id/create-brief', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const { reviewerId } = req.body;

      if (!reviewerId || typeof reviewerId !== 'string' || reviewerId.trim().length === 0) {
        res.status(400).json({ error: 'reviewerId is required and must be a non-empty string' });
        return;
      }

      const idea = await ideaRepo.findIdeaById(id);
      if (!idea) {
        res.status(404).json({ error: `Idea ${id} not found` });
        return;
      }

      if (idea.convertedToBrief) {
        res.status(409).json({ error: `Idea ${id} has already been converted to a brief` });
        return;
      }

      const briefData = convertIdeaToBrief(idea, reviewerId.trim());
      const brief = await briefRepo.create(briefData);
      await ideaRepo.markConvertedToBrief(id);

      res.status(201).json({ brief });
    } catch (err) {
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return router;
}
