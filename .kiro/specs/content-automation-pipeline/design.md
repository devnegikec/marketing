# Design Document: Content Automation Pipeline

## Overview

The Content Automation Pipeline is an event-driven system that automates the end-to-end lifecycle of marketing content — from brief submission through AI generation, infographic creation, SEO optimization, human review, and website publishing. The system replaces a manual 8-person operation with a 2-reviewer workflow capable of producing 50+ documents per day.

The architecture follows a pipeline pattern where each Content_Piece flows through discrete processing stages. Stages are decoupled via a message queue, enabling parallel processing and independent scaling. A central orchestrator tracks each piece's state and coordinates handoffs between stages.

### Key Design Decisions

1. **Event-driven pipeline over synchronous workflow**: Each stage (generation, infographics, SEO) publishes completion events. This allows parallel execution of infographic generation and SEO optimization after content generation completes, and isolates failures to individual pieces.

2. **Queue-based decoupling**: A message broker (e.g., RabbitMQ, SQS, or Redis Streams) sits between stages. This absorbs throughput spikes, enables retry logic, and allows stages to scale independently.

3. **TypeScript + Node.js**: Chosen for full-stack consistency (API server + Review Dashboard frontend). Strong async/await support suits the I/O-heavy pipeline operations.

4. **PostgreSQL for persistence**: Relational model fits the structured data (briefs, content pieces, SEO metadata, review states) with strong consistency guarantees needed for the review workflow.

5. **React frontend for Review Dashboard**: Component-based UI suits the dashboard's multiple views (queue, review detail, brief management, idea suggestions).

## Architecture

### High-Level Architecture Diagram

```mermaid
graph TB
    subgraph "Frontend"
        RD[Review Dashboard - React]
    end

    subgraph "API Layer"
        API[REST API - Express/Node.js]
    end

    subgraph "Pipeline Orchestrator"
        ORCH[Pipeline Orchestrator]
        Q[Message Queue]
    end

    subgraph "Processing Stages"
        CG[Content Generator]
        IG[Infographic Generator]
        SEO[SEO Optimizer]
        PUB[Publisher]
    end

    subgraph "AI Services"
        LLM[LLM API - OpenAI/Anthropic]
        IMG[Image Generation API]
    end

    subgraph "Data Layer"
        DB[(PostgreSQL)]
        FS[File Storage - S3/Local]
    end

    subgraph "External"
        WEB[Target Website CMS]
        TRENDS[Trend Data Sources]
    end

    RD --> API
    API --> ORCH
    API --> DB
    ORCH --> Q
    Q --> CG
    Q --> IG
    Q --> SEO
    Q --> PUB
    CG --> LLM
    IG --> IMG
    SEO --> LLM
    CG --> DB
    IG --> FS
    IG --> DB
    SEO --> DB
    PUB --> WEB
    PUB --> DB
    CG --> TRENDS
```

### Pipeline Flow

```mermaid
stateDiagram-v2
    [*] --> Queued: Brief Submitted
    Queued --> Generating: Orchestrator picks up
    Generating --> ContentReady: Content generated
    ContentReady --> InfographicsAndSEO: Parallel processing
    InfographicsAndSEO --> ReadyForReview: Both complete
    ReadyForReview --> InReview: Reviewer opens piece
    InReview --> Approved: Reviewer approves
    InReview --> RevisionRequested: Reviewer requests changes
    InReview --> Rejected: Reviewer rejects
    RevisionRequested --> Generating: Re-enter pipeline with notes
    Approved --> Publishing: Queued for publish
    Publishing --> Published: Successfully published
    Publishing --> PublishFailed: Publish error (retries exhausted)
    PublishFailed --> Publishing: Manual retry
    Published --> [*]
    Rejected --> [*]
```

### Parallel Processing Strategy

After content generation completes, infographic generation and SEO optimization run in parallel. This reduces the automated processing time from sequential (~12 min) to parallel (~7 min), well within the 10-minute requirement (Req 6.4).

```
Content Generation (≤5 min)
    ├── Infographic Generation (≤3 min)  ── parallel
    └── SEO Optimization (≤2 min)        ── parallel
Total: ≤8 min automated processing
```

## Components and Interfaces

### 1. API Server

Exposes REST endpoints for the Review Dashboard and external integrations.

```typescript
// Brief Management
POST   /api/briefs                    // Submit single brief
POST   /api/briefs/batch              // Upload CSV/JSON batch
GET    /api/briefs                    // List briefs with status
DELETE /api/briefs/:id                // Cancel a brief (pre-review only)

// Content Review
GET    /api/content-pieces            // List pieces with filters/status
GET    /api/content-pieces/:id        // Get full piece with all elements
POST   /api/content-pieces/:id/approve   // Approve with selected infographics
POST   /api/content-pieces/:id/reject    // Reject piece
POST   /api/content-pieces/:id/revise    // Request revision with notes
PATCH  /api/content-pieces/:id/seo       // Edit SEO elements

// Infographics
POST   /api/content-pieces/:id/infographics/upload  // Manual upload
GET    /api/content-pieces/:id/infographics          // List options

// Pipeline Status
GET    /api/pipeline/status           // Dashboard overview (counts by status)
GET    /api/pipeline/metrics          // Throughput, avg review time

// Idea Generation
POST   /api/ideas/generate            // Request idea suggestions
GET    /api/ideas                     // List current suggestions
POST   /api/ideas/:id/create-brief    // Convert idea to Content_Brief
```

### 2. Pipeline Orchestrator

Manages the state machine for each Content_Piece and coordinates stage execution.

```typescript
interface PipelineOrchestrator {
  submitBrief(brief: ContentBrief): Promise<ContentPiece>;
  submitBatch(briefs: ContentBrief[]): Promise<BatchResult>;
  handleStageComplete(
    pieceId: string,
    stage: PipelineStage,
    result: StageResult,
  ): Promise<void>;
  handleStageFailure(
    pieceId: string,
    stage: PipelineStage,
    error: Error,
  ): Promise<void>;
  requestRevision(pieceId: string, notes: string): Promise<void>;
  approvePiece(
    pieceId: string,
    selectedInfographicIds: string[],
  ): Promise<void>;
  cancelBrief(briefId: string): Promise<void>;
  getPipelineStatus(): Promise<PipelineStatusSummary>;
}
```

### 3. Content Generator

Generates marketing document text from a Content_Brief using an LLM.

```typescript
interface ContentGenerator {
  generate(
    brief: ContentBrief,
    revisionNotes?: string,
  ): Promise<GeneratedContent>;
  checkOriginality(
    content: string,
    existingPieces: ContentPiece[],
  ): Promise<OriginalityResult>;
}

interface GeneratedContent {
  title: string;
  introduction: string;
  sections: { heading: string; body: string }[];
  conclusion: string;
  rawText: string;
}
```

### 4. Infographic Generator

Produces multiple infographic options from content themes and data points.

```typescript
interface InfographicGenerator {
  generate(
    content: GeneratedContent,
    count?: number,
  ): Promise<InfographicOption[]>;
}

interface InfographicOption {
  id: string;
  imageUrl: string;
  format: "png" | "svg";
  description: string;
  dataPoints: string[];
}
```

### 5. SEO Optimizer

Generates and validates SEO elements for a Content_Piece.

```typescript
interface SEOOptimizer {
  optimize(content: GeneratedContent): Promise<SEOElements>;
  checkDuplicates(seoElements: SEOElements): Promise<DuplicateCheckResult>;
  calculateReadabilityScore(content: string): Promise<ReadabilityResult>;
}

interface SEOElements {
  metaTitle: string;
  metaDescription: string;
  primaryKeyword: string;
  secondaryKeywords: string[]; // at least 5
  openGraphTags: OpenGraphTags;
  canonicalUrl: string;
  structuredData: object; // JSON-LD
  readabilityScore: number;
  issues: SEOIssue[];
}
```

### 6. Publisher

Uploads finalized content to the target website CMS.

```typescript
interface Publisher {
  publish(piece: FinalizedContentPiece): Promise<PublishResult>;
  verifyPublication(url: string): Promise<VerificationResult>;
  retry(pieceId: string, attempt: number): Promise<PublishResult>;
}

interface PublishResult {
  success: boolean;
  publishedUrl?: string;
  httpStatus?: number;
  error?: string;
  attempt: number;
}
```

### 7. Idea Generator

Analyzes content history and trends to suggest new content ideas.

```typescript
interface IdeaGenerator {
  generateIdeas(userId: string): Promise<ContentIdea[]>;
  refreshTrendData(): Promise<TrendRefreshResult>;
}

interface ContentIdea {
  id: string;
  topic: string;
  targetAudience: string;
  recommendedKeywords: string[];
  relevanceScore: number; // 0-100
  trendSource?: string;
  category: string;
  createdAt: Date;
}
```

### 8. Notification Service

Handles alerts for failures, escalations, and publishing confirmations.

```typescript
interface NotificationService {
  notifyReviewer(reviewerId: string, notification: Notification): void;
  notifyAllReviewers(notification: Notification): void;
  escalateStaleReview(pieceId: string): void;
}
```

## Data Models

### Entity Relationship Diagram

```mermaid
erDiagram
    ContentBrief ||--o| ContentPiece : "generates"
    ContentPiece ||--|{ InfographicOption : "has"
    ContentPiece ||--o| SEOElements : "has"
    ContentPiece ||--|{ PipelineEvent : "logs"
    ContentPiece ||--|{ RevisionRecord : "tracks"
    ContentIdea ||--o| ContentBrief : "converts to"
    Reviewer ||--|{ ContentPiece : "reviews"

    ContentBrief {
        uuid id PK
        string topic
        string targetAudience
        string[] targetKeywords
        string tone
        string instructions
        string sourceType "manual | batch | idea"
        string status "pending | processing | completed | cancelled"
        uuid ideaId FK "nullable"
        uuid reviewerId FK
        timestamp createdAt
        timestamp updatedAt
    }

    ContentPiece {
        uuid id PK
        uuid briefId FK
        string status "queued | generating | content_ready | processing_parallel | ready_for_review | in_review | revision_requested | approved | publishing | published | failed | rejected"
        string title
        text introduction
        jsonb sections "array of heading+body"
        text conclusion
        text rawText
        string contentHash "for originality check"
        uuid reviewerId FK "nullable"
        timestamp generationStartedAt
        timestamp generationCompletedAt
        timestamp reviewStartedAt
        timestamp reviewCompletedAt
        timestamp publishedAt
        timestamp createdAt
        timestamp updatedAt
    }

    InfographicOption {
        uuid id PK
        uuid contentPieceId FK
        string imageUrl
        string format "png | svg"
        string description
        string[] dataPoints
        boolean selected "chosen by reviewer"
        boolean manualUpload
        timestamp createdAt
    }

    SEOElements {
        uuid id PK
        uuid contentPieceId FK
        string metaTitle
        string metaDescription
        string primaryKeyword
        string[] secondaryKeywords
        jsonb openGraphTags
        string canonicalUrl
        jsonb structuredData "JSON-LD"
        float readabilityScore
        jsonb issues "array of SEOIssue"
        boolean reviewerEdited
        timestamp createdAt
        timestamp updatedAt
    }

    PipelineEvent {
        uuid id PK
        uuid contentPieceId FK
        string stage "generation | infographic | seo | review | publishing"
        string eventType "started | completed | failed | retried"
        jsonb details
        timestamp createdAt
    }

    RevisionRecord {
        uuid id PK
        uuid contentPieceId FK
        uuid reviewerId FK
        text notes
        integer revisionNumber
        timestamp createdAt
    }

    ContentIdea {
        uuid id PK
        string topic
        string targetAudience
        string[] recommendedKeywords
        integer relevanceScore "0-100"
        string trendSource "nullable"
        string category
        boolean convertedToBrief
        timestamp createdAt
    }

    Reviewer {
        uuid id PK
        string name
        string email
        timestamp createdAt
    }

    PublishRecord {
        uuid id PK
        uuid contentPieceId FK
        string publishedUrl
        integer httpStatus
        integer attemptNumber
        boolean success
        string error "nullable"
        timestamp createdAt
    }

    TrendCache {
        uuid id PK
        string source
        jsonb trendData
        timestamp fetchedAt
        timestamp expiresAt
    }
```

### Key Data Constraints

- `ContentPiece.status` follows the state machine defined in the Architecture section. Transitions are enforced by the Pipeline Orchestrator.
- `SEOElements.secondaryKeywords` must contain at least 5 entries (Req 3.2).
- `SEOElements.metaTitle` and `SEOElements.canonicalUrl` must be unique across all published pieces (Req 3.6).
- `InfographicOption` must have at least 3 rows per ContentPiece when generated by the system (Req 2.1).
- `ContentIdea.relevanceScore` is constrained to 0–100 (Req 8.4).
- `PublishRecord.attemptNumber` maxes at 3 for automatic retries (Req 5.5).

### Content Brief Validation Schema

For batch uploads (CSV/JSON), each brief is validated against:

```typescript
interface ContentBriefInput {
  topic: string; // required, non-empty
  targetAudience: string; // required, non-empty
  targetKeywords: string[]; // required, at least 1
  tone: string; // required, one of predefined values
  instructions?: string; // optional
}
```

Validation errors are collected per-row and returned to the reviewer before any processing begins (Req 7.3).

## Correctness Properties

_A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees._

### Property 1: Keyword incorporation validation

_For any_ Content_Brief with a non-empty list of target keywords and any generated content text, the keyword validation function should return true if and only if every target keyword appears at least once in the content text.

**Validates: Requirements 1.2**

### Property 2: Content structure validation

_For any_ GeneratedContent object, the structure validation function should return valid if and only if the object has a non-empty title, a non-empty introduction, at least one body section (each with a non-empty heading and body), and a non-empty conclusion.

**Validates: Requirements 1.3**

### Property 3: Content originality detection

_For any_ two distinct content strings, the originality checker should report a similarity score, and for any content string compared against itself, the similarity score should be at its maximum (indicating duplication).

**Validates: Requirements 1.5**

### Property 4: Infographic output constraints

_For any_ successfully generated set of infographic options for a Content_Piece, the set should contain at least 3 options, and every option should have a format of either 'png' or 'svg'.

**Validates: Requirements 2.1, 2.2**

### Property 5: SEO output completeness and validity

_For any_ SEOElements object produced by the SEO_Optimizer, the metaTitle, metaDescription, canonicalUrl, and primaryKeyword should be non-empty strings, the secondaryKeywords array should contain at least 5 entries, the structuredData should be valid JSON-LD, and the readabilityScore should be a finite number.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4**

### Property 6: SEO duplicate detection

_For any_ new SEOElements and any set of existing published SEOElements, if the new metaTitle or canonicalUrl matches any existing entry, the duplicate checker should detect the collision and the system should produce an alternative that does not collide.

**Validates: Requirements 3.6**

### Property 7: Content piece state machine transitions

_For any_ ContentPiece in a given status, only the valid transitions defined by the state machine should be allowed. Specifically: a piece in 'in_review' status can transition to 'approved', 'rejected', or 'revision_requested'; a piece in 'approved' status transitions to 'publishing'; and no invalid transition should be permitted.

**Validates: Requirements 4.2, 4.6**

### Property 8: Pipeline metrics calculation

_For any_ set of ContentPieces with recorded review timestamps, the computed queue size should equal the count of pieces in reviewable statuses, and the computed average review time should equal the arithmetic mean of the differences between reviewCompletedAt and reviewStartedAt for all completed reviews.

**Validates: Requirements 4.7, 6.3**

### Property 9: Review escalation timing

_For any_ ContentPiece that has been in the review queue, the escalation check function should flag it for escalation if and only if the time since it entered the queue exceeds 4 hours.

**Validates: Requirements 4.8**

### Property 10: Publisher retry logic

_For any_ sequence of publish attempts for a ContentPiece, the retry mechanism should make at most 3 attempts total, and the delay between consecutive attempts should follow exponential backoff (each delay is greater than the previous).

**Validates: Requirements 5.5**

### Property 11: Pipeline failure isolation

_For any_ set of ContentPieces being processed concurrently, if one piece encounters a failure at any stage, all other pieces should remain in their current processing state and continue progressing through the pipeline unaffected.

**Validates: Requirements 6.5**

### Property 12: Batch brief parsing and validation

_For any_ valid CSV or JSON batch input, the parser should produce exactly as many ContentBrief objects as there are rows/entries in the input. For any batch containing invalid entries, the validator should return an error for each invalid entry and should not begin processing any entries in the batch.

**Validates: Requirements 7.2, 7.3**

### Property 13: Brief cancellation constraints

_For any_ ContentBrief, cancellation should succeed if and only if the associated ContentPiece has not yet entered the review stage (status is one of: 'pending', 'queued', 'generating', 'content_ready', 'processing_parallel', 'ready_for_review'). Cancellation should be rejected for pieces in 'in_review' or any later status.

**Validates: Requirements 7.5**

### Property 14: Idea generation output structure

_For any_ successful idea generation result, the output should contain at least 10 ContentIdea objects, and each idea should have a non-empty topic, a non-empty targetAudience, a non-empty recommendedKeywords array, and a relevanceScore that is an integer between 0 and 100 inclusive.

**Validates: Requirements 8.3, 8.4**

### Property 15: Idea to brief conversion mapping

_For any_ ContentIdea, converting it to a ContentBrief should produce a brief where the topic equals the idea's topic, the targetAudience equals the idea's targetAudience, and the targetKeywords contain all of the idea's recommendedKeywords.

**Validates: Requirements 8.5**

### Property 16: Idea list sorting

_For any_ list of ContentIdea objects, sorting by relevanceScore should produce a list in descending score order, sorting by trend recency should produce a list ordered by most recent createdAt first, and sorting by topic category should produce a list in alphabetical category order.

**Validates: Requirements 8.7**

## Error Handling

### Error Categories and Strategies

| Category                     | Examples                                    | Strategy                                                                                                                 |
| ---------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| **AI Service Failure**       | LLM timeout, rate limit, malformed response | Retry with exponential backoff (max 3 attempts). Log failure. Notify reviewer via dashboard. Mark piece as 'failed'.     |
| **Image Generation Failure** | API error, invalid output format            | Mark infographic stage as failed. Allow manual upload fallback (Req 2.4). Pipeline continues to SEO stage.               |
| **SEO Duplicate Collision**  | Meta title or canonical URL already exists  | Auto-generate alternative. Notify reviewer of the collision and the alternative chosen (Req 3.6).                        |
| **Publishing Failure**       | CMS unreachable, auth error, timeout        | Retry up to 3 times with exponential backoff. After exhaustion, mark as 'failed' and notify reviewer (Req 5.5).          |
| **Batch Validation Error**   | Missing required fields, invalid format     | Collect all errors across all rows. Return complete error report. Do not process any entries (Req 7.3).                  |
| **Trend Data Unavailable**   | External API down, rate limited             | Fall back to content-history-only idea generation. Notify reviewer that trend data is temporarily unavailable (Req 8.8). |
| **Stale Review Escalation**  | Piece in review queue > 4 hours             | Send escalation notification to all reviewers (Req 4.8).                                                                 |

### Error Propagation Rules

1. **Stage isolation**: A failure in one Content_Piece's processing does not affect other pieces (Req 6.5). The orchestrator catches stage-level errors and updates only the affected piece's status.
2. **Partial stage failure**: If infographic generation fails but content generation and SEO succeed, the piece still moves to review with a flag indicating missing infographics and the manual upload option.
3. **Transient vs. permanent failures**: Transient failures (timeouts, rate limits) trigger retries. Permanent failures (invalid API key, schema mismatch) are logged and surfaced immediately without retry.
4. **All failures logged**: Every failure is recorded as a PipelineEvent with stage, error type, and details for debugging and monitoring.

### Retry Configuration

```typescript
interface RetryConfig {
  maxAttempts: number; // 3 for all retryable operations
  baseDelayMs: number; // 1000ms
  maxDelayMs: number; // 30000ms
  backoffMultiplier: number; // 2 (exponential)
}
```

## Testing Strategy

### Dual Testing Approach

The testing strategy combines property-based tests for universal correctness guarantees with example-based tests for specific scenarios, edge cases, and integration points.

### Property-Based Testing

**Library**: [fast-check](https://github.com/dubzzz/fast-check) (TypeScript)

**Configuration**: Minimum 100 iterations per property test.

**Tag format**: Each property test is tagged with a comment: `Feature: content-automation-pipeline, Property {number}: {property_text}`

Each of the 16 correctness properties defined above will be implemented as a single property-based test:

| Property                   | What It Tests                    | Generator Strategy                                            |
| -------------------------- | -------------------------------- | ------------------------------------------------------------- |
| 1: Keyword validation      | Keyword presence check           | Random keyword arrays + random text containing/missing them   |
| 2: Content structure       | Structure completeness           | Random GeneratedContent with valid/invalid fields             |
| 3: Originality detection   | Similarity scoring               | Random string pairs + identical strings                       |
| 4: Infographic constraints | Count and format                 | Random InfographicOption arrays                               |
| 5: SEO completeness        | Field presence and constraints   | Random SEOElements objects                                    |
| 6: SEO duplicate detection | Collision detection              | Random SEO sets with deliberate collisions                    |
| 7: State machine           | Valid/invalid transitions        | Random (status, action) pairs                                 |
| 8: Pipeline metrics        | Aggregation correctness          | Random ContentPiece sets with timestamps                      |
| 9: Escalation timing       | Time threshold check             | Random pieces with various queue entry times                  |
| 10: Retry logic            | Attempt count and backoff        | Random failure sequences                                      |
| 11: Failure isolation      | Independence of pieces           | Random concurrent piece sets with injected failures           |
| 12: Batch parsing          | Parse correctness and validation | Random CSV/JSON inputs with valid/invalid entries             |
| 13: Cancellation           | Status-based constraint          | Random pieces in various statuses                             |
| 14: Idea output            | Structure and score range        | Random ContentIdea arrays                                     |
| 15: Idea-to-brief mapping  | Field preservation               | Random ContentIdea objects                                    |
| 16: Idea sorting           | Order correctness                | Random ContentIdea lists with various scores/dates/categories |

### Unit Tests (Example-Based)

Focus areas for example-based unit tests:

- **API endpoint behavior**: Verify correct HTTP status codes, response shapes, and error responses for each endpoint.
- **Notification triggers**: Verify that specific events (failure, escalation, publish success) trigger the correct notifications (Req 1.4, 4.8, 5.4).
- **Revision workflow**: Verify that revision notes are attached and the piece re-enters generation (Req 4.3).
- **Manual infographic upload**: Verify the upload flow when auto-generation fails (Req 2.4).
- **SEO element editing**: Verify reviewers can edit SEO fields and changes persist (Req 4.5).
- **Trend data fallback**: Verify idea generation works with content history only when trends are unavailable (Req 8.8).
- **Trend refresh scheduling**: Verify the 24-hour refresh cycle (Req 8.6).

### Integration Tests

- **LLM integration**: End-to-end content generation with real or sandbox LLM API (Req 1.1, 1.2).
- **Image generation integration**: End-to-end infographic generation (Req 2.1, 2.3).
- **CMS publishing**: End-to-end publish and HTTP 200 verification (Req 5.1, 5.3, 5.4).
- **Pipeline throughput**: Load test with 50 briefs to verify end-to-end processing within SLA (Req 6.1, 6.4).
- **Concurrent processing**: Verify parallel stage execution (Req 6.2).
- **External trend API**: Verify trend data retrieval and parsing (Req 8.2).

### Test Organization

```
tests/
├── properties/           # Property-based tests (fast-check)
│   ├── keyword-validation.property.test.ts
│   ├── content-structure.property.test.ts
│   ├── originality.property.test.ts
│   ├── infographic-constraints.property.test.ts
│   ├── seo-completeness.property.test.ts
│   ├── seo-duplicates.property.test.ts
│   ├── state-machine.property.test.ts
│   ├── pipeline-metrics.property.test.ts
│   ├── escalation.property.test.ts
│   ├── retry-logic.property.test.ts
│   ├── failure-isolation.property.test.ts
│   ├── batch-parsing.property.test.ts
│   ├── cancellation.property.test.ts
│   ├── idea-output.property.test.ts
│   ├── idea-to-brief.property.test.ts
│   └── idea-sorting.property.test.ts
├── unit/                 # Example-based unit tests
│   ├── api/
│   ├── notifications/
│   ├── review-workflow/
│   └── seo-editing/
└── integration/          # Integration tests
    ├── llm/
    ├── image-generation/
    ├── publishing/
    └── pipeline-throughput/
```
