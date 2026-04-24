import React, { useState } from 'react';
import { ReviewQueue } from './views/ReviewQueue';
import { ContentReviewDetail } from './views/ContentReviewDetail';
import { BriefManagement } from './views/BriefManagement';
import { PipelineStatus } from './views/PipelineStatus';
import { IdeaSuggestions } from './views/IdeaSuggestions';

export type View = 'review-queue' | 'brief-management' | 'pipeline-status' | 'idea-suggestions';

const NAV_ITEMS: { view: View; label: string }[] = [
  { view: 'review-queue', label: 'Review Queue' },
  { view: 'brief-management', label: 'Brief Management' },
  { view: 'pipeline-status', label: 'Pipeline Status' },
  { view: 'idea-suggestions', label: 'Idea Suggestions' },
];

export function App() {
  const [currentView, setCurrentView] = useState<View>('review-queue');
  const [selectedPieceId, setSelectedPieceId] = useState<string | null>(null);

  function handleSelectPiece(pieceId: string) {
    setSelectedPieceId(pieceId);
  }

  function handleBackToQueue() {
    setSelectedPieceId(null);
  }

  function renderReviewView() {
    if (selectedPieceId) {
      return <ContentReviewDetail pieceId={selectedPieceId} onBack={handleBackToQueue} />;
    }
    return <ReviewQueue onSelectPiece={handleSelectPiece} />;
  }

  return (
    <div style={{ fontFamily: 'system-ui, sans-serif' }}>
      <header style={{ padding: '12px 24px', borderBottom: '1px solid #e5e7eb', display: 'flex', alignItems: 'center', gap: '24px' }}>
        <h1 style={{ margin: 0, fontSize: '18px' }}>Content Pipeline</h1>
        <nav style={{ display: 'flex', gap: '12px' }}>
          {NAV_ITEMS.map(({ view, label }) => (
            <button
              key={view}
              onClick={() => {
                setCurrentView(view);
                if (view !== 'review-queue') setSelectedPieceId(null);
              }}
              style={{
                padding: '6px 12px',
                border: 'none',
                borderRadius: '4px',
                cursor: 'pointer',
                fontWeight: currentView === view ? 700 : 400,
                backgroundColor: currentView === view ? '#2563eb' : 'transparent',
                color: currentView === view ? '#fff' : '#374151',
              }}
              aria-current={currentView === view ? 'page' : undefined}
            >
              {label}
            </button>
          ))}
        </nav>
      </header>

      <main style={{ padding: '24px' }}>
        {currentView === 'review-queue' && renderReviewView()}
        {currentView === 'brief-management' && <BriefManagement />}
        {currentView === 'pipeline-status' && <PipelineStatus />}
        {currentView === 'idea-suggestions' && <IdeaSuggestions />}
      </main>
    </div>
  );
}
