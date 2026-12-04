import { NextRequest, NextResponse } from 'next/server';
import { getSessionAdmin } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase';
import { addDaysToDateStr, getTodayIST } from '@/lib/date';

export const dynamic = 'force-dynamic';

export type WeeklyParticipantStat = {
  userId: string;
  name: string;
  phone: string;
  church: string;
  correctDays: number;
  daysPlayed: number;
  rawCorrect: number;
  rawTotal: number;
  accuracyPct: number;
  bucket: 'winner' | 'some_correct' | 'zero';
};

export type WeeklyDailyRow = {
  date: string;
  label: string;
  participants: number;
  correctUsers: number;
  accuracyPct: number;
  maxQuestions: number;
};

/** Returns Monday (YYYY-MM-DD) of the week containing `dateStr`. */
function getMondayOfWeek(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay(); // 0=Sun, 1=Mon, ...
  const diff = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + diff);
  return dt.toISOString().split('T')[0];
}

function formatShortDate(dateStr: string): string {
  const dt = new Date(`${dateStr}T12:00:00Z`);
  return dt.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

function formatDayShort(dateStr: string): string {
  const dt = new Date(`${dateStr}T12:00:00Z`);
  return dt.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export async function GET(req: NextRequest) {
  const admin = await getSessionAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const today = getTodayIST();
  const qStart = req.nextUrl.searchParams.get('weekStart');
  const qMode  = req.nextUrl.searchParams.get('mode'); // 'calendar' (Mon-Sun, default) | 'rolling7'

  let weekStart: string;
  let weekEnd: string;
  if (qStart && /^\d{4}-\d{2}-\d{2}$/.test(qStart)) {
    weekStart = qStart;
    weekEnd = addDaysToDateStr(qStart, 6);
  } else if (qMode === 'rolling7') {
    weekEnd = today;
    weekStart = addDaysToDateStr(today, -6);
  } else {
    weekStart = getMondayOfWeek(today);
    weekEnd = addDaysToDateStr(weekStart, 6);
  }

  const weekDates = Array.from({ length: 7 }, (_, i) => addDaysToDateStr(weekStart, i));

  const [
    { data: scoresRows, error: sErr },
    { data: qRows },
    { data: respRows },
  ] = await Promise.all([
    supabaseAdmin
      .from('scores')
      .select('user_id, quiz_date, score, percentage, total_time_sec, users(id, name, phone, church)')
      .gte('quiz_date', weekStart)
      .lte('quiz_date', weekEnd),
    supabaseAdmin
      .from('questions')
      .select('quiz_date, slot, status')
      .gte('quiz_date', weekStart)
      .lte('quiz_date', weekEnd)
      .neq('status', 'rejected'),
    supabaseAdmin
      .from('responses')
      .select('user_id, quiz_date, is_correct')
      .gte('quiz_date', weekStart)
      .lte('quiz_date', weekEnd),
  ]);

  if (sErr) {
    return NextResponse.json({ error: sErr.message }, { status: 500 });
  }

  // Determine how many questions existed on each date (default 1 in the new 1Q system)
  const qSlotsByDate = new Map<string, Set<number>>();
  for (const q of qRows || []) {
    if (!qSlotsByDate.has(q.quiz_date)) qSlotsByDate.set(q.quiz_date, new Set());
    qSlotsByDate.get(q.quiz_date)!.add(Number(q.slot || 1));
  }
  const respCountByUserDate = new Map<string, { total: number; correct: number }>();
  for (const r of respRows || []) {
    const key = `${r.user_id}|${r.quiz_date}`;
    const cur = respCountByUserDate.get(key) || { total: 0, correct: 0 };
    cur.total += 1;
    if (r.is_correct) cur.correct += 1;
    respCountByUserDate.set(key, cur);
  }

  const maxQForDate = (date: string): number => {
    const qSetSize = qSlotsByDate.get(date)?.size || 0;
    if (qSetSize > 0) return qSetSize;
    // Historical fallback: look at scores/responses for that date
    let maxSeen = 1;
    for (const r of scoresRows || []) {
      if (r.quiz_date === date && Number(r.score) > maxSeen) {
        maxSeen = Number(r.score) <= 3 ? 3 : Number(r.score);
      }
    }
    return maxSeen;
  };

  type UserAcc = {
    userId: string;
    name: string;
    phone: string;
    church: string;
    dateBest: Map<string, { passedDay: boolean; rawCorrect: number; rawTotal: number }>;
  };
  const userMap = new Map<string, UserAcc>();
  const dayStatsMap = new Map<string, { participants: Set<string>; correctUsers: Set<string>; rawCorrect: number; rawTotal: number }>();
  for (const d of weekDates) {
    dayStatsMap.set(d, { participants: new Set(), correctUsers: new Set(), rawCorrect: 0, rawTotal: 0 });
  }

  for (const row of scoresRows || []) {
    const uObj = (Array.isArray(row.users) ? row.users[0] : row.users) as
      | { id?: string; name?: string; phone?: string; church?: string }
      | null;
    const userId = String(row.user_id || uObj?.id || '');
    if (!userId) continue;

    const date = String(row.quiz_date);
    const maxQ = maxQForDate(date);
    const respInfo = respCountByUserDate.get(`${userId}|${date}`);
    const rawTotal = respInfo?.total || maxQ;
    const rawCorrect = respInfo ? respInfo.correct : Math.min(Number(row.score || 0), rawTotal);
    const pct = Number(row.percentage ?? (rawTotal > 0 ? Math.round((rawCorrect / rawTotal) * 100) : 0));

    // A day counts as a weekly point (max 1/day, so 7-day max = 7) if:
    // - 1Q day: answered correctly (rawCorrect >= 1 or pct >= 100)
    // - Legacy 3Q day: got majority right (pct >= 50 || rawCorrect >= 2)
    const passedDay = maxQ <= 1
      ? rawCorrect >= 1 || Number(row.score || 0) >= 1
      : pct >= 50 || rawCorrect >= Math.ceil(maxQ / 2);

    if (!userMap.has(userId)) {
      userMap.set(userId, {
        userId,
        name: uObj?.name || 'Participant',
        phone: uObj?.phone || '',
        church: uObj?.church || '',
        dateBest: new Map(),
      });
    }
    userMap.get(userId)!.dateBest.set(date, { passedDay, rawCorrect, rawTotal });

    const ds = dayStatsMap.get(date);
    if (ds) {
      ds.participants.add(userId);
      if (passedDay) ds.correctUsers.add(userId);
      ds.rawCorrect += rawCorrect;
      ds.rawTotal += rawTotal;
    }
  }

  const participants: WeeklyParticipantStat[] = Array.from(userMap.values())
    .map(u => {
      let correctDays = 0;
      let rawCorrect = 0;
      let rawTotal = 0;
      for (const d of u.dateBest.values()) {
        if (d.passedDay) correctDays += 1;
        rawCorrect += d.rawCorrect;
        rawTotal += d.rawTotal;
      }
      const daysPlayed = u.dateBest.size;
      const accuracyPct = rawTotal > 0 ? Math.round((rawCorrect / rawTotal) * 100) : 0;
      const bucket: WeeklyParticipantStat['bucket'] =
        correctDays >= 6 ? 'winner' : correctDays >= 1 ? 'some_correct' : 'zero';
      return {
        userId: u.userId,
        name: u.name,
        phone: u.phone,
        church: u.church,
        correctDays,
        daysPlayed,
        rawCorrect,
        rawTotal,
        accuracyPct,
        bucket,
      };
    })
    .sort((a, b) =>
      b.correctDays - a.correctDays ||
      b.accuracyPct - a.accuracyPct ||
      b.daysPlayed - a.daysPlayed ||
      a.name.localeCompare(b.name)
    );

  const winners = participants.filter(p => p.correctDays >= 6);
  const someCorrect = participants.filter(p => p.correctDays >= 1 && p.correctDays <= 5);
  const zeroCorrect = participants.filter(p => p.correctDays === 0);

  const dailyBreakdown: WeeklyDailyRow[] = weekDates.map(d => {
    const ds = dayStatsMap.get(d)!;
    const pCount = ds.participants.size;
    return {
      date: d,
      label: formatDayShort(d),
      participants: pCount,
      correctUsers: ds.correctUsers.size,
      accuracyPct: ds.rawTotal > 0 ? Math.round((ds.rawCorrect / ds.rawTotal) * 100) : 0,
      maxQuestions: maxQForDate(d),
    };
  });

  const totalSubmissions = dailyBreakdown.reduce((acc, d) => acc + d.participants, 0);
  const totalRawCorrect = Array.from(dayStatsMap.values()).reduce((acc, d) => acc + d.rawCorrect, 0);
  const totalRawAsked   = Array.from(dayStatsMap.values()).reduce((acc, d) => acc + d.rawTotal, 0);
  const overallAccuracyPct = totalRawAsked > 0 ? Math.round((totalRawCorrect / totalRawAsked) * 100) : 0;
  const activeQuizDays = dailyBreakdown.filter(d => d.participants > 0).length;

  const weekRangeLabel = `${formatShortDate(weekStart)} – ${formatShortDate(weekEnd)}`;

  const formatEntry = (p: WeeklyParticipantStat, idx: number) => {
    const churchPart = p.church ? ` (${p.church})` : '';
    const extraRaw = p.rawTotal > p.daysPlayed ? ` • ${p.rawCorrect}/${p.rawTotal} Qs` : '';
    return `${idx + 1}. *${p.name}*${churchPart} — *${p.correctDays}/7*${extraRaw}`;
  };

  const formattedWhatsAppMessage = [
    `📖 *Catholic Bible Quiz — Weekly Summary*`,
    `📅 *Week:* ${weekRangeLabel}`,
    '',
    `📊 *1-Week Statistics:*`,
    `• Total Participants: *${participants.length}*`,
    `• Quiz Submissions: *${totalSubmissions}* (${activeQuizDays} active day${activeQuizDays === 1 ? '' : 's'})`,
    `• Overall Accuracy: *${overallAccuracyPct}%*`,
    `• Winners (6–7/7): *${winners.length}*`,
    `• Some Correct Answers (1–5): *${someCorrect.length}*`,
    '',
    `🏆 *WINNERS (6–7/7 Correct Answers):*`,
    winners.length > 0
      ? winners.map((p, i) => formatEntry(p, i)).join('\n')
      : '_No 6/7 or 7/7 winners yet for this week._',
    '',
    `👏 *WHO HAD SOME CORRECT ANSWERS (1–5):*`,
    someCorrect.length > 0
      ? someCorrect.map((p, i) => formatEntry(p, i)).join('\n')
      : '_No entries in 1–5 range yet for this week._',
    '',
    `🙏 धन्यवाद! Keep reading today's Catholic Gospel daily!`,
  ].join('\n');

  return NextResponse.json({
    weekStart,
    weekEnd,
    weekRangeLabel,
    today,
    summary: {
      totalParticipants: participants.length,
      totalSubmissions,
      activeQuizDays,
      overallAccuracyPct,
      winnersCount: winners.length,
      someCorrectCount: someCorrect.length,
      zeroCorrectCount: zeroCorrect.length,
    },
    winners,
    someCorrect,
    allParticipants: participants,
    dailyBreakdown,
    formattedWhatsAppMessage,
  });
}

export async function POST(req: NextRequest) {
  const admin = await getSessionAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const apiUrl     = process.env.NEXT_PUBLIC_API_URL || 'https://biblequiz-five.vercel.app';
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json({ error: 'CRON_SECRET not configured' }, { status: 500 });
  }

  const body = await req.json().catch(() => ({}));
  const targetType = typeof body?.targetType === 'string' ? body.targetType : 'all_active';
  const groupId    = typeof body?.groupId === 'string' ? body.groupId : '';
  const text       = typeof body?.text === 'string' ? body.text.trim() : '';
  const weekStart  = typeof body?.weekStart === 'string' ? body.weekStart : '';
  const weekEnd    = typeof body?.weekEnd === 'string' ? body.weekEnd : '';

  if (!text) {
    return NextResponse.json({ error: 'Weekly message text cannot be empty.' }, { status: 400 });
  }

  try {
    const res = await fetch(`${apiUrl}/api/cron/send-group-content`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-cron-secret': cronSecret,
        'x-manual-send': 'true',
      },
      body: JSON.stringify({
        manual: true,
        triggeredBy: admin.email || admin.id,
        targetType,
        groupId: groupId || undefined,
        contentType: 'text',
        text,
      }),
      signal: AbortSignal.timeout(45000),
    });

    const rawText = await res.text();
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      return NextResponse.json({
        error: `Backend returned unexpected response (${res.status}): ${rawText.slice(0, 150)}`,
      }, { status: res.status || 500 });
    }

    await supabaseAdmin.from('audit_logs').insert({
      admin_id: admin.id,
      action: 'WEEKLY_SUMMARY_PUBLISHED',
      entity: 'quiz',
      meta: {
        weekStart,
        weekEnd,
        targetType,
        groupId: groupId || null,
        sent: data?.sent ?? 0,
        failed: data?.failed ?? 0,
      },
    });

    return NextResponse.json(data, { status: res.status });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to publish weekly summary';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
