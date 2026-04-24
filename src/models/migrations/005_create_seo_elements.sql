-- Migration 005: Create seo_elements table
-- Requirements: 3.1, 3.6

CREATE TABLE seo_elements (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    content_piece_id UUID NOT NULL UNIQUE REFERENCES content_pieces(id) ON DELETE CASCADE,
    meta_title VARCHAR(500) NOT NULL,
    meta_description TEXT NOT NULL,
    primary_keyword VARCHAR(255) NOT NULL,
    secondary_keywords TEXT[] NOT NULL DEFAULT '{}',
    open_graph_tags JSONB NOT NULL DEFAULT '{}',
    canonical_url VARCHAR(1024) NOT NULL,
    structured_data JSONB NOT NULL DEFAULT '{}',
    readability_score REAL NOT NULL DEFAULT 0,
    issues JSONB NOT NULL DEFAULT '[]',
    reviewer_edited BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_seo_elements_content_piece_id ON seo_elements(content_piece_id);

-- Unique constraints on meta_title and canonical_url across published pieces (Req 3.6).
-- Enforced via trigger functions that check uniqueness against published content_pieces
-- since partial unique indexes cannot reference other tables.

CREATE OR REPLACE FUNCTION check_seo_unique_for_published()
RETURNS TRIGGER AS $$
BEGIN
    -- Only enforce uniqueness when the associated content_piece is published
    IF EXISTS (
        SELECT 1 FROM content_pieces WHERE id = NEW.content_piece_id AND status = 'published'
    ) THEN
        -- Check meta_title uniqueness among published pieces
        IF EXISTS (
            SELECT 1 FROM seo_elements se
            JOIN content_pieces cp ON cp.id = se.content_piece_id
            WHERE cp.status = 'published'
              AND se.meta_title = NEW.meta_title
              AND se.id != NEW.id
        ) THEN
            RAISE EXCEPTION 'Duplicate meta_title "%" among published content pieces', NEW.meta_title;
        END IF;

        -- Check canonical_url uniqueness among published pieces
        IF EXISTS (
            SELECT 1 FROM seo_elements se
            JOIN content_pieces cp ON cp.id = se.content_piece_id
            WHERE cp.status = 'published'
              AND se.canonical_url = NEW.canonical_url
              AND se.id != NEW.id
        ) THEN
            RAISE EXCEPTION 'Duplicate canonical_url "%" among published content pieces', NEW.canonical_url;
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_seo_unique_for_published
    BEFORE INSERT OR UPDATE ON seo_elements
    FOR EACH ROW
    EXECUTE FUNCTION check_seo_unique_for_published();

-- Also check when content_pieces status changes to 'published'
CREATE OR REPLACE FUNCTION check_seo_unique_on_publish()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.status = 'published' AND (OLD.status IS NULL OR OLD.status != 'published') THEN
        -- Check meta_title uniqueness
        IF EXISTS (
            SELECT 1 FROM seo_elements se
            JOIN content_pieces cp ON cp.id = se.content_piece_id
            WHERE cp.status = 'published'
              AND se.meta_title = (SELECT meta_title FROM seo_elements WHERE content_piece_id = NEW.id)
              AND se.content_piece_id != NEW.id
        ) THEN
            RAISE EXCEPTION 'Duplicate meta_title among published content pieces for piece %', NEW.id;
        END IF;

        -- Check canonical_url uniqueness
        IF EXISTS (
            SELECT 1 FROM seo_elements se
            JOIN content_pieces cp ON cp.id = se.content_piece_id
            WHERE cp.status = 'published'
              AND se.canonical_url = (SELECT canonical_url FROM seo_elements WHERE content_piece_id = NEW.id)
              AND se.content_piece_id != NEW.id
        ) THEN
            RAISE EXCEPTION 'Duplicate canonical_url among published content pieces for piece %', NEW.id;
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_seo_unique_on_publish
    BEFORE UPDATE ON content_pieces
    FOR EACH ROW
    EXECUTE FUNCTION check_seo_unique_on_publish();
