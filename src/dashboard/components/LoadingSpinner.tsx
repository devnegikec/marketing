import React from 'react';

export interface LoadingSpinnerProps {
  message?: string;
}

export function LoadingSpinner({ message = 'Loading...' }: LoadingSpinnerProps) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '16px' }}>
      <div
        style={{
          width: '20px',
          height: '20px',
          border: '3px solid #e5e7eb',
          borderTopColor: '#2563eb',
          borderRadius: '50%',
          animation: 'spin 0.8s linear infinite',
        }}
        role="status"
        aria-label={message}
      />
      <span>{message}</span>
    </div>
  );
}
