'use client';

import { useEffect, useState, useCallback } from 'react';
import { Trophy, Loader2, RefreshCw, Medal, AlertCircle } from 'lucide-react';
import { format } from 'date-fns';
import toast from 'react-hot-toast';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  Cell,
} from 'recharts';
import WeeklySummaryPanel from '@/components/WeeklySummaryPanel';
import { getTodayIST } from '@/lib/date';

type ScoreRow = {
  id: string;
  rank: number | null;
  score: number;
  percentage: number;
  submitted_time: string;
  total_time_sec: number | null;
  users: { name: string; phone: string; church: string | null; city: string | null } | null;
};

const RANK_COLORS: Record<number, string> = { 1: '#f59e0b', 2: '#94a3b8', 3: '#b45309' };
const SCORE_COLORS = ['#ef4444', '#f59e0b', '#6366f1', '#10b981'];

export default function LeaderboardPage() {
  const [date, setDate]       = useState(() => getTodayIST());
  const [tab, setTab]         = useState<'daily' | 'weekly'>('daily');
  const [scores, setScores]   = useState<ScoreRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState<string | null>(null);

  const fetchScores = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res  = await fetch(`/api/scores?date=${date}`);
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || 'Failed to load scores';
        setError(msg);
        setScores([]);
        toast.error(msg);
      } else {
        setScores(data.data || []);
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Network error';
      setError(msg);
      setScores([]);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    const timer = setTimeout(() => { void fetchScores(); }, 0);
    return () => clearTimeout(timer);
  }, [fetchScores]);

  const total    = scores.length;
  const maxDayQ  = scores.reduce((m, s) => Math.max(m, Number(s.score) > 1 ? 3 : 1), 1);
  const avgScore = total ? (scores.reduce((s, r) => s + Number(r.score), 0) / total).toFixed(2) : '0';
  const perfect  = scores.filter(s => Number(s.percentage) >= 100 || Number(s.score) >= maxDayQ).length;

  const distData = Array.from({ length: maxDayQ + 1 }, (_, s) => ({
    name: `${s}/${maxDayQ}`,
    count: scores.filter(r => Number(r.score) === s).length,
  }));

  const maskPhone = (phone: string) =>
    phone.length >= 6 ? phone.slice(0, 4) + '****' + phone.slice(-2) : phone;

  return (
    <div className="page-pad" style={{ maxWidth: 1280, margin: '0 auto' }}>
      <div className="page-header" style={{ marginBottom: 18 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: 'var(--text)', marginBottom: 4 }}>Leaderboard</h1>
          <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>Daily rankings, weekly winners (6–7/7), and 1-week statistics</p>
        </div>
        {tab === 'daily' && (
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <input type="date" value={date} onChange={e => setDate(e.target.value)}
              className="glass-input" style={{ padding: '8px 12px', fontSize: 13 }} />
            <button onClick={fetchScores} disabled={loading} className="btn-ghost" style={{ fontSize: 13 }}>
              <RefreshCw size={13} style={{ animation: loading ? 'spin 1s linear infinite' : 'none' }} />
            </button>
          </div>
        )}
      </div>

      {/* View Switcher */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 22, flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => setTab('daily')}
          className={tab === 'daily' ? 'btn-primary' : 'btn-ghost'}
          style={{ fontSize: 13, padding: '8px 16px' }}
        >
          📅 Daily Leaderboard
        </button>
        <button
          type="button"
          onClick={() => setTab('weekly')}
          className={tab === 'weekly' ? 'btn-primary' : 'btn-ghost'}
          style={{ fontSize: 13, padding: '8px 16px' }}
        >
          🏆 Weekly Winners (6–7/7) &amp; Stats
        </button>
      </div>

      {tab === 'weekly' ? (
        <WeeklySummaryPanel />
      ) : (
        <>

      {error && (
        <div className="glass-card" style={{ padding: '14px 18px', marginBottom: 20, borderColor: 'rgba(239,68,68,0.35)', color: '#ef4444', display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* Summary stats */}
      <div className="stagger grid-kpi-5" style={{ marginBottom: 24 }}>
        {[
          { label: 'Participants', value: total,                         color: '#6366f1', icon: '👥' },
          { label: 'Avg Score',    value: `${avgScore}/${maxDayQ}`,      color: '#10b981', icon: '📊' },
          { label: `Perfect ${maxDayQ}/${maxDayQ}`, value: perfect,      color: '#f59e0b', icon: '⭐' },
        ].map(({ label, value, color, icon }) => (
          <div key={label} className="stat-card fade-up" style={{ padding: 20 }}>
            <div style={{ fontSize: 24, marginBottom: 8 }}>{icon}</div>
            <div style={{ fontSize: 26, fontWeight: 800, color }}>{value}</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600, marginTop: 4 }}>{label}</div>
          </div>
        ))}
      </div>

      {/* Score distribution — full width, no Top Churches */}
      <div className="glass-card" style={{ marginBottom: 24 }}>
        <div className="card-header">
          <span style={{ fontWeight: 700, fontSize: 14 }}>Score Distribution</span>
        </div>
        <div style={{ padding: '20px 20px 12px' }}>
          {scores.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)', fontSize: 13 }}>
              No data for this date
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={180}>
              <BarChart data={distData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="name" tick={{ fill: '#8892b0', fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#8892b0', fontSize: 12 }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip
                  contentStyle={{ background: 'rgba(15,20,40,0.95)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10 }}
                  labelStyle={{ color: '#eef2ff', fontWeight: 700 }}
                  itemStyle={{ color: '#8892b0' }}
                />
                <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                  {distData.map((_, i) => <Cell key={i} fill={SCORE_COLORS[i]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Leaderboard table */}
      <div className="glass-card">
        <div className="card-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Trophy size={16} style={{ color: '#f59e0b' }} />
            <span style={{ fontWeight: 700, fontSize: 14 }}>
              {format(new Date(date + 'T00:00:00'), 'MMM d, yyyy')} Rankings
            </span>
          </div>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{total} participants</span>
        </div>
        {loading ? (
          <div style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>
            <Loader2 size={24} style={{ animation: 'spin 1s linear infinite' }} />
          </div>
        ) : scores.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>
            <Trophy size={40} style={{ marginBottom: 12, opacity: 0.3 }} />
            <p>No scores yet for this date.</p>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Name</th>
                  <th>Phone</th>
                  <th>Score</th>
                  <th>%</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {scores.map((s, idx) => {
                  const rank = s.rank ?? (idx + 1);
                  const scoreVal = Number(s.score);
                  return (
                    <tr key={s.id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          {rank <= 3 ? <Medal size={14} style={{ color: RANK_COLORS[rank] }} /> : null}
                          <span style={{ fontWeight: rank <= 3 ? 700 : 400, color: RANK_COLORS[rank] || 'var(--text)' }}>
                            #{rank}
                          </span>
                        </div>
                      </td>
                      <td style={{ fontWeight: 600 }}>{s.users?.name ?? '—'}</td>
                      <td style={{ color: 'var(--text-muted)', fontSize: 12.5 }}>
                        {s.users?.phone ? maskPhone(s.users.phone) : '—'}
                      </td>
                      <td>
                        <span style={{
                          fontWeight: 800, fontSize: 14,
                          color: scoreVal >= maxDayQ || Number(s.percentage) >= 100
                            ? '#10b981'
                            : scoreVal >= 1
                              ? '#6366f1'
                              : '#ef4444',
                        }}>
                          {scoreVal}/{maxDayQ}
                        </span>
                      </td>
                      <td style={{ color: 'var(--text-sub)' }}>{Math.round(Number(s.percentage))}%</td>
                      <td style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                        {s.total_time_sec != null
                          ? `${s.total_time_sec}s`
                          : s.submitted_time
                            ? format(new Date(s.submitted_time), 'hh:mm a')
                            : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
        </>
      )}
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
