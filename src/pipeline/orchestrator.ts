import {
  ContentBrief,
  ContentPiece,
  ContentPieceStatus,
  BriefStatus,
  PipelineStage,
  StageResult,
  BatchResult,
  Notification,
} from '../types';
import { ContentPieceRepository } from '../models/content-piece.repository';
import { BriefRepository } from '../models/brief.repository';
import { PipelineEventRepository } from '../models/pipeline-event.repository';
import { InfographicRepository } from '../models/infographic.repository';

// ─── Dependency interfaces (to be implemented later) ────────────────────────

/** Simple queue interface for dispatching pipeline stage jobs. */
export interface PipelineQueue {
  enqueue(stage: PipelineStage, payload: { pieceId: string; briefId: string; revisionNotes?: string }): Promise<void>;
}

/** Simple notification service interface for alerting reviewers. */
export interface NotificationService {
  notifyReviewer(reviewerId: string, notification: Omit<Notification, 'id' | 'createdAt'>): Promise<void>;
  notifyAllReviewers(notification: Omit<Notification, 'id' | 'createdAt'>): Promise<void>;
}

// ─── Orchestrator Dependencies ──────────────────────────────────────────────

export interface OrchestratorDeps {
  contentPieceRepo: ContentPieceRepository;
  briefRepo: BriefRepository;
  pipelineEventRepo: PipelineEventRepository;
  infographicRepo: InfographicRepository;
  queue: PipelineQueue;
  notificationService: NotificationService;
}

// ─── Pre-review statuses (cancellation is allowed in these) ─────────────────

const PRE_REVIEW_STATUSES: ReadonlySet<ContentPieceStatus> = new Set([
  ContentPieceStatus.Queued,
  ContentPieceStatus.Generating,
  ContentPieceStatus.ContentReady,
  ContentPieceStatus.ProcessingParallel,
  ContentPieceStatus.ReadyForReview,
]);

// ─── Brief validation ───────────────────────────────────────────────────────

function validateBriefInput(brief: ContentBrief): string | null {
  if (!brief.topic || brief.topic.trim().length === 0) {
    return 'topic is required and must be non-empty';
  }
  if (!brief.targetAudience || brief.targetAudience.trim().length === 0) {
    return 'targetAudience is required and must be non-empty';
  }
  if (!brief.targetKeywords || brief.targetKeywords.length === 0) {
    return 'targetKeywords must contain at least 1 keyword';
  }
  if (!brief.tone || brief.tone.trim().length === 0) {
    return 'tone is required and must be non-empty';
  }
  return null;
}

// ─── Pipeline Orchestrator ──────────────────────────────────────────────────

export class PipelineOrchestrator {
  private deps: OrchestratorDeps;

  constructor(deps: OrchestratorDeps) {
    this.deps = deps;
  }

  /**
   * Submit a single brief: validate, create a ContentPiece in `queued` status,
   * and enqueue it for content generation.
   */
  async submitBrief(brief: ContentBrief): Promise<ContentPiece> {
    const validationError = validateBriefInput(brief);
    if (validationError) {
      throw new Error(`Invalid brief: ${validationError}`);
    }

    // Update brief status to processing
    await this.deps.briefRepo.update(brief.id, { status: BriefStatus.Processing });

    // Create a content piece in queued status
    const piece = await this.deps.contentPieceRepo.create({
      briefId: brief.id,
      status: ContentPieceStatus.Queued,
      title: '',
      introduction: '',
      sections: [],
      conclusion: '',
      rawText: '',
      contentHash: '',
      reviewerId: brief.reviewerId,
    });

    // Log pipeline event
    await this.deps.pipelineEventRepo.create({
      contentPieceId: piece.id,
      stage: PipelineStage.Generation,
      eventType: 'started',
      details: { briefId: brief.id },
    });

    // Enqueue for generation
    await this.deps.queue.enqueue(PipelineStage.Generation, {
      pieceId: piece.id,
      briefId: brief.id,
    });

    return piece;
  }

  /**
   * Submit a batch of briefs. Validates ALL briefs first — if any are invalid,
   * returns errors for the invalid ones without processing any.
   */
  async submitBatch(briefs: ContentBrief[]): Promise<BatchResult> {
    const errors: { index: number; error: string }[] = [];

    // Validate all briefs first
    for (let i = 0; i < briefs.length; i++) {
      const validationError = validateBriefInput(briefs[i]);
      if (validationError) {
        errors.push({ index: i, error: validationError });
      }
    }

    // If any validation errors, return them all without processing
    if (errors.length > 0) {
      return {
        successful: [],
        errors,
        totalSubmitted: briefs.length,
      };
    }

    // All valid — process each brief
    const successful: ContentPiece[] = [];
    for (let i = 0; i < briefs.length; i++) {
      try {
        const piece = await this.submitBrief(briefs[i]);
        successful.push(piece);
      } catch (err) {
        errors.push({
          index: i,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    return {
      successful,
      errors,
      totalSubmitted: briefs.length,
    };
  }

  /**
   * Handle completion of a pipeline stage. Updates piece status and triggers
   * the next stage(s). After content generation, dispatches infographic and
   * SEO stages in parallel.
   */
  async handleStageComplete(
    pieceId: string,
    stage: PipelineStage,
    result: StageResult,
  ): Promise<void> {
    const piece = await this.deps.contentPieceRepo.findById(pieceId);
    if (!piece) {
      throw new Error(`ContentPiece ${pieceId} not found`);
    }

    // Log completion event
    await this.deps.pipelineEventRepo.create({
      contentPieceId: pieceId,
      stage,
      eventType: 'completed',
      details: { durationMs: result.durationMs },
    });

    switch (stage) {
      case PipelineStage.Generation: {
        // Transition queued/generating → content_ready
        await this.deps.contentPieceRepo.transitionStatus(pieceId, ContentPieceStatus.ContentReady);
        // Transition content_ready → processing_parallel
        await this.deps.contentPieceRepo.transitionStatus(pieceId, ContentPieceStatus.ProcessingParallel);

        // Dispatch infographic and SEO in parallel
        await Promise.all([
          this.deps.queue.enqueue(PipelineStage.Infographic, {
            pieceId,
            briefId: piece.briefId,
          }),
          this.deps.queue.enqueue(PipelineStage.SEO, {
            pieceId,
            briefId: piece.briefId,
          }),
        ]);
        break;
      }

      case PipelineStage.Infographic:
      case PipelineStage.SEO: {
        // Check if both parallel stages are done by looking at events
        const events = await this.deps.pipelineEventRepo.findByContentPieceId(pieceId);
        const completedStages = new Set(
          events
            .filter((e) => e.eventType === 'completed')
            .map((e) => e.stage),
        );

        const bothDone =
          completedStages.has(PipelineStage.Infographic) &&
          completedStages.has(PipelineStage.SEO);

        if (bothDone) {
          // Transition processing_parallel → ready_for_review
          await this.deps.contentPieceRepo.transitionStatus(
            pieceId,
            ContentPieceStatus.ReadyForReview,
          );
        }
        break;
      }

      case PipelineStage.Publishing: {
        // Transition publishing → published
        await this.deps.contentPieceRepo.transitionStatus(pieceId, ContentPieceStatus.Published);

        // Notify reviewer of successful publication
        if (piece.reviewerId) {
          await this.deps.notificationService.notifyReviewer(piece.reviewerId, {
            type: 'publish_success',
            title: 'Content Published',
            message: `Content piece "${piece.title}" has been published successfully.`,
            pieceId,
          });
        }
        break;
      }
    }
  }

  /**
   * Handle failure of a pipeline stage. Logs a PipelineEvent, updates piece
   * status to `failed`, and notifies the reviewer.
   */
  async handleStageFailure(
    pieceId: string,
    stage: PipelineStage,
    error: Error,
  ): Promise<void> {
    const piece = await this.deps.contentPieceRepo.findById(pieceId);
    if (!piece) {
      throw new Error(`ContentPiece ${pieceId} not found`);
    }

    // Log failure event
    await this.deps.pipelineEventRepo.create({
      contentPieceId: pieceId,
      stage,
      eventType: 'failed',
      details: { error: error.message },
    });

    // Transition to failed — the state machine allows this from generating,
    // processing_parallel, and publishing. For other states we catch the error.
    try {
      await this.deps.contentPieceRepo.transitionStatus(pieceId, ContentPieceStatus.Failed);
    } catch {
      // If the transition isn't valid from the current state, just log it.
      // The piece stays in its current state.
    }

    // Notify reviewer
    if (piece.reviewerId) {
      await this.deps.notificationService.notifyReviewer(piece.reviewerId, {
        type: 'failure',
        title: `Pipeline Failure: ${stage}`,
        message: `Stage "${stage}" failed for content piece "${piece.title || pieceId}": ${error.message}`,
        pieceId,
      });
    }
  }

  /**
   * Request a revision: attach revision notes and transition the piece back
   * to `generating` for re-processing with the notes.
   */
  async requestRevision(pieceId: string, notes: string): Promise<void> {
    const piece = await this.deps.contentPieceRepo.findById(pieceId);
    if (!piece) {
      throw new Error(`ContentPiece ${pieceId} not found`);
    }

    if (piece.status !== ContentPieceStatus.InReview) {
      throw new Error(
        `Cannot request revision: piece is in "${piece.status}" status, expected "in_review"`,
      );
    }

    // Transition in_review → revision_requested
    await this.deps.contentPieceRepo.transitionStatus(pieceId, ContentPieceStatus.RevisionRequested);

    // Transition revision_requested → generating
    await this.deps.contentPieceRepo.transitionStatus(pieceId, ContentPieceStatus.Generating);

    // Log the revision event
    await this.deps.pipelineEventRepo.create({
      contentPieceId: pieceId,
      stage: PipelineStage.Review,
      eventType: 'started',
      details: { action: 'revision_requested', notes },
    });

    // Enqueue for re-generation with revision notes
    await this.deps.queue.enqueue(PipelineStage.Generation, {
      pieceId,
      briefId: piece.briefId,
      revisionNotes: notes,
    });
  }

  /**
   * Approve a piece: mark selected infographics, transition to `publishing`,
   * and enqueue for publish.
   */
  async approvePiece(pieceId: string, selectedInfographicIds: string[]): Promise<void> {
    const piece = await this.deps.contentPieceRepo.findById(pieceId);
    if (!piece) {
      throw new Error(`ContentPiece ${pieceId} not found`);
    }

    if (piece.status !== ContentPieceStatus.InReview) {
      throw new Error(
        `Cannot approve: piece is in "${piece.status}" status, expected "in_review"`,
      );
    }

    // Mark selected infographics
    await this.deps.infographicRepo.selectOptions(pieceId, selectedInfographicIds);

    // Transition in_review → approved
    await this.deps.contentPieceRepo.transitionStatus(pieceId, ContentPieceStatus.Approved);

    // Transition approved → publishing
    await this.deps.contentPieceRepo.transitionStatus(pieceId, ContentPieceStatus.Publishing);

    // Log approval event
    await this.deps.pipelineEventRepo.create({
      contentPieceId: pieceId,
      stage: PipelineStage.Publishing,
      eventType: 'started',
      details: { selectedInfographicIds },
    });

    // Enqueue for publishing
    await this.deps.queue.enqueue(PipelineStage.Publishing, {
      pieceId,
      briefId: piece.briefId,
    });
  }

  /**
   * Cancel a brief. Only allowed if the associated content piece has not yet
   * entered the review stage (pre-review statuses).
   */
  async cancelBrief(briefId: string): Promise<void> {
    // Find content pieces for this brief
    const pieces = await this.deps.contentPieceRepo.findByBriefId(briefId);

    for (const piece of pieces) {
      if (!PRE_REVIEW_STATUSES.has(piece.status)) {
        throw new Error(
          `Cannot cancel brief: content piece ${piece.id} is in "${piece.status}" status, which is past the pre-review stage`,
        );
      }
    }

    // Cancel the brief itself
    await this.deps.briefRepo.update(briefId, { status: BriefStatus.Cancelled });

    // Delete associated content pieces since "cancelled" is not a ContentPiece
    // status in the state machine — cancellation removes them from the pipeline.
    for (const piece of pieces) {
      await this.deps.contentPieceRepo.delete(piece.id);
    }
  }
}
