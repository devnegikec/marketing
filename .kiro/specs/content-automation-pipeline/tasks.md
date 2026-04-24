# Implementation Plan: Content Automation Pipeline

## Overview

This plan implements an event-driven content automation pipeline using TypeScript/Node.js, PostgreSQL, and React. Tasks are ordered to build foundational layers first (types, database, orchestrator), then processing stages, then the frontend and API layer, and finally integration wiring. Property-based tests use fast-check and are placed close to the code they validate.

## Tasks

- [x] 1. Set up project structure, dependencies, and core type definitions
  - [x] 1.1 Initialize Node.js/TypeScript project with Express, fast-check, vitest, and React
    - Create `package.json`, `tsconfig.json`, and install dependencies: express, pg, fast-check, vitest, react, react-dom
    - Set up `src/` directory structure: `src/types/`, `src/api/`, `src/pipeline/`, `src/services/`, `src/models/`, `src/dashboard/`, `tests/properties/`, `tests/unit/`, `tests/integration/`
    - _Requirements: 6.1, 6.2_

  - [x] 1.2 Define all shared TypeScript interfaces and enums
    - Create `src/types/index.ts` with interfaces: `ContentBrief`, `ContentBriefInput`, `ContentPiece`, `GeneratedContent`, `InfographicOption`, `SEOElements`, `OpenGraphTags`, `SEOIssue`, `PublishResult`, `VerificationResult`, `ContentIdea`, `Notification`, `PipelineEvent`, `RevisionRecord`, `RetryConfig`, `PipelineStatusSummary`, `BatchResult`, `StageResult`
    - Define `PipelineStage` enum: `generation`, `infographic`, `seo`, `review`, `publishing`
    - Define `ContentPieceStatus` enum with all statuses from the state machine: `queued`, `generating`, `content_ready`, `processing_parallel`, `ready_for_review`, `in_review`, `revision_requested`, `approved`, `publishing`, `published`, `failed`, `rejected`
    - Define `BriefStatus` enum: `pending`, `processing`, `completed`, `cancelled`
    - _Requirements: 1.1, 1.3, 2.1, 2.2, 3.1, 3.2, 5.1, 8.3, 8.4_

- [x] 2. Database schema and data access layer
  - [x] 2.1 Create PostgreSQL migration scripts for all tables
    - Create migration for `reviewers` table (id UUID PK, name, email, created_at)
    - Create migration for `content_briefs` table with all fields from the data model, including `source_type` enum and `status` enum
    - Create migration for `content_pieces` table with all status enum values, timestamps, and `content_hash` for originality
    - Create migration for `infographic_options` table with `selected` boolean and `manual_upload` boolean
    - Create migration for `seo_elements` table with unique constraints on `meta_title` and `canonical_url` across published pieces
    - Create migration for `pipeline_events`, `revision_records`, `publish_records`, `content_ideas`, and `trend_cache` tables
    - _Requirements: 1.5, 2.1, 3.1, 3.6, 4.7, 5.4, 8.3_

  - [x] 2.2 Implement data access layer (repository pattern)
    - Create `src/models/brief.repository.ts` with CRUD operations for ContentBrief
    - Create `src/models/content-piece.repository.ts` with status transitions, timestamp tracking, and query by status
    - Create `src/models/infographic.repository.ts` with CRUD and selection operations
    - Create `src/models/seo.repository.ts` with CRUD and duplicate-check queries
    - Create `src/models/pipeline-event.repository.ts` for event logging
    - Create `src/models/idea.repository.ts` for content ideas and trend cache
    - Create `src/models/publish-record.repository.ts` for publish attempt tracking
    - _Requirements: 1.4, 3.6, 4.7, 5.5, 6.3, 8.3_

- [x] 3. Pipeline orchestrator and state machine
  - [x] 3.1 Implement content piece state machine with transition validation
    - Create `src/pipeline/state-machine.ts` implementing the state diagram from the design
    - Define valid transitions map: `queued→generating`, `generating→content_ready`, `content_ready→processing_parallel`, `processing_parallel→ready_for_review`, `ready_for_review→in_review`, `in_review→approved|rejected|revision_requested`, `revision_requested→generating`, `approved→publishing`, `publishing→published|failed`
    - Implement `transition(currentStatus, targetStatus): boolean` that enforces valid transitions only
    - _Requirements: 4.2, 4.6_

  - [ ]\* 3.2 Write property test for state machine transitions (Property 7)
    - **Property 7: Content piece state machine transitions**
    - Generate random (currentStatus, targetStatus) pairs and verify only valid transitions are allowed
    - Verify `in_review` can only transition to `approved`, `rejected`, or `revision_requested`
    - Verify `approved` can only transition to `publishing`
    - Verify no invalid transition is permitted
    - **Validates: Requirements 4.2, 4.6**

  - [x] 3.3 Implement pipeline orchestrator core
    - Create `src/pipeline/orchestrator.ts` implementing `PipelineOrchestrator` interface
    - Implement `submitBrief()`: validate brief, create ContentPiece in `queued` status, enqueue for generation
    - Implement `submitBatch()`: validate all briefs, report errors, create pieces for valid briefs
    - Implement `handleStageComplete()`: update piece status, trigger next stage(s), dispatch parallel infographic+SEO after content generation
    - Implement `handleStageFailure()`: log PipelineEvent, update piece status to `failed`, notify reviewer
    - Implement `requestRevision()`: attach revision notes, transition piece back to `generating`
    - Implement `approvePiece()`: mark selected infographics, transition to `publishing`, enqueue for publish
    - Implement `cancelBrief()`: validate piece is pre-review, update status to `cancelled`
    - _Requirements: 1.4, 4.2, 4.3, 4.6, 6.2, 6.5, 7.3, 7.5_

  - [ ]\* 3.4 Write property test for pipeline failure isolation (Property 11)
    - **Property 11: Pipeline failure isolation**
    - Generate random sets of concurrent ContentPieces, inject a failure in one piece's stage
    - Verify all other pieces remain in their current processing state and continue progressing
    - **Validates: Requirements 6.5**

  - [ ]\* 3.5 Write property test for brief cancellation constraints (Property 13)
    - **Property 13: Brief cancellation constraints**
    - Generate random ContentPieces in various statuses
    - Verify cancellation succeeds only for pre-review statuses (`pending`, `queued`, `generating`, `content_ready`, `processing_parallel`, `ready_for_review`)
    - Verify cancellation is rejected for `in_review` or later statuses
    - **Validates: Requirements 7.5**

- [x] 4. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 5. Content Generator service
  - [x] 5.1 Implement content generation service
    - Create `src/services/content-generator.ts` implementing `ContentGenerator` interface
    - Implement `generate()`: call LLM API with brief details and optional revision notes, parse response into `GeneratedContent` structure (title, introduction, sections, conclusion, rawText)
    - Implement `checkOriginality()`: compute content hash, compare against existing pieces' hashes, return similarity score
    - Ensure all target keywords from the brief are incorporated into the generated text
    - _Requirements: 1.1, 1.2, 1.3, 1.5_

  - [ ]\* 5.2 Write property test for keyword incorporation (Property 1)
    - **Property 1: Keyword incorporation validation**
    - Generate random keyword arrays and random text containing/missing those keywords
    - Verify the keyword validation function returns true iff every target keyword appears at least once in the content
    - **Validates: Requirements 1.2**

  - [ ]\* 5.3 Write property test for content structure validation (Property 2)
    - **Property 2: Content structure validation**
    - Generate random `GeneratedContent` objects with valid and invalid fields
    - Verify structure validation returns valid iff title, introduction, at least one section (with heading+body), and conclusion are all non-empty
    - **Validates: Requirements 1.3**

  - [ ]\* 5.4 Write property test for content originality detection (Property 3)
    - **Property 3: Content originality detection**
    - Generate random pairs of distinct content strings and verify similarity score is below threshold
    - Generate identical content strings and verify similarity score is at maximum
    - **Validates: Requirements 1.5**

- [x] 6. Infographic Generator service
  - [x] 6.1 Implement infographic generation service
    - Create `src/services/infographic-generator.ts` implementing `InfographicGenerator` interface
    - Implement `generate()`: call image generation API, extract key data points and themes from content, produce at least 3 `InfographicOption` objects in PNG or SVG format
    - Store generated images to file storage (S3/local) and save metadata to database
    - _Requirements: 2.1, 2.2, 2.3_

  - [ ]\* 6.2 Write property test for infographic output constraints (Property 4)
    - **Property 4: Infographic output constraints**
    - Generate random sets of `InfographicOption` arrays
    - Verify the set contains at least 3 options and every option has format 'png' or 'svg'
    - **Validates: Requirements 2.1, 2.2**

- [x] 7. SEO Optimizer service
  - [x] 7.1 Implement SEO optimization service
    - Create `src/services/seo-optimizer.ts` implementing `SEOOptimizer` interface
    - Implement `optimize()`: call LLM to generate metaTitle, metaDescription, primaryKeyword, at least 5 secondaryKeywords, openGraphTags, canonicalUrl, and JSON-LD structuredData
    - Implement `checkDuplicates()`: query existing published SEO elements for metaTitle and canonicalUrl collisions, generate alternatives if collision detected
    - Implement `calculateReadabilityScore()`: compute readability score and flag issues
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.6_

  - [ ]\* 7.2 Write property test for SEO output completeness (Property 5)
    - **Property 5: SEO output completeness and validity**
    - Generate random `SEOElements` objects
    - Verify metaTitle, metaDescription, canonicalUrl, primaryKeyword are non-empty, secondaryKeywords has ≥5 entries, structuredData is valid JSON-LD, readabilityScore is finite
    - **Validates: Requirements 3.1, 3.2, 3.3, 3.4**

  - [ ]\* 7.3 Write property test for SEO duplicate detection (Property 6)
    - **Property 6: SEO duplicate detection**
    - Generate random new SEOElements and sets of existing published SEOElements with deliberate collisions
    - Verify the duplicate checker detects collisions and produces non-colliding alternatives
    - **Validates: Requirements 3.6**

- [x] 8. Publisher service
  - [x] 8.1 Implement publisher service with retry logic
    - Create `src/services/publisher.ts` implementing `Publisher` interface
    - Implement `publish()`: upload content text, selected infographics, and SEO metadata to target CMS, apply all SEO elements (meta tags, structured data, Open Graph, canonical URL)
    - Implement `verifyPublication()`: check published URL returns HTTP 200
    - Implement `retry()`: retry up to 3 times with exponential backoff (base 1000ms, multiplier 2, max 30000ms), log each attempt as PublishRecord
    - Notify reviewer on success or after all retries exhausted
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5_

  - [ ]\* 8.2 Write property test for publisher retry logic (Property 10)
    - **Property 10: Publisher retry logic**
    - Generate random failure sequences
    - Verify at most 3 attempts total and each delay follows exponential backoff (each delay > previous)
    - **Validates: Requirements 5.5**

- [x] 9. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 10. Idea Generator service
  - [x] 10.1 Implement idea generation service
    - Create `src/services/idea-generator.ts` implementing `IdeaGenerator` interface
    - Implement `generateIdeas()`: analyze user's published content history for themes/topics/audience segments, retrieve current trends from external sources, produce ranked list of at least 10 `ContentIdea` objects with relevanceScore 0–100
    - Implement `refreshTrendData()`: fetch from configured external trend sources, store in `TrendCache`, handle unavailability by falling back to content-history-only generation
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.6, 8.8_

  - [ ]\* 10.2 Write property test for idea generation output structure (Property 14)
    - **Property 14: Idea generation output structure**
    - Generate random `ContentIdea` arrays
    - Verify output contains ≥10 ideas, each with non-empty topic, targetAudience, recommendedKeywords, and relevanceScore integer 0–100
    - **Validates: Requirements 8.3, 8.4**

  - [ ]\* 10.3 Write property test for idea-to-brief conversion (Property 15)
    - **Property 15: Idea to brief conversion mapping**
    - Generate random `ContentIdea` objects and convert to `ContentBrief`
    - Verify brief.topic equals idea.topic, brief.targetAudience equals idea.targetAudience, brief.targetKeywords contains all idea.recommendedKeywords
    - **Validates: Requirements 8.5**

  - [ ]\* 10.4 Write property test for idea list sorting (Property 16)
    - **Property 16: Idea list sorting**
    - Generate random `ContentIdea` lists
    - Verify sorting by relevanceScore produces descending order, by createdAt produces most recent first, by category produces alphabetical order
    - **Validates: Requirements 8.7**

- [x] 11. Notification service and escalation
  - [x] 11.1 Implement notification service
    - Create `src/services/notification-service.ts` implementing `NotificationService` interface
    - Implement `notifyReviewer()`: send notification to a specific reviewer (failure alerts, publish confirmations)
    - Implement `notifyAllReviewers()`: broadcast notification to all reviewers
    - Implement `escalateStaleReview()`: check if piece has been in review queue > 4 hours, send escalation to all reviewers
    - _Requirements: 1.4, 4.8, 5.4, 5.5_

  - [ ]\* 11.2 Write property test for review escalation timing (Property 9)
    - **Property 9: Review escalation timing**
    - Generate random ContentPieces with various queue entry times
    - Verify escalation is flagged if and only if time in queue exceeds 4 hours
    - **Validates: Requirements 4.8**

- [x] 12. Batch brief parsing and validation
  - [x] 12.1 Implement batch brief parser and validator
    - Create `src/services/batch-parser.ts` with CSV and JSON parsing for `ContentBriefInput`
    - Validate each entry against the `ContentBriefInput` schema (topic required, targetAudience required, targetKeywords ≥1, tone required)
    - Collect all validation errors per row/entry and return complete error report
    - Do not process any entries if any validation errors exist
    - _Requirements: 7.2, 7.3_

  - [ ]\* 12.2 Write property test for batch parsing and validation (Property 12)
    - **Property 12: Batch brief parsing and validation**
    - Generate random valid CSV/JSON inputs and verify parser produces exactly as many briefs as rows/entries
    - Generate inputs with invalid entries and verify validator returns errors for each invalid entry and does not begin processing
    - **Validates: Requirements 7.2, 7.3**

- [x] 13. Pipeline metrics and status tracking
  - [x] 13.1 Implement pipeline metrics calculation
    - Create `src/pipeline/metrics.ts` with functions to compute queue size (count of pieces in reviewable statuses), average review time, and status counts by pipeline stage
    - Implement throughput tracking for daily processing counts
    - _Requirements: 4.7, 6.1, 6.3_

  - [ ]\* 13.2 Write property test for pipeline metrics calculation (Property 8)
    - **Property 8: Pipeline metrics calculation**
    - Generate random sets of ContentPieces with recorded review timestamps
    - Verify queue size equals count of pieces in reviewable statuses
    - Verify average review time equals arithmetic mean of (reviewCompletedAt - reviewStartedAt) for completed reviews
    - **Validates: Requirements 4.7, 6.3**

- [x] 14. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 15. REST API endpoints
  - [x] 15.1 Implement brief management API endpoints
    - Create `src/api/briefs.router.ts` with Express routes
    - `POST /api/briefs`: submit single brief, validate input, call orchestrator.submitBrief()
    - `POST /api/briefs/batch`: accept CSV/JSON upload, call batch parser, call orchestrator.submitBatch()
    - `GET /api/briefs`: list briefs with status filtering and pagination
    - `DELETE /api/briefs/:id`: cancel brief via orchestrator.cancelBrief(), enforce pre-review constraint
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5_

  - [x] 15.2 Implement content review API endpoints
    - Create `src/api/content-pieces.router.ts` with Express routes
    - `GET /api/content-pieces`: list pieces with status filters and pagination
    - `GET /api/content-pieces/:id`: get full piece with generated content, infographics, and SEO elements
    - `POST /api/content-pieces/:id/approve`: approve with selected infographic IDs, call orchestrator.approvePiece()
    - `POST /api/content-pieces/:id/reject`: reject piece, update status
    - `POST /api/content-pieces/:id/revise`: submit revision notes, call orchestrator.requestRevision()
    - `PATCH /api/content-pieces/:id/seo`: edit SEO elements before approval
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6_

  - [x] 15.3 Implement infographic, pipeline status, and idea API endpoints
    - Create `src/api/infographics.router.ts`: `POST /api/content-pieces/:id/infographics/upload` for manual upload, `GET /api/content-pieces/:id/infographics` to list options
    - Create `src/api/pipeline.router.ts`: `GET /api/pipeline/status` for dashboard overview counts, `GET /api/pipeline/metrics` for throughput and avg review time
    - Create `src/api/ideas.router.ts`: `POST /api/ideas/generate`, `GET /api/ideas` with sorting (relevanceScore, recency, category), `POST /api/ideas/:id/create-brief` to convert idea to brief
    - _Requirements: 2.4, 2.5, 6.3, 8.1, 8.5, 8.7_

  - [x] 15.4 Wire up Express app with all routers and middleware
    - Create `src/api/app.ts` mounting all routers under `/api`
    - Add error handling middleware, request validation, and CORS configuration
    - Create `src/index.ts` as the application entry point starting the Express server and database connection
    - _Requirements: 6.1_

- [x] 16. Review Dashboard (React frontend)
  - [x] 16.1 Set up React app structure and shared components
    - Create `src/dashboard/App.tsx` with routing (react-router) for main views: Review Queue, Brief Management, Pipeline Status, Idea Suggestions
    - Create shared components: `StatusBadge`, `LoadingSpinner`, `ErrorAlert`, `Pagination`
    - Set up API client utility for communicating with the backend
    - _Requirements: 4.1, 6.3_

  - [x] 16.2 Implement Review Queue and Content Review views
    - Create `ReviewQueue.tsx`: display list of content pieces ready for review with status badges, queue size, and average review time
    - Create `ContentReviewDetail.tsx`: display full content piece with title, introduction, sections, conclusion; display all infographic options with selection checkboxes; display editable SEO elements; provide Approve, Reject, and Request Revision buttons with revision notes input
    - Implement escalation indicator for pieces in queue > 4 hours
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.7, 4.8_

  - [x] 16.3 Implement Brief Management view
    - Create `BriefManagement.tsx`: form for submitting individual Content_Briefs (topic, targetAudience, targetKeywords, tone, instructions)
    - Add batch upload component accepting CSV/JSON files with validation error display
    - Display list of submitted briefs with status and cancel button for pre-review briefs
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5_

  - [x] 16.4 Implement Pipeline Status dashboard view
    - Create `PipelineStatus.tsx`: display counts by status (queued, generating, reviewing, publishing, published, failed)
    - Display throughput metrics and daily processing counts
    - _Requirements: 6.3_

  - [x] 16.5 Implement Idea Suggestions view
    - Create `IdeaSuggestions.tsx`: display suggested ideas in a dedicated section, sortable by relevance score, trend recency, and topic category
    - Add "Create Brief" button per idea that pre-populates a new Content_Brief form
    - Show notification when trend data is temporarily unavailable
    - _Requirements: 8.1, 8.3, 8.5, 8.7, 8.8_

- [x] 17. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 18. Integration wiring and end-to-end flow
  - [x] 18.1 Wire message queue for pipeline stage coordination
    - Create `src/pipeline/queue.ts` implementing message queue abstraction (Redis Streams, RabbitMQ, or in-memory for dev)
    - Wire orchestrator to enqueue jobs after each stage completion: generation → parallel (infographic + SEO) → ready_for_review
    - Wire approval to enqueue publishing job
    - Implement consumer workers for each stage that dequeue, process, and call `handleStageComplete` or `handleStageFailure`
    - _Requirements: 6.2, 6.4, 6.5_

  - [x] 18.2 Implement scheduled jobs (escalation checker, trend refresh)
    - Create `src/pipeline/scheduler.ts` with periodic tasks
    - Schedule escalation check: every 15 minutes, find pieces in review queue > 4 hours, call `notificationService.escalateStaleReview()`
    - Schedule trend data refresh: every 24 hours, call `ideaGenerator.refreshTrendData()`
    - _Requirements: 4.8, 8.6_

  - [ ]\* 18.3 Write integration tests for end-to-end pipeline flow
    - Test full pipeline: submit brief → content generation → parallel infographic+SEO → review → approve → publish → verify HTTP 200
    - Test revision flow: submit → generate → review → request revision → re-generate → approve → publish
    - Test failure isolation: submit multiple briefs, inject failure in one, verify others complete
    - Test batch submission: upload CSV with valid and invalid entries, verify error reporting
    - _Requirements: 1.1, 2.1, 3.1, 4.3, 5.1, 5.4, 6.2, 6.5, 7.2, 7.3_

- [x] 19. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation at key milestones
- Property tests validate the 16 universal correctness properties from the design using fast-check
- Unit tests validate specific examples and edge cases
- The design specifies TypeScript/Node.js throughout, so all implementation tasks use TypeScript
