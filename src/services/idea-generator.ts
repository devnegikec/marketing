import { ContentBrief, ContentIdea, BriefStatus } from '../types';
import { LLMClient } from './content-generator';
import { IdeaRepository, TrendCacheEntry } from '../models/idea.repository';

// ─── Trend Data Source Abstraction ──────────────────────────────────────────

export interface TrendDataSource {
  /** Unique name identifying this trend source. */
  readonly name: string;
  /** Fetch current trending topics. Returns raw trend data. */
  fetchTrends(): Promise<Record<string, unknown>>;
}

// ─── Trend Refresh Result ───────────────────────────────────────────────────

export interface TrendRefreshResult {
  sourcesRefreshed: string[];
  sourcesFailed: string[];
  trendDataAvailable: boolean;
}

// ─── Content History Entry ──────────────────────────────────────────────────

export interface ContentHistoryEntry {
  topic: string;
  targetAudience: string;
  keywords: string[];
}

// ─── Content History Provider ───────────────────────────────────────────────

export interface ContentHistoryProvider {
  /** Retrieve the user's published content history. */
  getPublishedHistory(userId: string): Promise<ContentHistoryEntry[]>;
}

// ─── Idea Generator Interface ───────────────────────────────────────────────

export interface IdeaGeneratorInterface {
  generateIdeas(userId: string): Promise<ContentIdea[]>;
  refreshTrendData(): Promise<TrendRefreshResult>;
}

// ─── Validation Helper ──────────────────────────────────────────────────────

/**
 * Validates that an array of ContentIdea objects meets output requirements:
 * - At least 10 ideas
 * - Each has non-empty topic, targetAudience, recommendedKeywords
 * - Each has relevanceScore as integer 0–100
 */
export function validateIdeaOutput(ideas: ContentIdea[]): boolean {
  if (ideas.length < 10) return false;

  return ideas.every((idea) => {
    if (!idea.topic || idea.topic.trim().length === 0) return false;
    if (!idea.targetAudience || idea.targetAudience.trim().length === 0) return false;
    if (
      !Array.isArray(idea.recommendedKeywords) ||
      idea.recommendedKeywords.length === 0 ||
      idea.recommendedKeywords.some((kw) => !kw || kw.trim().length === 0)
    ) {
      return false;
    }
    if (
      !Number.isInteger(idea.relevanceScore) ||
      idea.relevanceScore < 0 ||
      idea.relevanceScore > 100
    ) {
      return false;
    }
    return true;
  });
}

// ─── Idea-to-Brief Conversion ───────────────────────────────────────────────

/**
 * Converts a ContentIdea into a partial ContentBrief suitable for creation.
 * Maps: topic→topic, targetAudience→targetAudience, recommendedKeywords→targetKeywords.
 */
export function convertIdeaToBrief(
  idea: ContentIdea,
  reviewerId: string,
): Omit<ContentBrief, 'id' | 'createdAt' | 'updatedAt'> {
  return {
    topic: idea.topic,
    targetAudience: idea.targetAudience,
    targetKeywords: [...idea.recommendedKeywords],
    tone: 'informative',
    instructions: '',
    sourceType: 'idea',
    status: BriefStatus.Pending,
    ideaId: idea.id,
    reviewerId,
  };
}

// ─── Idea Sorting ───────────────────────────────────────────────────────────

/**
 * Sorts ideas by the specified field:
 * - relevanceScore: descending (highest first)
 * - createdAt: most recent first
 * - category: alphabetical ascending
 */
export function sortIdeas(
  ideas: ContentIdea[],
  sortBy: 'relevanceScore' | 'createdAt' | 'category',
): ContentIdea[] {
  const sorted = [...ideas];
  switch (sortBy) {
    case 'relevanceScore':
      sorted.sort((a, b) => b.relevanceScore - a.relevanceScore);
      break;
    case 'createdAt':
      sorted.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      break;
    case 'category':
      sorted.sort((a, b) => a.category.localeCompare(b.category));
      break;
  }
  return sorted;
}

// ─── LLM Response Parser ────────────────────────────────────────────────────

/**
 * Parse the LLM response into ContentIdea objects.
 * Expected format: one idea per line as JSON objects in a JSON array.
 */
function parseIdeasFromLLMResponse(response: string): Omit<ContentIdea, 'id' | 'createdAt' | 'convertedToBrief'>[] {
  try {
    // Try to extract a JSON array from the response
    const jsonMatch = response.match(/\[[\s\S]*\]/);
    if (!jsonMatch) return [];

    const parsed = JSON.parse(jsonMatch[0]);
    if (!Array.isArray(parsed)) return [];

    return parsed.map((item: Record<string, unknown>) => ({
      topic: String(item.topic ?? ''),
      targetAudience: String(item.targetAudience ?? ''),
      recommendedKeywords: Array.isArray(item.recommendedKeywords)
        ? item.recommendedKeywords.map(String)
        : [],
      relevanceScore: Math.round(Math.min(100, Math.max(0, Number(item.relevanceScore ?? 0)))),
      trendSource: item.trendSource ? String(item.trendSource) : undefined,
      category: String(item.category ?? 'general'),
    }));
  } catch {
    return [];
  }
}

// ─── Idea Generator Implementation ─────────────────────────────────────────

const TREND_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export class IdeaGenerator implements IdeaGeneratorInterface {
  constructor(
    private readonly llmClient: LLMClient,
    private readonly ideaRepository: IdeaRepository,
    private readonly trendSources: TrendDataSource[],
    private readonly historyProvider: ContentHistoryProvider,
  ) {}

  async generateIdeas(userId: string): Promise<ContentIdea[]> {
    // 1. Analyze user's published content history
    const history = await this.historyProvider.getPublishedHistory(userId);

    // 2. Retrieve cached trend data (if available)
    const trendData = await this.getAvailableTrendData();

    // 3. Build prompt and call LLM
    const prompt = this.buildIdeaPrompt(history, trendData);
    const response = await this.llmClient.complete(prompt);

    // 4. Parse LLM response into ideas
    const rawIdeas = parseIdeasFromLLMResponse(response);

    // 5. Persist and return ideas
    const ideas: ContentIdea[] = [];
    for (const raw of rawIdeas) {
      const created = await this.ideaRepository.createIdea({
        ...raw,
        convertedToBrief: false,
      });
      ideas.push(created);
    }

    // Sort by relevance score descending before returning
    return sortIdeas(ideas, 'relevanceScore');
  }

  async refreshTrendData(): Promise<TrendRefreshResult> {
    const sourcesRefreshed: string[] = [];
    const sourcesFailed: string[] = [];

    for (const source of this.trendSources) {
      try {
        const trendData = await source.fetchTrends();
        const now = new Date();
        await this.ideaRepository.upsertTrendCache({
          source: source.name,
          trendData,
          fetchedAt: now,
          expiresAt: new Date(now.getTime() + TREND_CACHE_TTL_MS),
        });
        sourcesRefreshed.push(source.name);
      } catch {
        sourcesFailed.push(source.name);
      }
    }

    return {
      sourcesRefreshed,
      sourcesFailed,
      trendDataAvailable: sourcesRefreshed.length > 0,
    };
  }

  // ─── Private Helpers ────────────────────────────────────────────────

  private async getAvailableTrendData(): Promise<TrendCacheEntry[]> {
    try {
      return await this.ideaRepository.findValidTrendCaches();
    } catch {
      // If trend cache is unavailable, fall back to empty (content-history-only)
      return [];
    }
  }

  private buildIdeaPrompt(
    history: ContentHistoryEntry[],
    trendData: TrendCacheEntry[],
  ): string {
    const parts: string[] = [
      'Generate a ranked list of at least 10 content ideas as a JSON array.',
      'Each idea should be a JSON object with these fields:',
      '  topic (string), targetAudience (string), recommendedKeywords (string[]),',
      '  relevanceScore (integer 0-100), trendSource (string or null), category (string)',
      '',
    ];

    if (history.length > 0) {
      parts.push('The user has previously published content on these themes:');
      for (const entry of history.slice(0, 20)) {
        parts.push(`- Topic: ${entry.topic}, Audience: ${entry.targetAudience}, Keywords: ${entry.keywords.join(', ')}`);
      }
      parts.push('');
    }

    if (trendData.length > 0) {
      parts.push('Current trending data from external sources:');
      for (const cache of trendData) {
        parts.push(`- Source: ${cache.source}, Data: ${JSON.stringify(cache.trendData)}`);
      }
      parts.push('');
    } else {
      parts.push('Note: Trend data is currently unavailable. Generate ideas based on content history only.');
      parts.push('');
    }

    parts.push(
      'Return ONLY a JSON array of idea objects. Rank by relevanceScore descending.',
      'Ensure each idea has a non-empty topic, targetAudience, at least one recommendedKeyword,',
      'and a relevanceScore integer between 0 and 100.',
    );

    return parts.join('\n');
  }
}
