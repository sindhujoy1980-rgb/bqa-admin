'use client';

import { useEffect, useState, useCallback } from 'react';
import { Users, BookOpen, CheckSquare, BarChart3, Sparkles, Calendar, Trophy, Loader2, RefreshCw, ArrowUpRight, Layers, Send } from 'lucide-react';
import toast from 'react-hot-toast';
import { format } from 'date-fns';
import Link from 'next/link';
import { getTodayIST, formatDateLabelIST } from '@/lib/date';

type Stats = {
  totalUsers: number;
  activeUsers: number;
  pendingQuestions: number;
  todayParticipants: number;
  avgScore: string;
  perfectScores: number;
  publishedThisWeek: number;
  recentQuizzes: Array<{ quiz_date: string; published: boolean; question_stats?: { pending: number; approved: number } }>;
  groupsCount?: number;
  todayDelivery?: {
    sentCount: number;
    unsentCount: number;
    todayReadyToSend: boolean;
    todayApprovedCount: number;
    todayPendingCount: number;
  };
};

function StatCard({ icon: Icon, label, value, sub, color, href }: {
  icon: React.ElementType; label: string; value: string | number; sub?: string; color: string; href: string;
}) {
  return (
    <Link href={href} className="stat-card fade-up"
      style={{ textDecoration: 'none', display: 'block', cursor: 'pointer', padding: 24 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 16 }}>
        <div style={{
          width: 44, height: 44, borderRadius: 12,
          background: `${color}18`, border: `1px solid ${color}28`,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <Icon size={20} style={{ color }} />
        </div>
        <ArrowUpRight size={15} style={{ color: 'var(--text-muted)', opacity: 0.7 }} />
      </div>
      <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--text)', lineHeight: 1 }}>{value}</div>
      <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-sub)', marginTop: 6 }}>{label}</div>
      {sub && <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>{sub}</div>}
    </Link>
  );
}

type GospelReading = {
  liturgical_day: string;
  gospel: string;
  gospel_ref?: string;
  gospel_theme: string;
  gospel_text?: string;
  gospel_ref_hi?: string;
  gospel_ref_roman?: string;
  gospel_text_hi?: string;
  gospel_text_roman?: string;
  source_en?: string;
  source_hi?: string;
};

export default function OverviewPage() {
  const [stats, setStats]         = useState<Stats | null>(null);
  const [loading, setLoading]     = useState(true);
  const [generating, setGenerating] = useState(false);
  const [sendingUnsent, setSendingUnsent] = useState(false);
  const [readings, setReadings]   = useState<GospelReading | null>(null);
  const [readingsLoading, setReadingsLoading] = useState(true);
  const today = getTodayIST();

  const fetchStats = useCallback(async () => {
    setLoading(true);
    try {
      const res  = await fetch('/api/stats');
      const data = await res.json();
      if (res.ok) setStats(data);
    } catch {}
    setLoading(false);
  }, []);

  const fetchReadings = useCallback(async (forceRefresh = false) => {
    setReadingsLoading(true);
    try {
      const qs = new URLSearchParams({ date: today });
      if (forceRefresh) qs.set('refresh', '1');
      const res = await fetch(`/api/readings?${qs}`);
      const data = await res.json();
      if (res.ok && data.readings?.gospel) {
        setReadings(data.readings);
      } else {
        setReadings(null);
      }
    } catch {
      setReadings(null);
    }
    setReadingsLoading(false);
  }, [today]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchStats();
      void fetchReadings(false);
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchStats, fetchReadings]);

  async function handleGenerate() {
    setGenerating(true);
    const t = toast.loading("Generating questions from today's Gospel reading...");
    try {
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: today }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Generation failed', { id: t });
      } else {
        toast.success('Questions generated!', { id: t });
        fetchStats();
        fetchReadings(false);
      }
    } catch {
      toast.error('Network error', { id: t });
    } finally {
      setGenerating(false);
    }
  }

  async function handleSendUnsent() {
    setSendingUnsent(true);
    const t = toast.loading("Sending today's Catholic Gospel Reading + Quiz Flow to unsent users...");
    try {
      const res = await fetch('/api/send-quiz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: today, targetType: 'unsent' }),
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(`✅ Sent to ${data.sent} unsent user(s)!`, { id: t });
        fetchStats();
      } else {
        toast.error(data.error || 'Failed to send', { id: t });
      }
    } catch {
      toast.error('Network error', { id: t });
    } finally {
      setSendingUnsent(false);
    }
  }

  const dateLabel = formatDateLabelIST();

  const todayStr = getTodayIST();
  const todayQuizMeta = stats?.recentQuizzes?.find(q => q.quiz_date === todayStr);
  const todayMaxQ = Math.max(
    (todayQuizMeta?.question_stats?.approved ?? 0) + (todayQuizMeta?.question_stats?.pending ?? 0),
    1,
  );

  return (
    <div className="page-pad" style={{ maxWidth: 1280, margin: '0 auto' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 32, flexWrap: 'wrap', gap: 16 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
            <div className="dot-live" />
            <span style={{ fontSize: 12, color: 'var(--green)', fontWeight: 600 }}>Live</span>
          </div>
          <h1 style={{ fontSize: 24, fontWeight: 800, color: 'var(--text)', marginBottom: 4 }}>
            Dashboard Overview
          </h1>
          <p style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>{dateLabel}</p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button onClick={fetchStats} disabled={loading} className="btn-ghost" style={{ fontSize: 13 }}>
            <RefreshCw size={14} style={{ animation: loading ? 'spin 1s linear infinite' : 'none' }} />
            Refresh
          </button>
          <button onClick={handleGenerate} disabled={generating} className="btn-primary">
            {generating ? <Loader2 size={15} style={{ animation: 'spin 1s linear infinite' }} /> : <Sparkles size={15} />}
            Generate Today&apos;s Questions
          </button>
        </div>
      </div>

      {/* Today's Gospel Reading Card — Gospel only */}
      <div className="glass-card fade-up" style={{ marginBottom: 28 }}>
        <div className="card-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <BookOpen size={16} style={{ color: 'var(--primary-light)' }} />
            <span style={{ fontWeight: 700, fontSize: 14 }}>Today&apos;s Gospel Reading</span>
            {readings?.liturgical_day && (
              <span style={{ fontSize: 11, color: 'var(--amber)', fontWeight: 600, padding: '2px 8px',
                background: 'rgba(245,158,11,0.10)', borderRadius: 99, border: '1px solid rgba(245,158,11,0.18)' }}>
                ✝️ {readings.liturgical_day}
              </span>
            )}
          </div>
          <button onClick={() => fetchReadings(true)} disabled={readingsLoading} className="btn-ghost" style={{ fontSize: 12, padding: '5px 10px' }}>
            <RefreshCw size={12} style={{ animation: readingsLoading ? 'spin 1s linear infinite' : 'none' }} />
            Refresh
          </button>
        </div>
        <div style={{ padding: '16px 20px' }}>
          {readingsLoading ? (
            <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>
              <Loader2 size={20} style={{ animation: 'spin 1s linear infinite' }} />
            </div>
          ) : readings?.gospel ? (
            <div className="reading-section gospel" style={{ marginBottom: 0 }}>
              <div style={{ fontSize: 9, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1px', color: '#60a5fa', marginBottom: 4 }}>
                Gospel
              </div>
              <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)', marginBottom: 8 }}>
                {readings.gospel_ref || readings.gospel}
                {readings.gospel_ref_hi ? ` • ${readings.gospel_ref_hi}` : ''}
                {readings.gospel_ref_roman ? ` (${readings.gospel_ref_roman})` : ''}
              </div>
              {readings.gospel_theme && (
                <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-sub)', marginBottom: 10 }}>
                  {readings.gospel_theme}
                </div>
              )}
              <div className="grid-lang-3">
                {readings.gospel_text_hi && (
                  <div style={{
                    fontSize: 12.5, color: 'var(--text-sub)', lineHeight: 1.7,
                    padding: '10px 12px', borderRadius: 9,
                    background: 'rgba(16,185,129,0.06)', border: '1px solid rgba(16,185,129,0.2)',
                    fontFamily: '"Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif',
                  }}>
                    <div style={{ fontSize: 10.5, fontWeight: 700, color: '#10b981', marginBottom: 4, textTransform: 'uppercase' }}>
                      हिन्दी (Catholic Bible)
                    </div>
                    {readings.gospel_text_hi}
                  </div>
                )}
                {readings.gospel_text_roman && (
                  <div style={{
                    fontSize: 12.5, color: 'var(--text-sub)', lineHeight: 1.65,
                    padding: '10px 12px', borderRadius: 9,
                    background: 'rgba(99,102,241,0.06)', border: '1px solid rgba(99,102,241,0.2)',
                  }}>
                    <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--indigo)', marginBottom: 4, textTransform: 'uppercase' }}>
                      Hindi Transliteration
                    </div>
                    {readings.gospel_text_roman}
                  </div>
                )}
                {readings.gospel_text && (
                  <div style={{
                    fontSize: 12.5, color: 'var(--text-sub)', lineHeight: 1.65,
                    padding: '10px 12px', borderRadius: 9,
                    background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border)',
                  }}>
                    <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--amber)', marginBottom: 4, textTransform: 'uppercase' }}>
                      English ({readings.source_en || 'NRSVCE'})
                    </div>
                    {readings.gospel_text}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '16px 0', color: 'var(--text-muted)', fontSize: 13 }}>
              Could not load today&apos;s Gospel reading. Click Refresh to try again.
            </div>
          )}
        </div>
      </div>

      {/* Unsent Active Users Banner */}
      {(stats?.todayDelivery?.unsentCount ?? 0) > 0 && (
        <div className="glass-card fade-up" style={{
          padding: '14px 18px', marginBottom: 20,
          background: 'rgba(99,102,241,0.08)', border: '1px solid rgba(99,102,241,0.28)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap',
        }}>
          <div style={{ fontSize: 13, color: 'var(--text)' }}>
            <strong>{stats!.todayDelivery!.unsentCount} active user(s)</strong> haven&apos;t received today&apos;s Catholic Gospel &amp; quiz yet
            <span style={{ color: 'var(--text-muted)', marginLeft: 8 }}>
              (Already sent to {stats!.todayDelivery!.sentCount})
            </span>
          </div>
          {stats!.todayDelivery!.todayReadyToSend ? (
            <button onClick={handleSendUnsent} disabled={sendingUnsent} className="btn-primary" style={{ fontSize: 12.5 }}>
              {sendingUnsent ? <Loader2 size={13} style={{ animation: 'spin 1s linear infinite' }} /> : <Send size={13} />}
              Send Gospel + Quiz Flow ({stats!.todayDelivery!.unsentCount})
            </button>
          ) : (
            <Link href="/questions" className="btn-ghost" style={{ fontSize: 12.5, textDecoration: 'none', color: 'var(--amber)' }}>
              Approve Today&apos;s Questions First →
            </Link>
          )}
        </div>
      )}

      {/* Stat Cards — all 5 clickable */}
      <div className="stagger grid-kpi-5" style={{ marginBottom: 28 }}>
        <StatCard icon={Users}       label="Total Participants"  value={loading ? '—' : (stats?.totalUsers ?? 0)}        sub={`${stats?.activeUsers ?? 0} active`}              color="#6366f1" href="/participants" />
        <StatCard icon={BarChart3}   label="Today's Players"     value={loading ? '—' : (stats?.todayParticipants ?? 0)} sub={`Avg score: ${stats?.avgScore ?? 0}/${todayMaxQ}`} color="#10b981" href="/leaderboard" />
        <StatCard icon={Trophy}      label="Perfect Scores"      value={loading ? '—' : (stats?.perfectScores ?? 0)}     sub={`${todayMaxQ}/${todayMaxQ} today`}               color="#f59e0b" href="/leaderboard" />
        <StatCard icon={CheckSquare} label="Pending Review"      value={loading ? '—' : (stats?.pendingQuestions ?? 0)}  sub="Questions awaiting"                               color="#ef4444" href="/questions" />
        <StatCard icon={Calendar}    label="Published This Week" value={loading ? '—' : (stats?.publishedThisWeek ?? 0)} sub="Quizzes"                                          color="#8b5cf6" href="/schedule" />
      </div>

      {/* Recent Quizzes Table */}
      <div className="glass-card" style={{ marginBottom: 24 }}>
        <div className="card-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Calendar size={16} style={{ color: 'var(--indigo)' }} />
            <span style={{ fontWeight: 700, fontSize: 14 }}>Recent Quiz Dates</span>
          </div>
        </div>
        <div style={{ overflowX: 'auto' }}>
          {loading ? (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>
              <Loader2 size={24} style={{ animation: 'spin 1s linear infinite' }} />
            </div>
          ) : !stats?.recentQuizzes?.length ? (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>
              <BookOpen size={36} style={{ marginBottom: 12, opacity: 0.3 }} />
              <p>No quizzes yet. Generate questions to get started.</p>
            </div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Status</th>
                  <th>Approved</th>
                  <th>Pending</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {stats.recentQuizzes.map(q => (
                  <tr key={q.quiz_date}>
                    <td style={{ fontWeight: 600 }}>{format(new Date(q.quiz_date + 'T00:00:00'), 'MMM d, yyyy')}</td>
                    <td>
                      <span className={`badge ${q.published ? 'badge-approved' : 'badge-pending'}`}>
                        {q.published ? '✅ Published' : '⏳ Draft'}
                      </span>
                    </td>
                    <td style={{ color: 'var(--green)' }}>
                      {q.question_stats?.approved ?? 0}/{Math.max((q.question_stats?.approved ?? 0) + (q.question_stats?.pending ?? 0), 1)}
                    </td>
                    <td>
                      {(q.question_stats?.pending ?? 0) > 0 && (
                        <span style={{ color: 'var(--amber)' }}>{q.question_stats!.pending} pending</span>
                      )}
                    </td>
                    <td>
                      <Link href={`/questions?date=${q.quiz_date}`}
                        style={{ fontSize: 12, color: 'var(--indigo)', textDecoration: 'none', fontWeight: 600 }}>
                        Review →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Quick actions */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
        {[
          { href: '/questions',    icon: CheckSquare, label: 'Review Questions', desc: 'Approve or reject AI-generated questions', color: '#6366f1' },
          { href: '/schedule',     icon: Calendar,    label: 'Quiz Calendar',    desc: 'Publish quizzes and manage schedule',       color: '#10b981' },
          { href: '/leaderboard',  icon: Trophy,      label: 'Leaderboard',      desc: "View today's scores and rankings",          color: '#f59e0b' },
          { href: '/participants', icon: Users,       label: 'Participants',     desc: 'Manage WhatsApp quiz users',                 color: '#8b5cf6' },
          { href: '/groups',       icon: Layers,      label: 'Custom Groups',    desc: `Organize users & send files (${stats?.groupsCount ?? 0} groups)`, color: '#06b6d4' },
        ].map(({ href, icon: Icon, label, desc, color }) => (
          <Link key={href} href={href} className="glass-card fade-up"
            style={{ padding: 20, textDecoration: 'none', display: 'block', cursor: 'pointer' }}>
            <div style={{
              width: 38, height: 38, borderRadius: 10,
              background: `${color}18`, border: `1px solid ${color}28`,
              display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 12,
            }}>
              <Icon size={18} style={{ color }} />
            </div>
            <div style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--text)', marginBottom: 4 }}>{label}</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{desc}</div>
          </Link>
        ))}
      </div>

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
