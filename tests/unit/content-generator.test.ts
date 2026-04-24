import { describe, it, expect } from 'vitest';
import {
  validateKeywords,
  validateContentStructure,
  computeContentHash,
  parseLLMResponse,
  ContentGenerator,
  LLMClient,
} from '../../src/services/content-generator';
import { ContentBrief, ContentPiece, ContentPieceStatus, BriefStatus, GeneratedContent } from '../../src/types';

// ─── validateKeywords ───────────────────────────────────────────────────────

describe('validateKeywords', () => {
  it('returns true when all keywords are present', () => {
    expect(validateKeywords('Hello world of SEO and marketing', ['seo', 'marketing'])).toBe(true);
  });

  it('returns true for empty keyword list', () => {
    expect(validateKeywords('any content', [])).toBe(true);
  });

  it('returns false when a keyword is missing', () => {
    expect(validateKeywords('Hello world', ['seo', 'marketing'])).toBe(false);
  });

  it('is case-insensitive', () => {
    expect(validateKeywords('SEO Marketing', ['seo', 'MARKETING'])).toBe(true);
  });
});

// ─── validateContentStructure ───────────────────────────────────────────────

describe('validateContentStructure', () => {
  const validContent: GeneratedContent = {
    title: 'Test Title',
    introduction: 'Test intro',
    sections: [{ heading: 'Section 1', body: 'Body text' }],
    conclusion: 'Test conclusion',
    rawText: 'full text',
  };

  it('returns true for valid structure', () => {
    expect(validateContentStructure(validContent)).toBe(true);
  });

  it('returns false for empty title', () => {
    expect(validateContentStructure({ ...validContent, title: '' })).toBe(false);
  });

  it('returns false for whitespace-only title', () => {
    expect(validateContentStructure({ ...validContent, title: '   ' })).toBe(false);
  });

  it('returns false for empty introduction', () => {
    expect(validateContentStructure({ ...validContent, introduction: '' })).toBe(false);
  });

  it('returns false for empty conclusion', () => {
    expect(validateContentStructure({ ...validContent, conclusion: '' })).toBe(false);
  });

  it('returns false for empty sections array', () => {
    expect(validateContentStructure({ ...validContent, sections: [] })).toBe(false);
  });

  it('returns false for section with empty heading', () => {
    expect(
      validateContentStructure({
        ...validContent,
        sections: [{ heading: '', body: 'some body' }],
      }),
    ).toBe(false);
  });

  it('returns false for section with empty body', () => {
    expect(
      validateContentStructure({
        ...validContent,
        sections: [{ heading: 'Heading', body: '' }],
      }),
    ).toBe(false);
  });
});

// ─── computeContentHash ─────────────────────────────────────────────────────

describe('computeContentHash', () => {
  it('returns consistent hash for same input', () => {
    const hash1 = computeContentHash('hello');
    const hash2 = computeContentHash('hello');
    expect(hash1).toBe(hash2);
  });

  it('returns different hashes for different input', () => {
    expect(computeContentHash('hello')).not.toBe(computeContentHash('world'));
  });
});

// ─── parseLLMResponse ───────────────────────────────────────────────────────

describe('parseLLMResponse', () => {
  it('parses a well-formed LLM response', () => {
    const response = [
      'TITLE: My Article',
      'INTRODUCTION: This is the intro.',
      'SECTION: First Section',
      'Body of first section.',
      'SECTION: Second Section',
      'Body of second section.',
      'CONCLUSION: This is the conclusion.',
    ].join('\n');

    const result = parseLLMResponse(response);
    expect(result.title).toBe('My Article');
    expect(result.introduction).toBe('This is the intro.');
    expect(result.sections).toHaveLength(2);
    expect(result.sections[0].heading).toBe('First Section');
    expect(result.sections[0].body).toBe('Body of first section.');
    expect(result.sections[1].heading).toBe('Second Section');
    expect(result.conclusion).toBe('This is the conclusion.');
    expect(result.rawText).toContain('My Article');
  });
});

// ─── ContentGenerator class ─────────────────────────────────────────────────

describe('ContentGenerator', () => {
  function makeBrief(overrides: Partial<ContentBrief> = {}): ContentBrief {
    return {
      id: 'brief-1',
      topic: 'Cloud Computing',
      targetAudience: 'developers',
      targetKeywords: ['cloud', 'scalability'],
      tone: 'professional',
      instructions: '',
      sourceType: 'manual',
      status: BriefStatus.Pending,
      reviewerId: 'reviewer-1',
      createdAt: new Date(),
      updatedAt: new Date(),
      ...overrides,
    };
  }

  function makePiece(overrides: Partial<ContentPiece> = {}): ContentPiece {
    return {
      id: 'piece-1',
      briefId: 'brief-1',
      status: ContentPieceStatus.Published,
      title: 'Old Article',
      introduction: 'Old intro',
      sections: [],
      conclusion: 'Old conclusion',
      rawText: 'Old article about something completely different',
      contentHash: computeContentHash('Old article about something completely different'),
      createdAt: new Date(),
      updatedAt: new Date(),
      ...overrides,
    };
  }

  it('generate() calls LLM and returns parsed content', async () => {
    const mockLLM: LLMClient = {
      complete: async () =>
        [
          'TITLE: Cloud Computing Guide',
          'INTRODUCTION: Welcome to cloud and scalability.',
          'SECTION: What is Cloud?',
          'Cloud computing is transformative.',
          'CONCLUSION: Embrace the cloud for scalability.',
        ].join('\n'),
    };

    const generator = new ContentGenerator(mockLLM);
    const result = await generator.generate(makeBrief());

    expect(result.title).toBe('Cloud Computing Guide');
    expect(result.sections).toHaveLength(1);
    expect(validateContentStructure(result)).toBe(true);
    expect(validateKeywords(result.rawText, ['cloud', 'scalability'])).toBe(true);
  });

  it('generate() appends missing keywords to conclusion', async () => {
    const mockLLM: LLMClient = {
      complete: async () =>
        [
          'TITLE: Some Title',
          'INTRODUCTION: Intro text.',
          'SECTION: Main',
          'Body without any target keywords.',
          'CONCLUSION: End.',
        ].join('\n'),
    };

    const generator = new ContentGenerator(mockLLM);
    const result = await generator.generate(makeBrief({ targetKeywords: ['missingkw'] }));

    expect(result.rawText.toLowerCase()).toContain('missingkw');
  });

  it('checkOriginality() returns score 1 for identical content', async () => {
    const mockLLM: LLMClient = { complete: async () => '' };
    const generator = new ContentGenerator(mockLLM);
    const text = 'Old article about something completely different';
    const result = await generator.checkOriginality(text, [makePiece()]);

    expect(result.similarityScore).toBe(1);
    expect(result.isOriginal).toBe(false);
  });

  it('checkOriginality() returns low score for different content', async () => {
    const mockLLM: LLMClient = { complete: async () => '' };
    const generator = new ContentGenerator(mockLLM);
    const result = await generator.checkOriginality(
      'Completely unique and novel text about quantum physics',
      [makePiece()],
    );

    expect(result.similarityScore).toBeLessThan(1);
    expect(result.isOriginal).toBe(true);
  });

  it('checkOriginality() returns 0 similarity for empty existing pieces', async () => {
    const mockLLM: LLMClient = { complete: async () => '' };
    const generator = new ContentGenerator(mockLLM);
    const result = await generator.checkOriginality('Some content', []);

    expect(result.similarityScore).toBe(0);
    expect(result.isOriginal).toBe(true);
  });
});
