import { ContentBrief, ContentPiece, GeneratedContent } from '../types';
import { createHash } from 'crypto';

// ─── LLM Client Abstraction ────────────────────────────────────────────────

export interface LLMClient {
  /**
   * Send a prompt to the LLM and receive a text response.
   */
  complete(prompt: string): Promise<string>;
}

// ─── Originality Result ─────────────────────────────────────────────────────

export interface OriginalityResult {
  isOriginal: boolean;
  similarityScore: number;
  contentHash: string;
  matchedPieceId?: string;
}

// ─── Content Generator Interface ────────────────────────────────────────────

export interface ContentGeneratorInterface {
  generate(brief: ContentBrief, revisionNotes?: string): Promise<GeneratedContent>;
  checkOriginality(content: string, existingPieces: ContentPiece[]): Promise<OriginalityResult>;
}

// ─── Validation Helpers ─────────────────────────────────────────────────────

/**
 * Checks if all keywords appear in the content (case-insensitive).
 */
export function validateKeywords(content: string, keywords: string[]): boolean {
  if (keywords.length === 0) return true;
  const lowerContent = content.toLowerCase();
  return keywords.every((kw) => lowerContent.includes(kw.toLowerCase()));
}

/**
 * Checks that a GeneratedContent object has the required structure:
 * non-empty title, non-empty introduction, at least one section with
 * non-empty heading and body, and a non-empty conclusion.
 */
export function validateContentStructure(content: GeneratedContent): boolean {
  if (!content.title || content.title.trim().length === 0) return false;
  if (!content.introduction || content.introduction.trim().length === 0) return false;
  if (!content.conclusion || content.conclusion.trim().length === 0) return false;
  if (!Array.isArray(content.sections) || content.sections.length === 0) return false;

  return content.sections.every(
    (section) =>
      section.heading &&
      section.heading.trim().length > 0 &&
      section.body &&
      section.body.trim().length > 0,
  );
}

// ─── Hash Utility ───────────────────────────────────────────────────────────

/**
 * Compute a SHA-256 hash of the given text.
 */
export function computeContentHash(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

// ─── Prompt Builder ─────────────────────────────────────────────────────────

function buildPrompt(brief: ContentBrief, revisionNotes?: string): string {
  const parts: string[] = [
    `Write a marketing document about: ${brief.topic}`,
    `Target audience: ${brief.targetAudience}`,
    `Tone: ${brief.tone}`,
    `Keywords to incorporate: ${brief.targetKeywords.join(', ')}`,
  ];

  if (brief.instructions) {
    parts.push(`Additional instructions: ${brief.instructions}`);
  }

  if (revisionNotes) {
    parts.push(`Revision notes (address these changes): ${revisionNotes}`);
  }

  parts.push(
    '',
    'Format the response as follows:',
    'TITLE: <title>',
    'INTRODUCTION: <introduction paragraph>',
    'SECTION: <heading>',
    '<body>',
    'SECTION: <heading>',
    '<body>',
    '(repeat for each section)',
    'CONCLUSION: <conclusion paragraph>',
  );

  return parts.join('\n');
}

// ─── Response Parser ────────────────────────────────────────────────────────

/**
 * Parse the LLM response text into a GeneratedContent structure.
 */
export function parseLLMResponse(response: string): GeneratedContent {
  const lines = response.split('\n');
  let title = '';
  let introduction = '';
  let conclusion = '';
  const sections: { heading: string; body: string }[] = [];

  let currentBlock: 'none' | 'introduction' | 'section' | 'conclusion' = 'none';
  let currentSectionHeading = '';
  let currentBodyLines: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();

    if (trimmed.startsWith('TITLE:')) {
      title = trimmed.slice('TITLE:'.length).trim();
      continue;
    }

    if (trimmed.startsWith('INTRODUCTION:')) {
      // Flush any previous block
      if (currentBlock === 'section' && currentSectionHeading) {
        sections.push({ heading: currentSectionHeading, body: currentBodyLines.join('\n').trim() });
      }
      currentBlock = 'introduction';
      currentBodyLines = [trimmed.slice('INTRODUCTION:'.length).trim()];
      continue;
    }

    if (trimmed.startsWith('SECTION:')) {
      // Flush previous block
      if (currentBlock === 'introduction') {
        introduction = currentBodyLines.join('\n').trim();
      } else if (currentBlock === 'section' && currentSectionHeading) {
        sections.push({ heading: currentSectionHeading, body: currentBodyLines.join('\n').trim() });
      }
      currentBlock = 'section';
      currentSectionHeading = trimmed.slice('SECTION:'.length).trim();
      currentBodyLines = [];
      continue;
    }

    if (trimmed.startsWith('CONCLUSION:')) {
      // Flush previous block
      if (currentBlock === 'introduction') {
        introduction = currentBodyLines.join('\n').trim();
      } else if (currentBlock === 'section' && currentSectionHeading) {
        sections.push({ heading: currentSectionHeading, body: currentBodyLines.join('\n').trim() });
      }
      currentBlock = 'conclusion';
      currentBodyLines = [trimmed.slice('CONCLUSION:'.length).trim()];
      continue;
    }

    // Accumulate body lines for the current block
    if (currentBlock !== 'none') {
      currentBodyLines.push(line);
    }
  }

  // Flush the last block
  if (currentBlock === 'introduction') {
    introduction = currentBodyLines.join('\n').trim();
  } else if (currentBlock === 'section' && currentSectionHeading) {
    sections.push({ heading: currentSectionHeading, body: currentBodyLines.join('\n').trim() });
  } else if (currentBlock === 'conclusion') {
    conclusion = currentBodyLines.join('\n').trim();
  }

  const rawText = [
    title,
    introduction,
    ...sections.map((s) => `${s.heading}\n${s.body}`),
    conclusion,
  ]
    .filter(Boolean)
    .join('\n\n');

  return { title, introduction, sections, conclusion, rawText };
}

// ─── Content Generator Implementation ───────────────────────────────────────

export class ContentGenerator implements ContentGeneratorInterface {
  constructor(private readonly llmClient: LLMClient) {}

  async generate(brief: ContentBrief, revisionNotes?: string): Promise<GeneratedContent> {
    const prompt = buildPrompt(brief, revisionNotes);
    const response = await this.llmClient.complete(prompt);
    const content = parseLLMResponse(response);

    // Verify all keywords are present; if not, append missing ones into the raw text
    const missingKeywords = brief.targetKeywords.filter(
      (kw) => !content.rawText.toLowerCase().includes(kw.toLowerCase()),
    );

    if (missingKeywords.length > 0) {
      const keywordSuffix = ` Keywords: ${missingKeywords.join(', ')}.`;
      content.conclusion += keywordSuffix;
      content.rawText += keywordSuffix;
    }

    return content;
  }

  async checkOriginality(
    content: string,
    existingPieces: ContentPiece[],
  ): Promise<OriginalityResult> {
    const contentHash = computeContentHash(content);

    let highestSimilarity = 0;
    let matchedPieceId: string | undefined;

    for (const piece of existingPieces) {
      if (piece.contentHash === contentHash) {
        // Exact match — identical content
        return {
          isOriginal: false,
          similarityScore: 1,
          contentHash,
          matchedPieceId: piece.id,
        };
      }

      // Simple character-level similarity for non-exact matches
      const similarity = computeStringSimilarity(content, piece.rawText);
      if (similarity > highestSimilarity) {
        highestSimilarity = similarity;
        matchedPieceId = piece.id;
      }
    }

    return {
      isOriginal: highestSimilarity < 0.8,
      similarityScore: highestSimilarity,
      contentHash,
      matchedPieceId: highestSimilarity > 0 ? matchedPieceId : undefined,
    };
  }
}

// ─── String Similarity ──────────────────────────────────────────────────────

/**
 * Compute a simple similarity score between two strings (0 = completely different, 1 = identical).
 * Uses bigram overlap (Dice coefficient) for a lightweight comparison.
 */
function computeStringSimilarity(a: string, b: string): string extends never ? never : number {
  if (a === b) return 1;
  if (a.length === 0 || b.length === 0) return 0;

  const bigramsA = getBigrams(a.toLowerCase());
  const bigramsB = getBigrams(b.toLowerCase());

  if (bigramsA.size === 0 && bigramsB.size === 0) return a.toLowerCase() === b.toLowerCase() ? 1 : 0;

  let intersectionSize = 0;
  for (const [bigram, countA] of bigramsA) {
    const countB = bigramsB.get(bigram) ?? 0;
    intersectionSize += Math.min(countA, countB);
  }

  const totalBigrams = sumValues(bigramsA) + sumValues(bigramsB);
  if (totalBigrams === 0) return 0;

  return (2 * intersectionSize) / totalBigrams;
}

function getBigrams(text: string): Map<string, number> {
  const bigrams = new Map<string, number>();
  for (let i = 0; i < text.length - 1; i++) {
    const bigram = text.substring(i, i + 2);
    bigrams.set(bigram, (bigrams.get(bigram) ?? 0) + 1);
  }
  return bigrams;
}

function sumValues(map: Map<string, number>): number {
  let sum = 0;
  for (const v of map.values()) sum += v;
  return sum;
}
