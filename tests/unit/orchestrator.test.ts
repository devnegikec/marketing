import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  PipelineOrchestrator,
  OrchestratorDeps,
  PipelineQueue,
  NotificationService,
} from '../../src/pipeline/orchestrator';
import {
  ContentBrief,
  ContentPiece,
  ContentPieceStatus,
  BriefStatus,
  PipelineStage,
  PipelineEvent,
} from '../../src/types';

// ─── Helpers ────────────────────────────────────────────────────────────────

function makeBrief(overrides: Partial<ContentBrief> = {}): ContentBrief {
  return {
    id: 'brief-1',
    topic: 'Test Topic',
    targetAudience: 'Developers',
    targetKeywords: ['typescript', 'testing'],
    tone: 'professional',
    instructions: 'Write well',
    sourceType: 'manual',
    status: BriefStatus.Pending,
    reviewerId: 'reviewer-1',
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function makePiece(overrides: Partial<ContentPiece> = {}): ContentPiece {
  return {
    id: 'piece-1',
    briefId: 'brief-1',
    status: ContentPieceStatus.Queued,
    title: '',
    introduction: '',
    sections: [],
    conclusion: '',
    rawText: '',
    contentHash: '',
    reviewerId: 'reviewer-1',
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function createMockDeps(): OrchestratorDeps {
  const createdPiece = makePiece();

  return {
    contentPieceRepo: {
      create: vi.fn().mockResolvedValue(createdPiece),
      findById: vi.fn().mockResolvedValue(createdPiece),
      findByBriefId: vi.fn().mockResolvedValue([createdPiece]),
      findByStatus: vi.fn().mockResolvedValue([]),
      transitionStatus: vi.fn().mockImplementation(async (_id: string, newStatus: ContentPieceStatus) =>
        makePiece({ status: newStatus }),
      ),
      updateContent: vi.fn().mockResolvedValue(createdPiece),
      delete: vi.fn().mockResolvedValue(true),
      assignReviewer: vi.fn().mockResolvedValue(createdPiece),
      countByStatus: vi.fn().mockResolvedValue({}),
    } as unknown as OrchestratorDeps['contentPieceRepo'],
    briefRepo: {
      create: vi.fn().mockResolvedValue(makeBrief()),
      findById: vi.fn().mockResolvedValue(makeBrief()),
      update: vi.fn().mockResolvedValue(makeBrief()),
      delete: vi.fn().mockResolvedValue(true),
      findAll: vi.fn().mockResolvedValue([]),
    } as unknown as OrchestratorDeps['briefRepo'],
    pipelineEventRepo: {
      create: vi.fn().mockResolvedValue({} as PipelineEvent),
      findByContentPieceId: vi.fn().mockResolvedValue([]),
      findByStage: vi.fn().mockResolvedValue([]),
      findByEventType: vi.fn().mockResolvedValue([]),
    } as unknown as OrchestratorDeps['pipelineEventRepo'],
    infographicRepo: {
      selectOptions: vi.fn().mockResolvedValue(undefined),
    } as unknown as OrchestratorDeps['infographicRepo'],
    queue: {
      enqueue: vi.fn().mockResolvedValue(undefined),
    } as PipelineQueue,
    notificationService: {
      notifyReviewer: vi.fn().mockResolvedValue(undefined),
      notifyAllReviewers: vi.fn().mockResolvedValue(undefined),
    } as NotificationService,
  };
}

// ─── Tests ──────────────────────────────────────────────────────────────────

describe('PipelineOrchestrator', () => {
  let deps: OrchestratorDeps;
  let orchestrator: PipelineOrchestrator;

  beforeEach(() => {
    deps = createMockDeps();
    orchestrator = new PipelineOrchestrator(deps);
  });

  describe('submitBrief', () => {
    it('should create a content piece in queued status and enqueue for generation', async () => {
      const brief = makeBrief();
      const result = await orchestrator.submitBrief(brief);

      expect(result).toBeDefined();
      expect(deps.briefRepo.update).toHaveBeenCalledWith(brief.id, { status: BriefStatus.Processing });
      expect(deps.contentPieceRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ briefId: brief.id, status: ContentPieceStatus.Queued }),
      );
      expect(deps.queue.enqueue).toHaveBeenCalledWith(
        PipelineStage.Generation,
        expect.objectContaining({ briefId: brief.id }),
      );
    });

    it('should throw on empty topic', async () => {
      const brief = makeBrief({ topic: '' });
      await expect(orchestrator.submitBrief(brief)).rejects.toThrow('Invalid brief');
    });

    it('should throw on empty targetKeywords', async () => {
      const brief = makeBrief({ targetKeywords: [] });
      await expect(orchestrator.submitBrief(brief)).rejects.toThrow('Invalid brief');
    });

    it('should throw on empty tone', async () => {
      const brief = makeBrief({ tone: '' });
      await expect(orchestrator.submitBrief(brief)).rejects.toThrow('Invalid brief');
    });

    it('should throw on empty targetAudience', async () => {
      const brief = makeBrief({ targetAudience: '' });
      await expect(orchestrator.submitBrief(brief)).rejects.toThrow('Invalid brief');
    });
  });

  describe('submitBatch', () => {
    it('should return errors for all invalid briefs without processing any', async () => {
      const briefs = [
        makeBrief({ id: 'b1', topic: '' }),
        makeBrief({ id: 'b2' }),
        makeBrief({ id: 'b3', targetKeywords: [] }),
      ];

      const result = await orchestrator.submitBatch(briefs);

      expect(result.errors).toHaveLength(2);
      expect(result.errors[0].index).toBe(0);
      expect(result.errors[1].index).toBe(2);
      expect(result.successful).toHaveLength(0);
      expect(deps.contentPieceRepo.create).not.toHaveBeenCalled();
    });

    it('should process all valid briefs when none are invalid', async () => {
      const briefs = [makeBrief({ id: 'b1' }), makeBrief({ id: 'b2' })];

      const result = await orchestrator.submitBatch(briefs);

      expect(result.errors).toHaveLength(0);
      expect(result.successful).toHaveLength(2);
      expect(result.totalSubmitted).toBe(2);
    });
  });

  describe('handleStageComplete', () => {
    it('should transition to content_ready then processing_parallel and dispatch parallel stages after generation', async () => {
      (deps.contentPieceRepo.findById as ReturnType<typeof vi.fn>).mockResolvedValue(
        makePiece({ status: ContentPieceStatus.Generating }),
      );

      await orchestrator.handleStageComplete('piece-1', PipelineStage.Generation, {
        stage: PipelineStage.Generation,
        success: true,
        durationMs: 1000,
      });

      expect(deps.contentPieceRepo.transitionStatus).toHaveBeenCalledWith('piece-1', ContentPieceStatus.ContentReady);
      expect(deps.contentPieceRepo.transitionStatus).toHaveBeenCalledWith('piece-1', ContentPieceStatus.ProcessingParallel);
      expect(deps.queue.enqueue).toHaveBeenCalledWith(
        PipelineStage.Infographic,
        expect.objectContaining({ pieceId: 'piece-1' }),
      );
      expect(deps.queue.enqueue).toHaveBeenCalledWith(
        PipelineStage.SEO,
        expect.objectContaining({ pieceId: 'piece-1' }),
      );
    });

    it('should transition to ready_for_review when both infographic and SEO complete', async () => {
      (deps.contentPieceRepo.findById as ReturnType<typeof vi.fn>).mockResolvedValue(
        makePiece({ status: ContentPieceStatus.ProcessingParallel }),
      );
      (deps.pipelineEventRepo.findByContentPieceId as ReturnType<typeof vi.fn>).mockResolvedValue([
        { eventType: 'completed', stage: PipelineStage.Infographic } as PipelineEvent,
        { eventType: 'completed', stage: PipelineStage.SEO } as PipelineEvent,
      ]);

      await orchestrator.handleStageComplete('piece-1', PipelineStage.SEO, {
        stage: PipelineStage.SEO,
        success: true,
        durationMs: 500,
      });

      expect(deps.contentPieceRepo.transitionStatus).toHaveBeenCalledWith('piece-1', ContentPieceStatus.ReadyForReview);
    });

    it('should NOT transition to ready_for_review when only one parallel stage completes', async () => {
      (deps.contentPieceRepo.findById as ReturnType<typeof vi.fn>).mockResolvedValue(
        makePiece({ status: ContentPieceStatus.ProcessingParallel }),
      );
      (deps.pipelineEventRepo.findByContentPieceId as ReturnType<typeof vi.fn>).mockResolvedValue([
        { eventType: 'completed', stage: PipelineStage.Infographic } as PipelineEvent,
      ]);

      await orchestrator.handleStageComplete('piece-1', PipelineStage.Infographic, {
        stage: PipelineStage.Infographic,
        success: true,
        durationMs: 500,
      });

      expect(deps.contentPieceRepo.transitionStatus).not.toHaveBeenCalledWith('piece-1', ContentPieceStatus.ReadyForReview);
    });

    it('should transition to published and notify reviewer on publishing complete', async () => {
      (deps.contentPieceRepo.findById as ReturnType<typeof vi.fn>).mockResolvedValue(
        makePiece({ status: ContentPieceStatus.Publishing, title: 'My Article' }),
      );

      await orchestrator.handleStageComplete('piece-1', PipelineStage.Publishing, {
        stage: PipelineStage.Publishing,
        success: true,
        durationMs: 2000,
      });

      expect(deps.contentPieceRepo.transitionStatus).toHaveBeenCalledWith('piece-1', ContentPieceStatus.Published);
      expect(deps.notificationService.notifyReviewer).toHaveBeenCalledWith(
        'reviewer-1',
        expect.objectContaining({ type: 'publish_success' }),
      );
    });
  });

  describe('handleStageFailure', () => {
    it('should log failure event, attempt transition to failed, and notify reviewer', async () => {
      (deps.contentPieceRepo.findById as ReturnType<typeof vi.fn>).mockResolvedValue(
        makePiece({ status: ContentPieceStatus.Generating }),
      );

      await orchestrator.handleStageFailure('piece-1', PipelineStage.Generation, new Error('LLM timeout'));

      expect(deps.pipelineEventRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          contentPieceId: 'piece-1',
          stage: PipelineStage.Generation,
          eventType: 'failed',
        }),
      );
      expect(deps.contentPieceRepo.transitionStatus).toHaveBeenCalledWith('piece-1', ContentPieceStatus.Failed);
      expect(deps.notificationService.notifyReviewer).toHaveBeenCalledWith(
        'reviewer-1',
        expect.objectContaining({ type: 'failure' }),
      );
    });

    it('should throw if piece not found', async () => {
      (deps.contentPieceRepo.findById as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      await expect(
        orchestrator.handleStageFailure('missing', PipelineStage.Generation, new Error('fail')),
      ).rejects.toThrow('not found');
    });
  });

  describe('requestRevision', () => {
    it('should transition through revision_requested to generating and enqueue with notes', async () => {
      (deps.contentPieceRepo.findById as ReturnType<typeof vi.fn>).mockResolvedValue(
        makePiece({ status: ContentPieceStatus.InReview }),
      );

      await orchestrator.requestRevision('piece-1', 'Please add more examples');

      expect(deps.contentPieceRepo.transitionStatus).toHaveBeenCalledWith('piece-1', ContentPieceStatus.RevisionRequested);
      expect(deps.contentPieceRepo.transitionStatus).toHaveBeenCalledWith('piece-1', ContentPieceStatus.Generating);
      expect(deps.queue.enqueue).toHaveBeenCalledWith(
        PipelineStage.Generation,
        expect.objectContaining({ revisionNotes: 'Please add more examples' }),
      );
    });

    it('should throw if piece is not in_review', async () => {
      (deps.contentPieceRepo.findById as ReturnType<typeof vi.fn>).mockResolvedValue(
        makePiece({ status: ContentPieceStatus.Queued }),
      );

      await expect(orchestrator.requestRevision('piece-1', 'notes')).rejects.toThrow('expected "in_review"');
    });
  });

  describe('approvePiece', () => {
    it('should mark infographics, transition to publishing, and enqueue', async () => {
      (deps.contentPieceRepo.findById as ReturnType<typeof vi.fn>).mockResolvedValue(
        makePiece({ status: ContentPieceStatus.InReview }),
      );

      await orchestrator.approvePiece('piece-1', ['infographic-1', 'infographic-2']);

      expect(deps.infographicRepo.selectOptions).toHaveBeenCalledWith('piece-1', ['infographic-1', 'infographic-2']);
      expect(deps.contentPieceRepo.transitionStatus).toHaveBeenCalledWith('piece-1', ContentPieceStatus.Approved);
      expect(deps.contentPieceRepo.transitionStatus).toHaveBeenCalledWith('piece-1', ContentPieceStatus.Publishing);
      expect(deps.queue.enqueue).toHaveBeenCalledWith(
        PipelineStage.Publishing,
        expect.objectContaining({ pieceId: 'piece-1' }),
      );
    });

    it('should throw if piece is not in_review', async () => {
      (deps.contentPieceRepo.findById as ReturnType<typeof vi.fn>).mockResolvedValue(
        makePiece({ status: ContentPieceStatus.Approved }),
      );

      await expect(orchestrator.approvePiece('piece-1', [])).rejects.toThrow('expected "in_review"');
    });
  });

  describe('cancelBrief', () => {
    it('should cancel brief and delete pieces when all are pre-review', async () => {
      (deps.contentPieceRepo.findByBriefId as ReturnType<typeof vi.fn>).mockResolvedValue([
        makePiece({ id: 'p1', status: ContentPieceStatus.Queued }),
        makePiece({ id: 'p2', status: ContentPieceStatus.Generating }),
      ]);

      await orchestrator.cancelBrief('brief-1');

      expect(deps.briefRepo.update).toHaveBeenCalledWith('brief-1', { status: BriefStatus.Cancelled });
      expect(deps.contentPieceRepo.delete).toHaveBeenCalledWith('p1');
      expect(deps.contentPieceRepo.delete).toHaveBeenCalledWith('p2');
    });

    it('should throw if any piece is past pre-review stage', async () => {
      (deps.contentPieceRepo.findByBriefId as ReturnType<typeof vi.fn>).mockResolvedValue([
        makePiece({ id: 'p1', status: ContentPieceStatus.InReview }),
      ]);

      await expect(orchestrator.cancelBrief('brief-1')).rejects.toThrow('past the pre-review stage');
    });

    it('should allow cancellation for all pre-review statuses', async () => {
      const preReviewStatuses = [
        ContentPieceStatus.Queued,
        ContentPieceStatus.Generating,
        ContentPieceStatus.ContentReady,
        ContentPieceStatus.ProcessingParallel,
        ContentPieceStatus.ReadyForReview,
      ];

      for (const status of preReviewStatuses) {
        const localDeps = createMockDeps();
        const localOrchestrator = new PipelineOrchestrator(localDeps);
        (localDeps.contentPieceRepo.findByBriefId as ReturnType<typeof vi.fn>).mockResolvedValue([
          makePiece({ status }),
        ]);

        await expect(localOrchestrator.cancelBrief('brief-1')).resolves.not.toThrow();
      }
    });

    it('should reject cancellation for post-review statuses', async () => {
      const postReviewStatuses = [
        ContentPieceStatus.InReview,
        ContentPieceStatus.Approved,
        ContentPieceStatus.Publishing,
        ContentPieceStatus.Published,
        ContentPieceStatus.Failed,
        ContentPieceStatus.Rejected,
        ContentPieceStatus.RevisionRequested,
      ];

      for (const status of postReviewStatuses) {
        const localDeps = createMockDeps();
        const localOrchestrator = new PipelineOrchestrator(localDeps);
        (localDeps.contentPieceRepo.findByBriefId as ReturnType<typeof vi.fn>).mockResolvedValue([
          makePiece({ status }),
        ]);

        await expect(localOrchestrator.cancelBrief('brief-1')).rejects.toThrow();
      }
    });

    it('should succeed when brief has no associated pieces', async () => {
      (deps.contentPieceRepo.findByBriefId as ReturnType<typeof vi.fn>).mockResolvedValue([]);

      await expect(orchestrator.cancelBrief('brief-1')).resolves.not.toThrow();
      expect(deps.briefRepo.update).toHaveBeenCalledWith('brief-1', { status: BriefStatus.Cancelled });
    });
  });
});
