-- Migration 002: Create content_briefs table
-- Requirements: 1.5, 8.3

CREATE TYPE source_type AS ENUM ('manual', 'batch', 'idea');
CREATE TYPE brief_status AS ENUM ('pending', 'processing', 'completed', 'cancelled');

CREATE TABLE content_briefs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    topic VARCHAR(500) NOT NULL,
    target_audience VARCHAR(500) NOT NULL,
    target_keywords TEXT[] NOT NULL DEFAULT '{}',
    tone VARCHAR(100) NOT NULL,
    instructions TEXT NOT NULL DEFAULT '',
    source_type source_type NOT NULL DEFAULT 'manual',
    status brief_status NOT NULL DEFAULT 'pending',
    idea_id UUID,
    reviewer_id UUID NOT NULL REFERENCES reviewers(id),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_content_briefs_status ON content_briefs(status);
CREATE INDEX idx_content_briefs_reviewer_id ON content_briefs(reviewer_id);
CREATE INDEX idx_content_briefs_idea_id ON content_briefs(idea_id);
