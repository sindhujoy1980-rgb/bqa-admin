import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { getSessionAdmin } from '@/lib/auth';
import { assignUserToGroups } from '@/lib/groups';

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const admin = await getSessionAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await context.params;
  const body = await req.json();
  const { groupIds, ...userFields } = body || {};

  if (Object.keys(userFields).length > 0) {
    const { error } = await supabaseAdmin.from('users').update(userFields).eq('id', id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (Array.isArray(groupIds)) {
    await assignUserToGroups(id, groupIds.map(String));
  }

  return NextResponse.json({ success: true });
}

export async function DELETE(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const admin = await getSessionAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await context.params;
  const { error } = await supabaseAdmin.from('users').delete().eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await assignUserToGroups(id, []);
  return NextResponse.json({ success: true });
}
