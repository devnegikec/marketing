import {
  ContentPiece,
  ContentPieceStatus,
  PipelineStatusSummary,
} from '../types';

const REVIEWABLE_STATUSES: ContentPieceStatus[] = [
  ContentPieceStatus.ReadyForReview,
  ContentPieceStatus.InReview,
];

/**
 * Count pieces in reviewable statuses (ready_for_review, in_review).
 */
export function computeQueueSize(pieces: ContentPiece[]): number {
  return pieces.filter((p) => REVIEWABLE_STATUSES.includes(p.status)).length;
}

/**
 * Compute the arithmetic mean of (reviewCompletedAt - reviewStartedAt) in
 * milliseconds for pieces that have both timestamps. Returns 0 when no
 * completed reviews exist.
 */
export function computeAverageReviewTime(pieces: ContentPiece[]): number {
  const durations: number[] = [];

  for (const piece of pieces) {
    if (piece.reviewStartedAt && piece.reviewCompletedAt) {
      const start = piece.reviewStartedAt.getTime();
      const end = piece.reviewCompletedAt.getTime();
      durations.push(end - start);
    }
  }

  if (durations.length === 0) return 0;

  const sum = durations.reduce((acc, d) => acc + d, 0);
  return sum / durations.length;
}

/**
 * Count pieces in each ContentPieceStatus. Every status key is present in the
 * result, defaulting to 0.
 */
export function computeStatusCounts(
  pieces: ContentPiece[],
): Record<ContentPieceStatus, number> {
  const counts = Object.values(ContentPieceStatus).reduce(
    (acc, status) => {
      acc[status] = 0;
      return acc;
    },
    {} as Record<ContentPieceStatus, number>,
  );

  for (const piece of pieces) {
    counts[piece.status]++;
  }

  return counts;
}

/**
 * Count pieces published on the given date (UTC day comparison).
 */
export function computeDailyThroughput(
  pieces: ContentPiece[],
  date: Date,
): number {
  const targetYear = date.getUTCFullYear();
  const targetMonth = date.getUTCMonth();
  const targetDay = date.getUTCDate();

  return pieces.filter((p) => {
    if (!p.publishedAt) return false;
    return (
      p.publishedAt.getUTCFullYear() === targetYear &&
      p.publishedAt.getUTCMonth() === targetMonth &&
      p.publishedAt.getUTCDate() === targetDay
    );
  }).length;
}

/**
 * Combine all metric computations into a single PipelineStatusSummary.
 * Daily throughput is calculated for today (UTC).
 */
export function computePipelineStatus(
  pieces: ContentPiece[],
): PipelineStatusSummary {
  return {
    statusCounts: computeStatusCounts(pieces),
    queueSize: computeQueueSize(pieces),
    averageReviewTimeMs: computeAverageReviewTime(pieces),
    dailyThroughput: computeDailyThroughput(pieces, new Date()),
  };
}
