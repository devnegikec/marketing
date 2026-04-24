import { Pool } from 'pg';
import { ContentBrief, BriefStatus } from '../types';
import pool from './db';

export class BriefRepository {
  private pool: Pool;

  constructor(injectedPool?: Pool) {
    this.pool = injectedPool ?? pool;
  }

  async create(brief: Omit<ContentBrief, 'id' | 'createdAt' | 'updatedAt'>): Promise<ContentBrief> {
    const result = await this.pool.query(
      `INSERT INTO content_briefs
        (topic, target_audience, target_keywords, tone, instructions, source_type, status, idea_id, reviewer_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        brief.topic,
        brief.targetAudience,
        brief.targetKeywords,
        brief.tone,
        brief.instructions,
        brief.sourceType,
        brief.status,
        brief.ideaId ?? null,
        brief.reviewerId,
      ]
    );
    return this.mapRow(result.rows[0]);
  }

  async findById(id: string): Promise<ContentBrief | null> {
    const result = await this.pool.query('SELECT * FROM content_briefs WHERE id = $1', [id]);
    return result.rows.length ? this.mapRow(result.rows[0]) : null;
  }

  async findAll(filters?: { status?: BriefStatus }): Promise<ContentBrief[]> {
    let query = 'SELECT * FROM content_briefs';
    const params: unknown[] = [];

    if (filters?.status) {
      query += ' WHERE status = $1';
      params.push(filters.status);
    }

    query += ' ORDER BY created_at DESC';
    const result = await this.pool.query(query, params);
    return result.rows.map((row: Record<string, unknown>) => this.mapRow(row));
  }

  async update(id: string, fields: Partial<Pick<ContentBrief, 'status' | 'topic' | 'targetAudience' | 'targetKeywords' | 'tone' | 'instructions'>>): Promise<ContentBrief | null> {
    const setClauses: string[] = [];
    const params: unknown[] = [];
    let idx = 1;

    if (fields.status !== undefined) { setClauses.push(`status = $${idx++}`); params.push(fields.status); }
    if (fields.topic !== undefined) { setClauses.push(`topic = $${idx++}`); params.push(fields.topic); }
    if (fields.targetAudience !== undefined) { setClauses.push(`target_audience = $${idx++}`); params.push(fields.targetAudience); }
    if (fields.targetKeywords !== undefined) { setClauses.push(`target_keywords = $${idx++}`); params.push(fields.targetKeywords); }
    if (fields.tone !== undefined) { setClauses.push(`tone = $${idx++}`); params.push(fields.tone); }
    if (fields.instructions !== undefined) { setClauses.push(`instructions = $${idx++}`); params.push(fields.instructions); }

    if (setClauses.length === 0) return this.findById(id);

    setClauses.push(`updated_at = NOW()`);
    params.push(id);

    const result = await this.pool.query(
      `UPDATE content_briefs SET ${setClauses.join(', ')} WHERE id = $${idx} RETURNING *`,
      params
    );
    return result.rows.length ? this.mapRow(result.rows[0]) : null;
  }

  async delete(id: string): Promise<boolean> {
    const result = await this.pool.query('DELETE FROM content_briefs WHERE id = $1', [id]);
    return (result.rowCount ?? 0) > 0;
  }

  private mapRow(row: Record<string, unknown>): ContentBrief {
    return {
      id: row.id as string,
      topic: row.topic as string,
      targetAudience: row.target_audience as string,
      targetKeywords: row.target_keywords as string[],
      tone: row.tone as string,
      instructions: row.instructions as string,
      sourceType: row.source_type as ContentBrief['sourceType'],
      status: row.status as BriefStatus,
      ideaId: row.idea_id as string | undefined,
      reviewerId: row.reviewer_id as string,
      createdAt: new Date(row.created_at as string),
      updatedAt: new Date(row.updated_at as string),
    };
  }
}
