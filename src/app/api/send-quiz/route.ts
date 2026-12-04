import { NextRequest, NextResponse } from 'next/server';
import { getSessionAdmin } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase';
import { getQuizDeliverySummary, recordQuizDeliveries } from '@/lib/sendGuard';
import { getGroups } from '@/lib/groups';
import { getTodayIST } from '@/lib/date';
import { cleanupExpiredQuestions } from '@/lib/cleanup';

// POST /api/send-quiz
// Sends today's approved quiz (Catholic Gospel reading + 1-question WhatsApp Flow) manually
// to newly added / unsent users, a custom group, or specific selected users,
// while strictly preventing duplicate delivery to users who already received today's quiz.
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
  const targetType    = typeof body?.targetType === 'string' ? body.targetType : 'unsent';
  const groupId       = typeof body?.groupId === 'string' ? body.groupId : '';
  const userIdsReq    = Array.isArray(body?.userIds) ? body.userIds.map(String) : [];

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

  const { data: activeUsers, error: uErr } = await supabaseAdmin
    .from('users')
    .select('id, phone, name, joined_date')
    .eq('status', 'active');

  if (uErr) {
    return NextResponse.json({ error: uErr.message }, { status: 500 });
  }

  const allActive = activeUsers || [];
  const summary = await getQuizDeliverySummary(today, allActive);
  const sentUserSet = new Set(summary.sentUserIds);

  let targetActiveUsers = allActive;
  if (targetType === 'group') {
    if (!groupId) {
      return NextResponse.json({ error: 'Please select a custom group.' }, { status: 400 });
    }
    const groups = await getGroups();
    const grp = groups.find(g => g.id === groupId);
    if (!grp) {
      return NextResponse.json({ error: 'Custom group not found.' }, { status: 404 });
    }
    const memberSet = new Set(grp.memberIds);
    targetActiveUsers = allActive.filter(u => memberSet.has(u.id));
  } else if (targetType === 'users') {
    if (userIdsReq.length === 0) {
      return NextResponse.json({ error: 'Select at least one user to send to.' }, { status: 400 });
    }
    const idSet = new Set(userIdsReq);
    targetActiveUsers = allActive.filter(u => idSet.has(u.id));
  }

  if (targetActiveUsers.length === 0) {
    return NextResponse.json({
      error: 'No active users found in the selected target.',
    }, { status: 400 });
  }

  const eligibleUsers = targetActiveUsers.filter(u => !sentUserSet.has(u.id));
  if (eligibleUsers.length === 0) {
    return NextResponse.json({
      error: `All ${targetActiveUsers.length} selected user(s) have already received today's quiz (${today}).`,
      alreadySent: true,
      sentCount: summary.sentCount,
      unsentCount: summary.unsentCount,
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
        targetType,
        groupId: groupId || undefined,
        userIds: userIdsReq.length ? userIdsReq : undefined,
      }),
    });

    const rawText = await res.text();
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      return NextResponse.json({
        error: `Backend returned unexpected response (${res.status} ${res.statusText}): ${rawText.slice(0, 150)}`,
      }, { status: res.status || 500 });
    }

    if (res.ok && Array.isArray(data?.sentUsers) && data.sentUsers.length > 0) {
      await recordQuizDeliveries(
        today,
        data.sentUsers as Array<{ id: string; phone: string; name: string }>,
      );
    }

    await supabaseAdmin.from('audit_logs').insert({
      admin_id: admin.id,
      action: 'QUIZ_SENT_MANUAL',
      entity: 'quiz',
      meta: {
        quiz_date: today,
        targetType,
        groupId: groupId || null,
        sent: data?.sent ?? 0,
        failed: data?.failed ?? 0,
      },
    });

    return NextResponse.json(data, { status: res.status });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to connect to backend';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
