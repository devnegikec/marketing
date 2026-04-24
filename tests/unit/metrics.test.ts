import { describe, it, expect } from 'vitest';
import {
  computeQueueSize,
  computeAverageReviewTime,
  computeStatusCounts,
  computeDailyThroughput,
  computePipelineStatus,
} from '../../src/pipeline/metrics';
import { ContentPiece, ContentPieceStatus } from '../../src/types';

function makePiece(overrides: Partial<ContentPiece> = {}): ContentPiece {
  return {
    id: 'p1',
    briefId: 'b1',
    status: ContentPieceStatus.Queued,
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

describe('computeQueueSize', () => {
  it('returns 0 for empty array', () => {
    expect(computeQueueSize([])).toBe(0);
  });

  it('counts only ready_for_review and in_review pieces', () => {
    const pieces = [
      makePiece({ status: ContentPieceStatus.ReadyForReview }),
      makePiece({ status: ContentPieceStatus.InReview }),
      makePiece({ status: ContentPieceStatus.Queued }),
      makePiece({ status: ContentPieceStatus.Published }),
      makePiece({ status: ContentPieceStatus.Approved }),
    ];
    expect(computeQueueSize(pieces)).toBe(2);
  });
});

describe('computeAverageReviewTime', () => {
  it('returns 0 when no pieces have review timestamps', () => {
    expect(computeAverageReviewTime([makePiece()])).toBe(0);
  });

  it('returns 0 for empty array', () => {
    expect(computeAverageReviewTime([])).toBe(0);
  });

  it('computes arithmetic mean of review durations', () => {
    const pieces = [
      makePiece({
        reviewStartedAt: new Date('2024-01-01T00:00:00Z'),
        reviewCompletedAt: new Date('2024-01-01T01:00:00Z'), // 1 hour
      }),
      makePiece({
        reviewStartedAt: new Date('2024-01-01T00:00:00Z'),
        reviewCompletedAt: new Date('2024-01-01T03:00:00Z'), // 3 hours
      }),
    ];
    // mean = (3600000 + 10800000) / 2 = 7200000 ms
    expect(computeAverageReviewTime(pieces)).toBe(7200000);
  });

  it('ignores pieces missing one timestamp', () => {
    const pieces = [
      makePiece({
        reviewStartedAt: new Date('2024-01-01T00:00:00Z'),
        reviewCompletedAt: new Date('2024-01-01T01:00:00Z'),
      }),
      makePiece({ reviewStartedAt: new Date('2024-01-01T00:00:00Z') }),
    ];
    expect(computeAverageReviewTime(pieces)).toBe(3600000);
  });
});

describe('computeStatusCounts', () => {
  it('returns all statuses with 0 for empty array', () => {
    const counts = computeStatusCounts([]);
    for (const status of Object.values(ContentPieceStatus)) {
      expect(counts[status]).toBe(0);
    }
  });

  it('counts pieces per status correctly', () => {
    const pieces = [
      makePiece({ status: ContentPieceStatus.Queued }),
      makePiece({ status: ContentPieceStatus.Queued }),
      makePiece({ status: ContentPieceStatus.Published }),
    ];
    const counts = computeStatusCounts(pieces);
    expect(counts[ContentPieceStatus.Queued]).toBe(2);
    expect(counts[ContentPieceStatus.Published]).toBe(1);
    expect(counts[ContentPieceStatus.InReview]).toBe(0);
  });
});

describe('computeDailyThroughput', () => {
  it('returns 0 for empty array', () => {
    expect(computeDailyThroughput([], new Date())).toBe(0);
  });

  it('counts pieces published on the given UTC date', () => {
    const date = new Date('2024-06-15T12:00:00Z');
    const pieces = [
      makePiece({ publishedAt: new Date('2024-06-15T08:00:00Z') }),
      makePiece({ publishedAt: new Date('2024-06-15T23:59:59Z') }),
      makePiece({ publishedAt: new Date('2024-06-14T23:59:59Z') }),
      makePiece({}), // no publishedAt
    ];
    expect(computeDailyThroughput(pieces, date)).toBe(2);
  });
});

describe('computePipelineStatus', () => {
  it('returns a complete summary', () => {
    const pieces = [
      makePiece({ status: ContentPieceStatus.ReadyForReview }),
      makePiece({ status: ContentPieceStatus.InReview }),
    ];
    const summary = computePipelineStatus(pieces);
    expect(summary.queueSize).toBe(2);
    expect(summary.averageReviewTimeMs).toBe(0);
    expect(summary.statusCounts[ContentPieceStatus.ReadyForReview]).toBe(1);
    expect(summary.statusCounts[ContentPieceStatus.InReview]).toBe(1);
    expect(typeof summary.dailyThroughput).toBe('number');
  });
});
