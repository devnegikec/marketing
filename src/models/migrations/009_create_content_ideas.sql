-- Migration 009: Create content_ideas table
-- Requirements: 8.3 (idea generation and management)

CREATE TABLE content_ideas (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    topic VARCHAR(500) NOT NULL,
    target_audience VARCHAR(500) NOT NULL,
    recommended_keywords TEXT[] NOT NULL DEFAULT '{}',
    relevance_score INTEGER NOT NULL CHECK (relevance_score >= 0 AND relevance_score <= 100),
    trend_source VARCHAR(255),
    category VARCHAR(255) NOT NULL,
    converted_to_brief BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_content_ideas_relevance_score ON content_ideas(relevance_score DESC);
CREATE INDEX idx_content_ideas_category ON content_ideas(category);
CREATE INDEX idx_content_ideas_created_at ON content_ideas(created_at DESC);
CREATE INDEX idx_content_ideas_converted ON content_ideas(converted_to_brief);

-- Add foreign key from content_briefs.idea_id to content_ideas.id
-- (deferred because content_ideas is created after content_briefs)
ALTER TABLE content_briefs
    ADD CONSTRAINT fk_content_briefs_idea_id
    FOREIGN KEY (idea_id) REFERENCES content_ideas(id);
