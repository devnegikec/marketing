import { PipelineStage } from '../types';
import { PipelineOrchestrator } from './orchestrator';
import { QueueJob, WorkerHandler, InMemoryQueue } from './queue';
import { ContentGeneratorInterface } from '../services/content-generator';
import { InfographicGeneratorInterface } from '../services/infographic-generator';
import { SEOOptimizerInterface } from '../services/seo-optimizer';
import { PublisherService, FinalizedContentPiece } from '../services/publisher';
import { ContentPieceRepository } from '../models/content-piece.repository';
import { BriefRepository } from '../models/brief.repository';
import { SEORepository } from '../models/seo.repository';
import { InfographicRepository } from '../models/infographic.repository';

// ─── Worker Dependencies ────────────────────────────────────────────────────

export interface WorkerDeps {
  orchestrator: PipelineOrchestrator;
  contentGenerator: ContentGeneratorInterface;
  infographicGenerator: InfographicGeneratorInterface;
  seoOptimizer: SEOOptimizerInterface;
  publisher: PublisherService;
  contentPieceRepo: ContentPieceRepository;
  briefRepo: BriefRepository;
  seoRepo: SEORepository;
  infographicRepo: InfographicRepository;
}

// ─── Worker Factories ───────────────────────────────────────────────────────

/**
 * Creates a generation worker that calls ContentGenerator.generate(),
 * updates the content piece, and signals stage completion.
 */
export function createGenerationWorker(deps: WorkerDeps): WorkerHandler {
  return async (job: QueueJob): Promise<void> => {
    const { pieceId, briefId, revisionNotes } = job.payload;
    const startTime = Date.now();

    try {
      const brief = await deps.briefRepo.findById(briefId);
      if (!brief) throw new Error(`Brief ${briefId} not found`);

      const content = await deps.contentGenerator.generate(brief, revisionNotes);

      await deps.contentPieceRepo.updateContent(pieceId, {
        title: content.title,
        introduction: content.introduction,
        sections: content.sections,
        conclusion: content.conclusion,
        rawText: content.rawText,
      });

      await deps.orchestrator.handleStageComplete(pieceId, PipelineStage.Generation, {
        stage: PipelineStage.Generation,
        success: true,
        durationMs: Date.now() - startTime,
      });
    } catch (err) {
      await deps.orchestrator.handleStageFailure(
        pieceId,
        PipelineStage.Generation,
        err instanceof Error ? err : new Error(String(err)),
      );
    }
  };
}

/**
 * Creates an infographic worker that calls InfographicGenerator.generate()
 * and signals stage completion.
 */
export function createInfographicWorker(deps: WorkerDeps): WorkerHandler {
  return async (job: QueueJob): Promise<void> => {
    const { pieceId } = job.payload;
    const startTime = Date.now();

    try {
      const piece = await deps.contentPieceRepo.findById(pieceId);
      if (!piece) throw new Error(`ContentPiece ${pieceId} not found`);

      const generatedContent = {
        title: piece.title,
        introduction: piece.introduction,
        sections: piece.sections,
        conclusion: piece.conclusion,
        rawText: piece.rawText,
      };

      await deps.infographicGenerator.generate(generatedContent);

      await deps.orchestrator.handleStageComplete(pieceId, PipelineStage.Infographic, {
        stage: PipelineStage.Infographic,
        success: true,
        durationMs: Date.now() - startTime,
      });
    } catch (err) {
      await deps.orchestrator.handleStageFailure(
        pieceId,
        PipelineStage.Infographic,
        err instanceof Error ? err : new Error(String(err)),
      );
    }
  };
}

/**
 * Creates an SEO worker that calls SEOOptimizer.optimize(),
 * saves the SEO elements, and signals stage completion.
 */
export function createSEOWorker(deps: WorkerDeps): WorkerHandler {
  return async (job: QueueJob): Promise<void> => {
    const { pieceId } = job.payload;
    const startTime = Date.now();

    try {
      const piece = await deps.contentPieceRepo.findById(pieceId);
      if (!piece) throw new Error(`ContentPiece ${pieceId} not found`);

      const generatedContent = {
        title: piece.title,
        introduction: piece.introduction,
        sections: piece.sections,
        conclusion: piece.conclusion,
        rawText: piece.rawText,
      };

      const seoElements = await deps.seoOptimizer.optimize(generatedContent);

      await deps.seoRepo.create({
        contentPieceId: pieceId,
        metaTitle: seoElements.metaTitle,
        metaDescription: seoElements.metaDescription,
        primaryKeyword: seoElements.primaryKeyword,
        secondaryKeywords: seoElements.secondaryKeywords,
        openGraphTags: seoElements.openGraphTags,
        canonicalUrl: seoElements.canonicalUrl,
        structuredData: seoElements.structuredData,
        readabilityScore: seoElements.readabilityScore,
        issues: seoElements.issues,
        reviewerEdited: false,
      });

      await deps.orchestrator.handleStageComplete(pieceId, PipelineStage.SEO, {
        stage: PipelineStage.SEO,
        success: true,
        durationMs: Date.now() - startTime,
      });
    } catch (err) {
      await deps.orchestrator.handleStageFailure(
        pieceId,
        PipelineStage.SEO,
        err instanceof Error ? err : new Error(String(err)),
      );
    }
  };
}

/**
 * Creates a publishing worker that calls Publisher.retry(),
 * and signals stage completion or failure.
 */
export function createPublishingWorker(deps: WorkerDeps): WorkerHandler {
  return async (job: QueueJob): Promise<void> => {
    const { pieceId } = job.payload;
    const startTime = Date.now();

    try {
      const piece = await deps.contentPieceRepo.findById(pieceId);
      if (!piece) throw new Error(`ContentPiece ${pieceId} not found`);

      const selectedInfographics = await deps.infographicRepo.findSelected(pieceId);

      const seoElements = await deps.seoRepo.findByContentPieceId(pieceId);
      if (!seoElements) throw new Error(`SEO elements not found for piece ${pieceId}`);

      const finalized: FinalizedContentPiece = {
        piece,
        selectedInfographics,
        seoElements,
      };

      const result = await deps.publisher.retry(finalized);

      if (result.success) {
        await deps.orchestrator.handleStageComplete(pieceId, PipelineStage.Publishing, {
          stage: PipelineStage.Publishing,
          success: true,
          data: { publishedUrl: result.publishedUrl },
          durationMs: Date.now() - startTime,
        });
      } else {
        await deps.orchestrator.handleStageFailure(
          pieceId,
          PipelineStage.Publishing,
          new Error(result.error ?? 'Publishing failed after all retries'),
        );
      }
    } catch (err) {
      await deps.orchestrator.handleStageFailure(
        pieceId,
        PipelineStage.Publishing,
        err instanceof Error ? err : new Error(String(err)),
      );
    }
  };
}

// ─── Wire All Workers ───────────────────────────────────────────────────────

/**
 * Registers all stage workers on the given queue.
 */
export function wireWorkers(queue: InMemoryQueue, deps: WorkerDeps): void {
  queue.registerWorker(PipelineStage.Generation, createGenerationWorker(deps));
  queue.registerWorker(PipelineStage.Infographic, createInfographicWorker(deps));
  queue.registerWorker(PipelineStage.SEO, createSEOWorker(deps));
  queue.registerWorker(PipelineStage.Publishing, createPublishingWorker(deps));
}
