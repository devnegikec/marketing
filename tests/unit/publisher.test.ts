import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  PublisherService,
  CMSClient,
  HttpClient,
  PublisherDeps,
  FinalizedContentPiece,
  computeRetryDelay,
  validateRetrySequence,
  DEFAULT_RETRY_CONFIG,
} from '../../src/services/publisher';
import { NotificationService } from '../../src/pipeline/orchestrator';
import { PublishRecordRepository } from '../../src/models/publish-record.repository';
import { ContentPieceStatus, RetryConfig } from '../../src/types';

// ─── Helpers ────────────────────────────────────────────────────────────────

function makeFinalizedPiece(overrides?: Partial<FinalizedContentPiece>): FinalizedContentPiece {
  return {
    piece: {
      id: 'piece-1',
      briefId: 'brief-1',
      status: ContentPieceStatus.Approved,
      title: 'Test Article',
      introduction: 'Intro',
      sections: [{ heading: 'H1', body: 'Body' }],
      conclusion: 'Conclusion',
      rawText: 'raw',
      contentHash: 'hash',
      reviewerId: 'reviewer-1',
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    selectedInfographics: [],
    seoElements: {
      id: 'seo-1',
      contentPieceId: 'piece-1',
      metaTitle: 'Meta',
      metaDescription: 'Desc',
      primaryKeyword: 'kw',
      secondaryKeywords: ['a', 'b', 'c', 'd', 'e'],
      openGraphTags: { ogTitle: '', ogDescription: '', ogImage: '', ogUrl: '', ogType: '' },
      canonicalUrl: 'https://example.com/test',
      structuredData: {},
      readabilityScore: 80,
      issues: [],
      reviewerEdited: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    ...overrides,
  };
}

function createMockDeps(): PublisherDeps {
  return {
    cmsClient: {
      uploadContent: vi.fn().mockResolvedValue({ url: 'https://example.com/published' }),
      applySEO: vi.fn().mockResolvedValue(undefined),
    },
    httpClient: {
      get: vi.fn().mockResolvedValue({ status: 200 }),
    },
    notificationService: {
      notifyReviewer: vi.fn().mockResolvedValue(undefined),
      notifyAllReviewers: vi.fn().mockResolvedValue(undefined),
    },
    publishRecordRepo: {
      create: vi.fn().mockResolvedValue({}),
    } as unknown as PublishRecordRepository,
  };
}

// ─── computeRetryDelay tests ────────────────────────────────────────────────

describe('computeRetryDelay', () => {
  const config: RetryConfig = { maxAttempts: 3, baseDelayMs: 1000, maxDelayMs: 30000, backoffMultiplier: 2 };

  it('returns baseDelayMs for attempt 1', () => {
    expect(computeRetryDelay(1, config)).toBe(1000);
  });

  it('doubles delay for attempt 2', () => {
    expect(computeRetryDelay(2, config)).toBe(2000);
  });

  it('quadruples delay for attempt 3', () => {
    expect(computeRetryDelay(3, config)).toBe(4000);
  });

  it('caps delay at maxDelayMs', () => {
    const smallMax: RetryConfig = { ...config, maxDelayMs: 1500 };
    expect(computeRetryDelay(2, smallMax)).toBe(1500);
  });
});

// ─── validateRetrySequence tests ────────────────────────────────────────────

describe('validateRetrySequence', () => {
  const config: RetryConfig = { maxAttempts: 3, baseDelayMs: 1000, maxDelayMs: 30000, backoffMultiplier: 2 };

  it('validates a correct sequence', () => {
    const attempts = [
      { attempt: 1, delayMs: 1000 },
      { attempt: 2, delayMs: 2000 },
      { attempt: 3, delayMs: 4000 },
    ];
    expect(validateRetrySequence(attempts, config)).toBe(true);
  });

  it('rejects sequence exceeding maxAttempts', () => {
    const attempts = [
      { attempt: 1, delayMs: 1000 },
      { attempt: 2, delayMs: 2000 },
      { attempt: 3, delayMs: 4000 },
      { attempt: 4, delayMs: 8000 },
    ];
    expect(validateRetrySequence(attempts, config)).toBe(false);
  });

  it('rejects sequence with wrong delay', () => {
    const attempts = [
      { attempt: 1, delayMs: 1000 },
      { attempt: 2, delayMs: 999 },
    ];
    expect(validateRetrySequence(attempts, config)).toBe(false);
  });

  it('validates empty sequence', () => {
    expect(validateRetrySequence([], config)).toBe(true);
  });
});

// ─── PublisherService.publish tests ─────────────────────────────────────────

describe('PublisherService.publish', () => {
  let deps: PublisherDeps;
  let publisher: PublisherService;
  const finalized = makeFinalizedPiece();

  beforeEach(() => {
    deps = createMockDeps();
    publisher = new PublisherService(deps);
  });

  it('returns success when CMS upload and verification succeed', async () => {
    const result = await publisher.publish(finalized);
    expect(result.success).toBe(true);
    expect(result.publishedUrl).toBe('https://example.com/published');
    expect(result.httpStatus).toBe(200);
    expect(result.attempt).toBe(1);
  });

  it('calls applySEO after upload', async () => {
    await publisher.publish(finalized);
    expect(deps.cmsClient.applySEO).toHaveBeenCalledWith(
      'https://example.com/published',
      finalized.seoElements,
    );
  });

  it('returns failure when verification returns non-200', async () => {
    (deps.httpClient.get as ReturnType<typeof vi.fn>).mockResolvedValue({ status: 503 });
    const result = await publisher.publish(finalized);
    expect(result.success).toBe(false);
    expect(result.httpStatus).toBe(503);
  });

  it('returns failure when CMS upload throws', async () => {
    (deps.cmsClient.uploadContent as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('CMS down'));
    const result = await publisher.publish(finalized);
    expect(result.success).toBe(false);
    expect(result.error).toBe('CMS down');
  });
});

// ─── PublisherService.verifyPublication tests ───────────────────────────────

describe('PublisherService.verifyPublication', () => {
  it('returns verified true for HTTP 200', async () => {
    const deps = createMockDeps();
    const publisher = new PublisherService(deps);
    const result = await publisher.verifyPublication('https://example.com/page');
    expect(result.verified).toBe(true);
    expect(result.httpStatus).toBe(200);
  });

  it('returns verified false for non-200', async () => {
    const deps = createMockDeps();
    (deps.httpClient.get as ReturnType<typeof vi.fn>).mockResolvedValue({ status: 404 });
    const publisher = new PublisherService(deps);
    const result = await publisher.verifyPublication('https://example.com/page');
    expect(result.verified).toBe(false);
    expect(result.httpStatus).toBe(404);
  });

  it('returns verified false when HTTP call throws', async () => {
    const deps = createMockDeps();
    (deps.httpClient.get as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('timeout'));
    const publisher = new PublisherService(deps);
    const result = await publisher.verifyPublication('https://example.com/page');
    expect(result.verified).toBe(false);
    expect(result.httpStatus).toBe(0);
  });
});

// ─── PublisherService.retry tests ───────────────────────────────────────────

describe('PublisherService.retry', () => {
  const fastConfig: RetryConfig = { maxAttempts: 3, baseDelayMs: 1, maxDelayMs: 100, backoffMultiplier: 2 };

  it('succeeds on first attempt and logs one record', async () => {
    const deps = createMockDeps();
    const publisher = new PublisherService(deps, fastConfig);
    const finalized = makeFinalizedPiece();

    const result = await publisher.retry(finalized, fastConfig);
    expect(result.success).toBe(true);
    expect(result.attempt).toBe(1);
    expect(deps.publishRecordRepo.create).toHaveBeenCalledTimes(1);
    expect(deps.notificationService.notifyReviewer).toHaveBeenCalledWith(
      'reviewer-1',
      expect.objectContaining({ type: 'publish_success' }),
    );
  });

  it('retries on failure and succeeds on second attempt', async () => {
    const deps = createMockDeps();
    let callCount = 0;
    (deps.cmsClient.uploadContent as ReturnType<typeof vi.fn>).mockImplementation(async () => {
      callCount++;
      if (callCount === 1) throw new Error('transient');
      return { url: 'https://example.com/published' };
    });
    const publisher = new PublisherService(deps, fastConfig);
    const finalized = makeFinalizedPiece();

    const result = await publisher.retry(finalized, fastConfig);
    expect(result.success).toBe(true);
    expect(result.attempt).toBe(2);
    expect(deps.publishRecordRepo.create).toHaveBeenCalledTimes(2);
  });

  it('exhausts all retries and notifies failure', async () => {
    const deps = createMockDeps();
    (deps.cmsClient.uploadContent as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('permanent'));
    const publisher = new PublisherService(deps, fastConfig);
    const finalized = makeFinalizedPiece();

    const result = await publisher.retry(finalized, fastConfig);
    expect(result.success).toBe(false);
    expect(result.attempt).toBe(3);
    expect(deps.publishRecordRepo.create).toHaveBeenCalledTimes(3);
    expect(deps.notificationService.notifyReviewer).toHaveBeenCalledWith(
      'reviewer-1',
      expect.objectContaining({ type: 'failure' }),
    );
  });

  it('does not notify when piece has no reviewerId', async () => {
    const deps = createMockDeps();
    const publisher = new PublisherService(deps, fastConfig);
    const finalized = makeFinalizedPiece({
      piece: {
        ...makeFinalizedPiece().piece,
        reviewerId: undefined,
      },
    });

    const result = await publisher.retry(finalized, fastConfig);
    expect(result.success).toBe(true);
    expect(deps.notificationService.notifyReviewer).not.toHaveBeenCalled();
  });
});
