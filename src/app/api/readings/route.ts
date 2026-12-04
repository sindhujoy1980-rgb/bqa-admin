import { NextRequest, NextResponse } from 'next/server';
import { getSessionAdmin } from '@/lib/auth';
import { getOrFetchGospelReading } from '@/lib/readings';
import { getTodayIST } from '@/lib/date';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const admin = await getSessionAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const dateParam = req.nextUrl.searchParams.get('date');
  const today = dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)
    ? dateParam
    : getTodayIST();
  const forceRefresh = req.nextUrl.searchParams.get('refresh') === '1';

  const { readings, source } = await getOrFetchGospelReading(today, forceRefresh);

  if (!readings?.gospel) {
    return NextResponse.json({
      error: "Could not fetch today's Gospel reading.",
    }, { status: 500 });
  }

  return NextResponse.json({ readings, source });
}
