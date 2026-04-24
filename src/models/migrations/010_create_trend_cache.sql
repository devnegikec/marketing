-- Migration 010: Create trend_cache table
-- Requirements: 8.3 (trend data caching for idea generation)

CREATE TABLE trend_cache (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    source VARCHAR(255) NOT NULL,
    trend_data JSONB NOT NULL DEFAULT '{}',
    fetched_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE INDEX idx_trend_cache_source ON trend_cache(source);
CREATE INDEX idx_trend_cache_expires_at ON trend_cache(expires_at);
