import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PipelineStage, ContentPieceStatus, BriefStatus } from '../../src/types';
import { QueueJob } from '../../src/pipeline/queue';
import {
  createGenerationWorker,
  createInfographicWorker,
  createSEOWorker,
  createPublishingWorker,
  WorkerDeps,
} from '../../src/pipeline/workers';

function makeJob(stage: PipelineStage, payload: { pieceId: string; briefId: string; revisionNotes?: string }): QueueJob {
  return { id: 'job-1', stage, payload, enqueuedAt: new Date() };
}

const mockBrief = {
  id: 'b1',
  topic: 'Test Topic',
  targetAudience: 'Developers',
  targetKeywords: ['test'],
  tone: 'professional',
  instructions: '',
  sourceType: 'manual' as const,
  status: BriefStatus.Processing,
  reviewerId: 'r1',
  createdAt: new Date(),
  updatedAt: new Date(),
};

const mockPiece = {
  id: 'p1',
  briefId: 'b1',
  status: ContentPieceStatus.Generating,
  title: 'Test Title',
  introduction: 'Intro',
  sections: [{ heading: 'H1', body: 'Body' }],
  conclusion: 'Conclusion',
  rawText: 'raw',
  contentHash: 'hash',
  reviewerId: 'r1',
  createdAt: new Date(),
  updatedAt: new Date(),
};

function createMockDeps(): WorkerDeps {
  return {
    orchestrator: {
      handleStageComplete: vi.fn().mockResolvedValue(undefined),
      handleStageFailure: vi.fn().mockResolvedValue(undefined),
    } as any,
    contentGenerator: {
      generate: vi.fn().mockResolvedValue({
        title: 'Generated Title',
        introduction: 'Generated Intro',
        sections: [{ heading: 'S1', body: 'B1' }],
        conclusion: 'Generated Conclusion',
        rawText: 'generated raw',
      }),
      checkOriginality: vi.fn(),
    },
    infographicGenerator: {
      generate: vi.fn().mockResolvedValue([]),
    },
    seoOptimizer: {
      optimize: vi.fn().mockResolvedValue({
        metaTitle: 'Meta',
        metaDescription: 'Desc',
        primaryKeyword: 'kw',
        secondaryKeywords: ['a', 'b', 'c', 'd', 'e'],
        openGraphTags: { ogTitle: '', ogDescription: '', ogImage: '', ogUrl: '', ogType: 'article' },
        canonicalUrl: 'https://example.com/test',
        structuredData: {},
        readabilityScore: 70,
        issues: [],
        reviewerEdited: false,
      }),
      checkDuplicates: vi.fn(),
      calculateReadabilityScore: vi.fn(),
    },
    publisher: {
      retry: vi.fn().mockResolvedValue({ success: true, publishedUrl: 'https://example.com/published', attempt: 1 }),
    } as any,
    contentPieceRepo: {
      findById: vi.fn().mockResolvedValue(mockPiece),
      updateContent: vi.fn().mockResolvedValue(mockPiece),
    } as any,
    briefRepo: {
      findById: vi.fn().mockResolvedValue(mockBrief),
    } as any,
    seoRepo: {
      create: vi.fn().mockResolvedValue({ id: 'seo1' }),
      findByContentPieceId: vi.fn().mockResolvedValue({
        id: 'seo1',
        contentPieceId: 'p1',
        metaTitle: 'Meta',
        metaDescription: 'Desc',
        primaryKeyword: 'kw',
        secondaryKeywords: ['a', 'b', 'c', 'd', 'e'],
        openGraphTags: { ogTitle: '', ogDescription: '', ogImage: '', ogUrl: '', ogType: 'article' },
        canonicalUrl: 'https://example.com/test',
        structuredData: {},
        readabilityScore: 70,
        issues: [],
        reviewerEdited: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    } as any,
    infographicRepo: {
      findSelected: vi.fn().mockResolvedValue([]),
    } as any,
  };
}

describe('Pipeline Workers', () => {
  let deps: WorkerDeps;

  beforeEach(() => {
    deps = createMockDeps();
  });

  describe('generationWorker', () => {
    it('should generate content, update piece, and call handleStageComplete', async () => {
      const worker = createGenerationWorker(deps);
      const job = makeJob(PipelineStage.Generation, { pieceId: 'p1', briefId: 'b1' });

      await worker(job);

      expect(deps.briefRepo.findById).toHaveBeenCalledWith('b1');
      expect(deps.contentGenerator.generate).toHaveBeenCalledWith(mockBrief, undefined);
      expect(deps.contentPieceRepo.updateContent).toHaveBeenCalledWith('p1', expect.objectContaining({
        title: 'Generated Title',
      }));
      expect(deps.orchestrator.handleStageComplete).toHaveBeenCalledWith(
        'p1',
        PipelineStage.Generation,
        expect.objectContaining({ stage: PipelineStage.Generation, success: true }),
      );
    });

    it('should pass revisionNotes to content generator', async () => {
      const worker = createGenerationWorker(deps);
      const job = makeJob(PipelineStage.Generation, { pieceId: 'p1', briefId: 'b1', revisionNotes: 'fix intro' });

      await worker(job);

      expect(deps.contentGenerator.generate).toHaveBeenCalledWith(mockBrief, 'fix intro');
    });

    it('should call handleStageFailure on error', async () => {
      (deps.contentGenerator.generate as any).mockRejectedValue(new Error('LLM timeout'));
      const worker = createGenerationWorker(deps);
      const job = makeJob(PipelineStage.Generation, { pieceId: 'p1', briefId: 'b1' });

      await worker(job);

      expect(deps.orchestrator.handleStageFailure).toHaveBeenCalledWith(
        'p1',
        PipelineStage.Generation,
        expect.any(Error),
      );
    });

    it('should call handleStageFailure when brief not found', async () => {
      (deps.briefRepo.findById as any).mockResolvedValue(null);
      const worker = createGenerationWorker(deps);
      const job = makeJob(PipelineStage.Generation, { pieceId: 'p1', briefId: 'b1' });

      await worker(job);

      expect(deps.orchestrator.handleStageFailure).toHaveBeenCalledWith(
        'p1',
        PipelineStage.Generation,
        expect.objectContaining({ message: expect.stringContaining('not found') }),
      );
    });
  });

  describe('infographicWorker', () => {
    it('should generate infographics and call handleStageComplete', async () => {
      const worker = createInfographicWorker(deps);
      const job = makeJob(PipelineStage.Infographic, { pieceId: 'p1', briefId: 'b1' });

      await worker(job);

      expect(deps.contentPieceRepo.findById).toHaveBeenCalledWith('p1');
      expect(deps.infographicGenerator.generate).toHaveBeenCalled();
      expect(deps.orchestrator.handleStageComplete).toHaveBeenCalledWith(
        'p1',
        PipelineStage.Infographic,
        expect.objectContaining({ stage: PipelineStage.Infographic, success: true }),
      );
    });

    it('should call handleStageFailure on error', async () => {
      (deps.infographicGenerator.generate as any).mockRejectedValue(new Error('Image API down'));
      const worker = createInfographicWorker(deps);
      const job = makeJob(PipelineStage.Infographic, { pieceId: 'p1', briefId: 'b1' });

      await worker(job);

      expect(deps.orchestrator.handleStageFailure).toHaveBeenCalledWith(
        'p1',
        PipelineStage.Infographic,
        expect.any(Error),
      );
    });
  });

  describe('seoWorker', () => {
    it('should optimize SEO, save elements, and call handleStageComplete', async () => {
      const worker = createSEOWorker(deps);
      const job = makeJob(PipelineStage.SEO, { pieceId: 'p1', briefId: 'b1' });

      await worker(job);

      expect(deps.seoOptimizer.optimize).toHaveBeenCalled();
      expect(deps.seoRepo.create).toHaveBeenCalledWith(expect.objectContaining({
        contentPieceId: 'p1',
        metaTitle: 'Meta',
      }));
      expect(deps.orchestrator.handleStageComplete).toHaveBeenCalledWith(
        'p1',
        PipelineStage.SEO,
        expect.objectContaining({ stage: PipelineStage.SEO, success: true }),
      );
    });

    it('should call handleStageFailure on error', async () => {
      (deps.seoOptimizer.optimize as any).mockRejectedValue(new Error('SEO failed'));
      const worker = createSEOWorker(deps);
      const job = makeJob(PipelineStage.SEO, { pieceId: 'p1', briefId: 'b1' });

      await worker(job);

      expect(deps.orchestrator.handleStageFailure).toHaveBeenCalledWith(
        'p1',
        PipelineStage.SEO,
        expect.any(Error),
      );
    });
  });

  describe('publishingWorker', () => {
    it('should publish and call handleStageComplete on success', async () => {
      const worker = createPublishingWorker(deps);
      const job = makeJob(PipelineStage.Publishing, { pieceId: 'p1', briefId: 'b1' });

      await worker(job);

      expect(deps.publisher.retry).toHaveBeenCalled();
      expect(deps.orchestrator.handleStageComplete).toHaveBeenCalledWith(
        'p1',
        PipelineStage.Publishing,
        expect.objectContaining({ stage: PipelineStage.Publishing, success: true }),
      );
    });

    it('should call handleStageFailure when publish fails', async () => {
      (deps.publisher.retry as any).mockResolvedValue({ success: false, error: 'CMS unreachable', attempt: 3 });
      const worker = createPublishingWorker(deps);
      const job = makeJob(PipelineStage.Publishing, { pieceId: 'p1', briefId: 'b1' });

      await worker(job);

      expect(deps.orchestrator.handleStageFailure).toHaveBeenCalledWith(
        'p1',
        PipelineStage.Publishing,
        expect.objectContaining({ message: 'CMS unreachable' }),
      );
    });

    it('should call handleStageFailure when SEO elements not found', async () => {
      (deps.seoRepo.findByContentPieceId as any).mockResolvedValue(null);
      const worker = createPublishingWorker(deps);
      const job = makeJob(PipelineStage.Publishing, { pieceId: 'p1', briefId: 'b1' });

      await worker(job);

      expect(deps.orchestrator.handleStageFailure).toHaveBeenCalledWith(
        'p1',
        PipelineStage.Publishing,
        expect.objectContaining({ message: expect.stringContaining('SEO elements not found') }),
      );
    });
  });
});
