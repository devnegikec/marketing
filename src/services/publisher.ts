import {
  ContentPiece,
  InfographicOption,
  SEOElements,
  PublishResult,
  VerificationResult,
  RetryConfig,
} from '../types';
import { NotificationService } from '../pipeline/orchestrator';
import { PublishRecordRepository } from '../models/publish-record.repository';

// ─── Finalized content piece for publishing ─────────────────────────────────

export interface FinalizedContentPiece {
  piece: ContentPiece;
  selectedInfographics: InfographicOption[];
  seoElements: SEOElements;
}

// ─── Injectable interfaces ──────────────────────────────────────────────────

/** Abstraction over the target CMS upload operations. */
export interface CMSClient {
  uploadContent(piece: ContentPiece, infographics: InfographicOption[], seo: SEOElements): Promise<{ url: string }>;
  applySEO(url: string, seo: SEOElements): Promise<void>;
}

/** Abstraction over HTTP verification calls. */
export interface HttpClient {
  get(url: string): Promise<{ status: number }>;
}

// ─── Publisher dependencies ─────────────────────────────────────────────────

export interface PublisherDeps {
  cmsClient: CMSClient;
  httpClient: HttpClient;
  notificationService: NotificationService;
  publishRecordRepo: PublishRecordRepository;
}

// ─── Default retry configuration ────────────────────────────────────────────

export const DEFAULT_RETRY_CONFIG: RetryConfig = {
  maxAttempts: 3,
  baseDelayMs: 1000,
  maxDelayMs: 30000,
  backoffMultiplier: 2,
};

// ─── Pure helper functions (exported for property testing) ──────────────────

/**
 * Compute the delay for a given retry attempt using exponential backoff.
 * Formula: baseDelayMs * backoffMultiplier^(attempt - 1), capped at maxDelayMs.
 * @param attempt 1-based attempt number
 * @param config retry configuration
 */
export function computeRetryDelay(attempt: number, config: RetryConfig): number {
  const raw = config.baseDelayMs * Math.pow(config.backoffMultiplier, attempt - 1);
  return Math.min(raw, config.maxDelayMs);
}

/**
 * Validate that a sequence of retry attempts follows the retry policy:
 * - At most maxAttempts total
 * - Each delay follows exponential backoff (each delay >= previous)
 */
export function validateRetrySequence(
  attempts: { attempt: number; delayMs: number }[],
  config: RetryConfig,
): boolean {
  if (attempts.length > config.maxAttempts) {
    return false;
  }

  for (let i = 0; i < attempts.length; i++) {
    const expected = computeRetryDelay(attempts[i].attempt, config);
    if (attempts[i].delayMs !== expected) {
      return false;
    }
    if (i > 0 && attempts[i].delayMs < attempts[i - 1].delayMs) {
      return false;
    }
  }

  return true;
}

// ─── Sleep utility ──────────────────────────────────────────────────────────

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ─── Publisher implementation ───────────────────────────────────────────────

export class PublisherService {
  private readonly deps: PublisherDeps;
  private readonly retryConfig: RetryConfig;

  constructor(deps: PublisherDeps, retryConfig: RetryConfig = DEFAULT_RETRY_CONFIG) {
    this.deps = deps;
    this.retryConfig = retryConfig;
  }

  /**
   * Publish a finalized content piece to the CMS.
   * Uploads content text, selected infographics, and SEO metadata,
   * then applies all SEO elements (meta tags, structured data, Open Graph, canonical URL).
   */
  async publish(finalized: FinalizedContentPiece): Promise<PublishResult> {
    const { piece, selectedInfographics, seoElements } = finalized;

    try {
      // Upload content, infographics, and SEO metadata to CMS
      const { url } = await this.deps.cmsClient.uploadContent(piece, selectedInfographics, seoElements);

      // Apply all SEO elements to the published page
      await this.deps.cmsClient.applySEO(url, seoElements);

      // Verify the published page returns HTTP 200
      const verification = await this.verifyPublication(url);

      if (verification.verified) {
        return {
          success: true,
          publishedUrl: url,
          httpStatus: verification.httpStatus,
          attempt: 1,
        };
      }

      return {
        success: false,
        publishedUrl: url,
        httpStatus: verification.httpStatus,
        error: `Verification failed: HTTP ${verification.httpStatus}`,
        attempt: 1,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        success: false,
        error: message,
        attempt: 1,
      };
    }
  }

  /**
   * Verify that a published URL returns HTTP 200.
   */
  async verifyPublication(url: string): Promise<VerificationResult> {
    try {
      const response = await this.deps.httpClient.get(url);
      return {
        verified: response.status === 200,
        httpStatus: response.status,
        url,
        checkedAt: new Date(),
      };
    } catch {
      return {
        verified: false,
        httpStatus: 0,
        url,
        checkedAt: new Date(),
      };
    }
  }

  /**
   * Retry publishing up to maxAttempts times with exponential backoff.
   * Logs each attempt as a PublishRecord and notifies the reviewer
   * on success or after all retries are exhausted.
   */
  async retry(
    finalized: FinalizedContentPiece,
    config: RetryConfig = this.retryConfig,
  ): Promise<PublishResult> {
    let lastResult: PublishResult | null = null;

    for (let attempt = 1; attempt <= config.maxAttempts; attempt++) {
      // Wait with exponential backoff before retrying (skip delay on first attempt)
      if (attempt > 1) {
        const delayMs = computeRetryDelay(attempt, config);
        await sleep(delayMs);
      }

      // Attempt to publish
      const result = await this.publish(finalized);
      lastResult = { ...result, attempt };

      // Log this attempt as a PublishRecord
      await this.deps.publishRecordRepo.create({
        contentPieceId: finalized.piece.id,
        publishedUrl: lastResult.publishedUrl ?? null,
        httpStatus: lastResult.httpStatus ?? null,
        attemptNumber: attempt,
        success: lastResult.success,
        error: lastResult.error ?? null,
      });

      if (lastResult.success) {
        // Notify reviewer of successful publication
        if (finalized.piece.reviewerId) {
          await this.deps.notificationService.notifyReviewer(finalized.piece.reviewerId, {
            type: 'publish_success',
            title: 'Content Published',
            message: `Content piece "${finalized.piece.title}" has been published successfully at ${lastResult.publishedUrl}`,
            pieceId: finalized.piece.id,
          });
        }
        return lastResult;
      }
    }

    // All retries exhausted — notify reviewer of failure
    const finalResult = lastResult!;
    if (finalized.piece.reviewerId) {
      await this.deps.notificationService.notifyReviewer(finalized.piece.reviewerId, {
        type: 'failure',
        title: 'Publishing Failed',
        message: `Content piece "${finalized.piece.title}" failed to publish after ${config.maxAttempts} attempts. Last error: ${finalResult.error}`,
        pieceId: finalized.piece.id,
      });
    }

    return finalResult;
  }
}
