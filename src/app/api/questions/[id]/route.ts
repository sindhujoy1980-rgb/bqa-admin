import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { getSessionAdmin } from '@/lib/auth';

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await getSessionAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;
  const { data, error } = await supabaseAdmin.from('questions').select('*').eq('id', id).single();
  if (error) return NextResponse.json({ error: error.message }, { status: 404 });

  let extra: Record<string, unknown> = {};
  if (data.slot === 1) {
    const { data: i18nRow } = await supabaseAdmin
      .from('app_settings')
      .select('value')
      .eq('key', `question_i18n_${data.quiz_date}`)
      .maybeSingle();
    if (i18nRow?.value) {
      try {
        const parsed = JSON.parse(String(i18nRow.value)) as Record<string, unknown>;
        extra = {
          options_i18n: parsed.options || null,
          explanation_roman: parsed.explanation_roman || '',
          explanation_en: parsed.explanation_en || '',
        };
      } catch {}
    }
  }
  return NextResponse.json({ data: { ...data, ...extra } });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await getSessionAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;
  const body = await req.json();
  const { options_i18n, explanation_roman, explanation_en, ...rest } = body || {};
  const allowedCols = [
    'question_text', 'question_roman', 'english_question',
    'option_a', 'option_b', 'option_c', 'option_d',
    'correct_answer', 'verse_reference', 'difficulty',
    'explanation', 'topic_tag', 'liturgical_day', 'status',
  ];
  const dbFields: Record<string, unknown> = {};
  for (const col of allowedCols) {
    if (col in rest) dbFields[col] = rest[col];
  }

  const { data, error } = await supabaseAdmin
    .from('questions').update(dbFields).eq('id', id).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  if (data.slot === 1 && (options_i18n !== undefined || explanation_roman !== undefined || explanation_en !== undefined)) {
    const key = `question_i18n_${data.quiz_date}`;
    const { data: existingRow } = await supabaseAdmin.from('app_settings').select('value').eq('key', key).maybeSingle();
    let prev: Record<string, unknown> = {};
    if (existingRow?.value) {
      try { prev = JSON.parse(String(existingRow.value)) as Record<string, unknown>; } catch {}
    }
    const mergedI18n = {
      options: options_i18n !== undefined ? options_i18n : (prev.options || null),
      explanation_roman: explanation_roman !== undefined ? explanation_roman : (prev.explanation_roman || ''),
      explanation_en: explanation_en !== undefined ? explanation_en : (prev.explanation_en || ''),
    };
    await supabaseAdmin.from('app_settings').upsert({
      key,
      value: JSON.stringify(mergedI18n),
      updated_at: new Date().toISOString(),
    }, { onConflict: 'key' });
    return NextResponse.json({
      data: {
        ...data,
        options_i18n: mergedI18n.options,
        explanation_roman: mergedI18n.explanation_roman,
        explanation_en: mergedI18n.explanation_en,
      },
    });
  }

  return NextResponse.json({ data });
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await getSessionAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;
  const { error } = await supabaseAdmin.from('questions').delete().eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}
