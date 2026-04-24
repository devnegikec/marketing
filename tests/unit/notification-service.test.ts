import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  NotificationServiceImpl,
  NotificationTransport,
  ReviewerStore,
  ContentPieceStore,
  shouldEscalate,
} from '../../src/services/notification-service';
import { ContentPiece, ContentPieceStatus } from '../../src/types';

// ─── Helpers ────────────────────────────────────────────────────────────────

function makePiece(overrides: Partial<ContentPiece> = {}): ContentPiece {
  return {
    id: 'piece-1',
    briefId: 'brief-1',
    status: ContentPieceStatus.InReview,
    title: 'Test Piece',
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
  const transport: NotificationTransport = {
    send: vi.fn().mockResolvedValue(undefined),
    broadcast: vi.fn().mockResolvedValue(undefined),
  };
  const reviewerStore: ReviewerStore = {
    getAllReviewerIds: vi.fn().mockResolvedValue(['r1', 'r2']),
  };
  const contentPieceStore: ContentPieceStore = {
    findById: vi.fn().mockResolvedValue(null),
  };
  return { transport, reviewerStore, contentPieceStore };
}

// ─── shouldEscalate pure function ───────────────────────────────────────────

describe('shouldEscalate', () => {
  it('returns false when elapsed time is under 4 hours', () => {
    const start = new Date('2024-01-01T00:00:00Z');
    const now = new Date('2024-01-01T03:59:59Z');
    expect(shouldEscalate(start, now)).toBe(false);
  });

  it('returns false when elapsed time is exactly 4 hours', () => {
    const start = new Date('2024-01-01T00:00:00Z');
    const now = new Date('2024-01-01T04:00:00Z');
    expect(shouldEscalate(start, now)).toBe(false);
  });

  it('returns true when elapsed time exceeds 4 hours', () => {
    const start = new Date('2024-01-01T00:00:00Z');
    const now = new Date('2024-01-01T04:00:01Z');
    expect(shouldEscalate(start, now)).toBe(true);
  });
});

// ─── NotificationServiceImpl ────────────────────────────────────────────────

describe('NotificationServiceImpl', () => {
  let mocks: ReturnType<typeof createMocks>;
  let service: NotificationServiceImpl;

  beforeEach(() => {
    mocks = createMocks();
    service = new NotificationServiceImpl(mocks);
  });

  describe('notifyReviewer', () => {
    it('delegates to transport.send', async () => {
      const notification = { type: 'failure' as const, title: 'Fail', message: 'Something broke', pieceId: 'p1' };
      await service.notifyReviewer('r1', notification);
      expect(mocks.transport.send).toHaveBeenCalledWith('r1', notification);
    });
  });

  describe('notifyAllReviewers', () => {
    it('delegates to transport.broadcast', async () => {
      const notification = { type: 'publish_success' as const, title: 'Published', message: 'Done' };
      await service.notifyAllReviewers(notification);
      expect(mocks.transport.broadcast).toHaveBeenCalledWith(notification);
    });
  });

  describe('escalateStaleReview', () => {
    it('throws when piece is not found', async () => {
      vi.mocked(mocks.contentPieceStore.findById).mockResolvedValue(null);
      await expect(service.escalateStaleReview('missing')).rejects.toThrow('ContentPiece missing not found');
    });

    it('does nothing when piece has no reviewStartedAt', async () => {
      vi.mocked(mocks.contentPieceStore.findById).mockResolvedValue(
        makePiece({ reviewStartedAt: undefined }),
      );
      await service.escalateStaleReview('piece-1');
      expect(mocks.transport.broadcast).not.toHaveBeenCalled();
    });

    it('does nothing when piece has been in review less than 4 hours', async () => {
      const now = new Date();
      const twoHoursAgo = new Date(now.getTime() - 2 * 60 * 60 * 1000);
      vi.mocked(mocks.contentPieceStore.findById).mockResolvedValue(
        makePiece({ reviewStartedAt: twoHoursAgo }),
      );
      await service.escalateStaleReview('piece-1');
      expect(mocks.transport.broadcast).not.toHaveBeenCalled();
    });

    it('broadcasts escalation when piece has been in review more than 4 hours', async () => {
      const now = new Date();
      const fiveHoursAgo = new Date(now.getTime() - 5 * 60 * 60 * 1000);
      vi.mocked(mocks.contentPieceStore.findById).mockResolvedValue(
        makePiece({ id: 'piece-1', title: 'Stale Piece', reviewStartedAt: fiveHoursAgo }),
      );
      await service.escalateStaleReview('piece-1');
      expect(mocks.transport.broadcast).toHaveBeenCalledWith({
        type: 'escalation',
        title: 'Stale Review Escalation',
        message: 'Content piece "Stale Piece" has been in review for more than 4 hours and requires attention.',
        pieceId: 'piece-1',
      });
    });
  });
});
