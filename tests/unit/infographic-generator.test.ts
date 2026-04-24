import { describe, it, expect, vi } from 'vitest';
import {
  InfographicGenerator,
  ImageGenerationClient,
  FileStorage,
  InfographicRepo,
  extractDataPoints,
  validateInfographicOutput,
} from '../../src/services/infographic-generator';
import { GeneratedContent, InfographicOption } from '../../src/types';

// ─── Test Helpers ───────────────────────────────────────────────────────────

function makeContent(overrides?: Partial<GeneratedContent>): GeneratedContent {
  return {
    title: 'Test Title',
    introduction: 'Test introduction paragraph.',
    sections: [
      { heading: 'Section One', body: 'First section body content.' },
      { heading: 'Section Two', body: 'Second section body content.' },
    ],
    conclusion: 'Test conclusion.',
    rawText: 'full raw text',
    ...overrides,
  };
}

function makeMockImageClient(format: 'png' | 'svg' = 'png'): ImageGenerationClient {
  return {
    generateImage: vi.fn().mockResolvedValue({
      data: Buffer.from('fake-image-data'),
      format,
    }),
  };
}

function makeMockFileStorage(): FileStorage {
  return {
    store: vi.fn().mockImplementation(async (key: string) => `https://storage.example.com/${key}`),
  };
}

function makeMockRepo(): InfographicRepo {
  return {
    create: vi.fn().mockImplementation(async (opt) => ({
      ...opt,
      id: 'db-generated-id',
      createdAt: new Date('2024-01-01'),
    })),
  };
}

// ─── extractDataPoints ──────────────────────────────────────────────────────

describe('extractDataPoints', () => {
  it('extracts title and section headings', () => {
    const content = makeContent();
    const points = extractDataPoints(content);
    expect(points).toContain('Test Title');
    expect(points).toContain('Section One');
    expect(points).toContain('Section Two');
  });

  it('extracts first sentence of section bodies', () => {
    const content = makeContent({
      sections: [{ heading: 'H', body: 'First sentence. Second sentence.' }],
    });
    const points = extractDataPoints(content);
    expect(points).toContain('First sentence');
  });

  it('returns empty array for empty content', () => {
    const content = makeContent({
      title: '',
      sections: [],
    });
    const points = extractDataPoints(content);
    expect(points).toEqual([]);
  });
});

// ─── validateInfographicOutput ──────────────────────────────────────────────

describe('validateInfographicOutput', () => {
  function makeOption(overrides?: Partial<InfographicOption>): InfographicOption {
    return {
      id: '1',
      contentPieceId: 'cp-1',
      imageUrl: 'https://example.com/img.png',
      format: 'png',
      description: 'desc',
      dataPoints: ['dp1'],
      selected: false,
      manualUpload: false,
      createdAt: new Date(),
      ...overrides,
    };
  }

  it('returns true for 3+ options with valid formats', () => {
    const options = [
      makeOption({ format: 'png' }),
      makeOption({ format: 'svg' }),
      makeOption({ format: 'png' }),
    ];
    expect(validateInfographicOutput(options)).toBe(true);
  });

  it('returns false for fewer than 3 options', () => {
    expect(validateInfographicOutput([makeOption(), makeOption()])).toBe(false);
  });

  it('returns false for empty array', () => {
    expect(validateInfographicOutput([])).toBe(false);
  });

  it('returns false for invalid format', () => {
    const options = [
      makeOption(),
      makeOption(),
      makeOption({ format: 'jpg' as 'png' }),
    ];
    expect(validateInfographicOutput(options)).toBe(false);
  });
});

// ─── InfographicGenerator.generate ──────────────────────────────────────────

describe('InfographicGenerator', () => {
  it('generates at least 3 infographic options by default', async () => {
    const imageClient = makeMockImageClient();
    const fileStorage = makeMockFileStorage();
    const generator = new InfographicGenerator(imageClient, fileStorage);

    const result = await generator.generate(makeContent());

    expect(result).toHaveLength(3);
    expect(validateInfographicOutput(result)).toBe(true);
  });

  it('generates the requested count when count > 3', async () => {
    const imageClient = makeMockImageClient();
    const fileStorage = makeMockFileStorage();
    const generator = new InfographicGenerator(imageClient, fileStorage);

    const result = await generator.generate(makeContent(), 5);

    expect(result).toHaveLength(5);
    expect(imageClient.generateImage).toHaveBeenCalledTimes(5);
  });

  it('enforces minimum of 3 even when count < 3', async () => {
    const imageClient = makeMockImageClient();
    const fileStorage = makeMockFileStorage();
    const generator = new InfographicGenerator(imageClient, fileStorage);

    const result = await generator.generate(makeContent(), 1);

    expect(result).toHaveLength(3);
  });

  it('stores images to file storage', async () => {
    const imageClient = makeMockImageClient();
    const fileStorage = makeMockFileStorage();
    const generator = new InfographicGenerator(imageClient, fileStorage);

    const result = await generator.generate(makeContent());

    expect(fileStorage.store).toHaveBeenCalledTimes(3);
    for (const opt of result) {
      expect(opt.imageUrl).toMatch(/^https:\/\/storage\.example\.com\/infographics\//);
    }
  });

  it('persists metadata to repository when provided', async () => {
    const imageClient = makeMockImageClient();
    const fileStorage = makeMockFileStorage();
    const repo = makeMockRepo();
    const generator = new InfographicGenerator(imageClient, fileStorage, repo, 'piece-123');

    const result = await generator.generate(makeContent());

    expect(repo.create).toHaveBeenCalledTimes(3);
    for (const opt of result) {
      expect(opt.id).toBe('db-generated-id');
      expect(opt.contentPieceId).toBe('piece-123');
    }
  });

  it('sets correct format from image client response', async () => {
    const imageClient = makeMockImageClient('svg');
    const fileStorage = makeMockFileStorage();
    const generator = new InfographicGenerator(imageClient, fileStorage);

    const result = await generator.generate(makeContent());

    for (const opt of result) {
      expect(opt.format).toBe('svg');
    }
  });

  it('populates dataPoints from content', async () => {
    const imageClient = makeMockImageClient();
    const fileStorage = makeMockFileStorage();
    const generator = new InfographicGenerator(imageClient, fileStorage);

    const result = await generator.generate(makeContent());

    for (const opt of result) {
      expect(opt.dataPoints.length).toBeGreaterThan(0);
      expect(opt.dataPoints).toContain('Test Title');
    }
  });
});
