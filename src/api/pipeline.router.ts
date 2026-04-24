import { Router, Request, Response } from 'express';
import { ContentPieceRepository } from '../models/content-piece.repository';
import {
  computeStatusCounts,
  computeQueueSize,
  computeAverageReviewTime,
  computeDailyThroughput,
} from '../pipeline/metrics';
import { ContentPieceStatus } from '../types';

// ─── Dependency types ───────────────────────────────────────────────────────

export interface PipelineRouterDeps {
  contentPieceRepo: ContentPieceRepository;
}

// ─── Factory ────────────────────────────────────────────────────────────────

export function createPipelineRouter(deps: PipelineRouterDeps): Router {
  const router = Router();
  const { contentPieceRepo } = deps;

  /** Fetch all pieces across all statuses. */
  async function fetchAllPieces() {
    const results = await Promise.all(
      Object.values(ContentPieceStatus).map((status) =>
        contentPieceRepo.findByStatus(status),
      ),
    );
    return results.flat();
  }

  // ── GET /api/pipeline/status — dashboard overview counts ──────────────────

  router.get('/status', async (_req: Request, res: Response) => {
    try {
      const pieces = await fetchAllPieces();
      const statusCounts = computeStatusCounts(pieces);
      const queueSize = computeQueueSize(pieces);

      res.json({ statusCounts, queueSize });
    } catch (err) {
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // ── GET /api/pipeline/metrics — throughput and avg review time ────────────

  router.get('/metrics', async (_req: Request, res: Response) => {
    try {
      const pieces = await fetchAllPieces();
      const averageReviewTimeMs = computeAverageReviewTime(pieces);
      const dailyThroughput = computeDailyThroughput(pieces, new Date());

      res.json({ averageReviewTimeMs, dailyThroughput });
    } catch (err) {
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return router;
}
