import {
  GeneratedContent,
  SEOElements,
  OpenGraphTags,
  SEOIssue,
} from '../types';
import { LLMClient } from './content-generator';

// ─── Duplicate Check Interfaces ─────────────────────────────────────────────

export interface DuplicateCheckResult {
  hasDuplicates: boolean;
  metaTitleDuplicate: boolean;
  canonicalUrlDuplicate: boolean;
  alternatives?: {
    metaTitle?: string;
    canonicalUrl?: string;
  };
}

export interface ReadabilityResult {
  score: number;
  issues: SEOIssue[];
}

/**
 * Injectable dependency for querying existing published SEO data.
 */
export interface SEODuplicateStore {
  getPublishedSEOEntries(): Promise<{ metaTitle: string; canonicalUrl: string }[]>;
}

// ─── SEO Optimizer Interface ────────────────────────────────────────────────

export interface SEOOptimizerInterface {
  optimize(content: GeneratedContent): Promise<SEOElements>;
  checkDuplicates(seoElements: SEOElements): Promise<DuplicateCheckResult>;
  calculateReadabilityScore(content: string): Promise<ReadabilityResult>;
}

// ─── Pure Validation Function ───────────────────────────────────────────────

/**
 * Validates that an SEOElements object has all required fields populated.
 * - metaTitle non-empty
 * - metaDescription non-empty
 * - canonicalUrl non-empty
 * - primaryKeyword non-empty
 * - secondaryKeywords has ≥5 entries
 * - structuredData is a non-null object
 * - readabilityScore is a finite number
 */
export function validateSEOOutput(seo: SEOElements): boolean {
  if (!seo.metaTitle || seo.metaTitle.trim().length === 0) return false;
  if (!seo.metaDescription || seo.metaDescription.trim().length === 0) return false;
  if (!seo.canonicalUrl || seo.canonicalUrl.trim().length === 0) return false;
  if (!seo.primaryKeyword || seo.primaryKeyword.trim().length === 0) return false;
  if (!Array.isArray(seo.secondaryKeywords) || seo.secondaryKeywords.length < 5) return false;
  if (seo.structuredData === null || seo.structuredData === undefined || typeof seo.structuredData !== 'object') return false;
  if (typeof seo.readabilityScore !== 'number' || !Number.isFinite(seo.readabilityScore)) return false;
  return true;
}

// ─── Pure Duplicate Check Function ──────────────────────────────────────────

/**
 * Pure function that checks for metaTitle and canonicalUrl collisions
 * between a new SEO entry and a list of existing published entries.
 */
export function checkSEODuplicates(
  newSeo: { metaTitle: string; canonicalUrl: string },
  existingPublished: { metaTitle: string; canonicalUrl: string }[],
): { metaTitleDuplicate: boolean; canonicalUrlDuplicate: boolean } {
  let metaTitleDuplicate = false;
  let canonicalUrlDuplicate = false;

  for (const existing of existingPublished) {
    if (existing.metaTitle === newSeo.metaTitle) {
      metaTitleDuplicate = true;
    }
    if (existing.canonicalUrl === newSeo.canonicalUrl) {
      canonicalUrlDuplicate = true;
    }
    if (metaTitleDuplicate && canonicalUrlDuplicate) break;
  }

  return { metaTitleDuplicate, canonicalUrlDuplicate };
}

// ─── Readability Helpers ────────────────────────────────────────────────────

/**
 * Count the number of syllables in a word using a simple heuristic.
 */
function countSyllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (w.length <= 2) return w.length > 0 ? 1 : 0;

  let count = 0;
  const vowels = 'aeiouy';
  let prevVowel = false;

  for (let i = 0; i < w.length; i++) {
    const isVowel = vowels.includes(w[i]);
    if (isVowel && !prevVowel) {
      count++;
    }
    prevVowel = isVowel;
  }

  // Silent 'e' at end
  if (w.endsWith('e') && count > 1) {
    count--;
  }

  return Math.max(count, 1);
}

/**
 * Split text into sentences using basic punctuation rules.
 */
function countSentences(text: string): number {
  const sentences = text.split(/[.!?]+/).filter((s) => s.trim().length > 0);
  return Math.max(sentences.length, 1);
}

/**
 * Split text into words.
 */
function getWords(text: string): string[] {
  return text.split(/\s+/).filter((w) => w.length > 0);
}

/**
 * Compute Flesch-Kincaid readability score.
 * Score ranges roughly 0-100; higher = easier to read.
 * Formula: 206.835 - 1.015 * (words/sentences) - 84.6 * (syllables/words)
 */
export function computeFleschKincaid(text: string): number {
  const words = getWords(text);
  const wordCount = words.length;
  if (wordCount === 0) return 0;

  const sentenceCount = countSentences(text);
  const syllableCount = words.reduce((sum, w) => sum + countSyllables(w), 0);

  const score =
    206.835 -
    1.015 * (wordCount / sentenceCount) -
    84.6 * (syllableCount / wordCount);

  return Math.round(score * 100) / 100;
}

/**
 * Analyze readability and flag issues.
 */
function analyzeReadability(text: string): ReadabilityResult {
  const score = computeFleschKincaid(text);
  const issues: SEOIssue[] = [];

  if (score < 30) {
    issues.push({
      type: 'readability',
      message: 'Content is very difficult to read (score < 30). Consider simplifying language.',
      severity: 'error',
    });
  } else if (score < 50) {
    issues.push({
      type: 'readability',
      message: 'Content is fairly difficult to read (score < 50). Consider shorter sentences.',
      severity: 'warning',
    });
  }

  const words = getWords(text);
  const sentenceCount = countSentences(text);
  const avgWordsPerSentence = words.length / sentenceCount;

  if (avgWordsPerSentence > 25) {
    issues.push({
      type: 'sentence_length',
      message: `Average sentence length is ${Math.round(avgWordsPerSentence)} words. Aim for under 25.`,
      severity: 'warning',
    });
  }

  return { score, issues };
}

// ─── LLM Response Parser for SEO ────────────────────────────────────────────

interface ParsedSEOResponse {
  metaTitle: string;
  metaDescription: string;
  primaryKeyword: string;
  secondaryKeywords: string[];
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  ogUrl: string;
  ogType: string;
  canonicalUrl: string;
  structuredData: object;
}

function parseSEOResponse(response: string): ParsedSEOResponse {
  // Try JSON parse first
  try {
    const parsed = JSON.parse(response);
    return {
      metaTitle: parsed.metaTitle ?? '',
      metaDescription: parsed.metaDescription ?? '',
      primaryKeyword: parsed.primaryKeyword ?? '',
      secondaryKeywords: Array.isArray(parsed.secondaryKeywords) ? parsed.secondaryKeywords : [],
      ogTitle: parsed.ogTitle ?? parsed.openGraphTags?.ogTitle ?? '',
      ogDescription: parsed.ogDescription ?? parsed.openGraphTags?.ogDescription ?? '',
      ogImage: parsed.ogImage ?? parsed.openGraphTags?.ogImage ?? '',
      ogUrl: parsed.ogUrl ?? parsed.openGraphTags?.ogUrl ?? '',
      ogType: parsed.ogType ?? parsed.openGraphTags?.ogType ?? 'article',
      canonicalUrl: parsed.canonicalUrl ?? '',
      structuredData: parsed.structuredData ?? {},
    };
  } catch {
    // Fallback: line-based parsing
    return parseLineBasedSEO(response);
  }
}

function parseLineBasedSEO(response: string): ParsedSEOResponse {
  const result: ParsedSEOResponse = {
    metaTitle: '',
    metaDescription: '',
    primaryKeyword: '',
    secondaryKeywords: [],
    ogTitle: '',
    ogDescription: '',
    ogImage: '',
    ogUrl: '',
    ogType: 'article',
    canonicalUrl: '',
    structuredData: {},
  };

  const lines = response.split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('META_TITLE:')) {
      result.metaTitle = trimmed.slice('META_TITLE:'.length).trim();
    } else if (trimmed.startsWith('META_DESCRIPTION:')) {
      result.metaDescription = trimmed.slice('META_DESCRIPTION:'.length).trim();
    } else if (trimmed.startsWith('PRIMARY_KEYWORD:')) {
      result.primaryKeyword = trimmed.slice('PRIMARY_KEYWORD:'.length).trim();
    } else if (trimmed.startsWith('SECONDARY_KEYWORDS:')) {
      result.secondaryKeywords = trimmed
        .slice('SECONDARY_KEYWORDS:'.length)
        .split(',')
        .map((k) => k.trim())
        .filter((k) => k.length > 0);
    } else if (trimmed.startsWith('CANONICAL_URL:')) {
      result.canonicalUrl = trimmed.slice('CANONICAL_URL:'.length).trim();
    } else if (trimmed.startsWith('OG_TITLE:')) {
      result.ogTitle = trimmed.slice('OG_TITLE:'.length).trim();
    } else if (trimmed.startsWith('OG_DESCRIPTION:')) {
      result.ogDescription = trimmed.slice('OG_DESCRIPTION:'.length).trim();
    } else if (trimmed.startsWith('OG_IMAGE:')) {
      result.ogImage = trimmed.slice('OG_IMAGE:'.length).trim();
    } else if (trimmed.startsWith('OG_URL:')) {
      result.ogUrl = trimmed.slice('OG_URL:'.length).trim();
    } else if (trimmed.startsWith('OG_TYPE:')) {
      result.ogType = trimmed.slice('OG_TYPE:'.length).trim();
    } else if (trimmed.startsWith('STRUCTURED_DATA:')) {
      try {
        result.structuredData = JSON.parse(trimmed.slice('STRUCTURED_DATA:'.length).trim());
      } catch {
        result.structuredData = {};
      }
    }
  }

  return result;
}

// ─── Prompt Builder ─────────────────────────────────────────────────────────

function buildSEOPrompt(content: GeneratedContent): string {
  return [
    'Generate SEO elements for the following content.',
    '',
    `Title: ${content.title}`,
    `Introduction: ${content.introduction}`,
    `Sections: ${content.sections.map((s) => s.heading).join(', ')}`,
    `Conclusion: ${content.conclusion}`,
    '',
    'Respond in JSON format with these fields:',
    '- metaTitle: string (compelling, under 60 chars)',
    '- metaDescription: string (under 160 chars)',
    '- primaryKeyword: string',
    '- secondaryKeywords: string[] (at least 5)',
    '- ogTitle: string',
    '- ogDescription: string',
    '- ogImage: string (suggested image URL or placeholder)',
    '- ogUrl: string',
    '- ogType: string (default "article")',
    '- canonicalUrl: string',
    '- structuredData: object (JSON-LD for Article type)',
  ].join('\n');
}

function buildAlternativePrompt(field: 'metaTitle' | 'canonicalUrl', original: string): string {
  return [
    `The following ${field} is already in use by a published piece: "${original}"`,
    `Generate an alternative ${field} that is different but conveys the same meaning.`,
    `Respond with just the alternative value, no extra formatting.`,
  ].join('\n');
}

// ─── SEO Optimizer Implementation ───────────────────────────────────────────

export class SEOOptimizer implements SEOOptimizerInterface {
  constructor(
    private readonly llmClient: LLMClient,
    private readonly duplicateStore: SEODuplicateStore,
  ) {}

  async optimize(content: GeneratedContent): Promise<SEOElements> {
    const prompt = buildSEOPrompt(content);
    const response = await this.llmClient.complete(prompt);
    const parsed = parseSEOResponse(response);

    const openGraphTags: OpenGraphTags = {
      ogTitle: parsed.ogTitle || parsed.metaTitle,
      ogDescription: parsed.ogDescription || parsed.metaDescription,
      ogImage: parsed.ogImage,
      ogUrl: parsed.ogUrl || parsed.canonicalUrl,
      ogType: parsed.ogType || 'article',
    };

    const readability = analyzeReadability(content.rawText);

    const structuredData =
      parsed.structuredData && typeof parsed.structuredData === 'object'
        ? parsed.structuredData
        : {
            '@context': 'https://schema.org',
            '@type': 'Article',
            headline: parsed.metaTitle,
            description: parsed.metaDescription,
          };

    const seo: SEOElements = {
      id: '',
      contentPieceId: '',
      metaTitle: parsed.metaTitle,
      metaDescription: parsed.metaDescription,
      primaryKeyword: parsed.primaryKeyword,
      secondaryKeywords: parsed.secondaryKeywords,
      openGraphTags,
      canonicalUrl: parsed.canonicalUrl,
      structuredData,
      readabilityScore: readability.score,
      issues: readability.issues,
      reviewerEdited: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    return seo;
  }

  async checkDuplicates(seoElements: SEOElements): Promise<DuplicateCheckResult> {
    const existingEntries = await this.duplicateStore.getPublishedSEOEntries();
    const { metaTitleDuplicate, canonicalUrlDuplicate } = checkSEODuplicates(
      { metaTitle: seoElements.metaTitle, canonicalUrl: seoElements.canonicalUrl },
      existingEntries,
    );

    if (!metaTitleDuplicate && !canonicalUrlDuplicate) {
      return { hasDuplicates: false, metaTitleDuplicate: false, canonicalUrlDuplicate: false };
    }

    const alternatives: { metaTitle?: string; canonicalUrl?: string } = {};

    if (metaTitleDuplicate) {
      const altResponse = await this.llmClient.complete(
        buildAlternativePrompt('metaTitle', seoElements.metaTitle),
      );
      alternatives.metaTitle = altResponse.trim();
    }

    if (canonicalUrlDuplicate) {
      const altResponse = await this.llmClient.complete(
        buildAlternativePrompt('canonicalUrl', seoElements.canonicalUrl),
      );
      alternatives.canonicalUrl = altResponse.trim();
    }

    return {
      hasDuplicates: true,
      metaTitleDuplicate,
      canonicalUrlDuplicate,
      alternatives,
    };
  }

  async calculateReadabilityScore(content: string): Promise<ReadabilityResult> {
    return analyzeReadability(content);
  }
}
