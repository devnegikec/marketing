import { ContentBriefInput } from '../types/index';

// ─── Validation ─────────────────────────────────────────────────────────────

export interface ValidationError {
  index: number;
  errors: string[];
}

export interface BatchValidationResult {
  valid: boolean;
  errors: ValidationError[];
}

/**
 * Validates a single ContentBriefInput entry.
 * Returns null if valid, or an object with the index and list of errors.
 */
export function validateBriefInput(
  input: ContentBriefInput,
  index: number,
): ValidationError | null {
  const errors: string[] = [];

  if (!input.topic || typeof input.topic !== 'string' || input.topic.trim() === '') {
    errors.push('topic is required and must be a non-empty string');
  }

  if (!input.targetAudience || typeof input.targetAudience !== 'string' || input.targetAudience.trim() === '') {
    errors.push('targetAudience is required and must be a non-empty string');
  }

  if (
    !Array.isArray(input.targetKeywords) ||
    input.targetKeywords.length < 1 ||
    input.targetKeywords.some((k) => typeof k !== 'string' || k.trim() === '')
  ) {
    errors.push('targetKeywords is required and must contain at least 1 non-empty keyword');
  }

  if (!input.tone || typeof input.tone !== 'string' || input.tone.trim() === '') {
    errors.push('tone is required and must be a non-empty string');
  }

  return errors.length > 0 ? { index, errors } : null;
}

/**
 * Validates an entire batch of ContentBriefInput entries.
 * Returns a result indicating whether the batch is valid and any per-entry errors.
 */
export function validateBatch(inputs: ContentBriefInput[]): BatchValidationResult {
  const errors: ValidationError[] = [];

  for (let i = 0; i < inputs.length; i++) {
    const result = validateBriefInput(inputs[i], i);
    if (result) {
      errors.push(result);
    }
  }

  return { valid: errors.length === 0, errors };
}


// ─── CSV Parsing ────────────────────────────────────────────────────────────

/**
 * Parses a CSV string into an array of ContentBriefInput objects.
 *
 * Expected CSV columns: topic, targetAudience, targetKeywords, tone, instructions
 * - targetKeywords values are semicolon-separated within the field
 * - instructions column is optional
 * - First row is treated as a header row
 */
export function parseCSV(csvContent: string): ContentBriefInput[] {
  const lines = csvContent
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length < 2) {
    return [];
  }

  // Skip header row
  const dataLines = lines.slice(1);
  return dataLines.map((line) => {
    const fields = parseCSVLine(line);
    const topic = (fields[0] ?? '').trim();
    const targetAudience = (fields[1] ?? '').trim();
    const rawKeywords = (fields[2] ?? '').trim();
    const tone = (fields[3] ?? '').trim();
    const instructions = (fields[4] ?? '').trim() || undefined;

    const targetKeywords = rawKeywords
      ? rawKeywords
          .split(';')
          .map((k) => k.trim())
          .filter((k) => k.length > 0)
      : [];

    return { topic, targetAudience, targetKeywords, tone, instructions };
  });
}

/**
 * Parses a single CSV line, handling quoted fields that may contain commas.
 */
function parseCSVLine(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];

    if (inQuotes) {
      if (char === '"') {
        // Check for escaped quote ("")
        if (i + 1 < line.length && line[i + 1] === '"') {
          current += '"';
          i++; // skip next quote
        } else {
          inQuotes = false;
        }
      } else {
        current += char;
      }
    } else {
      if (char === '"') {
        inQuotes = true;
      } else if (char === ',') {
        fields.push(current);
        current = '';
      } else {
        current += char;
      }
    }
  }

  fields.push(current);
  return fields;
}

// ─── JSON Parsing ───────────────────────────────────────────────────────────

/**
 * Parses a JSON string into an array of ContentBriefInput objects.
 * Expects the JSON to be an array of objects matching the ContentBriefInput shape.
 */
export function parseJSON(jsonContent: string): ContentBriefInput[] {
  const parsed: unknown = JSON.parse(jsonContent);

  if (!Array.isArray(parsed)) {
    throw new Error('JSON input must be an array of ContentBriefInput objects');
  }

  return parsed.map((entry: Record<string, unknown>) => ({
    topic: typeof entry.topic === 'string' ? entry.topic : '',
    targetAudience: typeof entry.targetAudience === 'string' ? entry.targetAudience : '',
    targetKeywords: Array.isArray(entry.targetKeywords)
      ? entry.targetKeywords.filter((k): k is string => typeof k === 'string')
      : [],
    tone: typeof entry.tone === 'string' ? entry.tone : '',
    instructions: typeof entry.instructions === 'string' ? entry.instructions : undefined,
  }));
}
