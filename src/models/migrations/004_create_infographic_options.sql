-- Migration 004: Create infographic_options table
-- Requirements: 2.1

CREATE TYPE infographic_format AS ENUM ('png', 'svg');

CREATE TABLE infographic_options (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    content_piece_id UUID NOT NULL REFERENCES content_pieces(id) ON DELETE CASCADE,
    image_url VARCHAR(1024) NOT NULL,
    format infographic_format NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    data_points TEXT[] NOT NULL DEFAULT '{}',
    selected BOOLEAN NOT NULL DEFAULT FALSE,
    manual_upload BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_infographic_options_content_piece_id ON infographic_options(content_piece_id);
