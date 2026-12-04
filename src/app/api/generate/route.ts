import { NextRequest, NextResponse } from 'next/server';
import { generateDailyContent, saveQuestions, saveReadings } from '@/lib/gemini';
import { getSessionAdmin } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase';
import { getTodayIST } from '@/lib/date';
import { cleanupExpiredQuestions } from '@/lib/cleanup';

export async function POST(req: NextRequest) {
  const admin = await getSessionAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const today = getTodayIST();
  await cleanupExpiredQuestions(today);

  const body = await req.json().catch(() => ({}));
  const quizDate = typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date)
    ? body.date
    : today;

  if (quizDate < today) {
    return NextResponse.json({
      error: `Cannot generate questions for a past date (${quizDate}).`,
    }, { status: 400 });
  }

  // Check if questions already exist
  const { data: existing } = await supabaseAdmin
    .from('questions')
    .select('id')
    .eq('quiz_date', quizDate);

  if (existing && existing.length >= 1 && !body.force) {
    return NextResponse.json({
      error: `Questions already exist for ${quizDate}. Send { force: true } to regenerate.`,
    }, { status: 409 });
  }

  // Prefer backend 1-question Catholic Gospel generator
  const backendUrl = process.env.NEXT_PUBLIC_API_URL || 'https://biblequiz-five.vercel.app';
  const cronSecret = process.env.CRON_SECRET;
  if (backendUrl && cronSecret) {
    try {
      const res = await fetch(`${backendUrl}/api/cron/generate-today`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-cron-secret': cronSecret,
        },
        body: JSON.stringify({ quizDate, force: Boolean(body.force) }),
        signal: AbortSignal.timeout(45000),
      });
      if (res.ok) {
        const backendData = await res.json();
        await supabaseAdmin.from('audit_logs').insert({
          admin_id: admin.id,
          action: 'QUESTIONS_GENERATED',
          entity: 'question',
          meta: { quiz_date: quizDate, source: 'backend', ...backendData },
        });
        return NextResponse.json({
          success: true,
          quiz_date: quizDate,
          count: backendData.savedSlots?.length ?? backendData.count ?? 1,
          gospel_ref: backendData.gospelRef,
        });
      }
      console.warn('[generate] Backend generation returned HTTP', res.status, '— falling back to local Gemini');
    } catch (err) {
      console.warn('[generate] Backend unreachable — falling back to local Gemini:', err instanceof Error ? err.message : String(err));
    }
  }

  // Fallback: local Gemini key
  const { data: keySetting } = await supabaseAdmin
    .from('app_settings')
    .select('value')
    .eq('key', 'gemini_key')
    .single();

  const apiKey = (keySetting?.value as string | null) || process.env.GEMINI_API_KEY || '';

  if (!apiKey) {
    return NextResponse.json({
      error: 'Gemini API key not configured. Please add it in Settings.',
    }, { status: 400 });
  }

  try {
    const { questions, readings } = await generateDailyContent(apiKey, quizDate);
    await saveQuestions(questions, quizDate);
    await saveReadings(readings, quizDate);

    await supabaseAdmin.from('audit_logs').insert({
      admin_id: admin.id,
      action: 'QUESTIONS_GENERATED',
      entity: 'question',
      meta: { quiz_date: quizDate, count: questions.length, has_readings: !!readings.gospel_ref },
    });

    return NextResponse.json({
      success: true,
      quiz_date: quizDate,
      count: questions.length,
      readings: {
        liturgical_day: readings.liturgical_day,
        gospel_ref: readings.gospel_ref,
        gospel_ref_hi: readings.gospel_ref_hi,
        gospel_ref_roman: readings.gospel_ref_roman,
      },
    });
  } catch (err: unknown) {
    console.error('[generate] Error:', err);
    const msg = err instanceof Error ? err.message : 'Generation failed';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
