import React, { useState, useEffect } from 'react';
import { ContentPiece, ContentPieceStatus } from '../../types';
import { apiClient, PaginatedResponse } from '../api-client';
import { StatusBadge } from '../components/StatusBadge';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { ErrorAlert } from '../components/ErrorAlert';
import { Pagination } from '../components/Pagination';

export interface ReviewQueueProps {
  onSelectPiece: (pieceId: string) => void;
}

interface PipelineMetrics {
  queueSize: number;
  averageReviewTimeMs: number;
}

const FOUR_HOURS_MS = 4 * 60 * 60 * 1000;

function isEscalated(piece: ContentPiece): boolean {
  if (!piece.reviewStartedAt) return false;
  const enteredAt = new Date(piece.reviewStartedAt).getTime();
  return Date.now() - enteredAt > FOUR_HOURS_MS;
}

function formatDuration(ms: number): string {
  if (ms <= 0) return '0m';
  const minutes = Math.round(ms / 60000);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const remaining = minutes % 60;
  return `${hours}h ${remaining}m`;
}

export function ReviewQueue({ onSelectPiece }: ReviewQueueProps) {
  const [pieces, setPieces] = useState<ContentPiece[]>([]);
  const [metrics, setMetrics] = useState<PipelineMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const limit = 20;

  useEffect(() => {
    let cancelled = false;

    async function fetchData() {
      setLoading(true);
      setError(null);
      try {
        const [reviewReady, inReview, metricsData] = await Promise.all([
          apiClient.get<PaginatedResponse<ContentPiece>>(
            `/content-pieces?status=${ContentPieceStatus.ReadyForReview}&page=${page}&limit=${limit}`
          ),
          apiClient.get<PaginatedResponse<ContentPiece>>(
            `/content-pieces?status=${ContentPieceStatus.InReview}&page=1&limit=100`
          ),
          apiClient.get<PipelineMetrics>('/pipeline/metrics'),
        ]);
        if (cancelled) return;

        const combined = [...reviewReady.data, ...inReview.data];
        setPieces(combined);
        setTotal(reviewReady.total + inReview.total);
        setMetrics(metricsData);
      } catch (err: unknown) {
        if (cancelled) return;
        const message = err && typeof err === 'object' && 'message' in err
          ? (err as { message: string }).message
          : 'Failed to load review queue';
        setError(message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    fetchData();
    return () => { cancelled = true; };
  }, [page]);

  if (loading) return <LoadingSpinner message="Loading review queue..." />;
  if (error) return <ErrorAlert message={error} onDismiss={() => setError(null)} />;

  return (
    <div>
      <h2 style={{ margin: '0 0 16px' }}>Review Queue</h2>

      <div style={{ display: 'flex', gap: '24px', marginBottom: '16px' }}>
        <div style={{ padding: '12px 16px', backgroundColor: '#f3f4f6', borderRadius: '6px' }}>
          <div style={{ fontSize: '12px', color: '#6b7280' }}>Queue Size</div>
          <div style={{ fontSize: '24px', fontWeight: 700 }}>{metrics?.queueSize ?? total}</div>
        </div>
        <div style={{ padding: '12px 16px', backgroundColor: '#f3f4f6', borderRadius: '6px' }}>
          <div style={{ fontSize: '12px', color: '#6b7280' }}>Avg Review Time</div>
          <div style={{ fontSize: '24px', fontWeight: 700 }}>
            {metrics ? formatDuration(metrics.averageReviewTimeMs) : '—'}
          </div>
        </div>
      </div>

      {pieces.length === 0 ? (
        <p style={{ color: '#6b7280' }}>No content pieces awaiting review.</p>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {pieces.map((piece) => {
            const escalated = isEscalated(piece);
            return (
              <li
                key={piece.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  padding: '12px',
                  borderBottom: '1px solid #e5e7eb',
                  backgroundColor: escalated ? '#fef2f2' : 'transparent',
                }}
              >
                {escalated && (
                  <span
                    title="In queue over 4 hours — escalated"
                    style={{ color: '#dc2626', fontWeight: 700, fontSize: '16px' }}
                    role="img"
                    aria-label="Escalation warning"
                  >
                    ⚠
                  </span>
                )}
                <StatusBadge status={piece.status} />
                <span style={{ flex: 1 }}>{piece.title || 'Untitled'}</span>
                <button
                  onClick={() => onSelectPiece(piece.id)}
                  style={{
                    padding: '4px 12px',
                    border: '1px solid #2563eb',
                    borderRadius: '4px',
                    backgroundColor: '#2563eb',
                    color: '#fff',
                    cursor: 'pointer',
                  }}
                >
                  Review
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <Pagination page={page} limit={limit} total={total} onPageChange={setPage} />
    </div>
  );
}
