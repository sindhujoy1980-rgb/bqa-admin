import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { getSessionAdmin } from '@/lib/auth';
import { getOrFetchGospelReading } from '@/lib/readings';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const admin = await getSessionAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const date = req.nextUrl.searchParams.get('date');
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json({ error: 'Valid date param (YYYY-MM-DD) required' }, { status: 400 });
  }

  // Try DB first; if missing Gospel data, auto-fetch via shared readings helper
  const { readings } = await getOrFetchGospelReading(date, false);

  const { data, error } = await supabaseAdmin
    .from('daily_readings')
    .select('reading_date, liturgical_day, gospel, gospel_ref, gospel_text, gospel_theme')
    .eq('reading_date', date)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const combined = readings
    ? {
        reading_date: data?.reading_date || date,
        liturgical_day: readings.liturgical_day || data?.liturgical_day || '',
        gospel: readings.gospel || data?.gospel || '',
        gospel_ref: readings.gospel_ref || data?.gospel_ref || '',
        gospel_ref_hi: readings.gospel_ref_hi || '',
        gospel_ref_roman: readings.gospel_ref_roman || '',
        gospel_text: readings.gospel_text || data?.gospel_text || '',
        gospel_text_hi: readings.gospel_text_hi || '',
        gospel_text_roman: readings.gospel_text_roman || '',
        gospel_theme: readings.gospel_theme || data?.gospel_theme || '',
        source_en: readings.source_en || 'NRSVCE',
        source_hi: readings.source_hi || 'CatholicHindi(Jayesu)',
      }
    : data || null;

  return NextResponse.json({ data: combined });
}
