import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { getSessionAdmin } from '@/lib/auth';

// GET — return current settings (masked key)
export async function GET() {
  const admin = await getSessionAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data } = await supabaseAdmin
    .from('app_settings')
    .select('key, value')
    .in('key', ['gemini_key', 'whatsapp_group_bridge', 'meta_quiz_config']);

  const settings: Record<string, unknown> = {
    whatsapp_group_bridge: { enabled: false, webhookUrl: '', groupJid: '', secret: '' },
    meta_quiz_config: null,
  };
  for (const row of data || []) {
    if (row.key === 'gemini_key') {
      const k = row.value as string;
      settings['gemini_key_masked'] = k ? k.slice(0, 6) + '…' + k.slice(-4) : '';
    } else if (row.key === 'whatsapp_group_bridge' || row.key === 'meta_quiz_config') {
      try {
        settings[row.key] = JSON.parse(String(row.value || 'null'));
      } catch {}
    }
  }
  return NextResponse.json(settings);
}

// POST — save setting
export async function POST(req: NextRequest) {
  const admin = await getSessionAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json();

  if (body.gemini_key) {
    const { error } = await supabaseAdmin.from('app_settings').upsert(
      { key: 'gemini_key', value: body.gemini_key, updated_at: new Date().toISOString() },
      { onConflict: 'key' }
    );
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (body.whatsapp_group_bridge && typeof body.whatsapp_group_bridge === 'object') {
    const bridgePayload = {
      enabled: Boolean(body.whatsapp_group_bridge.enabled),
      webhookUrl: String(body.whatsapp_group_bridge.webhookUrl || '').trim(),
      groupJid: String(body.whatsapp_group_bridge.groupJid || '').trim(),
      secret: String(body.whatsapp_group_bridge.secret || '').trim(),
    };
    const { error } = await supabaseAdmin.from('app_settings').upsert(
      { key: 'whatsapp_group_bridge', value: JSON.stringify(bridgePayload), updated_at: new Date().toISOString() },
      { onConflict: 'key' }
    );
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
