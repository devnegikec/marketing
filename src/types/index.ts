// ─── Enums ───────────────────────────────────────────────────────────────────

export enum PipelineStage {
  Generation = 'generation',
  Infographic = 'infographic',
  SEO = 'seo',
  Review = 'review',
  Publishing = 'publishing',
}

export enum ContentPieceStatus {
  Queued = 'queued',
  Generating = 'generating',
  ContentReady = 'content_ready',
  ProcessingParallel = 'processing_parallel',
  ReadyForReview = 'ready_for_review',
  InReview = 'in_review',
  RevisionRequested = 'revision_requested',
  Approved = 'approved',
  Publishing = 'publishing',
  Published = 'published',
  Failed = 'failed',
  Rejected = 'rejected',
}

export enum BriefStatus {
  Pending = 'pending',
  Processing = 'processing',
  Completed = 'completed',
  Cancelled = 'cancelled',
}

// ─── Content Brief ──────────────────────────────────────────────────────────

export interface ContentBriefInput {
  topic: string;
  targetAudience: string;
  targetKeywords: string[];
  tone: string;
  instructions?: string;
}

export interface ContentBrief {
  id: string;
  topic: string;
  targetAudience: string;
  targetKeywords: string[];
  tone: string;
  instructions: string;
  sourceType: 'manual' | 'batch' | 'idea';
  status: BriefStatus;
  ideaId?: string;
  reviewerId: string;
  createdAt: Date;
  updatedAt: Date;
}

// ─── Generated Content ──────────────────────────────────────────────────────

export interface GeneratedContent {
  title: string;
  introduction: string;
  sections: { heading: string; body: string }[];
  conclusion: string;
  rawText: string;
}

// ─── Content Piece ──────────────────────────────────────────────────────────

export interface ContentPiece {
  id: string;
  briefId: string;
  status: ContentPieceStatus;
  title: string;
  introduction: string;
  sections: { heading: string; body: string }[];
  conclusion: string;
  rawText: string;
  contentHash: string;
  reviewerId?: string;
  generationStartedAt?: Date;
  generationCompletedAt?: Date;
  reviewStartedAt?: Date;
  reviewCompletedAt?: Date;
  publishedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

// ─── Infographic ────────────────────────────────────────────────────────────

export interface InfographicOption {
  id: string;
  contentPieceId: string;
  imageUrl: string;
  format: 'png' | 'svg';
  description: string;
  dataPoints: string[];
  selected: boolean;
  manualUpload: boolean;
  createdAt: Date;
}

// ─── SEO ────────────────────────────────────────────────────────────────────

export interface OpenGraphTags {
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  ogUrl: string;
  ogType: string;
}

export interface SEOIssue {
  type: string;
  message: string;
  severity: 'error' | 'warning' | 'info';
}

export interface SEOElements {
  id: string;
  contentPieceId: string;
  metaTitle: string;
  metaDescription: string;
  primaryKeyword: string;
  secondaryKeywords: string[];
  openGraphTags: OpenGraphTags;
  canonicalUrl: string;
  structuredData: object;
  readabilityScore: number;
  issues: SEOIssue[];
  reviewerEdited: boolean;
  createdAt: Date;
  updatedAt: Date;
}

// ─── Publishing ─────────────────────────────────────────────────────────────

export interface PublishResult {
  success: boolean;
  publishedUrl?: string;
  httpStatus?: number;
  error?: string;
  attempt: number;
}

export interface VerificationResult {
  verified: boolean;
  httpStatus: number;
  url: string;
  checkedAt: Date;
}

// ─── Ideas ──────────────────────────────────────────────────────────────────

export interface ContentIdea {
  id: string;
  topic: string;
  targetAudience: string;
  recommendedKeywords: string[];
  relevanceScore: number;
  trendSource?: string;
  category: string;
  convertedToBrief: boolean;
  createdAt: Date;
}

// ─── Notifications ──────────────────────────────────────────────────────────

export interface Notification {
  id: string;
  type: 'failure' | 'escalation' | 'publish_success' | 'revision' | 'info';
  title: string;
  message: string;
  pieceId?: string;
  createdAt: Date;
}

// ─── Pipeline Events ────────────────────────────────────────────────────────

export interface PipelineEvent {
  id: string;
  contentPieceId: string;
  stage: PipelineStage;
  eventType: 'started' | 'completed' | 'failed' | 'retried';
  details: Record<string, unknown>;
  createdAt: Date;
}

// ─── Revision Records ──────────────────────────────────────────────────────

export interface RevisionRecord {
  id: string;
  contentPieceId: string;
  reviewerId: string;
  notes: string;
  revisionNumber: number;
  createdAt: Date;
}

// ─── Retry Configuration ───────────────────────────────────────────────────

export interface RetryConfig {
  maxAttempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
  backoffMultiplier: number;
}

// ─── Pipeline Status ────────────────────────────────────────────────────────

export interface PipelineStatusSummary {
  statusCounts: Record<ContentPieceStatus, number>;
  queueSize: number;
  averageReviewTimeMs: number;
  dailyThroughput: number;
}

// ─── Batch & Stage Results ──────────────────────────────────────────────────

export interface BatchResult {
  successful: ContentPiece[];
  errors: { index: number; error: string }[];
  totalSubmitted: number;
}

export interface StageResult {
  stage: PipelineStage;
  success: boolean;
  data?: unknown;
  error?: string;
  durationMs: number;
}
