'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from 'recharts';
import {
  Award, Calendar, Check, ChevronLeft, ChevronRight, Copy,
  ExternalLink, Loader2, RefreshCw, Send, Share2, Trophy, Users,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { addDaysToDateStr } from '@/lib/date';
import type { WeeklyDailyRow, WeeklyParticipantStat } from '@/app/api/weekly-stats/route';

type WeeklyStatsPayload = {
  weekStart: string;
  weekEnd: string;
  weekRangeLabel: string;
  today: string;
  summary: {
    totalParticipants: number;
    totalSubmissions: number;
    activeQuizDays: number;
    overallAccuracyPct: number;
    winnersCount: number;
    someCorrectCount: number;
    zeroCorrectCount: number;
  };
  winners: WeeklyParticipantStat[];
  someCorrect: WeeklyParticipantStat[];
  allParticipants: WeeklyParticipantStat[];
  dailyBreakdown: WeeklyDailyRow[];
  formattedWhatsAppMessage: string;
};

type CustomGroupSummary = {
  id: string;
  name: string;
  activeCount: number;
};

type Props = {
  compact?: boolean;
};

export default function WeeklySummaryPanel({ compact = false }: Props) {
  const [data, setData] = useState<WeeklyStatsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [weekStartParam, setWeekStartParam] = useState<string>('');
  const [mode, setMode] = useState<'calendar' | 'rolling7'>('calendar');

  const [messageText, setMessageText] = useState('');
  const [messageEdited, setMessageEdited] = useState(false);
  const [copied, setCopied] = useState(false);

  const [groups, setGroups] = useState<CustomGroupSummary[]>([]);
  const [hasBridge, setHasBridge] = useState(false);
  const [sendTarget, setSendTarget] = useState<'all_active' | 'group' | 'group_bridge'>('all_active');
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [sending, setSending] = useState(false);

  const fetchWeekly = useCallback(async (ws = weekStartParam, m = mode) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (ws) qs.set('weekStart', ws);
      else qs.set('mode', m);

      const [wRes, gRes, sRes] = await Promise.all([
        fetch(`/api/weekly-stats?${qs.toString()}`),
        fetch('/api/groups').catch(() => null),
        fetch('/api/settings').catch(() => null),
      ]);
      const wJson = await wRes.json();
      if (wRes.ok) {
        setData(wJson);
        if (!messageEdited) setMessageText(wJson.formattedWhatsAppMessage || '');
      } else {
        toast.error(wJson.error || 'Failed to load weekly stats');
      }

      if (gRes && gRes.ok) {
        const gJson = await gRes.json();
        const loaded: CustomGroupSummary[] = gJson.data || [];
        setGroups(loaded);
        if (!selectedGroupId && loaded[0]?.id) setSelectedGroupId(loaded[0].id);
      }

      if (sRes && sRes.ok) {
        const sJson = await sRes.json();
        const b = sJson?.whatsapp_group_bridge;
        setHasBridge(Boolean(b?.enabled && b?.webhookUrl));
      }
    } catch {
      toast.error('Failed to load weekly statistics');
    }
    setLoading(false);
  }, [weekStartParam, mode, messageEdited, selectedGroupId]);

  useEffect(() => {
    const t = setTimeout(() => { void fetchWeekly(); }, 0);
    return () => clearTimeout(t);
  }, [fetchWeekly]);

  const shiftWeek = (deltaDays: number) => {
    if (!data?.weekStart) return;
    setMessageEdited(false);
    setWeekStartParam(addDaysToDateStr(data.weekStart, deltaDays));
  };

  const resetToThisWeek = (newMode: 'calendar' | 'rolling7') => {
    setMessageEdited(false);
    setMode(newMode);
    setWeekStartParam('');
  };

  const handleCopy = async () => {
    const txt = messageText.trim() || data?.formattedWhatsAppMessage || '';
    if (!txt) return;
    try {
      await navigator.clipboard.writeText(txt);
      setCopied(true);
      toast.success('Copied Weekly Summary for WhatsApp Group');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error('Clipboard copy blocked — please copy manually from the box below.');
    }
  };

  const handleBroadcast = async (overrideTarget?: 'all_active' | 'group' | 'group_bridge') => {
    const chosenTarget = overrideTarget || sendTarget;
    if (chosenTarget === 'group' && !selectedGroupId) {
      toast.error('Please select a custom group first.');
      return;
    }
    const label =
      chosenTarget === 'group_bridge'
        ? 'Common WhatsApp Group (via Webhook Bridge)'
        : chosenTarget === 'group'
          ? `group "${groups.find(g => g.id === selectedGroupId)?.name || 'Selected Group'}"`
          : 'ALL active participants';
    if (!confirm(`Send Weekly Winners & Statistics to ${label} via WhatsApp?`)) return;

    setSending(true);
    const t = toast.loading('Publishing Weekly Summary to WhatsApp...');
    try {
      const res = await fetch('/api/weekly-stats', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetType: chosenTarget,
          groupId: chosenTarget === 'group' ? selectedGroupId : undefined,
          text: messageText.trim() || data?.formattedWhatsAppMessage || '',
          weekStart: data?.weekStart,
          weekEnd: data?.weekEnd,
        }),
      });
      const json = await res.json();
      if (res.ok && (json.sent ?? 0) > 0) {
        toast.success(`Weekly Summary sent to ${json.sent} recipient(s)`, { id: t, duration: 5000 });
      } else {
        toast.error(json.error || 'Could not deliver message', { id: t, duration: 5000 });
      }
    } catch {
      toast.error('Network error while sending', { id: t });
    }
    setSending(false);
  };

  const waShareHref = `https://wa.me/?text=${encodeURIComponent(messageText.trim() || data?.formattedWhatsAppMessage || '')}`;

  const renderParticipantList = (
    title: string,
    subtitle: string,
    items: WeeklyParticipantStat[],
    accentColor: string,
    emptyText: string,
    isWinner: boolean,
  ) => (
    <div className="glass-card" style={{ padding: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 12 }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: 15, display: 'flex', alignItems: 'center', gap: 8 }}>
            {isWinner ? <Trophy size={16} style={{ color: accentColor }} /> : <Award size={16} style={{ color: accentColor }} />}
            <span>{title}</span>
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>{subtitle}</div>
        </div>
        <span style={{
          fontSize: 12,
          fontWeight: 700,
          padding: '4px 10px',
          borderRadius: 99,
          background: `${accentColor}1a`,
          color: accentColor,
          border: `1px solid ${accentColor}44`,
          whiteSpace: 'nowrap',
        }}>
          {items.length} {items.length === 1 ? 'person' : 'people'}
        </span>
      </div>

      {items.length === 0 ? (
        <div style={{
          padding: '24px 14px',
          textAlign: 'center',
          fontSize: 13,
          color: 'var(--text-muted)',
          background: 'rgba(255,255,255,0.02)',
          borderRadius: 10,
          border: '1px dashed var(--border)',
        }}>
          {emptyText}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 340, overflowY: 'auto' }}>
          {items.map((p, idx) => (
            <div
              key={p.userId}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                padding: '10px 12px',
                borderRadius: 10,
                background: isWinner && idx < 3 ? 'rgba(16,185,129,0.07)' : 'rgba(255,255,255,0.025)',
                border: `1px solid ${isWinner && idx === 0 ? 'rgba(16,185,129,0.35)' : 'var(--border)'}`,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                <div style={{
                  width: 26,
                  height: 26,
                  borderRadius: 8,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 12,
                  fontWeight: 800,
                  background: `${accentColor}22`,
                  color: accentColor,
                  flexShrink: 0,
                }}>
                  {isWinner && idx === 0 ? '🥇' : isWinner && idx === 1 ? '🥈' : isWinner && idx === 2 ? '🥉' : idx + 1}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 13.5, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {p.name}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {p.church || p.phone} • {p.daysPlayed} day{p.daysPlayed === 1 ? '' : 's'} played
                    {p.rawTotal > p.daysPlayed ? ` (${p.rawCorrect}/${p.rawTotal} Qs)` : ''}
                  </div>
                </div>
              </div>
              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                <div style={{ fontWeight: 800, fontSize: 14, color: accentColor }}>
                  {p.correctDays}/7
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  {p.accuracyPct}% acc
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Week Controls */}
      <div className="glass-card" style={{ padding: '14px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <Calendar size={16} style={{ color: 'var(--indigo)' }} />
          <div>
            <div style={{ fontWeight: 700, fontSize: 14.5 }}>
              1-Week Quiz Statistics &amp; Winners ({data?.weekRangeLabel || 'This Week'})
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Winners = 6–7/7 correct answers • Some Correct = 1–5 correct answers
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={mode === 'calendar' && !weekStartParam ? 'btn-primary' : 'btn-ghost'}
            style={{ fontSize: 12, padding: '6px 10px' }}
            onClick={() => resetToThisWeek('calendar')}
          >
            This Week (Mon–Sun)
          </button>
          <button
            type="button"
            className={mode === 'rolling7' && !weekStartParam ? 'btn-primary' : 'btn-ghost'}
            style={{ fontSize: 12, padding: '6px 10px' }}
            onClick={() => resetToThisWeek('rolling7')}
          >
            Last 7 Days
          </button>
          <button type="button" className="btn-ghost" style={{ padding: '6px 9px' }} onClick={() => shiftWeek(-7)} title="Previous Week">
            <ChevronLeft size={14} />
          </button>
          <button type="button" className="btn-ghost" style={{ padding: '6px 9px' }} onClick={() => shiftWeek(7)} title="Next Week">
            <ChevronRight size={14} />
          </button>
          <button type="button" className="btn-ghost" style={{ padding: '6px 9px' }} onClick={() => { setMessageEdited(false); void fetchWeekly(); }} title="Refresh">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid-kpi-5">
        <div className="glass-card" style={{ padding: 16 }}>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 4 }}>Weekly Participants</div>
          <div style={{ fontSize: 26, fontWeight: 800 }}>{loading ? '—' : (data?.summary.totalParticipants ?? 0)}</div>
          <div style={{ fontSize: 11, color: 'var(--indigo)', marginTop: 2 }}>{data?.summary.totalSubmissions ?? 0} quiz entries</div>
        </div>
        <div className="glass-card" style={{ padding: 16 }}>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 4 }}>Winners (6–7/7)</div>
          <div style={{ fontSize: 26, fontWeight: 800, color: '#10b981' }}>{loading ? '—' : (data?.summary.winnersCount ?? 0)}</div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>Top scorers this week</div>
        </div>
        <div className="glass-card" style={{ padding: 16 }}>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 4 }}>Some Correct (1–5)</div>
          <div style={{ fontSize: 26, fontWeight: 800, color: '#6366f1' }}>{loading ? '—' : (data?.summary.someCorrectCount ?? 0)}</div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>1 to 5 correct days</div>
        </div>
        <div className="glass-card" style={{ padding: 16 }}>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 4 }}>Overall Accuracy</div>
          <div style={{ fontSize: 26, fontWeight: 800, color: '#f59e0b' }}>{loading ? '—' : `${data?.summary.overallAccuracyPct ?? 0}%`}</div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{data?.summary.activeQuizDays ?? 0}/7 active days</div>
        </div>
      </div>

      {/* Winners & Some Correct Lists */}
      <div className="grid-2-equal">
        {renderParticipantList(
          'Winners List (6–7 / 7 Correct)',
          'Participants who answered 6 or 7 Gospel quizzes correctly this week',
          data?.winners || [],
          '#10b981',
          'No participants have reached 6/7 or 7/7 correct answers yet in this week.',
          true,
        )}
        {renderParticipantList(
          'Who Had Some Correct Answers (1–5)',
          'Participants who got between 1 and 5 correct answers this week',
          data?.someCorrect || [],
          '#6366f1',
          'No participants in the 1–5 correct answers range yet in this week.',
          false,
        )}
      </div>

      {/* 7-Day Daily Breakdown Chart */}
      {!compact && (
        <div className="glass-card" style={{ padding: 20 }}>
          <div style={{ fontWeight: 700, fontSize: 14.5, marginBottom: 14 }}>
            📅 7-Day Participation &amp; Correct Answers ({data?.weekRangeLabel || ''})
          </div>
          {loading ? (
            <div style={{ padding: 36, textAlign: 'center', color: 'var(--text-muted)' }}>Loading weekly chart…</div>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={data?.dailyBreakdown || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="label" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, fontSize: 12 }}
                />
                <Bar dataKey="participants" name="Participants" fill="#6366f1" radius={[5, 5, 0, 0]} />
                <Bar dataKey="correctUsers" name="Correct" fill="#10b981" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      )}

      {/* Share / Publish to Common WhatsApp Group */}
      <div className="glass-card" style={{ padding: 20, border: '1px solid rgba(16,185,129,0.28)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Share2 size={16} style={{ color: '#10b981' }} />
              Publish Winners, &ldquo;Some Correct&rdquo; &amp; Weekly Stats to WhatsApp Group
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>
              Review or customize the weekly announcement below, then share directly to your common participants WhatsApp group or broadcast to participants.
            </div>
          </div>
        </div>

        <textarea
          value={messageText}
          onChange={e => { setMessageText(e.target.value); setMessageEdited(true); }}
          rows={compact ? 8 : 11}
          className="glass-input"
          style={{ width: '100%', padding: '10px 12px', fontSize: 12.5, lineHeight: 1.55, marginBottom: 12, fontFamily: 'inherit' }}
        />

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginBottom: 12 }}>
          <a
            href={waShareHref}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-primary"
            style={{ background: '#10b981', textDecoration: 'none' }}
          >
            <ExternalLink size={14} /> Share to Common WhatsApp Group
          </a>

          <button type="button" onClick={handleCopy} className="btn-ghost">
            {copied ? <Check size={14} style={{ color: '#10b981' }} /> : <Copy size={14} />}
            {copied ? 'Copied!' : 'Copy for WhatsApp Group'}
          </button>

          {hasBridge && (
            <button
              type="button"
              onClick={() => handleBroadcast('group_bridge')}
              disabled={sending}
              className="btn-ghost"
              style={{ borderColor: 'rgba(16,185,129,0.4)', color: '#10b981' }}
            >
              {sending ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> : <Send size={14} />}
              Auto-Post via Group Bridge
            </button>
          )}
        </div>

        {/* Cloud API Individual / Custom Group Broadcast */}
        <div style={{
          padding: '12px 14px',
          borderRadius: 10,
          background: 'rgba(255,255,255,0.025)',
          border: '1px solid var(--border)',
          display: 'flex',
          flexWrap: 'wrap',
          gap: 10,
          alignItems: 'center',
          justifyContent: 'space-between',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', flex: 1 }}>
            <Users size={14} style={{ color: 'var(--indigo)' }} />
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>Cloud API Broadcast:</span>
            <select
              value={sendTarget}
              onChange={e => setSendTarget(e.target.value as 'all_active' | 'group' | 'group_bridge')}
              className="glass-input"
              style={{ padding: '5px 10px', fontSize: 12.5 }}
            >
              <option value="all_active">All Active Participants</option>
              {groups.length > 0 && <option value="group">Custom Group</option>}
              {hasBridge && <option value="group_bridge">Common Group Bridge Webhook</option>}
            </select>
            {sendTarget === 'group' && groups.length > 0 && (
              <select
                value={selectedGroupId}
                onChange={e => setSelectedGroupId(e.target.value)}
                className="glass-input"
                style={{ padding: '5px 10px', fontSize: 12.5 }}
              >
                {groups.map(g => (
                  <option key={g.id} value={g.id}>{g.name} ({g.activeCount})</option>
                ))}
              </select>
            )}
          </div>
          <button
            type="button"
            onClick={() => handleBroadcast()}
            disabled={sending}
            className="btn-primary"
            style={{ fontSize: 12.5, padding: '7px 14px' }}
          >
            {sending ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> : <Send size={14} />}
            Send via Cloud API
          </button>
        </div>

        <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 10, lineHeight: 1.5 }}>
          Note: WhatsApp Cloud API natively restricts bots from posting directly into large existing WhatsApp groups unless your WABA has Meta Official Business Account (OBA) access or an external WhatsApp Group Bridge webhook (optional in Settings). <strong>&ldquo;Share to Common WhatsApp Group&rdquo;</strong> opens WhatsApp directly with this message pre-filled so you can tap your common group in 1 second!
        </div>
      </div>
    </div>
  );
}
