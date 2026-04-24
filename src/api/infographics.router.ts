import { Router, Request, Response } from 'express';
import { InfographicRepository } from '../models/infographic.repository';

// ─── Dependency types ───────────────────────────────────────────────────────

export interface InfographicsRouterDeps {
  infographicRepo: InfographicRepository;
}

// ─── Factory ────────────────────────────────────────────────────────────────

export function createInfographicsRouter(deps: InfographicsRouterDeps): Router {
  const router = Router({ mergeParams: true });
  const { infographicRepo } = deps;

  // ── POST /api/content-pieces/:id/infographics/upload — manual upload ──────

  router.post('/upload', async (req: Request, res: Response) => {
    try {
      const contentPieceId = req.params.id;
      const { imageUrl, format, description } = req.body;

      if (!imageUrl || typeof imageUrl !== 'string' || imageUrl.trim().length === 0) {
        res.status(400).json({ error: 'imageUrl is required and must be a non-empty string' });
        return;
      }

      if (!format || (format !== 'png' && format !== 'svg')) {
        res.status(400).json({ error: 'format is required and must be "png" or "svg"' });
        return;
      }

      const infographic = await infographicRepo.create({
        contentPieceId,
        imageUrl: imageUrl.trim(),
        format,
        description: description ?? '',
        dataPoints: [],
        selected: false,
        manualUpload: true,
      });

      res.status(201).json({ infographic });
    } catch (err) {
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // ── GET /api/content-pieces/:id/infographics — list options ───────────────

  router.get('/', async (req: Request, res: Response) => {
    try {
      const contentPieceId = req.params.id;
      const infographics = await infographicRepo.findByContentPieceId(contentPieceId);
      res.json({ infographics });
    } catch (err) {
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return router;
}
