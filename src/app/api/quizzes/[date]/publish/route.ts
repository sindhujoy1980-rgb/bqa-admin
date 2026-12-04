import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { getSessionAdmin } from '@/lib/auth';
import { getQuizDeliverySummary, recordQuizDeliveries } from '@/lib/sendGuard';
import { getTodayIST } from '@/lib/date';
import { cleanupExpiredQuestions } from '@/lib/cleanup';

export async function POST(req: NextRequest, { params }: { params: Promise<{ date: string }> }) {
  const admin = await getSessionAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { date } = await params;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json({ error: 'Invalid date format (expected YYYY-MM-DD).' }, { status: 400 });
  }

  const today = getTodayIST();
  await cleanupExpiredQuestions(today);

  if (date < today) {
    return NextResponse.json({
      error: `Cannot publish or send quiz for a past date (${date}).`,
    }, { status: 400 });
  }

  const body = await req.json().catch(() => ({}));
  const targetType = typeof body?.targetType === 'string' ? body.targetType : 'unsent';
  const groupId    = typeof body?.groupId === 'string' ? body.groupId : '';
  const userIds    = Array.isArray(body?.userIds) ? body.userIds.map(String) : [];

  const { data: questions, error: qErr } = await supabaseAdmin
    .from('questions')
    .select('id, status, slot')
    .eq('quiz_date', date);

  if (qErr) {
    return NextResponse.json({ error: qErr.message }, { status: 500 });
  }

  const approvedQuestions = (questions || []).filter(q => q.status === 'approved');
  const pendingQuestions  = (questions || []).filter(q => q.status === 'pending');

  if (approvedQuestions.length < 1) {
    return NextResponse.json({
      error: `No approved questions found for ${date}. Please approve questions in Question Review before publishing/sending.`,
    }, { status: 400 });
  }

  if (pendingQuestions.length > 0) {
    return NextResponse.json({
      error: `${pendingQuestions.length} question(s) for ${date} are still pending review. Approve or reject all pending questions before publishing/sending.`,
    }, { status: 400 });
  }

  // Future date: mark ready in DB only (automatic WhatsApp sending is disabled)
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
      message: `Quiz approved and marked ready for ${date}. Automatic sending is disabled — click Send manually on that day.`,
    };

    await supabaseAdmin.from('audit_logs').insert({
      admin_id: admin.id,
      action: 'QUIZ_PUBLISHED',
      entity: 'quiz',
      meta: { quiz_date: date, broadcast: broadcastResult },
    });

    return NextResponse.json({ data, broadcast: broadcastResult });
  }

  // Today: check per-user delivery status — allow sending to unsent/new users!
  const delivery = await getQuizDeliverySummary(today);
  if (targetType === 'unsent' && delivery.unsentCount === 0 && delivery.sentCount > 0) {
    return NextResponse.json({
      error: `All ${delivery.totalActiveUsers} active user(s) have already received today's quiz (${today}).`,
      alreadySent: true,
    }, { status: 409 });
  }

  const backendUrl = process.env.NEXT_PUBLIC_API_URL || 'https://biblequiz-five.vercel.app';
  let broadcastResult: {
    sent?: number;
    failed?: number;
    error?: string;
    alreadySent?: boolean;
    message?: string;
    sentUsers?: Array<{ id: string; phone: string; name: string }>;
  } = {};

  if (backendUrl && process.env.CRON_SECRET) {
    try {
      const res = await fetch(`${backendUrl}/api/cron/send-quiz`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-cron-secret': process.env.CRON_SECRET,
          'x-manual-send': 'true',
        },
        body: JSON.stringify({
          manual: true,
          approvedOnly: true,
          triggeredBy: admin.email || admin.id,
          targetType,
          groupId: groupId || undefined,
          userIds: userIds.length ? userIds : undefined,
        }),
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

  if (Array.isArray(broadcastResult.sentUsers) && broadcastResult.sentUsers.length > 0) {
    await recordQuizDeliveries(today, broadcastResult.sentUsers);
  }

  await supabaseAdmin.from('audit_logs').insert({
    admin_id: admin.id,
    action: 'QUIZ_PUBLISHED',
    entity: 'quiz',
    meta: { quiz_date: date, targetType, broadcast: broadcastResult },
  });

  return NextResponse.json({ data, broadcast: broadcastResult });
}
