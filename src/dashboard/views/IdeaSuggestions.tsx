import React, { useState, useEffect } from 'react';
import { ContentIdea } from '../../types';
import { apiClient } from '../api-client';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { ErrorAlert } from '../components/ErrorAlert';

// ─── Sort options ───────────────────────────────────────────────────────────

type SortField = 'relevanceScore' | 'createdAt' | 'category';

const SORT_OPTIONS: { value: SortField; label: string }[] = [
  { value: 'relevanceScore', label: 'Relevance Score' },
  { value: 'createdAt', label: 'Trend Recency' },
  { value: 'category', label: 'Topic Category' },
];

function sortIdeas(ideas: ContentIdea[], field: SortField): ContentIdea[] {
  const sorted = [...ideas];
  switch (field) {
    case 'relevanceScore':
      return sorted.sort((a, b) => b.relevanceScore - a.relevanceScore);
    case 'createdAt':
      return sorted.sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
    case 'category':
      return sorted.sort((a, b) => a.category.localeCompare(b.category));
    default:
      return sorted;
  }
}

// ─── Helpers ────────────────────────────────────────────────────────────────

function hasTrendDataUnavailable(ideas: ContentIdea[]): boolean {
  return ideas.length > 0 && ideas.every((idea) => !idea.trendSource);
}

function extractError(err: unknown): string {
  if (err && typeof err === 'object' && 'message' in err) {
    return (err as { message: string }).message;
  }
  return 'An unexpected error occurred';
}

// ─── Idea Card ──────────────────────────────────────────────────────────────

function IdeaCard({
  idea,
  onCreateBrief,
  creating,
}: {
  idea: ContentIdea;
  onCreateBrief: (id: string) => void;
  creating: boolean;
}) {
  return (
    <div
      style={{
        padding: '16px',
        border: '1px solid #e5e7eb',
        borderRadius: '8px',
        backgroundColor: '#fff',
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <h3 style={{ margin: 0, fontSize: '16px' }}>{idea.topic}</h3>
        <span
          style={{
            padding: '2px 8px',
            borderRadius: '12px',
            fontSize: '12px',
            fontWeight: 600,
            backgroundColor: '#dbeafe',
            color: '#1d4ed8',
            whiteSpace: 'nowrap',
          }}
        >
          {idea.relevanceScore}/100
        </span>
      </div>

      <div style={{ fontSize: '13px', color: '#6b7280' }}>
        <span style={{ fontWeight: 600 }}>Audience:</span> {idea.targetAudience}
      </div>

      <div style={{ fontSize: '13px', color: '#6b7280' }}>
        <span style={{ fontWeight: 600 }}>Category:</span> {idea.category}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
        {idea.recommendedKeywords.map((kw) => (
          <span
            key={kw}
            style={{
              padding: '2px 6px',
              borderRadius: '4px',
              fontSize: '11px',
              backgroundColor: '#f3f4f6',
              color: '#374151',
            }}
          >
            {kw}
          </span>
        ))}
      </div>

      <button
        onClick={() => onCreateBrief(idea.id)}
        disabled={creating || idea.convertedToBrief}
        style={{
          marginTop: '4px',
          padding: '6px 14px',
          backgroundColor: idea.convertedToBrief ? '#9ca3af' : '#2563eb',
          color: '#fff',
          border: 'none',
          borderRadius: '4px',
          cursor: idea.convertedToBrief || creating ? 'not-allowed' : 'pointer',
          fontWeight: 600,
          fontSize: '13px',
          alignSelf: 'flex-start',
        }}
      >
        {idea.convertedToBrief ? 'Brief Created' : creating ? 'Creating…' : 'Create Brief'}
      </button>
    </div>
  );
}

// ─── Main Component ─────────────────────────────────────────────────────────

export function IdeaSuggestions() {
  const [ideas, setIdeas] = useState<ContentIdea[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sortField, setSortField] = useState<SortField>('relevanceScore');
  const [generating, setGenerating] = useState(false);
  const [creatingBriefId, setCreatingBriefId] = useState<string | null>(null);
  const [trendWarning, setTrendWarning] = useState(false);

  async function fetchIdeas() {
    setLoading(true);
    setError(null);
    try {
      const result = await apiClient.get<ContentIdea[]>('/ideas');
      setIdeas(result);
      setTrendWarning(hasTrendDataUnavailable(result));
    } catch (err: unknown) {
      setError(extractError(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchIdeas();
  }, []);

  async function handleGenerate() {
    setGenerating(true);
    setError(null);
    try {
      await apiClient.post('/ideas/generate', { userId: 'current-user' });
      await fetchIdeas();
    } catch (err: unknown) {
      setError(extractError(err));
    } finally {
      setGenerating(false);
    }
  }

  async function handleCreateBrief(ideaId: string) {
    setCreatingBriefId(ideaId);
    setError(null);
    try {
      await apiClient.post(`/ideas/${ideaId}/create-brief`);
      setIdeas((prev) =>
        prev.map((idea) =>
          idea.id === ideaId ? { ...idea, convertedToBrief: true } : idea,
        ),
      );
    } catch (err: unknown) {
      setError(extractError(err));
    } finally {
      setCreatingBriefId(null);
    }
  }

  const sortedIdeas = sortIdeas(ideas, sortField);

  if (loading) return <LoadingSpinner message="Loading idea suggestions…" />;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '12px' }}>
        <h2 style={{ margin: 0 }}>Idea Suggestions</h2>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
          <label htmlFor="idea-sort" style={{ fontSize: '14px', fontWeight: 600 }}>
            Sort by:
          </label>
          <select
            id="idea-sort"
            value={sortField}
            onChange={(e) => setSortField(e.target.value as SortField)}
            style={{
              padding: '6px 10px',
              border: '1px solid #d1d5db',
              borderRadius: '4px',
              fontSize: '14px',
            }}
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <button
            onClick={handleGenerate}
            disabled={generating}
            style={{
              padding: '6px 16px',
              backgroundColor: '#16a34a',
              color: '#fff',
              border: 'none',
              borderRadius: '4px',
              cursor: generating ? 'not-allowed' : 'pointer',
              fontWeight: 600,
              fontSize: '14px',
            }}
          >
            {generating ? 'Generating…' : 'Generate Ideas'}
          </button>
        </div>
      </div>

      {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}

      {trendWarning && (
        <div
          role="alert"
          style={{
            padding: '12px 16px',
            backgroundColor: '#fffbeb',
            border: '1px solid #fde68a',
            borderRadius: '6px',
            color: '#92400e',
            marginBottom: '16px',
          }}
        >
          Trend data is temporarily unavailable. Ideas are based on content history only.
        </div>
      )}

      {sortedIdeas.length === 0 ? (
        <p style={{ color: '#6b7280' }}>
          No ideas yet. Click "Generate Ideas" to get started.
        </p>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
            gap: '16px',
          }}
        >
          {sortedIdeas.map((idea) => (
            <IdeaCard
              key={idea.id}
              idea={idea}
              onCreateBrief={handleCreateBrief}
              creating={creatingBriefId === idea.id}
            />
          ))}
        </div>
      )}
    </div>
  );
}
