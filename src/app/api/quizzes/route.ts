import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { getSessionAdmin } from '@/lib/auth';
import { getTodayIST } from '@/lib/date';
import { cleanupExpiredQuestions } from '@/lib/cleanup';

export async function GET(req: NextRequest) {
  const admin = await getSessionAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const month = searchParams.get('month'); // YYYY-MM
  const today = getTodayIST();
  await cleanupExpiredQuestions(today);

  let query = supabaseAdmin
    .from('quizzes')
    .select('*')
    .order('quiz_date', { ascending: false });

  if (month && /^\d{4}-\d{2}$/.test(month)) {
    const [y, m] = month.split('-').map(Number);
    const lastDay = String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0');
    query = query
      .gte('quiz_date', `${month}-01`)
      .lte('quiz_date', `${month}-${lastDay}`);
  }

  const { data: quizzes, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const dates = (quizzes || []).map(q => q.quiz_date);
  const statusMap: Record<string, { pending: number; approved: number; rejected: number }> = {};
  const sentSettingsMap: Record<string, string> = {};
  const responseDatesSet = new Set<string>();

  if (dates.length > 0) {
    const [{ data: qCounts }, { data: sendSettings }, { data: respRows }] = await Promise.all([
      supabaseAdmin.from('questions').select('quiz_date, status').in('quiz_date', dates),
      supabaseAdmin.from('app_settings').select('key, value').in('key', ['last_sent_date', ...dates.map(d => `sent_quiz_${d}`)]),
      supabaseAdmin.from('responses').select('quiz_date').in('quiz_date', dates),
    ]);

    for (const q of qCounts || []) {
      if (!statusMap[q.quiz_date]) statusMap[q.quiz_date] = { pending: 0, approved: 0, rejected: 0 };
      statusMap[q.quiz_date][q.status as 'pending' | 'approved' | 'rejected']++;
    }
    for (const s of sendSettings || []) {
      sentSettingsMap[s.key] = String(s.value || '');
    }
    for (const r of respRows || []) {
      if (r.quiz_date) responseDatesSet.add(r.quiz_date);
    }
  }

  const lastSentDate = sentSettingsMap['last_sent_date'] || '';

  const enriched = (quizzes || []).map(quiz => {
    const sentSettingVal = sentSettingsMap[`sent_quiz_${quiz.quiz_date}`];
    const publishedSameDay = Boolean(
      quiz.published && typeof quiz.published_at === 'string' && quiz.published_at.startsWith(quiz.quiz_date)
    );
    const sent =
      Boolean(sentSettingVal) ||
      lastSentDate === quiz.quiz_date ||
      publishedSameDay ||
      (quiz.published && quiz.quiz_date < today) ||
      (quiz.published && responseDatesSet.has(quiz.quiz_date));

    return {
      ...quiz,
      sent,
      sent_at: sentSettingVal || (sent ? quiz.published_at : null),
      question_stats: statusMap[quiz.quiz_date] || { pending: 0, approved: 0, rejected: 0 },
    };
  });

  return NextResponse.json({ data: enriched, today });
}
