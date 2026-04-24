import React from 'react';

export interface PaginationProps {
  page: number;
  limit: number;
  total: number;
  onPageChange: (page: number) => void;
}

export function Pagination({ page, limit, total, onPageChange }: PaginationProps) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const hasPrev = page > 1;
  const hasNext = page < totalPages;

  return (
    <nav aria-label="Pagination" style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 0' }}>
      <button disabled={!hasPrev} onClick={() => onPageChange(page - 1)} aria-label="Previous page">
        ← Prev
      </button>
      <span>
        Page {page} of {totalPages}
      </span>
      <button disabled={!hasNext} onClick={() => onPageChange(page + 1)} aria-label="Next page">
        Next →
      </button>
    </nav>
  );
}
