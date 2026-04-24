import { GeneratedContent, InfographicOption } from '../types';
import { randomUUID } from 'crypto';

// ─── Image Generation Client Abstraction ────────────────────────────────────

export interface ImageGenerationClient {
  /**
   * Generate an image from a text prompt.
   * Returns the raw image data as a Buffer.
   */
  generateImage(prompt: string): Promise<{ data: Buffer; format: 'png' | 'svg' }>;
}

// ─── File Storage Abstraction ───────────────────────────────────────────────

export interface FileStorage {
  /**
   * Store a file and return its public URL.
   */
  store(key: string, data: Buffer, contentType: string): Promise<string>;
}

// ─── Infographic Repository Interface ───────────────────────────────────────

export interface InfographicRepo {
  create(option: Omit<InfographicOption, 'id' | 'createdAt'>): Promise<InfographicOption>;
}

// ─── Infographic Generator Interface ────────────────────────────────────────

export interface InfographicGeneratorInterface {
  generate(content: GeneratedContent, count?: number): Promise<InfographicOption[]>;
}

// ─── Data Point Extraction ──────────────────────────────────────────────────

/**
 * Extract key data points and themes from generated content.
 * Pulls the title, section headings, and first sentence of each section body.
 */
export function extractDataPoints(content: GeneratedContent): string[] {
  const dataPoints: string[] = [];

  if (content.title) {
    dataPoints.push(content.title);
  }

  for (const section of content.sections) {
    if (section.heading) {
      dataPoints.push(section.heading);
    }
    if (section.body) {
      const firstSentence = section.body.split(/[.!?]/)[0]?.trim();
      if (firstSentence) {
        dataPoints.push(firstSentence);
      }
    }
  }

  return dataPoints;
}


// ─── Prompt Builder ─────────────────────────────────────────────────────────

function buildImagePrompt(
  content: GeneratedContent,
  dataPoints: string[],
  index: number,
): string {
  const themes = dataPoints.slice(0, 5).join(', ');
  return [
    `Create an infographic (#${index + 1}) for a marketing document titled "${content.title}".`,
    `Key themes: ${themes}`,
    `The infographic should visually represent the main data points and be suitable for web publishing.`,
  ].join('\n');
}

// ─── Validation ─────────────────────────────────────────────────────────────

/**
 * Validates that infographic output meets requirements:
 * - At least 3 options
 * - Every option has format 'png' or 'svg'
 */
export function validateInfographicOutput(options: InfographicOption[]): boolean {
  if (!Array.isArray(options) || options.length < 3) return false;
  return options.every(
    (opt) => opt.format === 'png' || opt.format === 'svg',
  );
}

// ─── Content Type Helper ────────────────────────────────────────────────────

function formatToContentType(format: 'png' | 'svg'): string {
  return format === 'svg' ? 'image/svg+xml' : 'image/png';
}

// ─── Infographic Generator Implementation ───────────────────────────────────

export class InfographicGenerator implements InfographicGeneratorInterface {
  constructor(
    private readonly imageClient: ImageGenerationClient,
    private readonly fileStorage: FileStorage,
    private readonly infographicRepo?: InfographicRepo,
    private readonly contentPieceId?: string,
  ) {}

  async generate(
    content: GeneratedContent,
    count: number = 3,
  ): Promise<InfographicOption[]> {
    const effectiveCount = Math.max(count, 3);
    const dataPoints = extractDataPoints(content);
    const options: InfographicOption[] = [];

    for (let i = 0; i < effectiveCount; i++) {
      const prompt = buildImagePrompt(content, dataPoints, i);
      const { data, format } = await this.imageClient.generateImage(prompt);

      const id = randomUUID();
      const key = `infographics/${id}.${format}`;
      const imageUrl = await this.fileStorage.store(
        key,
        data,
        formatToContentType(format),
      );

      const option: InfographicOption = {
        id,
        contentPieceId: this.contentPieceId ?? '',
        imageUrl,
        format,
        description: `Infographic ${i + 1} for "${content.title}" — themes: ${dataPoints.slice(0, 3).join(', ')}`,
        dataPoints,
        selected: false,
        manualUpload: false,
        createdAt: new Date(),
      };

      // Persist metadata if a repository is available
      if (this.infographicRepo) {
        const saved = await this.infographicRepo.create({
          contentPieceId: option.contentPieceId,
          imageUrl: option.imageUrl,
          format: option.format,
          description: option.description,
          dataPoints: option.dataPoints,
          selected: option.selected,
          manualUpload: option.manualUpload,
        });
        option.id = saved.id;
        option.createdAt = saved.createdAt;
      }

      options.push(option);
    }

    return options;
  }
}
