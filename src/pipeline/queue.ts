import { PipelineStage } from '../types';
import { PipelineQueue } from './orchestrator';

// ─── Queue Job ──────────────────────────────────────────────────────────────

export interface QueueJob {
  id: string;
  stage: PipelineStage;
  payload: { pieceId: string; briefId: string; revisionNotes?: string };
  enqueuedAt: Date;
}

// ─── Worker Handler ─────────────────────────────────────────────────────────

export type WorkerHandler = (job: QueueJob) => Promise<void>;

// ─── In-Memory Queue ────────────────────────────────────────────────────────

let jobCounter = 0;

export class InMemoryQueue implements PipelineQueue {
  private queues: Map<PipelineStage, QueueJob[]> = new Map();
  private workers: Map<PipelineStage, WorkerHandler> = new Map();
  private processing = false;
  private pollIntervalMs: number;
  private pollTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(pollIntervalMs = 100) {
    this.pollIntervalMs = pollIntervalMs;
  }

  async enqueue(
    stage: PipelineStage,
    payload: { pieceId: string; briefId: string; revisionNotes?: string },
  ): Promise<void> {
    const job: QueueJob = {
      id: `job-${++jobCounter}`,
      stage,
      payload,
      enqueuedAt: new Date(),
    };

    const queue = this.queues.get(stage) ?? [];
    queue.push(job);
    this.queues.set(stage, queue);
  }

  dequeue(stage: PipelineStage): QueueJob | undefined {
    const queue = this.queues.get(stage);
    if (!queue || queue.length === 0) return undefined;
    return queue.shift();
  }

  registerWorker(stage: PipelineStage, handler: WorkerHandler): void {
    this.workers.set(stage, handler);
  }

  startProcessing(): void {
    if (this.processing) return;
    this.processing = true;
    this.poll();
  }

  stopProcessing(): void {
    this.processing = false;
    if (this.pollTimer) {
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }
  }

  /** Visible for testing: process all pending jobs once across all stages. */
  async processOnce(): Promise<number> {
    let processed = 0;

    for (const [stage, handler] of this.workers) {
      let job = this.dequeue(stage);
      while (job) {
        await handler(job);
        processed++;
        job = this.dequeue(stage);
      }
    }

    return processed;
  }

  /** Returns the number of pending jobs for a given stage. */
  pendingCount(stage: PipelineStage): number {
    return this.queues.get(stage)?.length ?? 0;
  }

  /** Returns total pending jobs across all stages. */
  totalPending(): number {
    let total = 0;
    for (const queue of this.queues.values()) {
      total += queue.length;
    }
    return total;
  }

  private poll(): void {
    if (!this.processing) return;

    this.processOnce().finally(() => {
      if (this.processing) {
        this.pollTimer = setTimeout(() => this.poll(), this.pollIntervalMs);
      }
    });
  }
}
