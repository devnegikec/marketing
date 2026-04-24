import { Pool } from 'pg';
import { ContentPiece, ContentPieceStatus } from '../types';
import pool from './db';

/** Valid state machine transitions for ContentPiece status. */
const VALID_TRANSITIONS: Record<ContentPieceStatus, ContentPieceStatus[]> = {
  [ContentPieceStatus.Queued]: [ContentPieceStatus.Generating],
  [ContentPieceStatus.Generating]: [ContentPieceStatus.ContentReady, ContentPieceStatus.Failed],
  [ContentPieceStatus.ContentReady]: [ContentPieceStatus.ProcessingParallel],
  [ContentPieceStatus.ProcessingParallel]: [ContentPieceStatus.ReadyForReview, ContentPieceStatus.Failed],
  [ContentPieceStatus.ReadyForReview]: [ContentPieceStatus.InReview],
  [ContentPieceStatus.InReview]: [ContentPieceStatus.Approved, ContentPieceStatus.Rejected, ContentPieceStatus.RevisionRequested],
  [ContentPieceStatus.RevisionRequested]: [ContentPieceStatus.Generating],
  [ContentPieceStatus.Approved]: [ContentPieceStatus.Publishing],
  [ContentPieceStatus.Publishing]: [ContentPieceStatus.Published, ContentPieceStatus.Failed],
  [ContentPieceStatus.Published]: [],
  [ContentPieceStatus.Failed]: [ContentPieceStatus.Publishing],
  [ContentPieceStatus.Rejected]: [],
};

export class ContentPieceRepository {
  private pool: Pool;

  constructor(injectedPool?: Pool) {
    this.pool = injectedPool ?? pool;
  }

  async create(piece: Omit<ContentPiece, 'id' | 'createdAt' | 'updatedAt'>): Promise<ContentPiece> {
    const result = await this.pool.query(
      `INSERT INTO content_pieces
        (brief_id, status, title, introduction, sections, conclusion, raw_text, content_hash,
         reviewer_id, generation_started_at, generation_completed_at, review_started_at,
         review_completed_at, published_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       RETURNING *`,
      [
        piece.briefId,
        piece.status,
        piece.title,
        piece.introduction,
        JSON.stringify(piece.sections),
        piece.conclusion,
        piece.rawText,
        piece.contentHash,
        piece.reviewerId ?? null,
        piece.generationStartedAt ?? null,
        piece.generationCompletedAt ?? null,
        piece.reviewStartedAt ?? null,
        piece.reviewCompletedAt ?? null,
        piece.publishedAt ?? null,
      ]
    );
    return this.mapRow(result.rows[0]);
  }

  async findById(id: string): Promise<ContentPiece | null> {
    const result = await this.pool.query('SELECT * FROM content_pieces WHERE id = $1', [id]);
    return result.rows.length ? this.mapRow(result.rows[0]) : null;
  }

  async findByStatus(status: ContentPieceStatus): Promise<ContentPiece[]> {
    const result = await this.pool.query(
      'SELECT * FROM content_pieces WHERE status = $1 ORDER BY created_at DESC',
      [status]
    );
    return result.rows.map((row: Record<string, unknown>) => this.mapRow(row));
  }

  async findByBriefId(briefId: string): Promise<ContentPiece[]> {
    const result = await this.pool.query(
      'SELECT * FROM content_pieces WHERE brief_id = $1 ORDER BY created_at DESC',
      [briefId]
    );
    return result.rows.map((row: Record<string, unknown>) => this.mapRow(row));
  }

  /**
   * Transition a content piece to a new status, enforcing the state machine.
   * Automatically updates relevant timestamps based on the transition.
   * Throws if the transition is invalid.
   */
  async transitionStatus(id: string, newStatus: ContentPieceStatus): Promise<ContentPiece> {
    const piece = await this.findById(id);
    if (!piece) throw new Error(`ContentPiece ${id} not found`);

    const allowed = VALID_TRANSITIONS[piece.status];
    if (!allowed.includes(newStatus)) {
      throw new Error(
        `Invalid status transition: ${piece.status} → ${newStatus}. Allowed: [${allowed.join(', ')}]`
      );
    }

    const timestampUpdates = this.getTimestampUpdates(newStatus);
    const setClauses = [`status = $1`, `updated_at = NOW()`, ...timestampUpdates.clauses];
    const params: unknown[] = [newStatus, ...timestampUpdates.params];
    params.push(id);

    const result = await this.pool.query(
      `UPDATE content_pieces SET ${setClauses.join(', ')} WHERE id = $${params.length} RETURNING *`,
      params
    );
    return this.mapRow(result.rows[0]);
  }

  async updateContent(id: string, content: {
    title?: string;
    introduction?: string;
    sections?: { heading: string; body: string }[];
    conclusion?: string;
    rawText?: string;
    contentHash?: string;
  }): Promise<ContentPiece | null> {
    const setClauses: string[] = [];
    const params: unknown[] = [];
    let idx = 1;

    if (content.title !== undefined) { setClauses.push(`title = $${idx++}`); params.push(content.title); }
    if (content.introduction !== undefined) { setClauses.push(`introduction = $${idx++}`); params.push(content.introduction); }
    if (content.sections !== undefined) { setClauses.push(`sections = $${idx++}`); params.push(JSON.stringify(content.sections)); }
    if (content.conclusion !== undefined) { setClauses.push(`conclusion = $${idx++}`); params.push(content.conclusion); }
    if (content.rawText !== undefined) { setClauses.push(`raw_text = $${idx++}`); params.push(content.rawText); }
    if (content.contentHash !== undefined) { setClauses.push(`content_hash = $${idx++}`); params.push(content.contentHash); }

    if (setClauses.length === 0) return this.findById(id);

    setClauses.push(`updated_at = NOW()`);
    params.push(id);

    const result = await this.pool.query(
      `UPDATE content_pieces SET ${setClauses.join(', ')} WHERE id = $${idx} RETURNING *`,
      params
    );
    return result.rows.length ? this.mapRow(result.rows[0]) : null;
  }

  async assignReviewer(id: string, reviewerId: string): Promise<ContentPiece | null> {
    const result = await this.pool.query(
      `UPDATE content_pieces SET reviewer_id = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
      [reviewerId, id]
    );
    return result.rows.length ? this.mapRow(result.rows[0]) : null;
  }

  async delete(id: string): Promise<boolean> {
    const result = await this.pool.query('DELETE FROM content_pieces WHERE id = $1', [id]);
    return (result.rowCount ?? 0) > 0;
  }

  async countByStatus(): Promise<Record<string, number>> {
    const result = await this.pool.query(
      'SELECT status, COUNT(*)::int as count FROM content_pieces GROUP BY status'
    );
    const counts: Record<string, number> = {};
    for (const row of result.rows) {
      counts[row.status as string] = row.count as number;
    }
    return counts;
  }

  private getTimestampUpdates(newStatus: ContentPieceStatus): { clauses: string[]; params: unknown[] } {
    const clauses: string[] = [];
    const params: unknown[] = [];
    // Parameter indices start at $2 because $1 is the new status
    let idx = 2;

    switch (newStatus) {
      case ContentPieceStatus.Generating:
        clauses.push(`generation_started_at = $${idx++}`);
        params.push(new Date());
        break;
      case ContentPieceStatus.ContentReady:
        clauses.push(`generation_completed_at = $${idx++}`);
        params.push(new Date());
        break;
      case ContentPieceStatus.InReview:
        clauses.push(`review_started_at = $${idx++}`);
        params.push(new Date());
        break;
      case ContentPieceStatus.Approved:
      case ContentPieceStatus.Rejected:
      case ContentPieceStatus.RevisionRequested:
        clauses.push(`review_completed_at = $${idx++}`);
        params.push(new Date());
        break;
      case ContentPieceStatus.Published:
        clauses.push(`published_at = $${idx++}`);
        params.push(new Date());
        break;
    }

    return { clauses, params };
  }

  private mapRow(row: Record<string, unknown>): ContentPiece {
    return {
      id: row.id as string,
      briefId: row.brief_id as string,
      status: row.status as ContentPieceStatus,
      title: row.title as string,
      introduction: row.introduction as string,
      sections: (typeof row.sections === 'string' ? JSON.parse(row.sections) : row.sections) as { heading: string; body: string }[],
      conclusion: row.conclusion as string,
      rawText: row.raw_text as string,
      contentHash: row.content_hash as string,
      reviewerId: row.reviewer_id as string | undefined,
      generationStartedAt: row.generation_started_at ? new Date(row.generation_started_at as string) : undefined,
      generationCompletedAt: row.generation_completed_at ? new Date(row.generation_completed_at as string) : undefined,
      reviewStartedAt: row.review_started_at ? new Date(row.review_started_at as string) : undefined,
      reviewCompletedAt: row.review_completed_at ? new Date(row.review_completed_at as string) : undefined,
      publishedAt: row.published_at ? new Date(row.published_at as string) : undefined,
      createdAt: new Date(row.created_at as string),
      updatedAt: new Date(row.updated_at as string),
    };
  }
}
