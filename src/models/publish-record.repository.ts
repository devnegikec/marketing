import { Pool } from 'pg';
import pool from './db';

export interface PublishRecord {
  id: string;
  contentPieceId: string;
  publishedUrl: string | null;
  httpStatus: number | null;
  attemptNumber: number;
  success: boolean;
  error: string | null;
  createdAt: Date;
}

export class PublishRecordRepository {
  private pool: Pool;

  constructor(injectedPool?: Pool) {
    this.pool = injectedPool ?? pool;
  }

  async create(record: Omit<PublishRecord, 'id' | 'createdAt'>): Promise<PublishRecord> {
    const result = await this.pool.query(
      `INSERT INTO publish_records
        (content_piece_id, published_url, http_status, attempt_number, success, error)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [
        record.contentPieceId,
        record.publishedUrl,
        record.httpStatus,
        record.attemptNumber,
        record.success,
        record.error,
      ]
    );
    return this.mapRow(result.rows[0]);
  }

  async findByContentPieceId(contentPieceId: string): Promise<PublishRecord[]> {
    const result = await this.pool.query(
      'SELECT * FROM publish_records WHERE content_piece_id = $1 ORDER BY attempt_number',
      [contentPieceId]
    );
    return result.rows.map((row: Record<string, unknown>) => this.mapRow(row));
  }

  async getLatestAttempt(contentPieceId: string): Promise<PublishRecord | null> {
    const result = await this.pool.query(
      'SELECT * FROM publish_records WHERE content_piece_id = $1 ORDER BY attempt_number DESC LIMIT 1',
      [contentPieceId]
    );
    return result.rows.length ? this.mapRow(result.rows[0]) : null;
  }

  async countAttempts(contentPieceId: string): Promise<number> {
    const result = await this.pool.query(
      'SELECT COUNT(*)::int as count FROM publish_records WHERE content_piece_id = $1',
      [contentPieceId]
    );
    return result.rows[0].count as number;
  }

  async findSuccessful(): Promise<PublishRecord[]> {
    const result = await this.pool.query(
      'SELECT * FROM publish_records WHERE success = TRUE ORDER BY created_at DESC'
    );
    return result.rows.map((row: Record<string, unknown>) => this.mapRow(row));
  }

  private mapRow(row: Record<string, unknown>): PublishRecord {
    return {
      id: row.id as string,
      contentPieceId: row.content_piece_id as string,
      publishedUrl: row.published_url as string | null,
      httpStatus: row.http_status as number | null,
      attemptNumber: row.attempt_number as number,
      success: row.success as boolean,
      error: row.error as string | null,
      createdAt: new Date(row.created_at as string),
    };
  }
}
