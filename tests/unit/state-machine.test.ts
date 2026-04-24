import { describe, it, expect } from 'vitest';
import { ContentPieceStatus } from '../../src/types';
import { transition, validTransitions } from '../../src/pipeline/state-machine';

describe('state-machine', () => {
  describe('valid transitions', () => {
    const cases: [ContentPieceStatus, ContentPieceStatus][] = [
      [ContentPieceStatus.Queued, ContentPieceStatus.Generating],
      [ContentPieceStatus.Generating, ContentPieceStatus.ContentReady],
      [ContentPieceStatus.ContentReady, ContentPieceStatus.ProcessingParallel],
      [ContentPieceStatus.ProcessingParallel, ContentPieceStatus.ReadyForReview],
      [ContentPieceStatus.ReadyForReview, ContentPieceStatus.InReview],
      [ContentPieceStatus.InReview, ContentPieceStatus.Approved],
      [ContentPieceStatus.InReview, ContentPieceStatus.Rejected],
      [ContentPieceStatus.InReview, ContentPieceStatus.RevisionRequested],
      [ContentPieceStatus.RevisionRequested, ContentPieceStatus.Generating],
      [ContentPieceStatus.Approved, ContentPieceStatus.Publishing],
      [ContentPieceStatus.Publishing, ContentPieceStatus.Published],
      [ContentPieceStatus.Publishing, ContentPieceStatus.Failed],
      [ContentPieceStatus.Failed, ContentPieceStatus.Publishing],
    ];

    it.each(cases)('%s → %s should be allowed', (from, to) => {
      expect(transition(from, to)).toBe(true);
    });
  });

  describe('invalid transitions', () => {
    const cases: [ContentPieceStatus, ContentPieceStatus][] = [
      [ContentPieceStatus.Queued, ContentPieceStatus.Published],
      [ContentPieceStatus.Generating, ContentPieceStatus.Approved],
      [ContentPieceStatus.Published, ContentPieceStatus.Queued],
      [ContentPieceStatus.Rejected, ContentPieceStatus.Generating],
      [ContentPieceStatus.Approved, ContentPieceStatus.Rejected],
      [ContentPieceStatus.InReview, ContentPieceStatus.Publishing],
      [ContentPieceStatus.Failed, ContentPieceStatus.Published],
      [ContentPieceStatus.ContentReady, ContentPieceStatus.InReview],
    ];

    it.each(cases)('%s → %s should be rejected', (from, to) => {
      expect(transition(from, to)).toBe(false);
    });
  });

  describe('terminal states', () => {
    it('Published has no outgoing transitions', () => {
      expect(validTransitions.has(ContentPieceStatus.Published)).toBe(false);
    });

    it('Rejected has no outgoing transitions', () => {
      expect(validTransitions.has(ContentPieceStatus.Rejected)).toBe(false);
    });
  });

  describe('in_review branching', () => {
    it('allows exactly three targets: approved, rejected, revision_requested', () => {
      const targets = validTransitions.get(ContentPieceStatus.InReview)!;
      expect(targets.size).toBe(3);
      expect(targets.has(ContentPieceStatus.Approved)).toBe(true);
      expect(targets.has(ContentPieceStatus.Rejected)).toBe(true);
      expect(targets.has(ContentPieceStatus.RevisionRequested)).toBe(true);
    });
  });
});
