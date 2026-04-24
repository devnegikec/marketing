import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createIdeasRouter, IdeasRouterDeps } from '../../src/api/ideas.router';
import { ContentIdea, ContentBrief, BriefStatus } from '../../src/types';
import type { Request, Response } from 'express';

// ─── Helpers ────────────────────────────────────────────────────────────────

function makeIdea(overrides: Partial<ContentIdea> = {}): ContentIdea {
  return {
    id: 'idea-1',
    topic: 'AI Trends',
    targetAudience: 'Developers',
    recommendedKeywords: ['ai', 'ml'],
    relevanceScore: 85,
    category: 'technology',
    convertedToBrief: false,
    createdAt: new Date(),
    ...overrides,
  };
}

function makeBrief(overrides: Partial<ContentBrief> = {}): ContentBrief {
  return {
    id: 'brief-1',
    topic: 'AI Trends',
    targetAudience: 'Developers',
    targetKeywords: ['ai', 'ml'],
    tone: 'informative',
    instructions: '',
    sourceType: 'idea',
    status: BriefStatus.Pending,
    reviewerId: 'rev-1',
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

function makeDeps(): IdeasRouterDeps {
  return {
    ideaGenerator: {
      generateIdeas: vi.fn().mockResolvedValue([makeIdea()]),
    } as any,
    ideaRepo: {
      findIdeas: vi.fn().mockResolvedValue([makeIdea()]),
      findIdeaById: vi.fn().mockResolvedValue(makeIdea()),
      markConvertedToBrief: vi.fn().mockResolvedValue(makeIdea({ convertedToBrief: true })),
    } as any,
    briefRepo: {
      create: vi.fn().mockResolvedValue(makeBrief()),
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

describe('ideas.router', () => {
  let deps: IdeasRouterDeps;
  let router: any;

  beforeEach(() => {
    deps = makeDeps();
    router = createIdeasRouter(deps);
  });

  describe('POST /generate', () => {
    it('returns 201 with generated ideas', async () => {
      const req = mockRequest({ body: { userId: 'user-1' } });
      const res = mockResponse();

      const handler = getHandler(router, 'post', '/generate');
      await handler(req, res);

      expect(deps.ideaGenerator.generateIdeas).toHaveBeenCalledWith('user-1');
      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ ideas: expect.any(Array) }),
      );
    });

    it('returns 400 when userId is missing', async () => {
      const req = mockRequest({ body: {} });
      const res = mockResponse();

      const handler = getHandler(router, 'post', '/generate');
      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ error: expect.stringContaining('userId') }),
      );
    });
  });

  describe('GET /', () => {
    it('returns ideas with default sorting', async () => {
      const req = mockRequest({ query: {} });
      const res = mockResponse();

      const handler = getHandler(router, 'get', '/');
      await handler(req, res);

      expect(deps.ideaRepo.findIdeas).toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ ideas: expect.any(Array) }),
      );
    });

    it('accepts valid sortBy parameter', async () => {
      const req = mockRequest({ query: { sortBy: 'relevanceScore' } });
      const res = mockResponse();

      const handler = getHandler(router, 'get', '/');
      await handler(req, res);

      expect(deps.ideaRepo.findIdeas).toHaveBeenCalledWith(
        expect.objectContaining({ sortBy: 'relevance_score' }),
      );
    });

    it('returns 400 for invalid sortBy parameter', async () => {
      const req = mockRequest({ query: { sortBy: 'invalid' } });
      const res = mockResponse();

      const handler = getHandler(router, 'get', '/');
      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ error: expect.stringContaining('sortBy') }),
      );
    });
  });

  describe('POST /:id/create-brief', () => {
    it('returns 201 with created brief', async () => {
      const req = mockRequest({
        params: { id: 'idea-1' },
        body: { reviewerId: 'rev-1' },
      });
      const res = mockResponse();

      const handler = getHandler(router, 'post', '/:id/create-brief');
      await handler(req, res);

      expect(deps.briefRepo.create).toHaveBeenCalled();
      expect(deps.ideaRepo.markConvertedToBrief).toHaveBeenCalledWith('idea-1');
      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ brief: expect.any(Object) }),
      );
    });

    it('returns 400 when reviewerId is missing', async () => {
      const req = mockRequest({
        params: { id: 'idea-1' },
        body: {},
      });
      const res = mockResponse();

      const handler = getHandler(router, 'post', '/:id/create-brief');
      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ error: expect.stringContaining('reviewerId') }),
      );
    });

    it('returns 404 when idea not found', async () => {
      (deps.ideaRepo.findIdeaById as any).mockResolvedValue(null);

      const req = mockRequest({
        params: { id: 'missing' },
        body: { reviewerId: 'rev-1' },
      });
      const res = mockResponse();

      const handler = getHandler(router, 'post', '/:id/create-brief');
      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
    });

    it('returns 409 when idea already converted', async () => {
      (deps.ideaRepo.findIdeaById as any).mockResolvedValue(makeIdea({ convertedToBrief: true }));

      const req = mockRequest({
        params: { id: 'idea-1' },
        body: { reviewerId: 'rev-1' },
      });
      const res = mockResponse();

      const handler = getHandler(router, 'post', '/:id/create-brief');
      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(409);
    });
  });
});
