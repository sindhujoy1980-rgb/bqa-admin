import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { getSessionAdmin } from '@/lib/auth';
import { getGroups } from '@/lib/groups';
import { getTodayIST } from '@/lib/date';
import { getQuizDeliverySummary } from '@/lib/sendGuard';

export async function GET(req: NextRequest) {
  const admin = await getSessionAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const status  = searchParams.get('status');
  const search  = searchParams.get('search');
  const groupId = searchParams.get('groupId');
  const page    = parseInt(searchParams.get('page') || '1');
  const limit   = parseInt(searchParams.get('limit') || '50');

  const today = getTodayIST();
  const [groups, { data: activeUsers }] = await Promise.all([
    getGroups(),
    supabaseAdmin.from('users').select('id, phone, name, joined_date').eq('status', 'active'),
  ]);

  const delivery = await getQuizDeliverySummary(today, activeUsers || []);
  const sentSet = new Set(delivery.sentUserIds);

  let groupMemberFilter: string[] | null = null;
  if (groupId) {
    const grp = groups.find(g => g.id === groupId);
    groupMemberFilter = grp ? grp.memberIds : [];
    if (groupMemberFilter.length === 0) {
      return NextResponse.json({
        data: [],
        count: 0,
        page,
        limit,
        allGroups: groups.map(g => ({ id: g.id, name: g.name, memberCount: g.memberIds.length })),
      });
    }
  }

  let query = supabaseAdmin
    .from('users')
    .select('*', { count: 'exact' })
    .order('joined_date', { ascending: false })
    .range((page - 1) * limit, page * limit - 1);

  if (status) query = query.eq('status', status);
  if (search) query = query.or(`name.ilike.%${search}%,phone.ilike.%${search}%,church.ilike.%${search}%`);
  if (groupMemberFilter) query = query.in('id', groupMemberFilter);

  const { data, error, count } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const enriched = (data || []).map(u => ({
    ...u,
    sentToday: u.status === 'active' ? sentSet.has(u.id) : false,
    groups: groups
      .filter(g => g.memberIds.includes(u.id))
      .map(g => ({ id: g.id, name: g.name })),
  }));

  return NextResponse.json({
    data: enriched,
    count,
    page,
    limit,
    allGroups: groups.map(g => ({ id: g.id, name: g.name, memberCount: g.memberIds.length })),
  });
}

export async function PATCH(req: NextRequest) {
  const admin = await getSessionAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id, status } = await req.json();
  if (!id || !status) return NextResponse.json({ error: 'id and status required' }, { status: 400 });

  const { data, error } = await supabaseAdmin
    .from('users')
    .update({ status })
    .eq('id', id)
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await supabaseAdmin.from('audit_logs').insert({
    admin_id: admin.id,
    action: `USER_${status.toUpperCase()}`,
    entity: 'user',
    entity_id: id,
  });

  return NextResponse.json({ data });
}
