-- Migration 001: Create reviewers table
-- Requirements: 4.7 (reviewer tracking for review workflow)

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE reviewers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);
