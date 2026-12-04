import { NextRequest, NextResponse } from 'next/server';
import { getSessionAdmin } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase';
import { deleteGroup, updateGroup } from '@/lib/groups';

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const admin = await getSessionAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await context.params;
  const body = await req.json().catch(() => ({}));

  try {
    const updated = await updateGroup(id, {
      name: typeof body?.name === 'string' ? body.name : undefined,
      description: typeof body?.description === 'string' ? body.description : undefined,
      memberIds: Array.isArray(body?.memberIds) ? body.memberIds.map(String) : undefined,
    });
    if (!updated) {
      return NextResponse.json({ error: 'Group not found' }, { status: 404 });
    }

    await supabaseAdmin.from('audit_logs').insert({
      admin_id: admin.id,
      action: 'GROUP_UPDATED',
      entity: 'group',
      meta: { group_id: updated.id, name: updated.name, member_count: updated.memberIds.length },
    });

    return NextResponse.json({ data: updated });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to update group';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const admin = await getSessionAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await context.params;
  const deleted = await deleteGroup(id);
  if (!deleted) {
    return NextResponse.json({ error: 'Group not found' }, { status: 404 });
  }

  await supabaseAdmin.from('audit_logs').insert({
    admin_id: admin.id,
    action: 'GROUP_DELETED',
    entity: 'group',
    meta: { group_id: id },
  });

  return NextResponse.json({ success: true });
}
