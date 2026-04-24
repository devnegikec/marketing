import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createInfographicsRouter, InfographicsRouterDeps } from '../../src/api/infographics.router';
import { InfographicOption } from '../../src/types';
import type { Request, Response } from 'express';

// ─── Helpers ────────────────────────────────────────────────────────────────

function makeInfographic(overrides: Partial<InfographicOption> = {}): InfographicOption {
  return {
    id: 'infographic-1',
    contentPieceId: 'piece-1',
    imageUrl: 'https://example.com/img.png',
    format: 'png',
    description: 'A chart',
    dataPoints: ['point1'],
    selected: false,
    manualUpload: false,
    createdAt: new Date(),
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

function makeDeps(): InfographicsRouterDeps {
  return {
    infographicRepo: {
      create: vi.fn().mockResolvedValue(makeInfographic({ manualUpload: true })),
      findByContentPieceId: vi.fn().mockResolvedValue([makeInfographic()]),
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

describe('infographics.router', () => {
  let deps: InfographicsRouterDeps;
  let router: any;

  beforeEach(() => {
    deps = makeDeps();
    router = createInfographicsRouter(deps);
  });

  describe('POST /upload', () => {
    it('returns 201 with created infographic on valid input', async () => {
      const req = mockRequest({
        params: { id: 'piece-1' },
        body: { imageUrl: 'https://example.com/img.png', format: 'png', description: 'A chart' },
      });
      const res = mockResponse();

      const handler = getHandler(router, 'post', '/upload');
      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ infographic: expect.any(Object) }),
      );
      expect(deps.infographicRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ contentPieceId: 'piece-1', manualUpload: true }),
      );
    });

    it('returns 400 when imageUrl is missing', async () => {
      const req = mockRequest({
        params: { id: 'piece-1' },
        body: { format: 'png' },
      });
      const res = mockResponse();

      const handler = getHandler(router, 'post', '/upload');
      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ error: expect.stringContaining('imageUrl') }),
      );
    });

    it('returns 400 when format is invalid', async () => {
      const req = mockRequest({
        params: { id: 'piece-1' },
        body: { imageUrl: 'https://example.com/img.jpg', format: 'jpg' },
      });
      const res = mockResponse();

      const handler = getHandler(router, 'post', '/upload');
      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ error: expect.stringContaining('format') }),
      );
    });
  });

  describe('GET /', () => {
    it('returns infographics for the content piece', async () => {
      const req = mockRequest({ params: { id: 'piece-1' } });
      const res = mockResponse();

      const handler = getHandler(router, 'get', '/');
      await handler(req, res);

      expect(deps.infographicRepo.findByContentPieceId).toHaveBeenCalledWith('piece-1');
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ infographics: expect.any(Array) }),
      );
    });
  });
});
