'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Save, CheckSquare, XSquare, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import type { BqaQuestion } from '@/lib/supabase';

export default function EditQuestionPage() {
  const { id }   = useParams() as { id: string };
  const router   = useRouter();
  const [q, setQ]           = useState<BqaQuestion | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving]   = useState(false);

  useEffect(() => {
    fetch(`/api/questions/${id}`)
      .then(r => r.json())
      .then(d => { setQ(d.data); setLoading(false); });
  }, [id]);

  const update = (field: string, value: string) => {
    setQ(prev => prev ? { ...prev, [field]: value } : prev);
  };

  const updateOptI18n = (opt: 'A' | 'B' | 'C' | 'D', lang: 'hi' | 'roman' | 'en', value: string) => {
    setQ(prev => {
      if (!prev) return prev;
      const baseOpts = prev.options_i18n || {
        A: { hi: prev.option_a, roman: '', en: '' },
        B: { hi: prev.option_b, roman: '', en: '' },
        C: { hi: prev.option_c, roman: '', en: '' },
        D: { hi: prev.option_d, roman: '', en: '' },
      };
      const updated = {
        ...baseOpts,
        [opt]: { ...baseOpts[opt], [lang]: value },
      };
      const optCol = `option_${opt.toLowerCase()}` as 'option_a' | 'option_b' | 'option_c' | 'option_d';
      return {
        ...prev,
        ...(lang === 'hi' ? { [optCol]: value } : {}),
        options_i18n: updated,
      };
    });
  };

  const handleSave = async () => {
    if (!q) return;
    setSaving(true);
    const mergedOptionsI18n = {
      A: { hi: q.option_a, roman: q.options_i18n?.A?.roman || '', en: q.options_i18n?.A?.en || '' },
      B: { hi: q.option_b, roman: q.options_i18n?.B?.roman || '', en: q.options_i18n?.B?.en || '' },
      C: { hi: q.option_c, roman: q.options_i18n?.C?.roman || '', en: q.options_i18n?.C?.en || '' },
      D: { hi: q.option_d, roman: q.options_i18n?.D?.roman || '', en: q.options_i18n?.D?.en || '' },
    };
    const res = await fetch(`/api/questions/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question_text: q.question_text,
        question_roman: q.question_roman || '',
        english_question: q.english_question,
        option_a: q.option_a, option_b: q.option_b,
        option_c: q.option_c, option_d: q.option_d,
        options_i18n: mergedOptionsI18n,
        correct_answer: q.correct_answer,
        verse_reference: q.verse_reference,
        explanation: q.explanation,
        explanation_roman: q.explanation_roman || '',
        explanation_en: q.explanation_en || '',
        difficulty: q.difficulty,
        topic_tag: q.topic_tag,
      }),
    });
    if (res.ok) { toast.success('Question saved ✅'); }
    else { const d = await res.json(); toast.error(d.error || 'Save failed'); }
    setSaving(false);
  };

  const handleApprove = async () => {
    await handleSave();
    const res = await fetch(`/api/questions/${id}/approve`, { method: 'POST' });
    if (res.ok) { toast.success('Approved ✅'); router.push('/questions'); }
    else { const d = await res.json(); toast.error(d.error || 'Failed'); }
  };

  const handleReject = async () => {
    const res = await fetch(`/api/questions/${id}/reject`, { method: 'POST' });
    if (res.ok) { toast.success('Rejected'); router.push('/questions'); }
    else { const d = await res.json(); toast.error(d.error || 'Failed'); }
  };

  const labelStyle: React.CSSProperties = {
    fontSize: 11.5, fontWeight: 700, color: 'var(--text-sub)',
    textTransform: 'uppercase', letterSpacing: '0.7px', marginBottom: 6, display: 'block',
  };
  const inputStyle: React.CSSProperties = {
    width: '100%', padding: '10px 14px', fontSize: 14,
    fontFamily: '"Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif',
  };
  const taStyle: React.CSSProperties = { ...inputStyle, minHeight: 90, resize: 'vertical' };

  if (loading) return (
    <div style={{ padding: 60, textAlign: 'center', color: 'var(--text-muted)' }}>
      <Loader2 size={28} style={{ animation: 'spin 1s linear infinite' }} />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
  if (!q) return <div style={{ padding: 40, color: 'var(--red)' }}>Question not found.</div>;

  return (
    <div className="page-pad" style={{ maxWidth: 920, margin: '0 auto' }}>
      <button onClick={() => router.back()} className="btn-ghost" style={{ marginBottom: 24, fontSize: 13 }}>
        <ArrowLeft size={14} /> Back
      </button>

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24, flexWrap: 'wrap' }}>
        <h1 style={{ fontSize: 22, fontWeight: 800, color: 'var(--text)', flex: 1 }}>Edit Question</h1>
        <span className={`badge badge-${q.category === 'OT' ? 'ot' : q.category === 'NT-Gospel' ? 'gospel' : 'nt'}`}>
          Slot {q.slot} · {q.category}
        </span>
        <span className={`badge badge-${q.status}`}>{q.status}</span>
      </div>

      <div className="glass-card" style={{ padding: 24 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>

          <div className="grid-lang-3">
            <div>
              <label style={labelStyle}>Question (हिन्दी / Devanagari)</label>
              <textarea value={q.question_text} onChange={e => update('question_text', e.target.value)}
                className="glass-input" style={taStyle} />
            </div>
            <div>
              <label style={labelStyle}>Question (Roman Transliteration)</label>
              <textarea value={q.question_roman || ''} onChange={e => update('question_roman', e.target.value)}
                placeholder="Roman Hindi transliteration..."
                className="glass-input" style={taStyle} />
            </div>
            <div>
              <label style={labelStyle}>Question (English)</label>
              <textarea value={q.english_question || ''} onChange={e => update('english_question', e.target.value)}
                placeholder="Question in English..."
                className="glass-input" style={taStyle} />
            </div>
          </div>

          <div className="grid-options" style={{ gap: 14 }}>
            {(['A', 'B', 'C', 'D'] as const).map(opt => {
              const lower = opt.toLowerCase() as 'a' | 'b' | 'c' | 'd';
              const hiVal = q[`option_${lower}` as keyof BqaQuestion] as string;
              const romanVal = q.options_i18n?.[opt]?.roman || '';
              const enVal = q.options_i18n?.[opt]?.en || '';
              return (
                <div key={opt} style={{ padding: 12, borderRadius: 10, border: '1px solid var(--border)', background: 'rgba(255,255,255,0.02)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <label style={{ ...labelStyle, marginBottom: 0 }}>Option {opt} — हिन्दी</label>
                  <input value={hiVal}
                    onChange={e => updateOptI18n(opt, 'hi', e.target.value)}
                    className="glass-input" style={{ ...inputStyle, padding: '8px 10px', fontSize: 13.5 }} />
                  <input value={romanVal}
                    onChange={e => updateOptI18n(opt, 'roman', e.target.value)}
                    placeholder={`Option ${opt} Roman Hindi...`}
                    className="glass-input" style={{ ...inputStyle, padding: '7px 10px', fontSize: 12.5 }} />
                  <input value={enVal}
                    onChange={e => updateOptI18n(opt, 'en', e.target.value)}
                    placeholder={`Option ${opt} English...`}
                    className="glass-input" style={{ ...inputStyle, padding: '7px 10px', fontSize: 12.5 }} />
                </div>
              );
            })}
          </div>

          <div className="grid-3-col">
            <div>
              <label style={labelStyle}>Correct Answer</label>
              <select value={q.correct_answer} onChange={e => update('correct_answer', e.target.value)}
                className="glass-input" style={inputStyle}>
                {['A', 'B', 'C', 'D'].map(o => <option key={o} value={o}>{o}</option>)}
              </select>
            </div>
            <div>
              <label style={labelStyle}>Difficulty</label>
              <select value={q.difficulty} onChange={e => update('difficulty', e.target.value)}
                className="glass-input" style={inputStyle}>
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </div>
            <div>
              <label style={labelStyle}>Verse Reference</label>
              <input value={q.verse_reference} onChange={e => update('verse_reference', e.target.value)}
                className="glass-input" style={inputStyle} />
            </div>
          </div>

          <div className="grid-lang-3">
            <div>
              <label style={labelStyle}>Feedback Note (हिन्दी)</label>
              <textarea value={q.explanation || ''} onChange={e => update('explanation', e.target.value)}
                className="glass-input" style={{ ...taStyle, minHeight: 80 }} />
            </div>
            <div>
              <label style={labelStyle}>Feedback Note (Roman Hindi)</label>
              <textarea value={q.explanation_roman || ''} onChange={e => update('explanation_roman', e.target.value)}
                placeholder="Roman transliteration note..."
                className="glass-input" style={{ ...taStyle, minHeight: 80 }} />
            </div>
            <div>
              <label style={labelStyle}>Feedback Note (English)</label>
              <textarea value={q.explanation_en || ''} onChange={e => update('explanation_en', e.target.value)}
                placeholder="English feedback note..."
                className="glass-input" style={{ ...taStyle, minHeight: 80 }} />
            </div>
          </div>

          <div>
            <label style={labelStyle}>Topic Tag (English)</label>
            <input value={q.topic_tag || ''} onChange={e => update('topic_tag', e.target.value)}
              className="glass-input" style={inputStyle} />
          </div>

          {/* Action buttons */}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', paddingTop: 8, borderTop: '1px solid var(--border)' }}>
            <button onClick={handleSave} disabled={saving} className="btn-primary">
              {saving ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> : <Save size={14} />}
              Save Changes
            </button>
            {q.status === 'pending' && (
              <>
                <button onClick={handleApprove} className="btn-success" disabled={saving}>
                  <CheckSquare size={14} /> Save & Approve
                </button>
                <button onClick={handleReject} className="btn-danger" disabled={saving}>
                  <XSquare size={14} /> Reject
                </button>
              </>
            )}
          </div>
        </div>
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
