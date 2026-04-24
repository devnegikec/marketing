-- Migration 006: Create pipeline_events table
-- Requirements: 4.7 (pipeline status tracking)

CREATE TYPE pipeline_stage AS ENUM ('generation', 'infographic', 'seo', 'review', 'publishing');
CREATE TYPE pipeline_event_type AS ENUM ('started', 'completed', 'failed', 'retried');

CREATE TABLE pipeline_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    content_piece_id UUID NOT NULL REFERENCES content_pieces(id) ON DELETE CASCADE,
    stage pipeline_stage NOT NULL,
    event_type pipeline_event_type NOT NULL,
    details JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_pipeline_events_content_piece_id ON pipeline_events(content_piece_id);
CREATE INDEX idx_pipeline_events_stage ON pipeline_events(stage);
CREATE INDEX idx_pipeline_events_event_type ON pipeline_events(event_type);
CREATE INDEX idx_pipeline_events_created_at ON pipeline_events(created_at);
