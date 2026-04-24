import React, { useState, useEffect } from 'react';
import { ContentPiece, InfographicOption, SEOElements } from '../../types';
import { apiClient } from '../api-client';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { ErrorAlert } from '../components/ErrorAlert';
import { StatusBadge } from '../components/StatusBadge';

export interface ContentReviewDetailProps {
  pieceId: string;
  onBack: () => void;
}

interface SEOFormState {
  metaTitle: string;
  metaDescription: string;
  primaryKeyword: string;
  secondaryKeywords: string;
}

export function ContentReviewDetail({ pieceId, onBack }: ContentReviewDetailProps) {
  const [piece, setPiece] = useState<ContentPiece | null>(null);
  const [infographics, setInfographics] = useState<InfographicOption[]>([]);
  const [seo, setSeo] = useState<SEOElements | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [selectedInfographics, setSelectedInfographics] = useState<Set<string>>(new Set());
  const [seoForm, setSeoForm] = useState<SEOFormState>({
    metaTitle: '',
    metaDescription: '',
    primaryKeyword: '',
    secondaryKeywords: '',
  });
  const [showRevisionInput, setShowRevisionInput] = useState(false);
  const [revisionNotes, setRevisionNotes] = useState('');

  useEffect(() => {
    let cancelled = false;

    async function fetchPiece() {
      setLoading(true);
      setError(null);
      try {
        const [pieceData, infographicData] = await Promise.all([
          apiClient.get<{ piece: ContentPiece; seo: SEOElements | null }>(
            `/content-pieces/${pieceId}`
          ),
          apiClient.get<{ data: InfographicOption[] }>(
            `/content-pieces/${pieceId}/infographics`
          ),
        ]);
        if (cancelled) return;

        setPiece(pieceData.piece);
        setSeo(pieceData.seo ?? null);
        setInfographics(infographicData.data);

        // Pre-select already-selected infographics
        const preSelected = new Set(
          infographicData.data.filter((i) => i.selected).map((i) => i.id)
        );
        setSelectedInfographics(preSelected);

        // Initialize SEO form
        if (pieceData.seo) {
          setSeoForm({
            metaTitle: pieceData.seo.metaTitle,
            metaDescription: pieceData.seo.metaDescription,
            primaryKeyword: pieceData.seo.primaryKeyword,
            secondaryKeywords: pieceData.seo.secondaryKeywords.join(', '),
          });
        }
      } catch (err: unknown) {
        if (cancelled) return;
        const message =
          err && typeof err === 'object' && 'message' in err
            ? (err as { message: string }).message
            : 'Failed to load content piece';
        setError(message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    fetchPiece();
    return () => { cancelled = true; };
  }, [pieceId]);

  function toggleInfographic(id: string) {
    setSelectedInfographics((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleSeoSave() {
    setSubmitting(true);
    setActionError(null);
    try {
      await apiClient.patch(`/content-pieces/${pieceId}/seo`, {
        metaTitle: seoForm.metaTitle,
        metaDescription: seoForm.metaDescription,
        primaryKeyword: seoForm.primaryKeyword,
        secondaryKeywords: seoForm.secondaryKeywords.split(',').map((k) => k.trim()).filter(Boolean),
      });
    } catch (err: unknown) {
      const message =
        err && typeof err === 'object' && 'message' in err
          ? (err as { message: string }).message
          : 'Failed to save SEO elements';
      setActionError(message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleApprove() {
    setSubmitting(true);
    setActionError(null);
    try {
      await handleSeoSave();
      await apiClient.post(`/content-pieces/${pieceId}/approve`, {
        selectedInfographicIds: Array.from(selectedInfographics),
      });
      onBack();
    } catch (err: unknown) {
      const message =
        err && typeof err === 'object' && 'message' in err
          ? (err as { message: string }).message
          : 'Failed to approve content piece';
      setActionError(message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReject() {
    setSubmitting(true);
    setActionError(null);
    try {
      await apiClient.post(`/content-pieces/${pieceId}/reject`);
      onBack();
    } catch (err: unknown) {
      const message =
        err && typeof err === 'object' && 'message' in err
          ? (err as { message: string }).message
          : 'Failed to reject content piece';
      setActionError(message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRequestRevision() {
    if (!revisionNotes.trim()) return;
    setSubmitting(true);
    setActionError(null);
    try {
      await apiClient.post(`/content-pieces/${pieceId}/revise`, {
        notes: revisionNotes,
      });
      onBack();
    } catch (err: unknown) {
      const message =
        err && typeof err === 'object' && 'message' in err
          ? (err as { message: string }).message
          : 'Failed to request revision';
      setActionError(message);
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <LoadingSpinner message="Loading content piece..." />;
  if (error) return <ErrorAlert message={error} onDismiss={() => setError(null)} />;
  if (!piece) return <ErrorAlert message="Content piece not found" />;

  const sectionStyle = {
    marginBottom: '24px',
    padding: '16px',
    border: '1px solid #e5e7eb',
    borderRadius: '6px',
  };

  const labelStyle: React.CSSProperties = {
    display: 'block',
    fontSize: '12px',
    fontWeight: 600,
    color: '#374151',
    marginBottom: '4px',
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '8px',
    border: '1px solid #d1d5db',
    borderRadius: '4px',
    fontSize: '14px',
    boxSizing: 'border-box',
  };

  return (
    <div>
      <button
        onClick={onBack}
        style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#2563eb', marginBottom: '16px' }}
      >
        ← Back to Queue
      </button>

      {actionError && <ErrorAlert message={actionError} onDismiss={() => setActionError(null)} />}

      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '24px' }}>
        <StatusBadge status={piece.status} />
        <h2 style={{ margin: 0 }}>{piece.title || 'Untitled'}</h2>
      </div>

      {/* Content */}
      <div style={sectionStyle}>
        <h3 style={{ marginTop: 0 }}>Content</h3>
        {piece.introduction && (
          <div style={{ marginBottom: '12px' }}>
            <strong>Introduction</strong>
            <p>{piece.introduction}</p>
          </div>
        )}
        {piece.sections?.map((section, idx) => (
          <div key={idx} style={{ marginBottom: '12px' }}>
            <strong>{section.heading}</strong>
            <p>{section.body}</p>
          </div>
        ))}
        {piece.conclusion && (
          <div>
            <strong>Conclusion</strong>
            <p>{piece.conclusion}</p>
          </div>
        )}
      </div>

      {/* Infographic Options */}
      <div style={sectionStyle}>
        <h3 style={{ marginTop: 0 }}>Infographic Options</h3>
        {infographics.length === 0 ? (
          <p style={{ color: '#6b7280' }}>No infographic options available.</p>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px' }}>
            {infographics.map((infographic) => (
              <label
                key={infographic.id}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '12px',
                  border: selectedInfographics.has(infographic.id)
                    ? '2px solid #2563eb'
                    : '2px solid #e5e7eb',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  maxWidth: '200px',
                }}
              >
                <input
                  type="checkbox"
                  checked={selectedInfographics.has(infographic.id)}
                  onChange={() => toggleInfographic(infographic.id)}
                />
                <img
                  src={infographic.imageUrl}
                  alt={infographic.description}
                  style={{ maxWidth: '160px', maxHeight: '120px', objectFit: 'contain' }}
                />
                <span style={{ fontSize: '12px', color: '#374151', textAlign: 'center' }}>
                  {infographic.description}
                </span>
                <span style={{ fontSize: '11px', color: '#6b7280' }}>
                  {infographic.format.toUpperCase()}
                </span>
              </label>
            ))}
          </div>
        )}
      </div>

      {/* SEO Elements */}
      <div style={sectionStyle}>
        <h3 style={{ marginTop: 0 }}>SEO Elements</h3>
        <div style={{ display: 'grid', gap: '12px' }}>
          <div>
            <label style={labelStyle}>Meta Title</label>
            <input
              style={inputStyle}
              value={seoForm.metaTitle}
              onChange={(e) => setSeoForm((s) => ({ ...s, metaTitle: e.target.value }))}
            />
          </div>
          <div>
            <label style={labelStyle}>Meta Description</label>
            <textarea
              style={{ ...inputStyle, minHeight: '60px' }}
              value={seoForm.metaDescription}
              onChange={(e) => setSeoForm((s) => ({ ...s, metaDescription: e.target.value }))}
            />
          </div>
          <div>
            <label style={labelStyle}>Primary Keyword</label>
            <input
              style={inputStyle}
              value={seoForm.primaryKeyword}
              onChange={(e) => setSeoForm((s) => ({ ...s, primaryKeyword: e.target.value }))}
            />
          </div>
          <div>
            <label style={labelStyle}>Secondary Keywords (comma-separated)</label>
            <input
              style={inputStyle}
              value={seoForm.secondaryKeywords}
              onChange={(e) => setSeoForm((s) => ({ ...s, secondaryKeywords: e.target.value }))}
            />
          </div>
          <button
            onClick={handleSeoSave}
            disabled={submitting}
            style={{
              padding: '6px 16px',
              border: '1px solid #d1d5db',
              borderRadius: '4px',
              backgroundColor: '#f9fafb',
              cursor: 'pointer',
              justifySelf: 'start',
            }}
          >
            Save SEO Changes
          </button>
        </div>
      </div>

      {/* Actions */}
      <div style={{ ...sectionStyle, display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <h3 style={{ marginTop: 0 }}>Actions</h3>
        <div style={{ display: 'flex', gap: '12px' }}>
          <button
            onClick={handleApprove}
            disabled={submitting}
            style={{
              padding: '8px 20px',
              border: 'none',
              borderRadius: '4px',
              backgroundColor: '#16a34a',
              color: '#fff',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Approve
          </button>
          <button
            onClick={handleReject}
            disabled={submitting}
            style={{
              padding: '8px 20px',
              border: 'none',
              borderRadius: '4px',
              backgroundColor: '#dc2626',
              color: '#fff',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Reject
          </button>
          <button
            onClick={() => setShowRevisionInput(!showRevisionInput)}
            disabled={submitting}
            style={{
              padding: '8px 20px',
              border: '1px solid #d97706',
              borderRadius: '4px',
              backgroundColor: showRevisionInput ? '#fef3c7' : '#fff',
              color: '#d97706',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Request Revision
          </button>
        </div>
        {showRevisionInput && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <label style={labelStyle}>Revision Notes</label>
            <textarea
              style={{ ...inputStyle, minHeight: '80px' }}
              value={revisionNotes}
              onChange={(e) => setRevisionNotes(e.target.value)}
              placeholder="Describe what changes are needed..."
            />
            <button
              onClick={handleRequestRevision}
              disabled={submitting || !revisionNotes.trim()}
              style={{
                padding: '8px 20px',
                border: 'none',
                borderRadius: '4px',
                backgroundColor: '#d97706',
                color: '#fff',
                fontWeight: 600,
                cursor: 'pointer',
                alignSelf: 'start',
              }}
            >
              Submit Revision Request
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
