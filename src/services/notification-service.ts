import { Notification, ContentPiece } from '../types';
import { NotificationService } from '../pipeline/orchestrator';

// ─── Escalation threshold (4 hours in milliseconds) ────────────────────────

const ESCALATION_THRESHOLD_MS = 4 * 60 * 60 * 1000;

// ─── Pure function for escalation check ─────────────────────────────────────

/**
 * Returns true if the time difference between `reviewStartedAt` and `now`
 * exceeds 4 hours.
 */
export function shouldEscalate(reviewStartedAt: Date, now: Date): boolean {
  const elapsed = now.getTime() - reviewStartedAt.getTime();
  return elapsed > ESCALATION_THRESHOLD_MS;
}

// ─── Injectable interfaces ──────────────────────────────────────────────────

/** Transport layer for delivering notifications (email, webhook, etc.). */
export interface NotificationTransport {
  send(reviewerId: string, notification: Omit<Notification, 'id' | 'createdAt'>): Promise<void>;
  broadcast(notification: Omit<Notification, 'id' | 'createdAt'>): Promise<void>;
}

/** Store for looking up reviewer information. */
export interface ReviewerStore {
  getAllReviewerIds(): Promise<string[]>;
}

/** Store for looking up content piece information. */
export interface ContentPieceStore {
  findById(pieceId: string): Promise<ContentPiece | null>;
}

// ─── Notification Service Implementation ────────────────────────────────────

export interface NotificationServiceDeps {
  transport: NotificationTransport;
  reviewerStore: ReviewerStore;
  contentPieceStore: ContentPieceStore;
}

export class NotificationServiceImpl implements NotificationService {
  private transport: NotificationTransport;
  private reviewerStore: ReviewerStore;
  private contentPieceStore: ContentPieceStore;

  constructor(deps: NotificationServiceDeps) {
    this.transport = deps.transport;
    this.reviewerStore = deps.reviewerStore;
    this.contentPieceStore = deps.contentPieceStore;
  }

  /**
   * Send a notification to a specific reviewer (failure alerts, publish confirmations).
   */
  async notifyReviewer(
    reviewerId: string,
    notification: Omit<Notification, 'id' | 'createdAt'>,
  ): Promise<void> {
    await this.transport.send(reviewerId, notification);
  }

  /**
   * Broadcast a notification to all reviewers.
   */
  async notifyAllReviewers(
    notification: Omit<Notification, 'id' | 'createdAt'>,
  ): Promise<void> {
    await this.transport.broadcast(notification);
  }

  /**
   * Check if a content piece has been in the review queue longer than 4 hours.
   * If so, send an escalation notification to all reviewers.
   */
  async escalateStaleReview(pieceId: string): Promise<void> {
    const piece = await this.contentPieceStore.findById(pieceId);
    if (!piece) {
      throw new Error(`ContentPiece ${pieceId} not found`);
    }

    if (!piece.reviewStartedAt) {
      return;
    }

    if (!shouldEscalate(piece.reviewStartedAt, new Date())) {
      return;
    }

    await this.notifyAllReviewers({
      type: 'escalation',
      title: 'Stale Review Escalation',
      message: `Content piece "${piece.title || pieceId}" has been in review for more than 4 hours and requires attention.`,
      pieceId,
    });
  }
}
