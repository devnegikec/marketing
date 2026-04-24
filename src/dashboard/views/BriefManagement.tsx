import React, { useState, useEffect, useRef } from 'react';
import { ContentBrief, BriefStatus } from '../../types';
import { apiClient, PaginatedResponse } from '../api-client';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { ErrorAlert } from '../components/ErrorAlert';
import { Pagination } from '../components/Pagination';

// ─── Constants ──────────────────────────────────────────────────────────────

const TONE_OPTIONS = ['professional', 'casual', 'authoritative', 'friendly', 'technical'];
const PRE_REVIEW_STATUSES: BriefStatus[] = [BriefStatus.Pending, BriefStatus.Processing];

const BRIEF_STATUS_COLORS: Record<BriefStatus, string> = {
  [BriefStatus.Pending]: '#6b7280',
  [BriefStatus.Processing]: '#2563eb',
  [BriefStatus.Completed]: '#16a34a',
  [BriefStatus.Cancelled]: '#dc2626',
};

const BRIEF_STATUS_LABELS: Record<BriefStatus, string> = {
  [BriefStatus.Pending]: 'Pending',
  [BriefStatus.Processing]: 'Processing',
  [BriefStatus.Completed]: 'Completed',
  [BriefStatus.Cancelled]: 'Cancelled',
};

// ─── BriefStatusBadge ───────────────────────────────────────────────────────

function BriefStatusBadge({ status }: { status: BriefStatus }) {
  return (
    <span
      style={{
        display: 'inline-block',
        padding: '2px 8px',
        borderRadius: '12px',
        fontSize: '12px',
        fontWeight: 600,
        color: '#fff',
        backgroundColor: BRIEF_STATUS_COLORS[status] ?? '#6b7280',
      }}
    >
      {BRIEF_STATUS_LABELS[status] ?? status}
    </span>
  );
}


// ─── Individual Brief Form ──────────────────────────────────────────────────

interface BriefFormState {
  topic: string;
  targetAudience: string;
  targetKeywords: string;
  tone: string;
  instructions: string;
}

const INITIAL_FORM: BriefFormState = {
  topic: '',
  targetAudience: '',
  targetKeywords: '',
  tone: TONE_OPTIONS[0],
  instructions: '',
};

function IndividualBriefForm({ onSubmitted }: { onSubmitted: () => void }) {
  const [form, setForm] = useState<BriefFormState>(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  function handleChange(e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(false);

    const keywords = form.targetKeywords
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);

    if (!form.topic.trim()) { setError('Topic is required.'); return; }
    if (!form.targetAudience.trim()) { setError('Target audience is required.'); return; }
    if (keywords.length === 0) { setError('At least one keyword is required.'); return; }

    setSubmitting(true);
    try {
      await apiClient.post('/briefs', {
        topic: form.topic.trim(),
        targetAudience: form.targetAudience.trim(),
        targetKeywords: keywords,
        tone: form.tone,
        instructions: form.instructions.trim() || undefined,
      });
      setForm(INITIAL_FORM);
      setSuccess(true);
      onSubmitted();
    } catch (err: unknown) {
      const message = err && typeof err === 'object' && 'message' in err
        ? (err as { message: string }).message
        : 'Failed to submit brief';
      setError(message);
    } finally {
      setSubmitting(false);
    }
  }

  const labelStyle: React.CSSProperties = { display: 'block', marginBottom: '4px', fontWeight: 600, fontSize: '14px' };
  const inputStyle: React.CSSProperties = { width: '100%', padding: '8px', border: '1px solid #d1d5db', borderRadius: '4px', fontSize: '14px', boxSizing: 'border-box' };

  return (
    <form onSubmit={handleSubmit} style={{ marginBottom: '32px' }}>
      <h3 style={{ margin: '0 0 12px' }}>Submit Individual Brief</h3>

      {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}
      {success && (
        <div style={{ padding: '8px 12px', backgroundColor: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '6px', color: '#166534', marginBottom: '12px' }}>
          Brief submitted successfully.
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
        <div>
          <label htmlFor="brief-topic" style={labelStyle}>Topic</label>
          <input id="brief-topic" name="topic" value={form.topic} onChange={handleChange} style={inputStyle} required />
        </div>
        <div>
          <label htmlFor="brief-audience" style={labelStyle}>Target Audience</label>
          <input id="brief-audience" name="targetAudience" value={form.targetAudience} onChange={handleChange} style={inputStyle} required />
        </div>
        <div>
          <label htmlFor="brief-keywords" style={labelStyle}>Target Keywords (comma-separated)</label>
          <input id="brief-keywords" name="targetKeywords" value={form.targetKeywords} onChange={handleChange} style={inputStyle} placeholder="keyword1, keyword2" required />
        </div>
        <div>
          <label htmlFor="brief-tone" style={labelStyle}>Tone</label>
          <select id="brief-tone" name="tone" value={form.tone} onChange={handleChange} style={inputStyle}>
            {TONE_OPTIONS.map((t) => (
              <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>
            ))}
          </select>
        </div>
      </div>

      <div style={{ marginBottom: '12px' }}>
        <label htmlFor="brief-instructions" style={labelStyle}>Instructions (optional)</label>
        <textarea id="brief-instructions" name="instructions" value={form.instructions} onChange={handleChange} rows={3} style={{ ...inputStyle, resize: 'vertical' }} />
      </div>

      <button
        type="submit"
        disabled={submitting}
        style={{
          padding: '8px 20px',
          backgroundColor: '#2563eb',
          color: '#fff',
          border: 'none',
          borderRadius: '4px',
          cursor: submitting ? 'not-allowed' : 'pointer',
          fontWeight: 600,
        }}
      >
        {submitting ? 'Submitting…' : 'Submit Brief'}
      </button>
    </form>
  );
}


// ─── Batch Upload Section ───────────────────────────────────────────────────

interface BatchValidationError {
  index: number;
  error: string;
}

function BatchUploadSection({ onUploaded }: { onUploaded: () => void }) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<BatchValidationError[]>([]);
  const [success, setSuccess] = useState(false);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext !== 'csv' && ext !== 'json') {
      setError('Only .csv and .json files are accepted.');
      return;
    }

    setError(null);
    setValidationErrors([]);
    setSuccess(false);
    setUploading(true);

    try {
      const result = await apiClient.upload<{ successful: unknown[]; errors: BatchValidationError[]; totalSubmitted: number }>(
        '/briefs/batch',
        file,
      );

      if (result.errors && result.errors.length > 0) {
        setValidationErrors(result.errors);
      } else {
        setSuccess(true);
        onUploaded();
      }
    } catch (err: unknown) {
      const message = err && typeof err === 'object' && 'message' in err
        ? (err as { message: string }).message
        : 'Batch upload failed';
      setError(message);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  return (
    <div style={{ marginBottom: '32px' }}>
      <h3 style={{ margin: '0 0 12px' }}>Batch Upload</h3>
      <p style={{ margin: '0 0 8px', fontSize: '14px', color: '#6b7280' }}>
        Upload a CSV or JSON file containing multiple Content Briefs.
      </p>

      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,.json"
        onChange={handleFileChange}
        disabled={uploading}
        aria-label="Upload batch file"
      />

      {uploading && <LoadingSpinner message="Uploading and validating…" />}
      {error && <div style={{ marginTop: '8px' }}><ErrorAlert message={error} onDismiss={() => setError(null)} /></div>}
      {success && (
        <div style={{ marginTop: '8px', padding: '8px 12px', backgroundColor: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '6px', color: '#166534' }}>
          Batch uploaded successfully.
        </div>
      )}

      {validationErrors.length > 0 && (
        <div style={{ marginTop: '8px' }}>
          <div style={{ padding: '12px', backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: '6px', color: '#991b1b' }}>
            <strong>Validation errors ({validationErrors.length}):</strong>
            <ul style={{ margin: '8px 0 0', paddingLeft: '20px' }}>
              {validationErrors.map((ve) => (
                <li key={ve.index}>Row {ve.index + 1}: {ve.error}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}


// ─── Brief List ─────────────────────────────────────────────────────────────

function BriefList({ briefs, total, page, onPageChange, onCancel }: {
  briefs: ContentBrief[];
  total: number;
  page: number;
  onPageChange: (p: number) => void;
  onCancel: (id: string) => void;
}) {
  if (briefs.length === 0) {
    return <p style={{ color: '#6b7280' }}>No briefs submitted yet.</p>;
  }

  return (
    <div>
      <h3 style={{ margin: '0 0 12px' }}>Submitted Briefs</h3>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '14px' }}>
        <thead>
          <tr style={{ borderBottom: '2px solid #e5e7eb', textAlign: 'left' }}>
            <th style={{ padding: '8px' }}>Topic</th>
            <th style={{ padding: '8px' }}>Audience</th>
            <th style={{ padding: '8px' }}>Tone</th>
            <th style={{ padding: '8px' }}>Status</th>
            <th style={{ padding: '8px' }}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {briefs.map((brief) => {
            const canCancel = PRE_REVIEW_STATUSES.includes(brief.status);
            return (
              <tr key={brief.id} style={{ borderBottom: '1px solid #e5e7eb' }}>
                <td style={{ padding: '8px' }}>{brief.topic}</td>
                <td style={{ padding: '8px' }}>{brief.targetAudience}</td>
                <td style={{ padding: '8px', textTransform: 'capitalize' }}>{brief.tone}</td>
                <td style={{ padding: '8px' }}><BriefStatusBadge status={brief.status} /></td>
                <td style={{ padding: '8px' }}>
                  {canCancel && (
                    <button
                      onClick={() => onCancel(brief.id)}
                      style={{
                        padding: '4px 10px',
                        border: '1px solid #dc2626',
                        borderRadius: '4px',
                        backgroundColor: '#fff',
                        color: '#dc2626',
                        cursor: 'pointer',
                        fontSize: '12px',
                        fontWeight: 600,
                      }}
                    >
                      Cancel
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <Pagination page={page} limit={20} total={total} onPageChange={onPageChange} />
    </div>
  );
}


// ─── Main BriefManagement View ──────────────────────────────────────────────

export function BriefManagement() {
  const [briefs, setBriefs] = useState<ContentBrief[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const limit = 20;

  async function fetchBriefs() {
    setLoading(true);
    setError(null);
    try {
      const result = await apiClient.get<PaginatedResponse<ContentBrief>>(
        `/briefs?page=${page}&limit=${limit}`,
      );
      setBriefs(result.data);
      setTotal(result.total);
    } catch (err: unknown) {
      const message = err && typeof err === 'object' && 'message' in err
        ? (err as { message: string }).message
        : 'Failed to load briefs';
      setError(message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchBriefs();
  }, [page]);

  async function handleCancel(briefId: string) {
    try {
      await apiClient.delete(`/briefs/${briefId}`);
      fetchBriefs();
    } catch (err: unknown) {
      const message = err && typeof err === 'object' && 'message' in err
        ? (err as { message: string }).message
        : 'Failed to cancel brief';
      setError(message);
    }
  }

  return (
    <div>
      <h2 style={{ margin: '0 0 24px' }}>Brief Management</h2>

      <IndividualBriefForm onSubmitted={fetchBriefs} />

      <BatchUploadSection onUploaded={fetchBriefs} />

      {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}
      {loading ? (
        <LoadingSpinner message="Loading briefs…" />
      ) : (
        <BriefList
          briefs={briefs}
          total={total}
          page={page}
          onPageChange={setPage}
          onCancel={handleCancel}
        />
      )}
    </div>
  );
}
