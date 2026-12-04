'use client';

import { useEffect, useState, useCallback } from 'react';
import { ChevronLeft, ChevronRight, Sparkles, CheckCircle2, Clock, Send, Loader2, BookOpen, Trash2, Pencil, RefreshCw, Ban, Layers } from 'lucide-react';
import toast from 'react-hot-toast';
import { format, startOfMonth, endOfMonth, eachDayOfInterval, isToday, getDay, addMonths, subMonths } from 'date-fns';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import type { BqaQuestion } from '@/lib/supabase';
import { getTodayIST } from '@/lib/date';

type DailyReading = {
  liturgical_day: string;
  gospel?: string;
  gospel_ref?: string;
  gospel_text?: string;
  gospel_ref_hi?: string;
  gospel_ref_roman?: string;
  gospel_text_hi?: string;
  gospel_text_roman?: string;
  source_en?: string;
  gospel_theme?: string;
};

type Quiz = {
  quiz_date: string;
  published: boolean;
  published_at: string | null;
  sent?: boolean;
  any_sent?: boolean;
  sent_user_count?: number;
  unsent_active_count?: number;
  sent_at?: string | null;
  question_stats: { pending: number; approved: number; rejected: number };
};

type DeliveryToday = {
  sentCount: number;
  unsentCount: number;
  totalActiveUsers: number;
  sentUserIds: string[];
  unsentUsers: Array<{ id: string; name: string; phone: string }>;
};

type GroupOption = {
  id: string;
  name: string;
  memberCount: number;
  memberIds: string[];
};

type ActiveUserOption = {
  id: string;
  name: string;
  phone: string;
  sentToday: boolean;
};

function getDayStatus(quiz: Quiz | undefined): 'published' | 'ready' | 'pending' | 'empty' {
  if (!quiz) return 'empty';
  if (quiz.published) return 'published';
  const { approved, pending } = quiz.question_stats;
  if (approved >= 1 && pending === 0) return 'ready';
  if (pending > 0) return 'pending';
  return 'empty';
}

const STATUS_COLORS: Record<string, string> = {
  published: '#10b981', ready: '#6366f1', pending: '#f59e0b', empty: 'transparent',
};

export default function SchedulePage() {
  const router = useRouter();
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [quizzes, setQuizzes]           = useState<Quiz[]>([]);
  const [todayStr, setTodayStr]         = useState(() => getTodayIST());
  const [deliveryToday, setDeliveryToday] = useState<DeliveryToday | null>(null);
  const [groups, setGroups]             = useState<GroupOption[]>([]);
  const [activeUsers, setActiveUsers]   = useState<ActiveUserOption[]>([]);

  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [dateQuestions, setDateQuestions] = useState<BqaQuestion[]>([]);
  const [loading, setLoading]           = useState(false);
  const [publishing, setPublishing]     = useState(false);
  const [generating, setGenerating]     = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [sending, setSending]           = useState(false);
  const [clearingAll, setClearingAll]   = useState(false);
  const [dayReadings, setDayReadings]   = useState<DailyReading | null>(null);

  // Per-user / group target state for today's send
  const [sendTargetType, setSendTargetType] = useState<'unsent' | 'group' | 'users'>('unsent');
  const [targetGroupId, setTargetGroupId]   = useState('');
  const [targetUserId, setTargetUserId]     = useState('');

  const monthStr = format(currentMonth, 'yyyy-MM');

  const fetchMonthQuizzes = useCallback(async () => {
    const r = await fetch(`/api/quizzes?month=${monthStr}`);
    const d = await r.json();
    setQuizzes(d.data || []);
    if (d.today) setTodayStr(d.today);
    if (d.deliveryToday) setDeliveryToday(d.deliveryToday);
    setGroups(d.groups || []);
    setActiveUsers(d.activeUsers || []);
    setTargetGroupId(prev => prev || d.groups?.[0]?.id || '');
    setTargetUserId(prev => {
      if (prev) return prev;
      return d.deliveryToday?.unsentUsers?.[0]?.id || d.activeUsers?.[0]?.id || '';
    });
  }, [monthStr]);

  useEffect(() => {
    const timer = setTimeout(() => { void fetchMonthQuizzes(); }, 0);
    return () => clearTimeout(timer);
  }, [fetchMonthQuizzes]);

  const quizMap = Object.fromEntries(quizzes.map(q => [q.quiz_date, q]));

  const fetchDayQuestions = async (date: string) => {
    setLoading(true);
    setSelectedDate(date);
    setDayReadings(null);
    const [qRes, rRes] = await Promise.all([
      fetch(`/api/questions?date=${date}`),
      fetch(`/api/daily-readings?date=${date}`),
    ]);
    const qData = await qRes.json();
    const rData = await rRes.json();
    setDateQuestions(qData.data || []);
    setDayReadings(rData.data || null);
    setLoading(false);
  };

  const handlePublish = async () => {
    if (!selectedDate) return;
    setPublishing(true);
    try {
      const res  = await fetch(`/api/quizzes/${selectedDate}/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetType: sendTargetType,
          groupId: sendTargetType === 'group' ? targetGroupId : undefined,
          userIds: sendTargetType === 'users' && targetUserId ? [targetUserId] : undefined,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        if (data.broadcast?.scheduled) {
          toast.success(`Quiz scheduled for ${selectedDate}`);
        } else if (data.broadcast?.alreadySent) {
          toast.success('Quiz published (all selected users already received it today)');
        } else if (data.broadcast?.error) {
          toast.error(`Published, but broadcast had an issue: ${data.broadcast.error}`);
        } else {
          toast.success(`Quiz published & sent to ${data.broadcast?.sent ?? 0} user(s)!`);
        }
        await fetchMonthQuizzes();
        await fetchDayQuestions(selectedDate);
      } else {
        toast.error(data.error || 'Publish failed');
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Network error');
    }
    setPublishing(false);
  };

  const handleGenerate = async () => {
    if (!selectedDate) return;
    setGenerating(true);
    const t = toast.loading('Generating Gospel question with Gemini AI…');
    const res  = await fetch('/api/generate', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date: selectedDate }),
    });
    const data = await res.json();
    if (res.ok) {
      toast.success('✅ Gospel question generated!', { id: t });
      fetchDayQuestions(selectedDate);
      fetchMonthQuizzes();
    } else if (res.status === 409) {
      toast.dismiss(t);
      toast('Question already exists. Use "Regenerate" to replace it.', { icon: '💡' });
    } else {
      toast.error(data.error || 'Generation failed', { id: t });
    }
    setGenerating(false);
  };

  const handleRegenerate = async () => {
    if (!selectedDate) return;
    setRegenerating(true);
    const t = toast.loading('Regenerating Gospel question…');
    const res  = await fetch('/api/generate', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date: selectedDate, force: true }),
    });
    const data = await res.json();
    if (res.ok) {
      toast.success('✅ Question regenerated!', { id: t });
      fetchDayQuestions(selectedDate);
      fetchMonthQuizzes();
    } else {
      toast.error(data.error || 'Regeneration failed', { id: t });
    }
    setRegenerating(false);
  };

  const handleSendQuiz = async () => {
    if (!selectedDate) return;
    if (sendTargetType === 'group' && !targetGroupId) return toast.error('Select a custom group first');
    if (sendTargetType === 'users' && !targetUserId) return toast.error('Select a user first');
    setSending(true);
    const t = toast.loading('Sending Catholic Gospel Reading + Quiz Flow via WhatsApp…');
    try {
      const res = await fetch('/api/send-quiz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: selectedDate,
          targetType: sendTargetType,
          groupId: sendTargetType === 'group' ? targetGroupId : undefined,
          userIds: sendTargetType === 'users' ? [targetUserId] : undefined,
        }),
      });
      const raw = await res.text();
      let data: { sent?: number; failed?: number; skippedAlreadySent?: number; error?: string };
      try {
        data = JSON.parse(raw) as { sent?: number; failed?: number; skippedAlreadySent?: number; error?: string };
      } catch {
        toast.error(`Server error (${res.status}): ${raw.slice(0, 80)}`, { id: t });
        setSending(false);
        return;
      }

      if (res.ok) {
        const skippedNote = data.skippedAlreadySent ? ` · Skipped ${data.skippedAlreadySent} already sent` : '';
        toast.success(`✅ Sent to ${data.sent} user(s)! Failed: ${data.failed}${skippedNote}`, { id: t, duration: 5000 });
        await fetchMonthQuizzes();
        await fetchDayQuestions(selectedDate);
      } else {
        toast.error(data.error || 'Send failed', { id: t });
        if (res.status === 409) {
          await fetchMonthQuizzes();
        }
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Network error', { id: t });
    }
    setSending(false);
  };

  const handleClearAll = async () => {
    if (!selectedDate) return;
    if (!confirm(`Delete ALL questions for ${selectedDate}? This cannot be undone.`)) return;
    setClearingAll(true);
    const res = await fetch(`/api/questions?date=${selectedDate}`, { method: 'DELETE' });
    const d   = await res.json();
    if (res.ok) {
      toast.success(`Cleared ${d.deleted ?? 'all'} questions for ${selectedDate}`);
      fetchDayQuestions(selectedDate);
      fetchMonthQuizzes();
    } else {
      toast.error(d.error || 'Failed to clear');
    }
    setClearingAll(false);
  };

  const monthStart = startOfMonth(currentMonth);
  const monthEnd   = endOfMonth(currentMonth);
  const days       = eachDayOfInterval({ start: monthStart, end: monthEnd });
  const startPad   = getDay(monthStart);
  const selectedQuiz = selectedDate ? quizMap[selectedDate] : null;

  const isPastDate       = Boolean(selectedDate && selectedDate < todayStr);
  const isTodayDate      = Boolean(selectedDate && selectedDate === todayStr);
  const isFutureDate     = Boolean(selectedDate && selectedDate > todayStr);
  const isAllSentToday   = Boolean(selectedQuiz?.sent);
  const anySentToday     = Boolean(selectedQuiz?.any_sent || (deliveryToday && deliveryToday.sentCount > 0));
  const unsentTotalToday = deliveryToday?.unsentCount ?? 0;

  // Eligible unsent count for selected target on today
  const selectedTargetEligibleCount = (() => {
    if (!isTodayDate) return 0;
    if (sendTargetType === 'unsent') return unsentTotalToday;
    if (sendTargetType === 'group') {
      const grp = groups.find(g => g.id === targetGroupId);
      if (!grp) return 0;
      const memberSet = new Set(grp.memberIds);
      return activeUsers.filter(u => memberSet.has(u.id) && !u.sentToday).length;
    }
    if (sendTargetType === 'users') {
      const usr = activeUsers.find(u => u.id === targetUserId);
      return usr && !usr.sentToday ? 1 : 0;
    }
    return 0;
  })();

  const gospelRef = dayReadings?.gospel_ref || dayReadings?.gospel;
  const questionCount = dateQuestions.length;
  const approvedCount = dateQuestions.filter(q => q.status === 'approved').length;
  const pendingCount  = dateQuestions.filter(q => q.status === 'pending').length;
  const canPublishOrSend = approvedCount >= 1 && pendingCount === 0;

  return (
    <div className="page-pad" style={{ maxWidth: 1280, margin: '0 auto' }}>
      <h1 style={{ fontSize: 22, fontWeight: 800, color: 'var(--text)', marginBottom: 6 }}>Quiz Schedule</h1>
      <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 24 }}>
        Manage and publish daily Catholic Gospel quizzes (Hindi + Transliteration + English). Send to unsent users, a custom group, or new members.
      </p>

      <div className="grid-split-schedule">
        {/* Calendar */}
        <div className="glass-card" style={{ padding: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
            <button className="btn-ghost" onClick={() => setCurrentMonth(m => subMonths(m, 1))}>
              <ChevronLeft size={16} />
            </button>
            <span style={{ fontWeight: 700, fontSize: 16 }}>{format(currentMonth, 'MMMM yyyy')}</span>
            <button className="btn-ghost" onClick={() => setCurrentMonth(m => addMonths(m, 1))}>
              <ChevronRight size={16} />
            </button>
          </div>

          <div style={{ display: 'flex', gap: 16, marginBottom: 16, flexWrap: 'wrap' }}>
            {[['published','Published / Sent'],['ready','Approved / Ready'],['pending','Pending Approval'],['empty','No Question']].map(([s, l]) => (
              <div key={s} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--text-muted)' }}>
                <div style={{ width: 10, height: 10, borderRadius: 3, background: STATUS_COLORS[s] || 'rgba(255,255,255,0.1)', border: s === 'empty' ? '1px solid rgba(255,255,255,0.1)' : 'none' }} />
                {l}
              </div>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4, marginBottom: 8 }}>
            {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d => (
              <div key={d} style={{ textAlign: 'center', fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', padding: '4px 0' }}>{d}</div>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4 }}>
            {Array.from({ length: startPad }).map((_, i) => <div key={`pad-${i}`} />)}
            {days.map(day => {
              const dateStr = format(day, 'yyyy-MM-dd');
              const quiz    = quizMap[dateStr];
              const status  = getDayStatus(quiz);
              const isSelected = selectedDate === dateStr;
              const today   = isToday(day);

              return (
                <button key={dateStr} onClick={() => fetchDayQuestions(dateStr)}
                  style={{
                    aspectRatio: '1', borderRadius: 10, border: 'none', cursor: 'pointer',
                    background: isSelected
                      ? 'rgba(99,102,241,0.25)'
                      : status !== 'empty'
                      ? `${STATUS_COLORS[status]}18`
                      : 'rgba(255,255,255,0.03)',
                    outline: isSelected ? '2px solid var(--indigo)' : today ? '2px solid rgba(255,255,255,0.15)' : 'none',
                    position: 'relative', display: 'flex', flexDirection: 'column',
                    alignItems: 'center', justifyContent: 'center', gap: 3,
                    transition: 'all 0.12s ease', padding: 4,
                  }}>
                  <span style={{ fontSize: 13, fontWeight: today ? 800 : 500, color: today ? '#fff' : 'var(--text)' }}>
                    {format(day, 'd')}
                  </span>
                  {status !== 'empty' && (
                    <div style={{ width: 5, height: 5, borderRadius: '50%', background: STATUS_COLORS[status] }} />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Day detail panel */}
        <div>
          {selectedDate ? (
            <div className="glass-card" style={{ padding: 22 }}>
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)', marginBottom: 6 }}>
                  {format(new Date(selectedDate + 'T00:00:00'), 'EEEE, MMMM d yyyy')}
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {selectedQuiz && (
                    <span className={`badge ${selectedQuiz.published ? 'badge-approved' : 'badge-pending'}`}>
                      {selectedQuiz.published ? '✅ Published' : '⏳ Draft'}
                    </span>
                  )}
                  {isTodayDate && deliveryToday && (
                    <span className="badge badge-approved">
                      📩 Sent: {deliveryToday.sentCount}/{deliveryToday.totalActiveUsers}
                    </span>
                  )}
                  {isTodayDate && unsentTotalToday > 0 && (
                    <span className="badge badge-pending">
                      ⏳ {unsentTotalToday} Unsent User(s)
                    </span>
                  )}
                  {isPastDate && (
                    <span className="badge badge-rejected">Past Date</span>
                  )}
                </div>
              </div>

              {/* Gospel Reading Preview — Gospel only */}
              {dayReadings && (gospelRef || dayReadings.liturgical_day) && (
                <div style={{ marginBottom: 16, borderRadius: 10, border: '1px solid rgba(99,102,241,0.2)', background: 'rgba(99,102,241,0.05)', padding: '14px 16px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10, fontSize: 12, fontWeight: 700, color: 'var(--indigo)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    <BookOpen size={13} /> Gospel Reading
                  </div>
                  {dayReadings.liturgical_day && (
                    <div style={{ fontSize: 11.5, color: 'var(--text)', fontWeight: 600, marginBottom: 8 }}>✝️ {dayReadings.liturgical_day}</div>
                  )}
                  {gospelRef && (
                    <div style={{ marginBottom: 6 }}>
                      <div style={{ fontSize: 11, color: '#60a5fa', fontWeight: 700, marginBottom: 2 }}>✝️ GOSPEL — {gospelRef}</div>
                      {dayReadings.gospel_theme && (
                        <div style={{ fontSize: 11.5, color: 'var(--text-sub)', marginBottom: 4 }}>{dayReadings.gospel_theme}</div>
                      )}
                      {dayReadings.gospel_ref_hi && (
                        <div style={{ fontSize: 11.5, color: '#10b981', fontWeight: 600, marginBottom: 6 }}>
                          हिन्दी: {dayReadings.gospel_ref_hi}
                          {dayReadings.gospel_ref_roman ? ` (${dayReadings.gospel_ref_roman})` : ''}
                        </div>
                      )}
                      {dayReadings.gospel_text_hi && (
                        <div style={{
                          fontSize: 11.5, color: 'var(--text-sub)', lineHeight: 1.6, marginBottom: 6,
                          padding: '6px 8px', borderRadius: 6, background: 'rgba(16,185,129,0.06)',
                          fontFamily: '"Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif',
                        }}>
                          {dayReadings.gospel_text_hi.slice(0, 220)}{dayReadings.gospel_text_hi.length > 220 ? '…' : ''}
                        </div>
                      )}
                      {dayReadings.gospel_text_roman && (
                        <div style={{
                          fontSize: 11.5, color: 'var(--text-sub)', lineHeight: 1.55, marginBottom: 6,
                          padding: '6px 8px', borderRadius: 6, background: 'rgba(99,102,241,0.06)',
                        }}>
                          {dayReadings.gospel_text_roman.slice(0, 220)}{dayReadings.gospel_text_roman.length > 220 ? '…' : ''}
                        </div>
                      )}
                      {dayReadings.gospel_text && (
                        <div style={{ fontSize: 11.5, color: 'var(--text)', lineHeight: 1.5, fontStyle: 'italic' }}>
                          <strong>{dayReadings.source_en || 'NRSVCE'}:</strong>{' '}
                          {dayReadings.gospel_text.slice(0, 220)}{dayReadings.gospel_text.length > 220 ? '…' : ''}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Question Preview */}
              {loading ? (
                <div style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)' }}>
                  <Loader2 size={20} style={{ animation: 'spin 1s linear infinite' }} />
                </div>
              ) : questionCount > 0 ? (
                <div style={{ marginBottom: 16 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, fontSize: 12, fontWeight: 700, color: 'var(--indigo)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    <BookOpen size={13} /> Gospel Questions ({questionCount})
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 12 }}>
                    {dateQuestions.map(q => (
                      <div key={q.id} style={{ padding: '12px 14px', borderRadius: 10, background: 'rgba(99,102,241,0.06)', border: '1px solid rgba(99,102,241,0.15)' }}>
                        <div style={{ display: 'flex', gap: 6, marginBottom: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                          <span className="badge badge-gospel" style={{ fontSize: 10 }}>
                            ✝️ Q{q.slot} · Gospel
                          </span>
                          <span className={`badge badge-${q.status}`} style={{ fontSize: 10 }}>
                            {q.status === 'pending' ? '⏳ Pending' : q.status === 'approved' ? '✅ Approved' : '✕ Rejected'}
                          </span>
                          {q.verse_reference && (
                            <span style={{ fontSize: 10, color: 'var(--amber)', fontWeight: 600, marginLeft: 'auto' }}>
                              📖 {q.verse_reference}
                            </span>
                          )}
                        </div>

                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)', lineHeight: 1.6, marginBottom: 8, fontFamily: '"Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif' }}>
                          {q.question_text}
                        </div>

                        <div className="grid-options" style={{ gap: 6, marginBottom: 8 }}>
                          {(['A','B','C','D'] as const).map(opt => {
                            const text = q[`option_${opt.toLowerCase()}` as keyof BqaQuestion] as string;
                            const isCorrect = q.correct_answer === opt;
                            return (
                              <div key={opt} style={{
                                padding: '6px 8px', borderRadius: 7, fontSize: 11,
                                background: isCorrect ? 'rgba(16,185,129,0.12)' : 'rgba(255,255,255,0.03)',
                                border: `1px solid ${isCorrect ? 'rgba(16,185,129,0.3)' : 'rgba(255,255,255,0.06)'}`,
                                color: isCorrect ? '#10b981' : 'var(--text-sub)', fontWeight: isCorrect ? 700 : 400,
                                display: 'flex', gap: 5, alignItems: 'flex-start',
                                fontFamily: '"Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif',
                              }}>
                                <span style={{ fontWeight: 700, minWidth: 13, color: isCorrect ? '#10b981' : 'var(--text-muted)' }}>{opt}.</span>
                                {text}
                              </div>
                            );
                          })}
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                          <button className="btn-ghost" onClick={() => router.push(`/questions/${q.id}`)} style={{ fontSize: 11, padding: '4px 10px' }}>
                            <Pencil size={11} /> Edit Q{q.slot}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {!isPastDate && !anySentToday && (
                    <button className="btn-ghost" onClick={handleRegenerate} disabled={regenerating}
                      style={{ width: '100%', fontSize: 12, justifyContent: 'center', color: '#f59e0b', borderColor: 'rgba(245,158,11,0.3)' }}>
                      {regenerating ? <Loader2 size={12} style={{ animation: 'spin 1s linear infinite' }} /> : <RefreshCw size={12} />}
                      Regenerate
                    </button>
                  )}
                </div>
              ) : (
                <div style={{ textAlign: 'center', padding: '20px 0', color: 'var(--text-muted)', fontSize: 13, marginBottom: 12 }}>
                  <BookOpen size={28} style={{ marginBottom: 8, opacity: 0.3 }} />
                  <p>No question generated yet.</p>
                </div>
              )}

              {/* Main actions */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, borderTop: '1px solid var(--border)', paddingTop: 14 }}>
                {isPastDate ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 10, background: 'rgba(148,163,184,0.08)', border: '1px solid rgba(148,163,184,0.18)', color: 'var(--text-muted)', fontSize: 12.5 }}>
                    <Ban size={14} style={{ flexShrink: 0 }} />
                    Past date — publishing and WhatsApp sending are disabled.
                  </div>
                ) : (
                  <>
                    {questionCount === 0 && (
                      <button onClick={handleGenerate} disabled={generating} className="btn-primary" style={{ justifyContent: 'center' }}>
                        {generating ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> : <Sparkles size={14} />}
                        Generate Gospel Questions
                      </button>
                    )}

                    {/* Approval gate notice */}
                    {questionCount > 0 && !canPublishOrSend && (
                      <div style={{
                        padding: '10px 12px', borderRadius: 10,
                        background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.28)',
                        color: '#f59e0b', fontSize: 12, lineHeight: 1.5,
                      }}>
                        <div style={{ fontWeight: 700, marginBottom: 6 }}>
                          {pendingCount > 0
                            ? `${pendingCount} question(s) still pending approval.`
                            : 'No approved questions yet.'}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-sub)', marginBottom: 8 }}>
                          Only approved questions can be sent to WhatsApp.
                        </div>
                        <button
                          onClick={() => router.push(`/questions?date=${selectedDate}`)}
                          className="btn-ghost"
                          style={{ width: '100%', justifyContent: 'center', fontSize: 12, borderColor: 'rgba(245,158,11,0.35)', color: '#f59e0b' }}
                        >
                          Review &amp; Approve Questions →
                        </button>
                      </div>
                    )}

                    {/* Publish / Mark Ready */}
                    {!selectedQuiz?.published && (
                      <button onClick={handlePublish}
                        disabled={publishing || !canPublishOrSend}
                        className="btn-primary" style={{ justifyContent: 'center', opacity: canPublishOrSend ? 1 : 0.5 }}>
                        {publishing ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> : <Send size={14} />}
                        {isFutureDate ? 'Approve & Mark Ready' : "Publish & Send Today's Quiz"}
                      </button>
                    )}

                    {selectedQuiz?.published && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '10px 14px', borderRadius: 10, background: 'rgba(16,185,129,0.1)', color: '#10b981', fontSize: 13, fontWeight: 600 }}>
                        <CheckCircle2 size={15} /> Published
                        {selectedQuiz.published_at && (
                          <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 'auto' }}>
                            {format(new Date(selectedQuiz.published_at), 'MMM d, HH:mm')}
                          </span>
                        )}
                      </div>
                    )}

                    {/* WhatsApp per-user / custom group send on today's date */}
                    {isTodayDate && (
                      <div style={{
                        padding: '12px', borderRadius: 10,
                        background: 'rgba(99,102,241,0.05)', border: '1px solid rgba(99,102,241,0.2)',
                        display: 'flex', flexDirection: 'column', gap: 8,
                      }}>
                        <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-sub)' }}>
                          WhatsApp Target (1 send per user per day)
                        </div>

                        <select
                          value={sendTargetType}
                          onChange={e => setSendTargetType(e.target.value as typeof sendTargetType)}
                          className="glass-input"
                          style={{ width: '100%', padding: '8px 10px', fontSize: 12.5 }}
                        >
                          <option value="unsent">
                            All Unsent / New Active Users ({unsentTotalToday} unsent)
                          </option>
                          <option value="group">
                            Custom Group ({groups.length} group(s))
                          </option>
                          <option value="users">
                            Specific Active User ({activeUsers.length})
                          </option>
                        </select>

                        {sendTargetType === 'group' && (
                          <select
                            value={targetGroupId}
                            onChange={e => setTargetGroupId(e.target.value)}
                            className="glass-input"
                            style={{ width: '100%', padding: '8px 10px', fontSize: 12.5 }}
                          >
                            <option value="">-- Choose Custom Group --</option>
                            {groups.map(g => (
                              <option key={g.id} value={g.id}>
                                {g.name} ({g.memberCount} members)
                              </option>
                            ))}
                          </select>
                        )}

                        {sendTargetType === 'users' && (
                          <select
                            value={targetUserId}
                            onChange={e => setTargetUserId(e.target.value)}
                            className="glass-input"
                            style={{ width: '100%', padding: '8px 10px', fontSize: 12.5 }}
                          >
                            <option value="">-- Choose User --</option>
                            {activeUsers.map(u => (
                              <option key={u.id} value={u.id}>
                                {u.name} ({u.phone}) — {u.sentToday ? 'Sent Today' : 'Not Sent Yet'}
                              </option>
                            ))}
                          </select>
                        )}

                        {isAllSentToday && selectedTargetEligibleCount === 0 ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 8, background: 'rgba(16,185,129,0.08)', color: '#10b981', fontSize: 12, fontWeight: 600 }}>
                            <CheckCircle2 size={14} style={{ flexShrink: 0 }} />
                            All selected active user(s) have already received today&apos;s quiz.
                          </div>
                        ) : (
                          <button
                            onClick={handleSendQuiz}
                            disabled={sending || !canPublishOrSend || selectedTargetEligibleCount === 0}
                            className="btn-primary"
                            style={{ justifyContent: 'center', fontSize: 12.5, opacity: (canPublishOrSend && selectedTargetEligibleCount > 0) ? 1 : 0.5 }}
                          >
                            {sending ? <Loader2 size={13} style={{ animation: 'spin 1s linear infinite' }} /> : <Send size={13} />}
                            Send Gospel + Quiz Flow ({selectedTargetEligibleCount})
                          </button>
                        )}

                        <Link href="/groups" className="btn-ghost" style={{ justifyContent: 'center', fontSize: 12, textDecoration: 'none' }}>
                          <Layers size={12} /> Manage Custom Groups &amp; Send Files →
                        </Link>
                      </div>
                    )}

                    {isFutureDate && (
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)', textAlign: 'center', padding: '4px 0' }}>
                        Automatic sending is disabled — click Send manually on {selectedDate} after approval.
                      </div>
                    )}

                    {!anySentToday && questionCount > 0 && (
                      <button onClick={handleClearAll} disabled={clearingAll} className="btn-ghost"
                        style={{ justifyContent: 'center', fontSize: 13, color: '#ef4444', borderColor: 'rgba(239,68,68,0.3)' }}>
                        {clearingAll ? <Loader2 size={13} style={{ animation: 'spin 1s linear infinite' }} /> : <Trash2 size={13} />}
                        Clear All Questions
                      </button>
                    )}

                    {questionCount < 1 && !selectedQuiz?.published && (
                      <p style={{ fontSize: 11.5, color: 'var(--amber)', textAlign: 'center' }}>
                        Generate a question first to publish
                      </p>
                    )}
                  </>
                )}
              </div>
            </div>
          ) : (
            <div className="glass-card" style={{ padding: 32, textAlign: 'center', color: 'var(--text-muted)' }}>
              <Clock size={36} style={{ marginBottom: 12, opacity: 0.3 }} />
              <p style={{ fontSize: 13 }}>Click a date on the calendar to view and manage its quiz</p>
            </div>
          )}
        </div>
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
