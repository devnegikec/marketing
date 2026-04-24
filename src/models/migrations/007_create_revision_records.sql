-- Migration 007: Create revision_records table
-- Requirements: 4.7 (review workflow tracking)

CREATE TABLE revision_records (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    content_piece_id UUID NOT NULL REFERENCES content_pieces(id) ON DELETE CASCADE,
    reviewer_id UUID NOT NULL REFERENCES reviewers(id),
    notes TEXT NOT NULL,
    revision_number INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_revision_records_content_piece_id ON revision_records(content_piece_id);
CREATE INDEX idx_revision_records_reviewer_id ON revision_records(reviewer_id);
