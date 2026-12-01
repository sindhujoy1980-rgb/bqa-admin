import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { getSessionAdmin } from '@/lib/auth';
import { hasQuizBeenSentForDate, markQuizSentForDate } from '@/lib/sendGuard';

export async function POST(_: NextRequest, { params }: { params: Promise<{ date: string }> }) {
  const admin = await getSessionAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { date } = await params;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json({ error: 'Invalid date format (expected YYYY-MM-DD).' }, { status: 400 });
  }

  const today = new Date().toISOString().split('T')[0];

  if (date < today) {
    return NextResponse.json({
      error: `Cannot publish or send quiz for a past date (${date}).`,
    }, { status: 400 });
  }

  const { data: questions } = await supabaseAdmin
    .from('questions')
    .select('id, status, slot')
    .eq('quiz_date', date)
    .not('status', 'eq', 'rejected');

  if (!questions || questions.length < 1) {
    return NextResponse.json({
      error: `No questions found for ${date}. Please generate questions first (current count: ${questions?.length ?? 0}).`,
    }, { status: 400 });
  }

  // Future date: schedule (mark published in DB only, do not broadcast yet)
  if (date > today) {
    const { data, error } = await supabaseAdmin
      .from('quizzes')
      .upsert({
        quiz_date: date,
        published: true,
        published_at: new Date().toISOString(),
        published_by: admin.id,
      }, { onConflict: 'quiz_date' })
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const broadcastResult = {
      skipped: true,
      scheduled: true,
      message: `Quiz scheduled for ${date}. Messages will be sent on that day.`,
    };

    await supabaseAdmin.from('audit_logs').insert({
      admin_id: admin.id,
      action: 'QUIZ_PUBLISHED',
      entity: 'quiz',
      meta: { quiz_date: date, broadcast: broadcastResult },
    });

    return NextResponse.json({ data, broadcast: broadcastResult });
  }

  // Today: check duplicate broadcast before sending or marking published_at today
  const alreadySentToday = await hasQuizBeenSentForDate(today);
  if (alreadySentToday) {
    return NextResponse.json({
      error: `Quiz already sent today (${today}). Cannot send again for the same day.`,
      alreadySent: true,
    }, { status: 409 });
  }

  const backendUrl = process.env.NEXT_PUBLIC_API_URL || 'https://biblequiz-five.vercel.app';
  let broadcastResult: { sent?: number; failed?: number; error?: string; alreadySent?: boolean; message?: string } = {};

  if (backendUrl && process.env.CRON_SECRET) {
    try {
      const res = await fetch(`${backendUrl}/api/cron/send-quiz`, {
        method: 'POST',
        headers: { 'x-cron-secret': process.env.CRON_SECRET },
      });
      const raw = await res.text();
      try {
        broadcastResult = JSON.parse(raw) as typeof broadcastResult;
      } catch {
        broadcastResult = { error: `Backend returned unexpected response (${res.status}): ${raw.slice(0, 100)}` };
      }
      if (!res.ok) {
        return NextResponse.json({
          error: broadcastResult.error || `Broadcast failed (${res.status})`,
          alreadySent: Boolean(broadcastResult.alreadySent),
        }, { status: res.status || 500 });
      }
    } catch (err) {
      console.error('[Publish] Could not reach backend:', err);
      return NextResponse.json({ error: 'Backend unreachable — quiz not sent.' }, { status: 502 });
    }
  } else {
    return NextResponse.json({ error: 'NEXT_PUBLIC_API_URL or CRON_SECRET not set — messages not sent.' }, { status: 500 });
  }

  const nowIso = new Date().toISOString();
  const { data, error } = await supabaseAdmin
    .from('quizzes')
    .upsert({
      quiz_date: date,
      published: true,
      published_at: nowIso,
      published_by: admin.id,
    }, { onConflict: 'quiz_date' })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  if ((broadcastResult.sent ?? 0) > 0) {
    await markQuizSentForDate(today);
  }

  await supabaseAdmin.from('audit_logs').insert({
    admin_id: admin.id,
    action: 'QUIZ_PUBLISHED',
    entity: 'quiz',
    meta: { quiz_date: date, broadcast: broadcastResult },
  });

  return NextResponse.json({ data, broadcast: broadcastResult });
}
