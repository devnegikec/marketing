import { Pool } from 'pg';
import { ContentIdea } from '../types';
import pool from './db';

export interface TrendCacheEntry {
  id: string;
  source: string;
  trendData: Record<string, unknown>;
  fetchedAt: Date;
  expiresAt: Date;
}

export class IdeaRepository {
  private pool: Pool;

  constructor(injectedPool?: Pool) {
    this.pool = injectedPool ?? pool;
  }

  // ─── Content Ideas ──────────────────────────────────────────────────

  async createIdea(idea: Omit<ContentIdea, 'id' | 'createdAt'>): Promise<ContentIdea> {
    const result = await this.pool.query(
      `INSERT INTO content_ideas
        (topic, target_audience, recommended_keywords, relevance_score, trend_source, category, converted_to_brief)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        idea.topic,
        idea.targetAudience,
        idea.recommendedKeywords,
        idea.relevanceScore,
        idea.trendSource ?? null,
        idea.category,
        idea.convertedToBrief,
      ]
    );
    return this.mapIdeaRow(result.rows[0]);
  }

  async findIdeaById(id: string): Promise<ContentIdea | null> {
    const result = await this.pool.query('SELECT * FROM content_ideas WHERE id = $1', [id]);
    return result.rows.length ? this.mapIdeaRow(result.rows[0]) : null;
  }

  async findIdeas(options?: {
    sortBy?: 'relevance_score' | 'created_at' | 'category';
    convertedToBrief?: boolean;
  }): Promise<ContentIdea[]> {
    let query = 'SELECT * FROM content_ideas';
    const params: unknown[] = [];

    if (options?.convertedToBrief !== undefined) {
      query += ' WHERE converted_to_brief = $1';
      params.push(options.convertedToBrief);
    }

    switch (options?.sortBy) {
      case 'relevance_score':
        query += ' ORDER BY relevance_score DESC';
        break;
      case 'created_at':
        query += ' ORDER BY created_at DESC';
        break;
      case 'category':
        query += ' ORDER BY category ASC';
        break;
      default:
        query += ' ORDER BY relevance_score DESC';
    }

    const result = await this.pool.query(query, params);
    return result.rows.map((row: Record<string, unknown>) => this.mapIdeaRow(row));
  }

  async markConvertedToBrief(id: string): Promise<ContentIdea | null> {
    const result = await this.pool.query(
      'UPDATE content_ideas SET converted_to_brief = TRUE WHERE id = $1 RETURNING *',
      [id]
    );
    return result.rows.length ? this.mapIdeaRow(result.rows[0]) : null;
  }

  async deleteIdea(id: string): Promise<boolean> {
    const result = await this.pool.query('DELETE FROM content_ideas WHERE id = $1', [id]);
    return (result.rowCount ?? 0) > 0;
  }

  // ─── Trend Cache ────────────────────────────────────────────────────

  async upsertTrendCache(entry: Omit<TrendCacheEntry, 'id'>): Promise<TrendCacheEntry> {
    // Delete existing entry for this source, then insert fresh
    await this.pool.query('DELETE FROM trend_cache WHERE source = $1', [entry.source]);
    const result = await this.pool.query(
      `INSERT INTO trend_cache (source, trend_data, fetched_at, expires_at)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [
        entry.source,
        JSON.stringify(entry.trendData),
        entry.fetchedAt,
        entry.expiresAt,
      ]
    );
    return this.mapTrendRow(result.rows[0]);
  }

  async findTrendCacheBySource(source: string): Promise<TrendCacheEntry | null> {
    const result = await this.pool.query(
      'SELECT * FROM trend_cache WHERE source = $1',
      [source]
    );
    return result.rows.length ? this.mapTrendRow(result.rows[0]) : null;
  }

  async findValidTrendCaches(): Promise<TrendCacheEntry[]> {
    const result = await this.pool.query(
      'SELECT * FROM trend_cache WHERE expires_at > NOW() ORDER BY fetched_at DESC'
    );
    return result.rows.map((row: Record<string, unknown>) => this.mapTrendRow(row));
  }

  async deleteExpiredTrendCaches(): Promise<number> {
    const result = await this.pool.query('DELETE FROM trend_cache WHERE expires_at <= NOW()');
    return result.rowCount ?? 0;
  }

  // ─── Mappers ────────────────────────────────────────────────────────

  private mapIdeaRow(row: Record<string, unknown>): ContentIdea {
    return {
      id: row.id as string,
      topic: row.topic as string,
      targetAudience: row.target_audience as string,
      recommendedKeywords: row.recommended_keywords as string[],
      relevanceScore: row.relevance_score as number,
      trendSource: row.trend_source as string | undefined,
      category: row.category as string,
      convertedToBrief: row.converted_to_brief as boolean,
      createdAt: new Date(row.created_at as string),
    };
  }

  private mapTrendRow(row: Record<string, unknown>): TrendCacheEntry {
    return {
      id: row.id as string,
      source: row.source as string,
      trendData: (typeof row.trend_data === 'string'
        ? JSON.parse(row.trend_data)
        : row.trend_data) as Record<string, unknown>,
      fetchedAt: new Date(row.fetched_at as string),
      expiresAt: new Date(row.expires_at as string),
    };
  }
}
