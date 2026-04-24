import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createBriefsRouter, BriefsRouterDeps } from '../../src/api/briefs.router';
import { BriefStatus, ContentBrief, ContentPiece, ContentPieceStatus, BatchResult } from '../../src/types';
import type { Request, Response } from 'express';

// ─── Helpers ────────────────────────────────────────────────────────────────

function makeBrief(overrides: Partial<ContentBrief> = {}): ContentBrief {
  return {
    id: 'brief-1',
    topic: 'Test Topic',
    targetAudience: 'Developers',
    targetKeywords: ['testing'],
    tone: 'professional',
    instructions: '',
    sourceType: 'manual',
    status: BriefStatus.Pending,
    reviewerId: 'rev-1',
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function makePiece(overrides: Partial<ContentPiece> = {}): ContentPiece {
  return {
    id: 'piece-1',
    briefId: 'brief-1',
    status: ContentPieceStatus.Queued,
    title: '',
    introduction: '',
    sections: [],
    conclusion: '',
    rawText: '',
    contentHash: '',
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

// ─── Deps factory ───────────────────────────────────────────────────────────

function makeDeps(): BriefsRouterDeps {
  return {
    orchestrator: {
      submitBrief: vi.fn().mockResolvedValue(makePiece()),
      submitBatch: vi.fn().mockResolvedValue({ successful: [], errors: [], totalSubmitted: 0 } as BatchResult),
      cancelBrief: vi.fn().mockResolvedValue(undefined),
    } as any,
    briefRepo: {
      create: vi.fn().mockResolvedValue(makeBrief()),
      findById: vi.fn().mockResolvedValue(makeBrief()),
      findAll: vi.fn().mockResolvedValue([makeBrief()]),
    } as any,
    batchParser: {
      validateBriefInput: vi.fn().mockReturnValue(null),
      validateBatch: vi.fn().mockReturnValue({ valid: true, errors: [] }),
      parseCSV: vi.fn().mockReturnValue([]),
      parseJSON: vi.fn().mockReturnValue([]),
    } as any,
  };
}

// ─── Extract route handler from router ──────────────────────────────────────

function getHandler(router: any, method: string, path: string) {
  for (const layer of router.stack) {
    if (layer.route && layer.route.path === path && layer.route.methods[method]) {
      return layer.route.stack[0].handle;
    }
  }
  throw new Error(`No handler found for ${method.toUpperCase()} ${path}`);
}

// ─── Tests ──────────────────────────────────────────────────────────────────

describe('briefs.router', () => {
  let deps: BriefsRouterDeps;
  let router: any;

  beforeEach(() => {
    deps = makeDeps();
    router = createBriefsRouter(deps);
  });

  // ── POST / ──────────────────────────────────────────────────────────────

  describe('POST /', () => {
    it('returns 201 with brief and piece on valid input', async () => {
      const req = mockRequest({
        body: { topic: 'AI', targetAudience: 'devs', targetKeywords: ['ai'], tone: 'casual' },
      });
      const res = mockResponse();

      const handler = getHandler(router, 'post', '/');
      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ brief: expect.any(Object), piece: expect.any(Object) }),
      );
    });

    it('returns 400 when validation fails', async () => {
      (deps.batchParser.validateBriefInput as any).mockReturnValue({
        index: 0,
        errors: ['topic is required'],
      });

      const req = mockRequest({ body: {} });
      const res = mockResponse();

      const handler = getHandler(router, 'post', '/');
      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ error: 'Validation failed' }),
      );
    });

    it('returns 400 when orchestrator throws Invalid brief', async () => {
      (deps.orchestrator.submitBrief as any).mockRejectedValue(
        new Error('Invalid brief: topic is required'),
      );

      const req = mockRequest({
        body: { topic: 'x', targetAudience: 'y', targetKeywords: ['z'], tone: 'w' },
      });
      const res = mockResponse();

      const handler = getHandler(router, 'post', '/');
      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
    });
  });

  // ── POST /batch ─────────────────────────────────────────────────────────

  describe('POST /batch', () => {
    it('returns 400 for unsupported content type', async () => {
      const req = mockRequest({ headers: { 'content-type': 'text/plain' } });
      const res = mockResponse();

      const handler = getHandler(router, 'post', '/batch');
      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ error: expect.stringContaining('Unsupported Content-Type') }),
      );
    });

    it('parses CSV body when content-type is text/csv', async () => {
      const csvInputs = [
        { topic: 'A', targetAudience: 'B', targetKeywords: ['k'], tone: 'casual' },
      ];
      (deps.batchParser.parseCSV as any).mockReturnValue(csvInputs);

      const req = mockRequest({
        headers: { 'content-type': 'text/csv' },
        body: 'topic,targetAudience,targetKeywords,tone\nA,B,k,casual',
      });
      const res = mockResponse();

      const handler = getHandler(router, 'post', '/batch');
      await handler(req, res);

      expect(deps.batchParser.parseCSV).toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(201);
    });

    it('parses JSON array body when content-type is application/json', async () => {
      const jsonInputs = [
        { topic: 'A', targetAudience: 'B', targetKeywords: ['k'], tone: 'casual' },
      ];

      const req = mockRequest({
        headers: { 'content-type': 'application/json' },
        body: jsonInputs,
      });
      const res = mockResponse();

      const handler = getHandler(router, 'post', '/batch');
      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(201);
    });

    it('returns 400 when batch validation fails', async () => {
      (deps.batchParser.parseCSV as any).mockReturnValue([
        { topic: '', targetAudience: '', targetKeywords: [], tone: '' },
      ]);
      (deps.batchParser.validateBatch as any).mockReturnValue({
        valid: false,
        errors: [{ index: 0, errors: ['topic is required'] }],
      });

      const req = mockRequest({
        headers: { 'content-type': 'text/csv' },
        body: 'header\nbad',
      });
      const res = mockResponse();

      const handler = getHandler(router, 'post', '/batch');
      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ error: 'Batch validation failed' }),
      );
    });

    it('returns 400 when batch is empty', async () => {
      (deps.batchParser.parseCSV as any).mockReturnValue([]);

      const req = mockRequest({
        headers: { 'content-type': 'text/csv' },
        body: 'header\n',
      });
      const res = mockResponse();

      const handler = getHandler(router, 'post', '/batch');
      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ error: expect.stringContaining('empty') }),
      );
    });
  });

  // ── GET / ───────────────────────────────────────────────────────────────

  describe('GET /', () => {
    it('returns paginated briefs', async () => {
      const req = mockRequest({ query: { page: '1', limit: '20' } });
      const res = mockResponse();

      const handler = getHandler(router, 'get', '/');
      await handler(req, res);

      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          briefs: expect.any(Array),
          pagination: expect.objectContaining({ page: 1, limit: 20, total: 1, totalPages: 1 }),
        }),
      );
    });

    it('filters by status', async () => {
      const req = mockRequest({ query: { status: 'pending' } });
      const res = mockResponse();

      const handler = getHandler(router, 'get', '/');
      await handler(req, res);

      expect(deps.briefRepo.findAll).toHaveBeenCalledWith({ status: BriefStatus.Pending });
    });

    it('returns 400 for invalid status filter', async () => {
      const req = mockRequest({ query: { status: 'invalid_status' } });
      const res = mockResponse();

      const handler = getHandler(router, 'get', '/');
      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ error: expect.stringContaining('Invalid status') }),
      );
    });

    it('clamps page and limit to valid ranges', async () => {
      (deps.briefRepo.findAll as any).mockResolvedValue(
        Array.from({ length: 5 }, (_, i) => makeBrief({ id: `b-${i}` })),
      );

      const req = mockRequest({ query: { page: '-1', limit: '200' } });
      const res = mockResponse();

      const handler = getHandler(router, 'get', '/');
      await handler(req, res);

      const call = (res.json as any).mock.calls[0][0];
      expect(call.pagination.page).toBe(1);
      expect(call.pagination.limit).toBe(100);
    });
  });

  // ── DELETE /:id ─────────────────────────────────────────────────────────

  describe('DELETE /:id', () => {
    it('returns 200 on successful cancellation', async () => {
      const req = mockRequest({ params: { id: 'brief-1' } });
      const res = mockResponse();

      const handler = getHandler(router, 'delete', '/:id');
      await handler(req, res);

      expect(deps.orchestrator.cancelBrief).toHaveBeenCalledWith('brief-1');
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ message: expect.stringContaining('cancelled') }),
      );
    });

    it('returns 404 when brief not found', async () => {
      (deps.briefRepo.findById as any).mockResolvedValue(null);

      const req = mockRequest({ params: { id: 'missing' } });
      const res = mockResponse();

      const handler = getHandler(router, 'delete', '/:id');
      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
    });

    it('returns 409 when cancellation violates pre-review constraint', async () => {
      (deps.orchestrator.cancelBrief as any).mockRejectedValue(
        new Error('Cannot cancel brief: content piece is in "in_review" status'),
      );

      const req = mockRequest({ params: { id: 'brief-1' } });
      const res = mockResponse();

      const handler = getHandler(router, 'delete', '/:id');
      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(409);
    });
  });
});
