import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createPipelineRouter, PipelineRouterDeps } from '../../src/api/pipeline.router';
import { ContentPiece, ContentPieceStatus } from '../../src/types';
import type { Request, Response } from 'express';

// ─── Helpers ────────────────────────────────────────────────────────────────

function makePiece(overrides: Partial<ContentPiece> = {}): ContentPiece {
  return {
    id: 'piece-1',
    briefId: 'brief-1',
    status: ContentPieceStatus.ReadyForReview,
    title: 'Test',
    introduction: 'Intro',
    sections: [],
    conclusion: 'End',
    rawText: 'raw',
    contentHash: 'hash',
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function mockResponse(): Response {
  const res: Partial<Response> = {};
  res.status = vi.fn().mockReturnValue(res);
  res.json = vi.fn().mockReturnValue(res);
  return res as Response;
}

function mockRequest(overrides: Partial<Request> = {}): Request {
  return {
    body: {},
    params: {},
    query: {},
    headers: {},
    ...overrides,
  } as unknown as Request;
}

function makeDeps(pieces: ContentPiece[] = []): PipelineRouterDeps {
  return {
    contentPieceRepo: {
      findByStatus: vi.fn().mockImplementation((status: ContentPieceStatus) =>
        Promise.resolve(pieces.filter((p) => p.status === status)),
      ),
    } as any,
  };
}

function getHandler(router: any, method: string, path: string) {
  for (const layer of router.stack) {
    if (layer.route && layer.route.path === path && layer.route.methods[method]) {
      return layer.route.stack[0].handle;
    }
  }
  throw new Error(`No handler found for ${method.toUpperCase()} ${path}`);
}

// ─── Tests ──────────────────────────────────────────────────────────────────

describe('pipeline.router', () => {
  describe('GET /status', () => {
    it('returns status counts and queue size', async () => {
      const pieces = [
        makePiece({ id: 'p1', status: ContentPieceStatus.ReadyForReview }),
        makePiece({ id: 'p2', status: ContentPieceStatus.InReview }),
        makePiece({ id: 'p3', status: ContentPieceStatus.Published }),
      ];
      const deps = makeDeps(pieces);
      const router = createPipelineRouter(deps);

      const req = mockRequest();
      const res = mockResponse();

      const handler = getHandler(router, 'get', '/status');
      await handler(req, res);

      const body = (res.json as any).mock.calls[0][0];
      expect(body.statusCounts).toBeDefined();
      expect(body.queueSize).toBe(2);
    });

    it('returns zero counts when no pieces exist', async () => {
      const deps = makeDeps([]);
      const router = createPipelineRouter(deps);

      const req = mockRequest();
      const res = mockResponse();

      const handler = getHandler(router, 'get', '/status');
      await handler(req, res);

      const body = (res.json as any).mock.calls[0][0];
      expect(body.queueSize).toBe(0);
    });
  });

  describe('GET /metrics', () => {
    it('returns average review time and daily throughput', async () => {
      const now = new Date();
      const pieces = [
        makePiece({
          id: 'p1',
          status: ContentPieceStatus.Published,
          reviewStartedAt: new Date(now.getTime() - 60000),
          reviewCompletedAt: now,
          publishedAt: now,
        }),
      ];
      const deps = makeDeps(pieces);
      const router = createPipelineRouter(deps);

      const req = mockRequest();
      const res = mockResponse();

      const handler = getHandler(router, 'get', '/metrics');
      await handler(req, res);

      const body = (res.json as any).mock.calls[0][0];
      expect(body.averageReviewTimeMs).toBe(60000);
      expect(body.dailyThroughput).toBe(1);
    });

    it('returns zero metrics when no pieces exist', async () => {
      const deps = makeDeps([]);
      const router = createPipelineRouter(deps);

      const req = mockRequest();
      const res = mockResponse();

      const handler = getHandler(router, 'get', '/metrics');
      await handler(req, res);

      const body = (res.json as any).mock.calls[0][0];
      expect(body.averageReviewTimeMs).toBe(0);
      expect(body.dailyThroughput).toBe(0);
    });
  });
});
