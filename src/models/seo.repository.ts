import { Pool } from 'pg';
import { SEOElements, OpenGraphTags, SEOIssue } from '../types';
import pool from './db';

export class SEORepository {
  private pool: Pool;

  constructor(injectedPool?: Pool) {
    this.pool = injectedPool ?? pool;
  }

  async create(seo: Omit<SEOElements, 'id' | 'createdAt' | 'updatedAt'>): Promise<SEOElements> {
    const result = await this.pool.query(
      `INSERT INTO seo_elements
        (content_piece_id, meta_title, meta_description, primary_keyword, secondary_keywords,
         open_graph_tags, canonical_url, structured_data, readability_score, issues, reviewer_edited)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       RETURNING *`,
      [
        seo.contentPieceId,
        seo.metaTitle,
        seo.metaDescription,
        seo.primaryKeyword,
        seo.secondaryKeywords,
        JSON.stringify(seo.openGraphTags),
        seo.canonicalUrl,
        JSON.stringify(seo.structuredData),
        seo.readabilityScore,
        JSON.stringify(seo.issues),
        seo.reviewerEdited,
      ]
    );
    return this.mapRow(result.rows[0]);
  }

  async findById(id: string): Promise<SEOElements | null> {
    const result = await this.pool.query('SELECT * FROM seo_elements WHERE id = $1', [id]);
    return result.rows.length ? this.mapRow(result.rows[0]) : null;
  }

  async findByContentPieceId(contentPieceId: string): Promise<SEOElements | null> {
    const result = await this.pool.query(
      'SELECT * FROM seo_elements WHERE content_piece_id = $1',
      [contentPieceId]
    );
    return result.rows.length ? this.mapRow(result.rows[0]) : null;
  }

  async update(id: string, fields: Partial<Omit<SEOElements, 'id' | 'contentPieceId' | 'createdAt' | 'updatedAt'>>): Promise<SEOElements | null> {
    const setClauses: string[] = [];
    const params: unknown[] = [];
    let idx = 1;

    if (fields.metaTitle !== undefined) { setClauses.push(`meta_title = $${idx++}`); params.push(fields.metaTitle); }
    if (fields.metaDescription !== undefined) { setClauses.push(`meta_description = $${idx++}`); params.push(fields.metaDescription); }
    if (fields.primaryKeyword !== undefined) { setClauses.push(`primary_keyword = $${idx++}`); params.push(fields.primaryKeyword); }
    if (fields.secondaryKeywords !== undefined) { setClauses.push(`secondary_keywords = $${idx++}`); params.push(fields.secondaryKeywords); }
    if (fields.openGraphTags !== undefined) { setClauses.push(`open_graph_tags = $${idx++}`); params.push(JSON.stringify(fields.openGraphTags)); }
    if (fields.canonicalUrl !== undefined) { setClauses.push(`canonical_url = $${idx++}`); params.push(fields.canonicalUrl); }
    if (fields.structuredData !== undefined) { setClauses.push(`structured_data = $${idx++}`); params.push(JSON.stringify(fields.structuredData)); }
    if (fields.readabilityScore !== undefined) { setClauses.push(`readability_score = $${idx++}`); params.push(fields.readabilityScore); }
    if (fields.issues !== undefined) { setClauses.push(`issues = $${idx++}`); params.push(JSON.stringify(fields.issues)); }
    if (fields.reviewerEdited !== undefined) { setClauses.push(`reviewer_edited = $${idx++}`); params.push(fields.reviewerEdited); }

    if (setClauses.length === 0) return this.findById(id);

    setClauses.push(`updated_at = NOW()`);
    params.push(id);

    const result = await this.pool.query(
      `UPDATE seo_elements SET ${setClauses.join(', ')} WHERE id = $${idx} RETURNING *`,
      params
    );
    return result.rows.length ? this.mapRow(result.rows[0]) : null;
  }

  /**
   * Check if a metaTitle is already used by a published content piece.
   * Excludes the given contentPieceId (for updates to existing pieces).
   */
  async checkDuplicateMetaTitle(metaTitle: string, excludeContentPieceId?: string): Promise<boolean> {
    const result = await this.pool.query(
      `SELECT 1 FROM seo_elements se
       JOIN content_pieces cp ON cp.id = se.content_piece_id
       WHERE cp.status = 'published'
         AND se.meta_title = $1
         AND ($2::uuid IS NULL OR se.content_piece_id != $2)
       LIMIT 1`,
      [metaTitle, excludeContentPieceId ?? null]
    );
    return (result.rowCount ?? 0) > 0;
  }

  /**
   * Check if a canonicalUrl is already used by a published content piece.
   * Excludes the given contentPieceId (for updates to existing pieces).
   */
  async checkDuplicateCanonicalUrl(canonicalUrl: string, excludeContentPieceId?: string): Promise<boolean> {
    const result = await this.pool.query(
      `SELECT 1 FROM seo_elements se
       JOIN content_pieces cp ON cp.id = se.content_piece_id
       WHERE cp.status = 'published'
         AND se.canonical_url = $1
         AND ($2::uuid IS NULL OR se.content_piece_id != $2)
       LIMIT 1`,
      [canonicalUrl, excludeContentPieceId ?? null]
    );
    return (result.rowCount ?? 0) > 0;
  }

  /**
   * Check both metaTitle and canonicalUrl for duplicates among published pieces.
   * Returns an object indicating which fields have duplicates.
   */
  async checkDuplicates(
    metaTitle: string,
    canonicalUrl: string,
    excludeContentPieceId?: string
  ): Promise<{ metaTitleDuplicate: boolean; canonicalUrlDuplicate: boolean }> {
    const [metaTitleDuplicate, canonicalUrlDuplicate] = await Promise.all([
      this.checkDuplicateMetaTitle(metaTitle, excludeContentPieceId),
      this.checkDuplicateCanonicalUrl(canonicalUrl, excludeContentPieceId),
    ]);
    return { metaTitleDuplicate, canonicalUrlDuplicate };
  }

  async delete(id: string): Promise<boolean> {
    const result = await this.pool.query('DELETE FROM seo_elements WHERE id = $1', [id]);
    return (result.rowCount ?? 0) > 0;
  }

  private mapRow(row: Record<string, unknown>): SEOElements {
    return {
      id: row.id as string,
      contentPieceId: row.content_piece_id as string,
      metaTitle: row.meta_title as string,
      metaDescription: row.meta_description as string,
      primaryKeyword: row.primary_keyword as string,
      secondaryKeywords: row.secondary_keywords as string[],
      openGraphTags: (typeof row.open_graph_tags === 'string'
        ? JSON.parse(row.open_graph_tags)
        : row.open_graph_tags) as OpenGraphTags,
      canonicalUrl: row.canonical_url as string,
      structuredData: (typeof row.structured_data === 'string'
        ? JSON.parse(row.structured_data)
        : row.structured_data) as object,
      readabilityScore: row.readability_score as number,
      issues: (typeof row.issues === 'string'
        ? JSON.parse(row.issues)
        : row.issues) as SEOIssue[],
      reviewerEdited: row.reviewer_edited as boolean,
      createdAt: new Date(row.created_at as string),
      updatedAt: new Date(row.updated_at as string),
    };
  }
}
