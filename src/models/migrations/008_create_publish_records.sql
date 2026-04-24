-- Migration 008: Create publish_records table
-- Requirements: 5.4, 5.5 (publish tracking and retry logic)

CREATE TABLE publish_records (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    content_piece_id UUID NOT NULL REFERENCES content_pieces(id) ON DELETE CASCADE,
    published_url VARCHAR(1024),
    http_status INTEGER,
    attempt_number INTEGER NOT NULL DEFAULT 1,
    success BOOLEAN NOT NULL DEFAULT FALSE,
    error TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_publish_records_content_piece_id ON publish_records(content_piece_id);
CREATE INDEX idx_publish_records_success ON publish_records(success);
