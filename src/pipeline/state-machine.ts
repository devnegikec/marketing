import { ContentPieceStatus } from '../types';

/**
 * Valid state transitions for a ContentPiece through the pipeline.
 *
 * Maps each status to the set of statuses it can transition to,
 * following the state diagram from the design document.
 */
export const validTransitions: ReadonlyMap<ContentPieceStatus, ReadonlySet<ContentPieceStatus>> = new Map([
  [ContentPieceStatus.Queued, new Set([ContentPieceStatus.Generating])],
  [ContentPieceStatus.Generating, new Set([ContentPieceStatus.ContentReady])],
  [ContentPieceStatus.ContentReady, new Set([ContentPieceStatus.ProcessingParallel])],
  [ContentPieceStatus.ProcessingParallel, new Set([ContentPieceStatus.ReadyForReview])],
  [ContentPieceStatus.ReadyForReview, new Set([ContentPieceStatus.InReview])],
  [ContentPieceStatus.InReview, new Set([
    ContentPieceStatus.Approved,
    ContentPieceStatus.Rejected,
    ContentPieceStatus.RevisionRequested,
  ])],
  [ContentPieceStatus.RevisionRequested, new Set([ContentPieceStatus.Generating])],
  [ContentPieceStatus.Approved, new Set([ContentPieceStatus.Publishing])],
  [ContentPieceStatus.Publishing, new Set([
    ContentPieceStatus.Published,
    ContentPieceStatus.Failed,
  ])],
  [ContentPieceStatus.Failed, new Set([ContentPieceStatus.Publishing])],
]);

/**
 * Check whether transitioning from `currentStatus` to `targetStatus` is valid.
 *
 * @returns `true` if the transition is allowed, `false` otherwise.
 */
export function transition(currentStatus: ContentPieceStatus, targetStatus: ContentPieceStatus): boolean {
  const allowed = validTransitions.get(currentStatus);
  if (!allowed) {
    return false;
  }
  return allowed.has(targetStatus);
}
