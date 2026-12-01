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
  await getOrFetchGospelReading(date, false);

  const { data, error } = await supabaseAdmin
    .from('daily_readings')
    .select('reading_date, liturgical_day, gospel, gospel_ref, gospel_text, gospel_theme, reflection_hi, reflection_en')
    .eq('reading_date', date)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ data: data || null });
}
