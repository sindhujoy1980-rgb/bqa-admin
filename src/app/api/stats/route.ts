import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { getSessionAdmin } from '@/lib/auth';
import { getTodayIST } from '@/lib/date';
import { cleanupExpiredQuestions } from '@/lib/cleanup';
import { getQuizDeliverySummary } from '@/lib/sendGuard';
import { getGroups } from '@/lib/groups';

export async function GET() {
  const admin = await getSessionAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const today = getTodayIST();
  await cleanupExpiredQuestions(today);

  const [
    { count: totalUsers },
    { data: activeUsersList, count: activeUsers },
    { count: pendingQuestions },
    { data: todayQuestions },
    { data: todayScores },
    { data: recentQuizzes },
    { data: upcomingPending },
    groups,
  ] = await Promise.all([
    supabaseAdmin.from('users').select('*', { count: 'exact', head: true }),
    supabaseAdmin.from('users').select('id, name, phone, joined_date', { count: 'exact' }).eq('status', 'active'),
    supabaseAdmin.from('questions').select('*', { count: 'exact', head: true }).eq('status', 'pending').gte('quiz_date', today).in('category', ['Gospel', 'NT-Gospel']),
    supabaseAdmin.from('questions').select('id, status').eq('quiz_date', today),
    supabaseAdmin.from('scores').select('score, percentage').eq('quiz_date', today),
    supabaseAdmin.from('quizzes').select('*').order('quiz_date', { ascending: false }).limit(7),
    supabaseAdmin.from('questions').select('quiz_date, status').gte('quiz_date', today).in('category', ['Gospel', 'NT-Gospel']).limit(30),
    getGroups(),
  ]);

  const deliveryToday = await getQuizDeliverySummary(today, activeUsersList || []);
  const quizDates = (recentQuizzes || []).map(q => q.quiz_date);
  const statusMap: Record<string, { pending: number; approved: number; rejected: number }> = {};
  if (quizDates.length > 0) {
    const { data: qCounts } = await supabaseAdmin
      .from('questions')
      .select('quiz_date, status')
      .in('quiz_date', quizDates);
    for (const q of qCounts || []) {
      if (!statusMap[q.quiz_date]) statusMap[q.quiz_date] = { pending: 0, approved: 0, rejected: 0 };
      statusMap[q.quiz_date][q.status as 'pending' | 'approved' | 'rejected']++;
    }
  }

  const enrichedQuizzes = (recentQuizzes || []).map(q => ({
    ...q,
    question_stats: statusMap[q.quiz_date] || { pending: 0, approved: 0, rejected: 0 },
  }));

  const todayParticipants = todayScores?.length ?? 0;
  const avgScore = todayScores?.length
    ? (todayScores.reduce((s, r) => s + Number(r.score), 0) / todayScores.length).toFixed(2)
    : '0';
  const perfectScores = todayScores?.filter(s => Number(s.percentage) >= 100).length ?? 0;
  const publishedThisWeek = enrichedQuizzes.filter(q => q.published).length;

  const todayApprovedCount = (todayQuestions || []).filter(q => q.status === 'approved').length;
  const todayPendingCount  = (todayQuestions || []).filter(q => q.status === 'pending').length;

  return NextResponse.json({
    totalUsers: totalUsers ?? 0,
    activeUsers: activeUsers ?? 0,
    pendingQuestions: pendingQuestions ?? 0,
    todayParticipants,
    avgScore,
    perfectScores,
    publishedThisWeek,
    recentQuizzes: enrichedQuizzes,
    upcomingPending: upcomingPending ?? [],
    groupsCount: groups.length,
    todayDelivery: {
      sentCount: deliveryToday.sentCount,
      unsentCount: deliveryToday.unsentCount,
      todayReadyToSend: todayApprovedCount >= 1 && todayPendingCount === 0,
      todayApprovedCount,
      todayPendingCount,
    },
  });
}
