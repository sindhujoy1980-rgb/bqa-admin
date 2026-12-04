import { NextRequest, NextResponse } from 'next/server';
import { getSessionAdmin } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase';
import { createGroup, getGroups } from '@/lib/groups';
import { getTodayIST } from '@/lib/date';
import { getQuizDeliverySummary } from '@/lib/sendGuard';

export const dynamic = 'force-dynamic';

export async function GET() {
  const admin = await getSessionAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const today = getTodayIST();
  const [groups, { data: users, error: uErr }] = await Promise.all([
    getGroups(),
    supabaseAdmin
      .from('users')
      .select('id, name, phone, status, language, joined_date, church')
      .order('joined_date', { ascending: false }),
  ]);

  if (uErr) return NextResponse.json({ error: uErr.message }, { status: 500 });

  const allUsers = users || [];
  const activeUsers = allUsers.filter(u => u.status === 'active');
  const delivery = await getQuizDeliverySummary(today, activeUsers);
  const sentSet = new Set(delivery.sentUserIds);
  const userMap = new Map(allUsers.map(u => [u.id, u]));

  const enrichedGroups = groups.map(g => {
    const members = g.memberIds
      .map(id => userMap.get(id))
      .filter((u): u is NonNullable<typeof u> => Boolean(u))
      .map(u => ({
        ...u,
        sentToday: sentSet.has(u.id),
      }));

    const activeMembers = members.filter(m => m.status === 'active');
    const unsentActiveCount = activeMembers.filter(m => !m.sentToday).length;

    return {
      ...g,
      memberIds: members.map(m => m.id),
      members,
      memberCount: members.length,
      activeCount: activeMembers.length,
      unsentTodayCount: unsentActiveCount,
      sentTodayCount: activeMembers.length - unsentActiveCount,
    };
  });

  return NextResponse.json({
    data: enrichedGroups,
    today,
    deliverySummary: {
      sentCount: delivery.sentCount,
      unsentCount: delivery.unsentCount,
      totalActiveUsers: delivery.totalActiveUsers,
    },
  });
}

export async function POST(req: NextRequest) {
  const admin = await getSessionAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const name = typeof body?.name === 'string' ? body.name : '';
  const description = typeof body?.description === 'string' ? body.description : '';
  const memberIds = Array.isArray(body?.memberIds) ? body.memberIds.map(String) : [];

  try {
    const created = await createGroup({ name, description, memberIds });
    await supabaseAdmin.from('audit_logs').insert({
      admin_id: admin.id,
      action: 'GROUP_CREATED',
      entity: 'group',
      meta: { group_id: created.id, name: created.name, member_count: created.memberIds.length },
    });
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to create group';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
