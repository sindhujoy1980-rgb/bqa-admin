import { NextRequest, NextResponse } from 'next/server';
import { getSessionAdmin } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase';
import { hasQuizBeenSentForDate, markQuizSentForDate } from '@/lib/sendGuard';
import { getTodayIST } from '@/lib/date';
import { cleanupExpiredQuestions } from '@/lib/cleanup';

// POST /api/send-quiz
// Proxies to the biblequiz backend /api/cron/send-quiz with manual-send authorization.
// Only allows sending today's quiz AFTER questions are approved, and blocks duplicate sends.
export async function POST(req: NextRequest) {
  const admin = await getSessionAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const apiUrl     = process.env.NEXT_PUBLIC_API_URL || 'https://biblequiz-five.vercel.app';
  const cronSecret = process.env.CRON_SECRET;

  if (!cronSecret) {
    return NextResponse.json({ error: 'CRON_SECRET not configured' }, { status: 500 });
  }

  const today = getTodayIST();
  await cleanupExpiredQuestions(today);

  const body = await req.json().catch(() => ({}));
  const requestedDate = typeof body?.date === 'string' ? body.date : undefined;

  if (requestedDate && requestedDate !== today) {
    return NextResponse.json({
      error: requestedDate < today
        ? `Cannot send quiz for a past date (${requestedDate}).`
        : `Cannot manually send quiz for a future date (${requestedDate}).`,
    }, { status: 400 });
  }

  const { data: dayQuestions, error: qErr } = await supabaseAdmin
    .from('questions')
    .select('id, status')
    .eq('quiz_date', today);

  if (qErr) {
    return NextResponse.json({ error: qErr.message }, { status: 500 });
  }

  const approvedQuestions = (dayQuestions || []).filter(q => q.status === 'approved');
  const pendingQuestions  = (dayQuestions || []).filter(q => q.status === 'pending');

  if (approvedQuestions.length < 1) {
    return NextResponse.json({
      error: `No approved questions found for ${today}. Approve questions in Question Review before sending.`,
    }, { status: 400 });
  }

  if (pendingQuestions.length > 0) {
    return NextResponse.json({
      error: `${pendingQuestions.length} question(s) for ${today} are still pending review. Approve or reject all pending questions before sending.`,
    }, { status: 400 });
  }

  if (await hasQuizBeenSentForDate(today)) {
    return NextResponse.json({
      error: `Quiz already sent today (${today}). Cannot send again for the same day.`,
      alreadySent: true,
    }, { status: 409 });
  }

  try {
    const res = await fetch(`${apiUrl}/api/cron/send-quiz`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-cron-secret': cronSecret,
        'x-manual-send': 'true',
      },
      body: JSON.stringify({
        manual: true,
        approvedOnly: true,
        triggeredBy: admin.email || admin.id,
      }),
    });

    const rawText = await res.text();
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      return NextResponse.json({
        error: `Backend returned unexpected response (${res.status} ${res.statusText}): ${rawText.slice(0, 150)}`
      }, { status: res.status || 500 });
    }

    if (res.ok && Number(data?.sent ?? 0) > 0) {
      await markQuizSentForDate(today);
    }

    return NextResponse.json(data, { status: res.status });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to connect to backend';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
