-- Migration 003: Create content_pieces table
-- Requirements: 1.5, 4.7

CREATE TYPE content_piece_status AS ENUM (
    'queued',
    'generating',
    'content_ready',
    'processing_parallel',
    'ready_for_review',
    'in_review',
    'revision_requested',
    'approved',
    'publishing',
    'published',
    'failed',
    'rejected'
);

CREATE TABLE content_pieces (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    brief_id UUID NOT NULL REFERENCES content_briefs(id),
    status content_piece_status NOT NULL DEFAULT 'queued',
    title VARCHAR(500) NOT NULL DEFAULT '',
    introduction TEXT NOT NULL DEFAULT '',
    sections JSONB NOT NULL DEFAULT '[]',
    conclusion TEXT NOT NULL DEFAULT '',
    raw_text TEXT NOT NULL DEFAULT '',
    content_hash VARCHAR(128) NOT NULL DEFAULT '',
    reviewer_id UUID REFERENCES reviewers(id),
    generation_started_at TIMESTAMP WITH TIME ZONE,
    generation_completed_at TIMESTAMP WITH TIME ZONE,
    review_started_at TIMESTAMP WITH TIME ZONE,
    review_completed_at TIMESTAMP WITH TIME ZONE,
    published_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_content_pieces_status ON content_pieces(status);
CREATE INDEX idx_content_pieces_brief_id ON content_pieces(brief_id);
CREATE INDEX idx_content_pieces_reviewer_id ON content_pieces(reviewer_id);
CREATE INDEX idx_content_pieces_content_hash ON content_pieces(content_hash);
