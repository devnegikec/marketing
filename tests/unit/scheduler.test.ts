import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  PipelineScheduler,
  ESCALATION_INTERVAL_MS,
  TREND_REFRESH_INTERVAL_MS,
} from '../../src/pipeline/scheduler';
import { ContentPieceStatus } from '../../src/types';
import type { ContentPiece } from '../../src/types';

// ─── Mocks ──────────────────────────────────────────────────────────────────

function makePiece(overrides: Partial<ContentPiece> = {}): ContentPiece {
  return {
    id: 'piece-1',
    briefId: 'brief-1',
    status: ContentPieceStatus.InReview,
    title: 'Test',
    introduction: '',
    sections: [],
    conclusion: '',
    rawText: '',
    contentHash: '',
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function createMocks() {
  const notificationService = {
    escalateStaleReview: vi.fn().mockResolvedValue(undefined),
    notifyReviewer: vi.fn().mockResolvedValue(undefined),
    notifyAllReviewers: vi.fn().mockResolvedValue(undefined),
  };

  const ideaGenerator = {
    generateIdeas: vi.fn().mockResolvedValue([]),
    refreshTrendData: vi.fn().mockResolvedValue({
      sourcesRefreshed: [],
      sourcesFailed: [],
      trendDataAvailable: false,
    }),
  };

  const contentPieceRepo = {
    findByStatus: vi.fn().mockResolvedValue([]),
  };

  return { notificationService, ideaGenerator, contentPieceRepo };
}

// ─── Tests ──────────────────────────────────────────────────────────────────

describe('PipelineScheduler', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('start() and stop()', () => {
    it('should start escalation and trend refresh intervals', () => {
      const { notificationService, ideaGenerator, contentPieceRepo } = createMocks();
      const scheduler = new PipelineScheduler(
        notificationService as any,
        ideaGenerator,
        contentPieceRepo as any,
      );

      scheduler.start();

      // Advance by one escalation interval
      vi.advanceTimersByTime(ESCALATION_INTERVAL_MS);
      expect(contentPieceRepo.findByStatus).toHaveBeenCalled();

      scheduler.stop();
    });

    it('should stop all intervals when stop() is called', () => {
      const { notificationService, ideaGenerator, contentPieceRepo } = createMocks();
      const scheduler = new PipelineScheduler(
        notificationService as any,
        ideaGenerator,
        contentPieceRepo as any,
      );

      scheduler.start();
      scheduler.stop();

      contentPieceRepo.findByStatus.mockClear();
      vi.advanceTimersByTime(ESCALATION_INTERVAL_MS);
      expect(contentPieceRepo.findByStatus).not.toHaveBeenCalled();
    });

    it('should call refreshTrendData after 24 hours', () => {
      const { notificationService, ideaGenerator, contentPieceRepo } = createMocks();
      const scheduler = new PipelineScheduler(
        notificationService as any,
        ideaGenerator,
        contentPieceRepo as any,
      );

      scheduler.start();
      vi.advanceTimersByTime(TREND_REFRESH_INTERVAL_MS);
      expect(ideaGenerator.refreshTrendData).toHaveBeenCalledTimes(1);

      scheduler.stop();
    });
  });

  describe('runEscalationCheck()', () => {
    it('should find pieces in review statuses and call escalateStaleReview for each', async () => {
      const { notificationService, ideaGenerator, contentPieceRepo } = createMocks();
      const piece1 = makePiece({ id: 'p1', status: ContentPieceStatus.InReview });
      const piece2 = makePiece({ id: 'p2', status: ContentPieceStatus.ReadyForReview });

      contentPieceRepo.findByStatus
        .mockResolvedValueOnce([piece1])   // InReview
        .mockResolvedValueOnce([piece2]);  // ReadyForReview

      const scheduler = new PipelineScheduler(
        notificationService as any,
        ideaGenerator,
        contentPieceRepo as any,
      );

      await scheduler.runEscalationCheck();

      expect(contentPieceRepo.findByStatus).toHaveBeenCalledWith(ContentPieceStatus.InReview);
      expect(contentPieceRepo.findByStatus).toHaveBeenCalledWith(ContentPieceStatus.ReadyForReview);
      expect(notificationService.escalateStaleReview).toHaveBeenCalledWith('p1');
      expect(notificationService.escalateStaleReview).toHaveBeenCalledWith('p2');
    });

    it('should continue checking remaining pieces if one escalation fails', async () => {
      const { notificationService, ideaGenerator, contentPieceRepo } = createMocks();
      const piece1 = makePiece({ id: 'p1' });
      const piece2 = makePiece({ id: 'p2' });

      contentPieceRepo.findByStatus
        .mockResolvedValueOnce([piece1, piece2])
        .mockResolvedValueOnce([]);

      notificationService.escalateStaleReview
        .mockRejectedValueOnce(new Error('fail'))
        .mockResolvedValueOnce(undefined);

      const scheduler = new PipelineScheduler(
        notificationService as any,
        ideaGenerator,
        contentPieceRepo as any,
      );

      await scheduler.runEscalationCheck();

      expect(notificationService.escalateStaleReview).toHaveBeenCalledTimes(2);
      expect(notificationService.escalateStaleReview).toHaveBeenCalledWith('p2');
    });

    it('should do nothing when no pieces are in review statuses', async () => {
      const { notificationService, ideaGenerator, contentPieceRepo } = createMocks();
      contentPieceRepo.findByStatus.mockResolvedValue([]);

      const scheduler = new PipelineScheduler(
        notificationService as any,
        ideaGenerator,
        contentPieceRepo as any,
      );

      await scheduler.runEscalationCheck();

      expect(notificationService.escalateStaleReview).not.toHaveBeenCalled();
    });
  });

  describe('runTrendRefresh()', () => {
    it('should call ideaGenerator.refreshTrendData()', async () => {
      const { notificationService, ideaGenerator, contentPieceRepo } = createMocks();
      const scheduler = new PipelineScheduler(
        notificationService as any,
        ideaGenerator,
        contentPieceRepo as any,
      );

      await scheduler.runTrendRefresh();

      expect(ideaGenerator.refreshTrendData).toHaveBeenCalledTimes(1);
    });

    it('should not throw if refreshTrendData fails', async () => {
      const { notificationService, ideaGenerator, contentPieceRepo } = createMocks();
      ideaGenerator.refreshTrendData.mockRejectedValueOnce(new Error('network error'));

      const scheduler = new PipelineScheduler(
        notificationService as any,
        ideaGenerator,
        contentPieceRepo as any,
      );

      await expect(scheduler.runTrendRefresh()).resolves.toBeUndefined();
    });
  });
});
