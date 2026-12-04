import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { getSessionAdmin } from '@/lib/auth';
import { getTodayIST } from '@/lib/date';
import { cleanupExpiredQuestions } from '@/lib/cleanup';

export async function GET(req: NextRequest) {
  const admin = await getSessionAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  await cleanupExpiredQuestions(getTodayIST());

  const { searchParams } = new URL(req.url);
  const date     = searchParams.get('date');
  const status   = searchParams.get('status');
  const category = searchParams.get('category');

  let query = supabaseAdmin
    .from('questions')
    .select('*, admin_users(name)')
    .order('quiz_date', { ascending: false })
    .order('slot', { ascending: true });

  if (date)     query = query.eq('quiz_date', date);
  if (status)   query = query.eq('status', status);
  if (category === 'Gospel' || category === 'NT-Gospel') {
    query = query.in('category', ['Gospel', 'NT-Gospel']);
  } else if (category) {
    query = query.eq('category', category);
  }

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const rows = data || [];
  const datesForSlot1 = Array.from(new Set(rows.filter(r => r.slot === 1).map(r => `question_i18n_${r.quiz_date}`)));
  const i18nByDate = new Map<string, { options?: unknown; explanation_roman?: string; explanation_en?: string }>();
  if (datesForSlot1.length > 0) {
    const { data: i18nRows } = await supabaseAdmin
      .from('app_settings')
      .select('key, value')
      .in('key', datesForSlot1);
    for (const row of i18nRows || []) {
      const dStr = String(row.key).replace('question_i18n_', '');
      try {
        i18nByDate.set(dStr, JSON.parse(String(row.value || '{}')));
      } catch {}
    }
  }

  const enriched = rows.map(q => {
    const i18n = q.slot === 1 ? i18nByDate.get(q.quiz_date) : undefined;
    if (!i18n) return q;
    return {
      ...q,
      options_i18n: i18n.options || null,
      explanation_roman: i18n.explanation_roman || '',
      explanation_en: i18n.explanation_en || '',
    };
  });

  return NextResponse.json({ data: enriched });
}

export async function POST(req: NextRequest) {
  const admin = await getSessionAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json();
  const { data, error } = await supabaseAdmin
    .from('questions')
    .insert({ ...body, generated_by: 'manual', status: 'pending' })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data }, { status: 201 });
}

// DELETE /api/questions?date=yyyy-mm-dd  — clears all questions for a date
export async function DELETE(req: NextRequest) {
  const admin = await getSessionAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const date = new URL(req.url).searchParams.get('date');
  if (!date) return NextResponse.json({ error: 'date param required' }, { status: 400 });

  const { error, count } = await supabaseAdmin
    .from('questions')
    .delete({ count: 'exact' })
    .eq('quiz_date', date);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true, deleted: count });
}
