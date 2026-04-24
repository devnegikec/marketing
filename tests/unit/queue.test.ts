import { describe, it, expect, vi, beforeEach } from 'vitest';
import { InMemoryQueue } from '../../src/pipeline/queue';
import { PipelineStage } from '../../src/types';

describe('InMemoryQueue', () => {
  let queue: InMemoryQueue;

  beforeEach(() => {
    queue = new InMemoryQueue();
  });

  describe('enqueue / dequeue', () => {
    it('should enqueue and dequeue a job for a stage', async () => {
      await queue.enqueue(PipelineStage.Generation, { pieceId: 'p1', briefId: 'b1' });
      const job = queue.dequeue(PipelineStage.Generation);
      expect(job).toBeDefined();
      expect(job!.payload.pieceId).toBe('p1');
      expect(job!.payload.briefId).toBe('b1');
      expect(job!.stage).toBe(PipelineStage.Generation);
    });

    it('should return undefined when dequeuing from empty stage', () => {
      const job = queue.dequeue(PipelineStage.SEO);
      expect(job).toBeUndefined();
    });

    it('should dequeue in FIFO order', async () => {
      await queue.enqueue(PipelineStage.Generation, { pieceId: 'p1', briefId: 'b1' });
      await queue.enqueue(PipelineStage.Generation, { pieceId: 'p2', briefId: 'b2' });

      const first = queue.dequeue(PipelineStage.Generation);
      const second = queue.dequeue(PipelineStage.Generation);

      expect(first!.payload.pieceId).toBe('p1');
      expect(second!.payload.pieceId).toBe('p2');
    });

    it('should keep stages independent', async () => {
      await queue.enqueue(PipelineStage.Generation, { pieceId: 'p1', briefId: 'b1' });
      await queue.enqueue(PipelineStage.SEO, { pieceId: 'p2', briefId: 'b2' });

      expect(queue.pendingCount(PipelineStage.Generation)).toBe(1);
      expect(queue.pendingCount(PipelineStage.SEO)).toBe(1);

      const genJob = queue.dequeue(PipelineStage.Generation);
      expect(genJob!.payload.pieceId).toBe('p1');
      expect(queue.pendingCount(PipelineStage.SEO)).toBe(1);
    });

    it('should preserve revisionNotes in payload', async () => {
      await queue.enqueue(PipelineStage.Generation, {
        pieceId: 'p1',
        briefId: 'b1',
        revisionNotes: 'fix intro',
      });
      const job = queue.dequeue(PipelineStage.Generation);
      expect(job!.payload.revisionNotes).toBe('fix intro');
    });
  });

  describe('pendingCount / totalPending', () => {
    it('should track pending counts correctly', async () => {
      expect(queue.totalPending()).toBe(0);

      await queue.enqueue(PipelineStage.Generation, { pieceId: 'p1', briefId: 'b1' });
      await queue.enqueue(PipelineStage.SEO, { pieceId: 'p2', briefId: 'b2' });
      await queue.enqueue(PipelineStage.SEO, { pieceId: 'p3', briefId: 'b3' });

      expect(queue.pendingCount(PipelineStage.Generation)).toBe(1);
      expect(queue.pendingCount(PipelineStage.SEO)).toBe(2);
      expect(queue.totalPending()).toBe(3);

      queue.dequeue(PipelineStage.Generation);
      expect(queue.totalPending()).toBe(2);
    });
  });

  describe('registerWorker / processOnce', () => {
    it('should process jobs through registered workers', async () => {
      const handler = vi.fn().mockResolvedValue(undefined);
      queue.registerWorker(PipelineStage.Generation, handler);

      await queue.enqueue(PipelineStage.Generation, { pieceId: 'p1', briefId: 'b1' });
      await queue.enqueue(PipelineStage.Generation, { pieceId: 'p2', briefId: 'b2' });

      const processed = await queue.processOnce();
      expect(processed).toBe(2);
      expect(handler).toHaveBeenCalledTimes(2);
    });

    it('should not process jobs for stages without workers', async () => {
      await queue.enqueue(PipelineStage.Generation, { pieceId: 'p1', briefId: 'b1' });

      const processed = await queue.processOnce();
      expect(processed).toBe(0);
      expect(queue.pendingCount(PipelineStage.Generation)).toBe(1);
    });

    it('should process multiple stages in one pass', async () => {
      const genHandler = vi.fn().mockResolvedValue(undefined);
      const seoHandler = vi.fn().mockResolvedValue(undefined);
      queue.registerWorker(PipelineStage.Generation, genHandler);
      queue.registerWorker(PipelineStage.SEO, seoHandler);

      await queue.enqueue(PipelineStage.Generation, { pieceId: 'p1', briefId: 'b1' });
      await queue.enqueue(PipelineStage.SEO, { pieceId: 'p2', briefId: 'b2' });

      const processed = await queue.processOnce();
      expect(processed).toBe(2);
      expect(genHandler).toHaveBeenCalledTimes(1);
      expect(seoHandler).toHaveBeenCalledTimes(1);
    });
  });

  describe('startProcessing / stopProcessing', () => {
    it('should start and stop without errors', () => {
      queue.startProcessing();
      queue.stopProcessing();
    });

    it('should be idempotent on start', () => {
      queue.startProcessing();
      queue.startProcessing(); // should not throw
      queue.stopProcessing();
    });
  });
});
