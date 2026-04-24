import React, { useState, useEffect } from 'react';
import { ContentPieceStatus } from '../../types';
import { apiClient } from '../api-client';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { ErrorAlert } from '../components/ErrorAlert';

// ─── API response shapes ────────────────────────────────────────────────────

interface StatusResponse {
  statusCounts: Record<string, number>;
  queueSize: number;
}

interface MetricsResponse {
  averageReviewTimeMs: number;
  dailyThroughput: number;
}

// ─── Status grouping ────────────────────────────────────────────────────────

interface StatusGroup {
  label: string;
  color: string;
  bgColor: string;
  statuses: ContentPieceStatus[];
}

const STATUS_GROUPS: StatusGroup[] = [
  {
    label: 'In Progress',
    color: '#1d4ed8',
    bgColor: '#dbeafe',
    statuses: [
      ContentPieceStatus.Queued,
      ContentPieceStatus.Generating,
      ContentPieceStatus.ProcessingParallel,
      ContentPieceStatus.ContentReady,
    ],
  },
  {
    label: 'Review',
    color: '#92400e',
    bgColor: '#fef3c7',
    statuses: [
      ContentPieceStatus.ReadyForReview,
      ContentPieceStatus.InReview,
      ContentPieceStatus.RevisionRequested,
    ],
  },
  {
    label: 'Publishing',
    color: '#6d28d9',
    bgColor: '#ede9fe',
    statuses: [
      ContentPieceStatus.Approved,
      ContentPieceStatus.Publishing,
    ],
  },
  {
    label: 'Completed',
    color: '#065f46',
    bgColor: '#d1fae5',
    statuses: [ContentPieceStatus.Published],
  },
  {
    label: 'Failed / Rejected',
    color: '#991b1b',
    bgColor: '#fee2e2',
    statuses: [
      ContentPieceStatus.Failed,
      ContentPieceStatus.Rejected,
    ],
  },
];

// ─── Helpers ────────────────────────────────────────────────────────────────

function groupCount(
  statusCounts: Record<string, number>,
  statuses: ContentPieceStatus[],
): number {
  return statuses.reduce((sum, s) => sum + (statusCounts[s] ?? 0), 0);
}

function formatDuration(ms: number): string {
  if (ms <= 0) return '0m';
  const minutes = Math.round(ms / 60000);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const remaining = minutes % 60;
  return `${hours}h ${remaining}m`;
}

const STATUS_LABELS: Record<string, string> = {
  [ContentPieceStatus.Queued]: 'Queued',
  [ContentPieceStatus.Generating]: 'Generating',
  [ContentPieceStatus.ContentReady]: 'Content Ready',
  [ContentPieceStatus.ProcessingParallel]: 'Processing Parallel',
  [ContentPieceStatus.ReadyForReview]: 'Ready for Review',
  [ContentPieceStatus.InReview]: 'In Review',
  [ContentPieceStatus.RevisionRequested]: 'Revision Requested',
  [ContentPieceStatus.Approved]: 'Approved',
  [ContentPieceStatus.Publishing]: 'Publishing',
  [ContentPieceStatus.Published]: 'Published',
  [ContentPieceStatus.Failed]: 'Failed',
  [ContentPieceStatus.Rejected]: 'Rejected',
};

// ─── Component ──────────────────────────────────────────────────────────────

export function PipelineStatus() {
  const [statusData, setStatusData] = useState<StatusResponse | null>(null);
  const [metricsData, setMetricsData] = useState<MetricsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function fetchData() {
      setLoading(true);
      setError(null);
      try {
        const [status, metrics] = await Promise.all([
          apiClient.get<StatusResponse>('/pipeline/status'),
          apiClient.get<MetricsResponse>('/pipeline/metrics'),
        ]);
        if (cancelled) return;
        setStatusData(status);
        setMetricsData(metrics);
      } catch (err: unknown) {
        if (cancelled) return;
        const message =
          err && typeof err === 'object' && 'message' in err
            ? (err as { message: string }).message
            : 'Failed to load pipeline status';
        setError(message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    fetchData();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) return <LoadingSpinner message="Loading pipeline status..." />;
  if (error) return <ErrorAlert message={error} onDismiss={() => setError(null)} />;
  if (!statusData || !metricsData) return null;

  const totalPieces = Object.values(statusData.statusCounts).reduce(
    (sum, n) => sum + n,
    0,
  );

  return (
    <div>
      <h2 style={{ margin: '0 0 16px' }}>Pipeline Status</h2>

      {/* ── Metrics row ─────────────────────────────────────────────── */}
      <div style={{ display: 'flex', gap: '16px', marginBottom: '24px', flexWrap: 'wrap' }}>
        <MetricCard label="Total Pieces" value={String(totalPieces)} />
        <MetricCard label="Review Queue" value={String(statusData.queueSize)} />
        <MetricCard
          label="Avg Review Time"
          value={formatDuration(metricsData.averageReviewTimeMs)}
        />
        <MetricCard
          label="Published Today"
          value={String(metricsData.dailyThroughput)}
        />
      </div>

      {/* ── Status groups ───────────────────────────────────────────── */}
      <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', marginBottom: '24px' }}>
        {STATUS_GROUPS.map((group) => {
          const count = groupCount(statusData.statusCounts, group.statuses);
          return (
            <div
              key={group.label}
              style={{
                flex: '1 1 180px',
                padding: '16px',
                borderRadius: '8px',
                backgroundColor: group.bgColor,
                border: `1px solid ${group.color}33`,
              }}
            >
              <div style={{ fontSize: '13px', color: group.color, fontWeight: 600 }}>
                {group.label}
              </div>
              <div style={{ fontSize: '32px', fontWeight: 700, color: group.color }}>
                {count}
              </div>
              <ul style={{ margin: '8px 0 0', padding: 0, listStyle: 'none' }}>
                {group.statuses.map((s) => (
                  <li
                    key={s}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: '12px',
                      color: '#374151',
                      padding: '2px 0',
                    }}
                  >
                    <span>{STATUS_LABELS[s] ?? s}</span>
                    <span style={{ fontWeight: 600 }}>
                      {statusData.statusCounts[s] ?? 0}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Small sub-component ────────────────────────────────────────────────────

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <div
      style={{
        padding: '12px 16px',
        backgroundColor: '#f3f4f6',
        borderRadius: '6px',
        minWidth: '140px',
      }}
    >
      <div style={{ fontSize: '12px', color: '#6b7280' }}>{label}</div>
      <div style={{ fontSize: '24px', fontWeight: 700 }}>{value}</div>
    </div>
  );
}
