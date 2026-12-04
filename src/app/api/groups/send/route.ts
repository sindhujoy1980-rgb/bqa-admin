import { NextRequest, NextResponse } from 'next/server';
import { getSessionAdmin } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase';
import { getTodayIST } from '@/lib/date';

export async function POST(req: NextRequest) {
  const admin = await getSessionAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const apiUrl     = process.env.NEXT_PUBLIC_API_URL || 'https://biblequiz-five.vercel.app';
  const cronSecret = process.env.CRON_SECRET;

  if (!cronSecret) {
    return NextResponse.json({ error: 'CRON_SECRET not configured' }, { status: 500 });
  }

  const body = await req.json().catch(() => ({}));
  const targetType  = typeof body?.targetType === 'string' ? body.targetType : 'group';
  const groupId     = typeof body?.groupId === 'string' ? body.groupId : '';
  const userIds     = Array.isArray(body?.userIds) ? body.userIds.map(String) : [];
  const contentType = typeof body?.contentType === 'string' ? body.contentType : 'reading_reflection';

  if (targetType === 'group' && !groupId) {
    return NextResponse.json({ error: 'Please select a group.' }, { status: 400 });
  }
  if (targetType === 'users' && userIds.length === 0) {
    return NextResponse.json({ error: 'Please select at least one user.' }, { status: 400 });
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
        groupId,
        userIds,
        contentType,
        text: body?.text,
        caption: body?.caption,
        mediaType: body?.mediaType,
        mediaUrl: body?.mediaUrl,
        fileBase64: body?.fileBase64,
        fileName: body?.fileName,
        mimeType: body?.mimeType,
        templateName: body?.templateName,
        templateLanguage: body?.templateLanguage,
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
      action: 'GROUP_CONTENT_SENT',
      entity: 'group',
      meta: {
        date: getTodayIST(),
        targetType,
        groupId: groupId || null,
        contentType,
        sent: data?.sent ?? 0,
        failed: data?.failed ?? 0,
        fileName: body?.fileName || null,
      },
    });

    return NextResponse.json(data, { status: res.status });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to send group content';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
