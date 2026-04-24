import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createContentPiecesRouter, ContentPiecesRouterDeps } from '../../src/api/content-pieces.router';
import { ContentPiece, ContentPieceStatus, InfographicOption, SEOElements } from '../../src/types';
import type { Request, Response } from 'express';

// ─── Helpers ────────────────────────────────────────────────────────────────

function makePiece(overrides: Partial<ContentPiece> = {}): ContentPiece {
  return {
    id: 'piece-1',
    briefId: 'brief-1',
    status: ContentPieceStatus.InReview,
    title: 'Test Title',
    introduction: 'Intro',
    sections: [{ heading: 'H1', body: 'Body' }],
    conclusion: 'Conclusion',
    rawText: 'raw',
    contentHash: 'hash',
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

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

function makeSeoElements(overrides: Partial<SEOElements> = {}): SEOElements {
  return {
    id: 'seo-1',
    contentPieceId: 'piece-1',
    metaTitle: 'Meta Title',
    metaDescription: 'Meta Description',
    primaryKeyword: 'keyword',
    secondaryKeywords: ['a', 'b', 'c', 'd', 'e'],
    openGraphTags: { ogTitle: '', ogDescription: '', ogImage: '', ogUrl: '', ogType: '' },
    canonicalUrl: 'https://example.com/page',
    structuredData: {},
    readabilityScore: 80,
    issues: [],
    reviewerEdited: false,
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

function makeDeps(): ContentPiecesRouterDeps {
  return {
    orchestrator: {
      approvePiece: vi.fn().mockResolvedValue(undefined),
      requestRevision: vi.fn().mockResolvedValue(undefined),
    } as any,
    contentPieceRepo: {
      findById: vi.fn().mockResolvedValue(makePiece()),
      findByStatus: vi.fn().mockResolvedValue([makePiece()]),
      transitionStatus: vi.fn().mockResolvedValue(makePiece({ status: ContentPieceStatus.Rejected })),
    } as any,
    infographicRepo: {
      findByContentPieceId: vi.fn().mockResolvedValue([makeInfographic()]),
    } as any,
    seoRepo: {
      findByContentPieceId: vi.fn().mockResolvedValue(makeSeoElements()),
      update: vi.fn().mockResolvedValue(makeSeoElements({ reviewerEdited: true })),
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

describe('content-pieces.router', () => {
  let deps: ContentPiecesRouterDeps;
  let router: any;

  beforeEach(() => {
    deps = makeDeps();
    router = createContentPiecesRouter(deps);
  });

  // ── GET / ───────────────────────────────────────────────────────────────

  describe('GET /', () => {
    it('returns paginated pieces', async () => {
      const req = mockRequest({ query: { page: '1', limit: '20' } });
      const res = mockResponse();

      const handler = getHandler(router, 'get', '/');
      await handler(req, res);

      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          pieces: expect.any(Array),
          pagination: expect.objectContaining({ page: 1, limit: 20, total: 1, totalPages: 1 }),
        }),
      );
    });

    it('filters by status', async () => {
      const req = mockRequest({ query: { status: 'in_review' } });
      const res = mockResponse();

      const handler = getHandler(router, 'get', '/');
      await handler(req, res);

      expect(deps.contentPieceRepo.findByStatus).toHaveBeenCalledWith(ContentPieceStatus.InReview);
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
      (deps.contentPieceRepo.findByStatus as any).mockResolvedValue(
        Array.from({ length: 5 }, (_, i) => makePiece({ id: `p-${i}` })),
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

  // ── GET /:id ────────────────────────────────────────────────────────────

  describe('GET /:id', () => {
    it('returns piece with infographics and SEO elements', async () => {
      const req = mockRequest({ params: { id: 'piece-1' } });
      const res = mockResponse();

      const handler = getHandler(router, 'get', '/:id');
      await handler(req, res);

      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          piece: expect.any(Object),
          infographics: expect.any(Array),
          seoElements: expect.any(Object),
        }),
      );
    });

    it('returns 404 when piece not found', async () => {
      (deps.contentPieceRepo.findById as any).mockResolvedValue(null);

      const req = mockRequest({ params: { id: 'missing' } });
      const res = mockResponse();

      const handler = getHandler(router, 'get', '/:id');
      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
    });
  });

  // ── POST /:id/approve ──────────────────────────────────────────────────

  describe('POST /:id/approve', () => {
    it('returns 200 on successful approval', async () => {
      const req = mockRequest({
        params: { id: 'piece-1' },
        body: { selectedInfographicIds: ['infographic-1'] },
      });
      const res = mockResponse();

      const handler = getHandler(router, 'post', '/:id/approve');
      await handler(req, res);

      expect(deps.orchestrator.approvePiece).toHaveBeenCalledWith('piece-1', ['infographic-1']);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ message: expect.stringContaining('approved') }),
      );
    });

    it('returns 400 when selectedInfographicIds is missing', async () => {
      const req = mockRequest({ params: { id: 'piece-1' }, body: {} });
      const res = mockResponse();

      const handler = getHandler(router, 'post', '/:id/approve');
      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ error: expect.stringContaining('selectedInfographicIds') }),
      );
    });

    it('returns 404 when piece not found', async () => {
      (deps.contentPieceRepo.findById as any).mockResolvedValue(null);

      const req = mockRequest({
        params: { id: 'missing' },
        body: { selectedInfographicIds: [] },
      });
      const res = mockResponse();

      const handler = getHandler(router, 'post', '/:id/approve');
      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
    });

    it('returns 409 when piece is not in review', async () => {
      (deps.orchestrator.approvePiece as any).mockRejectedValue(
        new Error('Cannot approve: piece is in "queued" status, expected "in_review"'),
      );

      const req = mockRequest({
        params: { id: 'piece-1' },
        body: { selectedInfographicIds: ['infographic-1'] },
      });
      const res = mockResponse();

      const handler = getHandler(router, 'post', '/:id/approve');
      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(409);
    });
  });

  // ── POST /:id/reject ──────────────────────────────────────────────────

  describe('POST /:id/reject', () => {
    it('returns 200 on successful rejection', async () => {
      const req = mockRequest({ params: { id: 'piece-1' } });
      const res = mockResponse();

      const handler = getHandler(router, 'post', '/:id/reject');
      await handler(req, res);

      expect(deps.contentPieceRepo.transitionStatus).toHaveBeenCalledWith(
        'piece-1',
        ContentPieceStatus.Rejected,
      );
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ message: expect.stringContaining('rejected') }),
      );
    });

    it('returns 404 when piece not found', async () => {
      (deps.contentPieceRepo.findById as any).mockResolvedValue(null);

      const req = mockRequest({ params: { id: 'missing' } });
      const res = mockResponse();

      const handler = getHandler(router, 'post', '/:id/reject');
      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
    });

    it('returns 409 when piece is not in review', async () => {
      (deps.contentPieceRepo.findById as any).mockResolvedValue(
        makePiece({ status: ContentPieceStatus.Queued }),
      );

      const req = mockRequest({ params: { id: 'piece-1' } });
      const res = mockResponse();

      const handler = getHandler(router, 'post', '/:id/reject');
      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(409);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ error: expect.stringContaining('Cannot reject') }),
      );
    });
  });

  // ── POST /:id/revise ──────────────────────────────────────────────────

  describe('POST /:id/revise', () => {
    it('returns 200 on successful revision request', async () => {
      const req = mockRequest({
        params: { id: 'piece-1' },
        body: { notes: 'Please improve the intro' },
      });
      const res = mockResponse();

      const handler = getHandler(router, 'post', '/:id/revise');
      await handler(req, res);

      expect(deps.orchestrator.requestRevision).toHaveBeenCalledWith('piece-1', 'Please improve the intro');
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ message: expect.stringContaining('Revision requested') }),
      );
    });

    it('returns 400 when notes is missing', async () => {
      const req = mockRequest({ params: { id: 'piece-1' }, body: {} });
      const res = mockResponse();

      const handler = getHandler(router, 'post', '/:id/revise');
      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ error: expect.stringContaining('notes') }),
      );
    });

    it('returns 400 when notes is empty string', async () => {
      const req = mockRequest({ params: { id: 'piece-1' }, body: { notes: '   ' } });
      const res = mockResponse();

      const handler = getHandler(router, 'post', '/:id/revise');
      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
    });

    it('returns 404 when piece not found', async () => {
      (deps.contentPieceRepo.findById as any).mockResolvedValue(null);

      const req = mockRequest({
        params: { id: 'missing' },
        body: { notes: 'Fix it' },
      });
      const res = mockResponse();

      const handler = getHandler(router, 'post', '/:id/revise');
      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
    });

    it('returns 409 when piece is not in review', async () => {
      (deps.orchestrator.requestRevision as any).mockRejectedValue(
        new Error('Cannot request revision: piece is in "queued" status, expected "in_review"'),
      );

      const req = mockRequest({
        params: { id: 'piece-1' },
        body: { notes: 'Fix it' },
      });
      const res = mockResponse();

      const handler = getHandler(router, 'post', '/:id/revise');
      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(409);
    });
  });

  // ── PATCH /:id/seo ────────────────────────────────────────────────────

  describe('PATCH /:id/seo', () => {
    it('returns updated SEO elements', async () => {
      const req = mockRequest({
        params: { id: 'piece-1' },
        body: { metaTitle: 'New Title' },
      });
      const res = mockResponse();

      const handler = getHandler(router, 'patch', '/:id/seo');
      await handler(req, res);

      expect(deps.seoRepo.update).toHaveBeenCalledWith('seo-1', {
        metaTitle: 'New Title',
        reviewerEdited: true,
      });
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ seoElements: expect.any(Object) }),
      );
    });

    it('returns 404 when piece not found', async () => {
      (deps.contentPieceRepo.findById as any).mockResolvedValue(null);

      const req = mockRequest({ params: { id: 'missing' }, body: { metaTitle: 'X' } });
      const res = mockResponse();

      const handler = getHandler(router, 'patch', '/:id/seo');
      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
    });

    it('returns 404 when SEO elements not found', async () => {
      (deps.seoRepo.findByContentPieceId as any).mockResolvedValue(null);

      const req = mockRequest({ params: { id: 'piece-1' }, body: { metaTitle: 'X' } });
      const res = mockResponse();

      const handler = getHandler(router, 'patch', '/:id/seo');
      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ error: expect.stringContaining('SEO elements') }),
      );
    });
  });
});
