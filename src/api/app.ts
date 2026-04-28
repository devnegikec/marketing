import express, { Request, Response, NextFunction } from 'express';
import { createBriefsRouter, BriefsRouterDeps } from './briefs.router';
import { createContentPiecesRouter, ContentPiecesRouterDeps } from './content-pieces.router';
import { createInfographicsRouter, InfographicsRouterDeps } from './infographics.router';
import { createPipelineRouter, PipelineRouterDeps } from './pipeline.router';
import { createIdeasRouter, IdeasRouterDeps } from './ideas.router';

// ─── App Dependencies ───────────────────────────────────────────────────────

export interface AppDeps {
  briefs: BriefsRouterDeps;
  contentPieces: ContentPiecesRouterDeps;
  infographics: InfographicsRouterDeps;
  pipeline: PipelineRouterDeps;
  ideas: IdeasRouterDeps;
}

// ─── CORS middleware (simple implementation) ────────────────────────────────

function corsMiddleware(req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  next();
}

// ─── Global error handler ───────────────────────────────────────────────────

function errorHandler(err: Error, _req: Request, res: Response, _next: NextFunction): void {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
}

// ─── App factory ────────────────────────────────────────────────────────────

export function createApp(deps: AppDeps): express.Express {
  const app = express();

  // ── Body parsers ──────────────────────────────────────────────────────────
  app.use(express.json());
  app.use(express.text({ type: 'text/csv' }));

  // ── CORS ──────────────────────────────────────────────────────────────────
  app.use(corsMiddleware);

  // ── Root & health check ────────────────────────────────────────────────────
  app.get('/', (_req: Request, res: Response) => {
    res.json({ name: 'Content Automation Pipeline', status: 'running' });
  });

  app.get('/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok' });
  });

  // ── Mount routers ─────────────────────────────────────────────────────────
  app.use('/api/briefs', createBriefsRouter(deps.briefs));
  app.use('/api/content-pieces', createContentPiecesRouter(deps.contentPieces));
  app.use('/api/content-pieces/:id/infographics', createInfographicsRouter(deps.infographics));
  app.use('/api/pipeline', createPipelineRouter(deps.pipeline));
  app.use('/api/ideas', createIdeasRouter(deps.ideas));

  // ── Global error handler (must be last) ───────────────────────────────────
  app.use(errorHandler);

  return app;
}
