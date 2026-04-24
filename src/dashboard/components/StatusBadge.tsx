import React from 'react';
import { ContentPieceStatus } from '../../types';

export interface StatusBadgeProps {
  status: ContentPieceStatus;
}

const STATUS_COLORS: Record<ContentPieceStatus, string> = {
  [ContentPieceStatus.Queued]: '#6b7280',
  [ContentPieceStatus.Generating]: '#2563eb',
  [ContentPieceStatus.ContentReady]: '#7c3aed',
  [ContentPieceStatus.ProcessingParallel]: '#7c3aed',
  [ContentPieceStatus.ReadyForReview]: '#d97706',
  [ContentPieceStatus.InReview]: '#d97706',
  [ContentPieceStatus.RevisionRequested]: '#ea580c',
  [ContentPieceStatus.Approved]: '#16a34a',
  [ContentPieceStatus.Publishing]: '#2563eb',
  [ContentPieceStatus.Published]: '#16a34a',
  [ContentPieceStatus.Failed]: '#dc2626',
  [ContentPieceStatus.Rejected]: '#dc2626',
};

const STATUS_LABELS: Record<ContentPieceStatus, string> = {
  [ContentPieceStatus.Queued]: 'Queued',
  [ContentPieceStatus.Generating]: 'Generating',
  [ContentPieceStatus.ContentReady]: 'Content Ready',
  [ContentPieceStatus.ProcessingParallel]: 'Processing',
  [ContentPieceStatus.ReadyForReview]: 'Ready for Review',
  [ContentPieceStatus.InReview]: 'In Review',
  [ContentPieceStatus.RevisionRequested]: 'Revision Requested',
  [ContentPieceStatus.Approved]: 'Approved',
  [ContentPieceStatus.Publishing]: 'Publishing',
  [ContentPieceStatus.Published]: 'Published',
  [ContentPieceStatus.Failed]: 'Failed',
  [ContentPieceStatus.Rejected]: 'Rejected',
};

export function StatusBadge({ status }: StatusBadgeProps) {
  const color = STATUS_COLORS[status] ?? '#6b7280';
  const label = STATUS_LABELS[status] ?? status;

  return (
    <span
      style={{
        display: 'inline-block',
        padding: '2px 8px',
        borderRadius: '12px',
        fontSize: '12px',
        fontWeight: 600,
        color: '#fff',
        backgroundColor: color,
      }}
    >
      {label}
    </span>
  );
}
