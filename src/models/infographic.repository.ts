import { Pool } from 'pg';
import { InfographicOption } from '../types';
import pool from './db';

export class InfographicRepository {
  private pool: Pool;

  constructor(injectedPool?: Pool) {
    this.pool = injectedPool ?? pool;
  }

  async create(option: Omit<InfographicOption, 'id' | 'createdAt'>): Promise<InfographicOption> {
    const result = await this.pool.query(
      `INSERT INTO infographic_options
        (content_piece_id, image_url, format, description, data_points, selected, manual_upload)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        option.contentPieceId,
        option.imageUrl,
        option.format,
        option.description,
        option.dataPoints,
        option.selected,
        option.manualUpload,
      ]
    );
    return this.mapRow(result.rows[0]);
  }

  async findById(id: string): Promise<InfographicOption | null> {
    const result = await this.pool.query('SELECT * FROM infographic_options WHERE id = $1', [id]);
    return result.rows.length ? this.mapRow(result.rows[0]) : null;
  }

  async findByContentPieceId(contentPieceId: string): Promise<InfographicOption[]> {
    const result = await this.pool.query(
      'SELECT * FROM infographic_options WHERE content_piece_id = $1 ORDER BY created_at',
      [contentPieceId]
    );
    return result.rows.map((row: Record<string, unknown>) => this.mapRow(row));
  }

  async findSelected(contentPieceId: string): Promise<InfographicOption[]> {
    const result = await this.pool.query(
      'SELECT * FROM infographic_options WHERE content_piece_id = $1 AND selected = TRUE ORDER BY created_at',
      [contentPieceId]
    );
    return result.rows.map((row: Record<string, unknown>) => this.mapRow(row));
  }

  async selectOptions(contentPieceId: string, selectedIds: string[]): Promise<void> {
    // Deselect all for this piece first
    await this.pool.query(
      'UPDATE infographic_options SET selected = FALSE WHERE content_piece_id = $1',
      [contentPieceId]
    );
    // Select the chosen ones
    if (selectedIds.length > 0) {
      await this.pool.query(
        'UPDATE infographic_options SET selected = TRUE WHERE content_piece_id = $1 AND id = ANY($2)',
        [contentPieceId, selectedIds]
      );
    }
  }

  async delete(id: string): Promise<boolean> {
    const result = await this.pool.query('DELETE FROM infographic_options WHERE id = $1', [id]);
    return (result.rowCount ?? 0) > 0;
  }

  async deleteByContentPieceId(contentPieceId: string): Promise<number> {
    const result = await this.pool.query(
      'DELETE FROM infographic_options WHERE content_piece_id = $1',
      [contentPieceId]
    );
    return result.rowCount ?? 0;
  }

  private mapRow(row: Record<string, unknown>): InfographicOption {
    return {
      id: row.id as string,
      contentPieceId: row.content_piece_id as string,
      imageUrl: row.image_url as string,
      format: row.format as 'png' | 'svg',
      description: row.description as string,
      dataPoints: row.data_points as string[],
      selected: row.selected as boolean,
      manualUpload: row.manual_upload as boolean,
      createdAt: new Date(row.created_at as string),
    };
  }
}
