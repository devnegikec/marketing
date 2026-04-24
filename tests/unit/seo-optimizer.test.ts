import { describe, it, expect, vi } from 'vitest';
import {
  SEOOptimizer,
  validateSEOOutput,
  checkSEODuplicates,
  computeFleschKincaid,
  SEODuplicateStore,
} from '../../src/services/seo-optimizer';
import { LLMClient } from '../../src/services/content-generator';
import { SEOElements, OpenGraphTags, GeneratedContent } from '../../src/types';

// ─── Helpers ────────────────────────────────────────────────────────────────

function makeSEOElements(overrides: Partial<SEOElements> = {}): SEOElements {
  return {
    id: 'seo-1',
    contentPieceId: 'piece-1',
    metaTitle: 'Test Title',
    metaDescription: 'A test meta description for SEO.',
    primaryKeyword: 'testing',
    secondaryKeywords: ['unit', 'vitest', 'seo', 'automation', 'pipeline'],
    openGraphTags: {
      ogTitle: 'Test Title',
      ogDescription: 'A test meta description.',
      ogImage: 'https://example.com/img.png',
      ogUrl: 'https://example.com/test',
      ogType: 'article',
    },
    canonicalUrl: 'https://example.com/test',
    structuredData: { '@context': 'https://schema.org', '@type': 'Article' },
    readabilityScore: 65,
    issues: [],
    reviewerEdited: false,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function makeContent(): GeneratedContent {
  return {
    title: 'Test Article',
    introduction: 'This is a test introduction about marketing.',
    sections: [{ heading: 'Section One', body: 'Body of section one with details.' }],
    conclusion: 'This is the conclusion of the test article.',
    rawText: 'Test Article. This is a test introduction about marketing. Section One. Body of section one with details. This is the conclusion of the test article.',
  };
}

// ─── validateSEOOutput ──────────────────────────────────────────────────────

describe('validateSEOOutput', () => {
  it('returns true for a valid SEOElements object', () => {
    expect(validateSEOOutput(makeSEOElements())).toBe(true);
  });

  it('returns false when metaTitle is empty', () => {
    expect(validateSEOOutput(makeSEOElements({ metaTitle: '' }))).toBe(false);
  });

  it('returns false when metaDescription is empty', () => {
    expect(validateSEOOutput(makeSEOElements({ metaDescription: '' }))).toBe(false);
  });

  it('returns false when canonicalUrl is empty', () => {
    expect(validateSEOOutput(makeSEOElements({ canonicalUrl: '' }))).toBe(false);
  });

  it('returns false when primaryKeyword is empty', () => {
    expect(validateSEOOutput(makeSEOElements({ primaryKeyword: '' }))).toBe(false);
  });

  it('returns false when secondaryKeywords has fewer than 5 entries', () => {
    expect(validateSEOOutput(makeSEOElements({ secondaryKeywords: ['a', 'b'] }))).toBe(false);
  });

  it('returns false when structuredData is null', () => {
    expect(validateSEOOutput(makeSEOElements({ structuredData: null as unknown as object }))).toBe(false);
  });

  it('returns false when readabilityScore is NaN', () => {
    expect(validateSEOOutput(makeSEOElements({ readabilityScore: NaN }))).toBe(false);
  });

  it('returns false when readabilityScore is Infinity', () => {
    expect(validateSEOOutput(makeSEOElements({ readabilityScore: Infinity }))).toBe(false);
  });
});

// ─── checkSEODuplicates ────────────────────────────────────────────────────

describe('checkSEODuplicates', () => {
  it('returns no duplicates when lists are empty', () => {
    const result = checkSEODuplicates({ metaTitle: 'New', canonicalUrl: '/new' }, []);
    expect(result.metaTitleDuplicate).toBe(false);
    expect(result.canonicalUrlDuplicate).toBe(false);
  });

  it('detects metaTitle duplicate', () => {
    const result = checkSEODuplicates(
      { metaTitle: 'Existing Title', canonicalUrl: '/new' },
      [{ metaTitle: 'Existing Title', canonicalUrl: '/other' }],
    );
    expect(result.metaTitleDuplicate).toBe(true);
    expect(result.canonicalUrlDuplicate).toBe(false);
  });

  it('detects canonicalUrl duplicate', () => {
    const result = checkSEODuplicates(
      { metaTitle: 'New Title', canonicalUrl: '/existing' },
      [{ metaTitle: 'Other Title', canonicalUrl: '/existing' }],
    );
    expect(result.metaTitleDuplicate).toBe(false);
    expect(result.canonicalUrlDuplicate).toBe(true);
  });

  it('detects both duplicates', () => {
    const result = checkSEODuplicates(
      { metaTitle: 'Same', canonicalUrl: '/same' },
      [{ metaTitle: 'Same', canonicalUrl: '/same' }],
    );
    expect(result.metaTitleDuplicate).toBe(true);
    expect(result.canonicalUrlDuplicate).toBe(true);
  });

  it('handles multiple existing entries', () => {
    const result = checkSEODuplicates(
      { metaTitle: 'B', canonicalUrl: '/c' },
      [
        { metaTitle: 'A', canonicalUrl: '/a' },
        { metaTitle: 'B', canonicalUrl: '/b' },
        { metaTitle: 'C', canonicalUrl: '/c' },
      ],
    );
    expect(result.metaTitleDuplicate).toBe(true);
    expect(result.canonicalUrlDuplicate).toBe(true);
  });
});

// ─── computeFleschKincaid ──────────────────────────────────────────────────

describe('computeFleschKincaid', () => {
  it('returns 0 for empty text', () => {
    expect(computeFleschKincaid('')).toBe(0);
  });

  it('returns a finite number for normal text', () => {
    const score = computeFleschKincaid('The cat sat on the mat. It was a good day.');
    expect(Number.isFinite(score)).toBe(true);
  });

  it('gives higher score for simpler text', () => {
    const simple = computeFleschKincaid('The cat sat. The dog ran. It was fun.');
    const complex = computeFleschKincaid(
      'The implementation of sophisticated algorithmic methodologies necessitates comprehensive understanding of computational paradigms.',
    );
    expect(simple).toBeGreaterThan(complex);
  });
});

// ─── SEOOptimizer class ────────────────────────────────────────────────────

describe('SEOOptimizer', () => {
  function createMockLLM(response: string): LLMClient {
    return { complete: vi.fn().mockResolvedValue(response) };
  }

  function createMockStore(entries: { metaTitle: string; canonicalUrl: string }[] = []): SEODuplicateStore {
    return { getPublishedSEOEntries: vi.fn().mockResolvedValue(entries) };
  }

  describe('optimize', () => {
    it('parses JSON LLM response into SEOElements', async () => {
      const llmResponse = JSON.stringify({
        metaTitle: 'Great Article',
        metaDescription: 'A great article about testing.',
        primaryKeyword: 'testing',
        secondaryKeywords: ['unit', 'vitest', 'seo', 'automation', 'pipeline'],
        ogTitle: 'Great Article OG',
        ogDescription: 'OG description',
        ogImage: 'https://example.com/og.png',
        ogUrl: 'https://example.com/article',
        ogType: 'article',
        canonicalUrl: 'https://example.com/article',
        structuredData: { '@context': 'https://schema.org', '@type': 'Article' },
      });

      const optimizer = new SEOOptimizer(createMockLLM(llmResponse), createMockStore());
      const result = await optimizer.optimize(makeContent());

      expect(result.metaTitle).toBe('Great Article');
      expect(result.metaDescription).toBe('A great article about testing.');
      expect(result.primaryKeyword).toBe('testing');
      expect(result.secondaryKeywords).toHaveLength(5);
      expect(result.canonicalUrl).toBe('https://example.com/article');
      expect(result.structuredData).toEqual({ '@context': 'https://schema.org', '@type': 'Article' });
      expect(Number.isFinite(result.readabilityScore)).toBe(true);
    });
  });

  describe('checkDuplicates', () => {
    it('returns no duplicates when none exist', async () => {
      const optimizer = new SEOOptimizer(createMockLLM(''), createMockStore([]));
      const result = await optimizer.checkDuplicates(makeSEOElements());
      expect(result.hasDuplicates).toBe(false);
    });

    it('generates alternatives when duplicates found', async () => {
      const store = createMockStore([
        { metaTitle: 'Test Title', canonicalUrl: 'https://example.com/test' },
      ]);
      const llm = {
        complete: vi.fn()
          .mockResolvedValueOnce('Alternative Title')
          .mockResolvedValueOnce('https://example.com/test-alt'),
      };
      const optimizer = new SEOOptimizer(llm, store);
      const result = await optimizer.checkDuplicates(makeSEOElements());

      expect(result.hasDuplicates).toBe(true);
      expect(result.metaTitleDuplicate).toBe(true);
      expect(result.canonicalUrlDuplicate).toBe(true);
      expect(result.alternatives?.metaTitle).toBe('Alternative Title');
      expect(result.alternatives?.canonicalUrl).toBe('https://example.com/test-alt');
    });
  });

  describe('calculateReadabilityScore', () => {
    it('returns a score and issues array', async () => {
      const optimizer = new SEOOptimizer(createMockLLM(''), createMockStore());
      const result = await optimizer.calculateReadabilityScore('The cat sat on the mat. It was good.');
      expect(typeof result.score).toBe('number');
      expect(Array.isArray(result.issues)).toBe(true);
    });
  });
});
