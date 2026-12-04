'use client';

export const dynamic = 'force-dynamic';

import { Suspense, useEffect, useState, useCallback } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { CheckSquare, XSquare, Pencil, Sparkles, Filter, Loader2, BookOpen, RefreshCw, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { format } from 'date-fns';
import type { BqaQuestion } from '@/lib/supabase';
import { getTodayIST } from '@/lib/date';

const CATEGORY_LABELS: Record<string, string> = {
  Gospel:      'Gospel',
  'NT-Gospel': 'Gospel',
};
const CATEGORY_BADGE: Record<string, string> = {
  Gospel:      'badge-gospel',
  'NT-Gospel': 'badge-gospel',
};

function QuestionCard({ q, onApprove, onReject, onEdit, onDelete }: {
  q: BqaQuestion;
  onApprove: (id: string) => void;
  onReject:  (id: string) => void;
  onEdit:    (id: string) => void;
  onDelete:  (id: string) => void;
}) {
  const [busy, setBusy] = useState<'approve' | 'reject' | 'delete' | null>(null);

  const handle = async (action: 'approve' | 'reject') => {
    setBusy(action);
    await (action === 'approve' ? onApprove(q.id) : onReject(q.id));
    setBusy(null);
  };

  const handleDel = async () => {
    if (!confirm('Delete this question permanently?')) return;
    setBusy('delete');
    await onDelete(q.id);
    setBusy(null);
  };

  return (
    <div className="glass-card fade-up" style={{ padding: 22 }}>
      {/* Header row */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
        <span className={`badge ${CATEGORY_BADGE[q.category] || 'badge-gospel'}`}>
          Slot {q.slot} · {CATEGORY_LABELS[q.category] || 'Gospel'}
        </span>
        <span className={`badge badge-${q.status}`}>
          {q.status === 'pending' ? '⏳ Pending' : q.status === 'approved' ? '✅ Approved' : '✕ Rejected'}
        </span>
        <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 'auto' }}>
          {format(new Date(q.quiz_date + 'T00:00:00'), 'MMM d, yyyy')}
        </span>
      </div>

      {/* Question text (Hindi + Roman Transliteration + English) */}
      <div style={{
        marginBottom: 16, padding: '12px 16px',
        background: 'rgba(99,102,241,0.06)', borderRadius: 10,
        border: '1px solid rgba(99,102,241,0.12)',
      }}>
        <div style={{
          fontSize: 15, fontWeight: 600, color: 'var(--text)', lineHeight: 1.6,
          fontFamily: '"Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif',
        }}>
          {q.question_text}
        </div>
        {q.question_roman && (
          <div style={{ fontSize: 13, color: 'var(--indigo)', marginTop: 6, lineHeight: 1.5 }}>
            🔤 {q.question_roman}
          </div>
        )}
        {q.english_question && (
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 4, fontStyle: 'italic', lineHeight: 1.5 }}>
            🇬🇧 {q.english_question}
          </div>
        )}
      </div>

      {/* Options grid */}
      <div className="grid-options" style={{ gap: 8, marginBottom: 16 }}>
        {(['A', 'B', 'C', 'D'] as const).map(opt => {
          const text = q[`option_${opt.toLowerCase()}` as keyof BqaQuestion] as string;
          const optI18n = q.options_i18n?.[opt];
          const isCorrect = q.correct_answer === opt;
          return (
            <div key={opt} style={{
              padding: '9px 14px', borderRadius: 8, fontSize: 13,
              background: isCorrect ? 'rgba(16,185,129,0.12)' : 'rgba(255,255,255,0.03)',
              border: `1px solid ${isCorrect ? 'rgba(16,185,129,0.3)' : 'rgba(255,255,255,0.06)'}`,
              color: isCorrect ? '#10b981' : 'var(--text-sub)',
              display: 'flex', gap: 8, alignItems: 'flex-start',
              fontFamily: '"Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif',
            }}>
              <span style={{ fontWeight: 700, minWidth: 18, color: isCorrect ? '#10b981' : 'var(--text-muted)' }}>{opt}.</span>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: isCorrect ? 700 : 500 }}>{text}</div>
                {optI18n?.roman && (
                  <div style={{ fontSize: 11.5, opacity: 0.9, marginTop: 2, fontWeight: 400 }}>{optI18n.roman}</div>
                )}
                {optI18n?.en && (
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 1, fontWeight: 400, fontStyle: 'italic' }}>{optI18n.en}</div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Verse + Explanation */}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.8px', color: 'var(--text-muted)', marginBottom: 4 }}>
            Verse Reference
          </div>
          <div style={{ fontSize: 13, color: 'var(--amber)', fontWeight: 600 }}>{q.verse_reference}</div>
        </div>
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.8px', color: 'var(--text-muted)', marginBottom: 4 }}>
            Difficulty
          </div>
          <span className="badge" style={{
            background: q.difficulty === 'easy' ? 'rgba(16,185,129,0.12)' : q.difficulty === 'medium' ? 'rgba(245,158,11,0.12)' : 'rgba(239,68,68,0.12)',
            color: q.difficulty === 'easy' ? '#10b981' : q.difficulty === 'medium' ? '#f59e0b' : '#ef4444',
          }}>{q.difficulty}</span>
        </div>
      </div>

      {q.explanation && (
        <details style={{ marginBottom: 16 }}>
          <summary style={{ fontSize: 12, color: 'var(--text-muted)', cursor: 'pointer', userSelect: 'none' }}>View answer feedback note (Hindi / Roman / English)</summary>
          <div style={{ marginTop: 8, padding: '10px 14px', background: 'rgba(255,255,255,0.03)', borderRadius: 8, fontSize: 13, color: 'var(--text-sub)', lineHeight: 1.7, fontFamily: '"Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif' }}>
            <div>{q.explanation}</div>
            {q.explanation_roman && (
              <div style={{ marginTop: 6, fontSize: 12, color: 'var(--indigo)' }}>{q.explanation_roman}</div>
            )}
            {q.explanation_en && (
              <div style={{ marginTop: 4, fontSize: 12, color: 'var(--text-muted)', fontStyle: 'italic' }}>{q.explanation_en}</div>
            )}
          </div>
        </details>
      )}

      {/* Actions */}
      {q.status === 'pending' && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn-success" onClick={() => handle('approve')} disabled={!!busy}>
            {busy === 'approve' ? <Loader2 size={13} style={{ animation: 'spin 1s linear infinite' }} /> : <CheckSquare size={13} />}
            Approve
          </button>
          <button className="btn-danger" onClick={() => handle('reject')} disabled={!!busy}>
            {busy === 'reject' ? <Loader2 size={13} style={{ animation: 'spin 1s linear infinite' }} /> : <XSquare size={13} />}
            Reject
          </button>
          <button className="btn-ghost" onClick={() => onEdit(q.id)} style={{ fontSize: 12.5 }}>
            <Pencil size={13} /> Edit
          </button>
          <button className="btn-ghost" onClick={handleDel} disabled={!!busy}
            style={{ fontSize: 12.5, marginLeft: 'auto', color: '#ef4444', borderColor: 'rgba(239,68,68,0.3)' }}>
            {busy === 'delete' ? <Loader2 size={13} style={{ animation: 'spin 1s linear infinite' }} /> : <Trash2 size={13} />}
            Delete
          </button>
        </div>
      )}
      {q.status !== 'pending' && (
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn-ghost" onClick={() => onEdit(q.id)} style={{ fontSize: 12.5 }}>
            <Pencil size={13} /> Edit
          </button>
          <button className="btn-ghost" onClick={handleDel} disabled={!!busy}
            style={{ fontSize: 12.5, marginLeft: 'auto', color: '#ef4444', borderColor: 'rgba(239,68,68,0.3)' }}>
            {busy === 'delete' ? <Loader2 size={13} style={{ animation: 'spin 1s linear infinite' }} /> : <Trash2 size={13} />}
            Delete
          </button>
        </div>
      )}
    </div>
  );
}

function QuestionsInner() {
  const sp     = useSearchParams();
  const router = useRouter();

  const [questions, setQuestions] = useState<BqaQuestion[]>([]);
  const [loading, setLoading]     = useState(true);
  const [generating, setGenerating] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);
  const [approvingAll, setApprovingAll] = useState(false);
  const [tab, setTab]             = useState<'pending' | 'approved' | 'rejected'>('pending');
  const [dateFilter, setDateFilter] = useState(sp.get('date') || '');
  const [catFilter, setCatFilter]   = useState('Gospel');

  const fetchQuestions = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({ status: tab, category: catFilter });
    if (dateFilter) params.set('date', dateFilter);
    const res  = await fetch(`/api/questions?${params}`);
    const data = await res.json();
    setQuestions(data.data || []);
    setLoading(false);
  }, [tab, dateFilter, catFilter]);

  useEffect(() => {
    const timer = setTimeout(() => { void fetchQuestions(); }, 0);
    return () => clearTimeout(timer);
  }, [fetchQuestions]);

  const handleApprove = async (id: string) => {
    const res = await fetch(`/api/questions/${id}/approve`, { method: 'POST' });
    if (res.ok) { toast.success('Question approved ✅'); fetchQuestions(); }
    else { const d = await res.json(); toast.error(d.error || 'Failed'); }
  };

  const handleReject = async (id: string) => {
    const res = await fetch(`/api/questions/${id}/reject`, { method: 'POST' });
    if (res.ok) { toast.success('Question rejected'); fetchQuestions(); }
    else { const d = await res.json(); toast.error(d.error || 'Failed'); }
  };

  const handleGenerate = async () => {
    setGenerating(true);
    const date = dateFilter || getTodayIST();
    const t = toast.loading('Generating Gospel questions with Gemini AI…');
    const res = await fetch('/api/generate', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date }),
    });
    const data = await res.json();
    if (res.ok) { toast.success("✅ Questions generated based on today's Gospel!", { id: t }); fetchQuestions(); }
    else        { toast.error(data.error || 'Generation failed', { id: t }); }
    setGenerating(false);
  };

  const handleDelete = async (id: string) => {
    const res = await fetch(`/api/questions/${id}`, { method: 'DELETE' });
    if (res.ok) { toast.success('Question deleted'); fetchQuestions(); }
    else { const d = await res.json(); toast.error(d.error || 'Failed to delete'); }
  };

  const handleClearAll = async () => {
    const date = dateFilter || getTodayIST();
    if (!confirm(`Delete ALL questions for ${date}? This cannot be undone.`)) return;
    setClearingAll(true);
    const res = await fetch(`/api/questions?date=${date}`, { method: 'DELETE' });
    const d   = await res.json();
    if (res.ok) { toast.success(`Cleared ${d.deleted ?? 'all'} questions for ${date}`); fetchQuestions(); }
    else { toast.error(d.error || 'Failed to clear'); }
    setClearingAll(false);
  };

  const handleApproveAll = async () => {
    if (tab !== 'pending' || questions.length === 0) return;
    if (!confirm(`Approve all ${questions.length} pending question(s) shown here?`)) return;
    setApprovingAll(true);
    const results = await Promise.all(
      questions.map(q => fetch(`/api/questions/${q.id}/approve`, { method: 'POST' }))
    );
    const approvedOk = results.filter(r => r.ok).length;
    if (approvedOk === questions.length) {
      toast.success(`Approved ${approvedOk} question(s) ✅`);
    } else {
      toast.error(`Approved ${approvedOk}/${questions.length} question(s)`);
    }
    setApprovingAll(false);
    fetchQuestions();
  };

  const tabs: Array<{ key: typeof tab; label: string }> = [
    { key: 'pending',  label: 'Pending Review' },
    { key: 'approved', label: 'Approved' },
    { key: 'rejected', label: 'Rejected' },
  ];

  return (
    <div className="page-pad" style={{ maxWidth: 1100, margin: '0 auto' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 28, flexWrap: 'wrap', gap: 16 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: 'var(--text)', marginBottom: 4 }}>Question Review</h1>
          <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            Review today&apos;s Gospel questions. Previous days&apos; questions are removed automatically after midnight IST; only approved questions are sent to WhatsApp.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button onClick={fetchQuestions} className="btn-ghost" style={{ fontSize: 13 }}>
            <RefreshCw size={13} /> Refresh
          </button>
          {tab === 'pending' && questions.length > 0 && (
            <button onClick={handleApproveAll} disabled={approvingAll} className="btn-success" style={{ fontSize: 13 }}>
              {approvingAll ? <Loader2 size={13} style={{ animation: 'spin 1s linear infinite' }} /> : <CheckSquare size={13} />}
              Approve All ({questions.length})
            </button>
          )}
          <button onClick={() => handleClearAll()} disabled={clearingAll} className="btn-ghost"
            style={{ fontSize: 13, color: '#ef4444', borderColor: 'rgba(239,68,68,0.3)' }}>
            {clearingAll ? <Loader2 size={13} style={{ animation: 'spin 1s linear infinite' }} /> : <Trash2 size={13} />}
            Clear All{dateFilter ? ` (${dateFilter})` : ' Today'}
          </button>
          <button onClick={handleGenerate} disabled={generating} className="btn-primary">
            {generating ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> : <Sparkles size={14} />}
            Generate{dateFilter ? ` for ${dateFilter}` : " Today's"}
          </button>
        </div>
      </div>

      {/* Filters — Gospel only */}
      <div className="glass-card" style={{ padding: '14px 18px', marginBottom: 20, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <Filter size={14} style={{ color: 'var(--text-muted)' }} />
        <input type="date" value={dateFilter} onChange={e => setDateFilter(e.target.value)}
          className="glass-input" style={{ padding: '7px 12px', fontSize: 13, width: 160 }} />
        <select value={catFilter} onChange={e => setCatFilter(e.target.value)}
          className="glass-input" style={{ padding: '7px 12px', fontSize: 13 }}>
          <option value="Gospel">✝️ Gospel</option>
        </select>
        {dateFilter && (
          <button className="btn-ghost" onClick={() => setDateFilter('')} style={{ fontSize: 12 }}>
            Clear date filter
          </button>
        )}
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 4, marginBottom: 22, borderBottom: '1px solid var(--border)', paddingBottom: 0 }}>
        {tabs.map(t => (
          <button key={t.key} onClick={() => setTab(t.key)}
            style={{
              padding: '8px 18px', background: 'none', border: 'none', cursor: 'pointer',
              fontSize: 13.5, fontWeight: tab === t.key ? 700 : 400, fontFamily: 'inherit',
              color: tab === t.key ? 'var(--indigo)' : 'var(--text-muted)',
              borderBottom: tab === t.key ? '2px solid var(--indigo)' : '2px solid transparent',
              marginBottom: -1, transition: 'all 0.15s ease',
            }}>
            {t.label}
          </button>
        ))}
      </div>

      {/* Questions list */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: 60, color: 'var(--text-muted)' }}>
          <Loader2 size={28} style={{ animation: 'spin 1s linear infinite', marginBottom: 12 }} />
          <p>Loading questions…</p>
        </div>
      ) : questions.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 60, color: 'var(--text-muted)' }}>
          <BookOpen size={44} style={{ marginBottom: 16, opacity: 0.3 }} />
          <p style={{ fontSize: 15, fontWeight: 600, marginBottom: 8 }}>No {tab} Gospel questions</p>
          {tab === 'pending' && (
            <p style={{ fontSize: 13 }}>Generate questions using the button above to start the review process.</p>
          )}
        </div>
      ) : (
        <div className="stagger" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {questions.map(q => (
            <QuestionCard key={q.id} q={q}
              onApprove={handleApprove}
              onReject={handleReject}
              onEdit={id => router.push(`/questions/${id}`)}
              onDelete={handleDelete}
            />
          ))}
        </div>
      )}
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

export default function QuestionsPage() {
  return (
    <Suspense fallback={
      <div style={{ padding: 60, textAlign: 'center', color: 'var(--text-muted)' }}>
        Loading questions…
      </div>
    }>
      <QuestionsInner />
    </Suspense>
  );
}
