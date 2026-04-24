import { Pool } from 'pg';
import { PipelineEvent, PipelineStage } from '../types';
import pool from './db';

export class PipelineEventRepository {
  private pool: Pool;

  constructor(injectedPool?: Pool) {
    this.pool = injectedPool ?? pool;
  }

  async create(event: Omit<PipelineEvent, 'id' | 'createdAt'>): Promise<PipelineEvent> {
    const result = await this.pool.query(
      `INSERT INTO pipeline_events (content_piece_id, stage, event_type, details)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [
        event.contentPieceId,
        event.stage,
        event.eventType,
        JSON.stringify(event.details),
      ]
    );
    return this.mapRow(result.rows[0]);
  }

  async findByContentPieceId(contentPieceId: string): Promise<PipelineEvent[]> {
    const result = await this.pool.query(
      'SELECT * FROM pipeline_events WHERE content_piece_id = $1 ORDER BY created_at',
      [contentPieceId]
    );
    return result.rows.map((row: Record<string, unknown>) => this.mapRow(row));
  }

  async findByStage(stage: PipelineStage): Promise<PipelineEvent[]> {
    const result = await this.pool.query(
      'SELECT * FROM pipeline_events WHERE stage = $1 ORDER BY created_at DESC',
      [stage]
    );
    return result.rows.map((row: Record<string, unknown>) => this.mapRow(row));
  }

  async findByEventType(eventType: PipelineEvent['eventType']): Promise<PipelineEvent[]> {
    const result = await this.pool.query(
      'SELECT * FROM pipeline_events WHERE event_type = $1 ORDER BY created_at DESC',
      [eventType]
    );
    return result.rows.map((row: Record<string, unknown>) => this.mapRow(row));
  }

  private mapRow(row: Record<string, unknown>): PipelineEvent {
    return {
      id: row.id as string,
      contentPieceId: row.content_piece_id as string,
      stage: row.stage as PipelineStage,
      eventType: row.event_type as PipelineEvent['eventType'],
      details: (typeof row.details === 'string'
        ? JSON.parse(row.details)
        : row.details) as Record<string, unknown>,
      createdAt: new Date(row.created_at as string),
    };
  }
}
