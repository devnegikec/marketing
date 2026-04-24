import { createApp, AppDeps } from './api/app';

const PORT = parseInt(process.env.PORT ?? '3000', 10);

// ─── Placeholder dependencies (real wiring happens in integration task) ─────

const stubDeps: AppDeps = {
  briefs: {
    orchestrator: {} as any,
    briefRepo: {} as any,
    batchParser: {} as any,
  },
  contentPieces: {
    orchestrator: {} as any,
    contentPieceRepo: {} as any,
    infographicRepo: {} as any,
    seoRepo: {} as any,
  },
  infographics: {
    infographicRepo: {} as any,
  },
  pipeline: {
    contentPieceRepo: {} as any,
  },
  ideas: {
    ideaGenerator: {} as any,
    ideaRepo: {} as any,
    briefRepo: {} as any,
  },
};

const app = createApp(stubDeps);

app.listen(PORT, () => {
  console.log(`Content Automation Pipeline server listening on port ${PORT}`);
});
