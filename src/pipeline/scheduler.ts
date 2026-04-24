import { ContentPieceStatus } from '../types';
import { ContentPieceRepository } from '../models/content-piece.repository';
import { NotificationServiceImpl } from '../services/notification-service';
import { IdeaGeneratorInterface } from '../services/idea-generator';

// ─── Constants ──────────────────────────────────────────────────────────────

/** Escalation check runs every 15 minutes. */
export const ESCALATION_INTERVAL_MS = 15 * 60 * 1000;

/** Trend data refresh runs every 24 hours. */
export const TREND_REFRESH_INTERVAL_MS = 24 * 60 * 60 * 1000;

/** Statuses considered "in the review queue" for escalation purposes. */
const REVIEW_QUEUE_STATUSES: ContentPieceStatus[] = [
  ContentPieceStatus.InReview,
  ContentPieceStatus.ReadyForReview,
];

// ─── Pipeline Scheduler ─────────────────────────────────────────────────────

export class PipelineScheduler {
  private escalationIntervalId: ReturnType<typeof setInterval> | null = null;
  private trendRefreshIntervalId: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly notificationService: NotificationServiceImpl,
    private readonly ideaGenerator: IdeaGeneratorInterface,
    private readonly contentPieceRepo: ContentPieceRepository,
  ) {}

  /**
   * Start both scheduled jobs:
   * - Escalation check every 15 minutes
   * - Trend data refresh every 24 hours
   */
  start(): void {
    this.escalationIntervalId = setInterval(
      () => void this.runEscalationCheck(),
      ESCALATION_INTERVAL_MS,
    );

    this.trendRefreshIntervalId = setInterval(
      () => void this.runTrendRefresh(),
      TREND_REFRESH_INTERVAL_MS,
    );
  }

  /**
   * Stop all scheduled jobs and clear intervals.
   */
  stop(): void {
    if (this.escalationIntervalId !== null) {
      clearInterval(this.escalationIntervalId);
      this.escalationIntervalId = null;
    }
    if (this.trendRefreshIntervalId !== null) {
      clearInterval(this.trendRefreshIntervalId);
      this.trendRefreshIntervalId = null;
    }
  }

  /**
   * Find content pieces in review statuses (`in_review`, `ready_for_review`)
   * and call `escalateStaleReview` for each one.
   * Public for testing.
   */
  async runEscalationCheck(): Promise<void> {
    for (const status of REVIEW_QUEUE_STATUSES) {
      const pieces = await this.contentPieceRepo.findByStatus(status);
      for (const piece of pieces) {
        try {
          await this.notificationService.escalateStaleReview(piece.id);
        } catch {
          // Swallow individual escalation errors so one failure
          // doesn't prevent checking the remaining pieces.
        }
      }
    }
  }

  /**
   * Refresh trend data via the idea generator.
   * Public for testing.
   */
  async runTrendRefresh(): Promise<void> {
    try {
      await this.ideaGenerator.refreshTrendData();
    } catch {
      // Trend refresh failures are non-critical; the idea generator
      // falls back to content-history-only generation.
    }
  }
}
