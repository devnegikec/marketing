import { describe, it, expect } from 'vitest';
import {
  parseCSV,
  parseJSON,
  validateBriefInput,
  validateBatch,
} from '../../src/services/batch-parser';

describe('batch-parser', () => {
  // ─── validateBriefInput ─────────────────────────────────────────────────

  describe('validateBriefInput', () => {
    it('returns null for a valid input', () => {
      const result = validateBriefInput(
        { topic: 'AI Trends', targetAudience: 'Developers', targetKeywords: ['ai'], tone: 'professional' },
        0,
      );
      expect(result).toBeNull();
    });

    it('returns errors when topic is empty', () => {
      const result = validateBriefInput(
        { topic: '', targetAudience: 'Devs', targetKeywords: ['k'], tone: 'casual' },
        1,
      );
      expect(result).not.toBeNull();
      expect(result!.index).toBe(1);
      expect(result!.errors).toContain('topic is required and must be a non-empty string');
    });

    it('returns errors when targetKeywords is empty array', () => {
      const result = validateBriefInput(
        { topic: 'Topic', targetAudience: 'Audience', targetKeywords: [], tone: 'formal' },
        2,
      );
      expect(result).not.toBeNull();
      expect(result!.errors).toContain('targetKeywords is required and must contain at least 1 non-empty keyword');
    });

    it('returns errors when tone is missing', () => {
      const result = validateBriefInput(
        { topic: 'Topic', targetAudience: 'Audience', targetKeywords: ['seo'], tone: '' },
        0,
      );
      expect(result).not.toBeNull();
      expect(result!.errors).toContain('tone is required and must be a non-empty string');
    });

    it('collects multiple errors at once', () => {
      const result = validateBriefInput(
        { topic: '', targetAudience: '', targetKeywords: [], tone: '' },
        5,
      );
      expect(result).not.toBeNull();
      expect(result!.errors.length).toBe(4);
    });
  });

  // ─── validateBatch ──────────────────────────────────────────────────────

  describe('validateBatch', () => {
    it('returns valid:true for all-valid inputs', () => {
      const result = validateBatch([
        { topic: 'A', targetAudience: 'B', targetKeywords: ['c'], tone: 'd' },
        { topic: 'E', targetAudience: 'F', targetKeywords: ['g'], tone: 'h' },
      ]);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('returns valid:false with per-entry errors', () => {
      const result = validateBatch([
        { topic: 'A', targetAudience: 'B', targetKeywords: ['c'], tone: 'd' },
        { topic: '', targetAudience: 'F', targetKeywords: ['g'], tone: 'h' },
      ]);
      expect(result.valid).toBe(false);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0].index).toBe(1);
    });

    it('returns valid:true for empty array', () => {
      const result = validateBatch([]);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });
  });

  // ─── parseCSV ─────────────────────────────────────────────────────────────

  describe('parseCSV', () => {
    it('parses a well-formed CSV with header', () => {
      const csv = [
        'topic,targetAudience,targetKeywords,tone,instructions',
        'AI Trends,Developers,ai;ml;deep learning,professional,Focus on 2024',
        'Cloud,CTOs,cloud;aws,formal,',
      ].join('\n');

      const result = parseCSV(csv);
      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        topic: 'AI Trends',
        targetAudience: 'Developers',
        targetKeywords: ['ai', 'ml', 'deep learning'],
        tone: 'professional',
        instructions: 'Focus on 2024',
      });
      expect(result[1].instructions).toBeUndefined();
    });

    it('returns empty array for header-only CSV', () => {
      const csv = 'topic,targetAudience,targetKeywords,tone,instructions';
      expect(parseCSV(csv)).toHaveLength(0);
    });

    it('returns empty array for empty string', () => {
      expect(parseCSV('')).toHaveLength(0);
    });

    it('handles quoted fields with commas', () => {
      const csv = [
        'topic,targetAudience,targetKeywords,tone,instructions',
        '"AI, ML",Developers,ai;ml,casual,',
      ].join('\n');

      const result = parseCSV(csv);
      expect(result[0].topic).toBe('AI, ML');
    });

    it('handles missing optional instructions column', () => {
      const csv = [
        'topic,targetAudience,targetKeywords,tone',
        'Topic,Audience,kw1;kw2,formal',
      ].join('\n');

      const result = parseCSV(csv);
      expect(result).toHaveLength(1);
      expect(result[0].instructions).toBeUndefined();
    });
  });

  // ─── parseJSON ────────────────────────────────────────────────────────────

  describe('parseJSON', () => {
    it('parses a valid JSON array', () => {
      const json = JSON.stringify([
        { topic: 'AI', targetAudience: 'Devs', targetKeywords: ['ai'], tone: 'casual' },
      ]);
      const result = parseJSON(json);
      expect(result).toHaveLength(1);
      expect(result[0].topic).toBe('AI');
    });

    it('throws for non-array JSON', () => {
      expect(() => parseJSON('{"topic":"AI"}')).toThrow('JSON input must be an array');
    });

    it('coerces missing fields to empty values', () => {
      const json = JSON.stringify([{ topic: 'AI' }]);
      const result = parseJSON(json);
      expect(result[0].targetAudience).toBe('');
      expect(result[0].targetKeywords).toEqual([]);
      expect(result[0].tone).toBe('');
    });

    it('filters non-string keywords', () => {
      const json = JSON.stringify([
        { topic: 'T', targetAudience: 'A', targetKeywords: ['valid', 123, null], tone: 'casual' },
      ]);
      const result = parseJSON(json);
      expect(result[0].targetKeywords).toEqual(['valid']);
    });
  });
});
