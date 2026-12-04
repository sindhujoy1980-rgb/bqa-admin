import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { getSessionAdmin } from '@/lib/auth';
import { getTodayIST } from '@/lib/date';
import { getQuizDeliverySummary } from '@/lib/sendGuard';
import { assignUserToGroups, getGroups } from '@/lib/groups';

export async function GET() {
  const admin = await getSessionAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const today = getTodayIST();
  const [{ data, error }, groups] = await Promise.all([
    supabaseAdmin
      .from('users')
      .select('*')
      .order('joined_date', { ascending: false }),
    getGroups(),
  ]);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const users = data || [];
  const activeUsers = users.filter(u => u.status === 'active');
  const delivery = await getQuizDeliverySummary(today, activeUsers);
  const sentSet = new Set(delivery.sentUserIds);

  const enriched = users.map(u => {
    const userGroups = groups
      .filter(g => g.memberIds.includes(u.id))
      .map(g => ({ id: g.id, name: g.name }));
    return {
      ...u,
      sentToday: u.status === 'active' ? sentSet.has(u.id) : false,
      groups: userGroups,
    };
  });

  return NextResponse.json({
    data: enriched,
    today,
    sentTodayCount: delivery.sentCount,
    unsentActiveCount: delivery.unsentCount,
    allGroups: groups.map(g => ({ id: g.id, name: g.name, memberCount: g.memberIds.length })),
  });
}

export async function POST(req: NextRequest) {
  const admin = await getSessionAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { name, phone, language, groupIds } = await req.json();
  if (!name || !phone) return NextResponse.json({ error: 'Name and phone required' }, { status: 400 });

  // Check duplicate
  const { data: existing } = await supabaseAdmin.from('users').select('id').eq('phone', phone).single();
  if (existing) return NextResponse.json({ error: 'Phone number already registered' }, { status: 409 });

  const { data, error } = await supabaseAdmin.from('users').insert({
    name, phone, language: language || 'hi', status: 'active',
    joined_date: new Date().toISOString(),
  }).select().single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  if (data?.id && Array.isArray(groupIds) && groupIds.length > 0) {
    await assignUserToGroups(data.id, groupIds.map(String));
  }

  return NextResponse.json({ data }, { status: 201 });
}
