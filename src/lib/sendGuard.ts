import { supabaseAdmin } from './supabase';

/**
 * Checks whether a quiz broadcast has already been sent for a given YYYY-MM-DD date.
 * Detects both explicit send tracking in `app_settings` and same-day `quizzes.published_at`
 * set when a daily broadcast already executed.
 */
export async function hasQuizBeenSentForDate(dateStr: string): Promise<boolean> {
  const sentKey = `sent_quiz_${dateStr}`;

  const [{ data: sentRows }, { data: quizRow }] = await Promise.all([
    supabaseAdmin
      .from('app_settings')
      .select('key, value')
      .in('key', ['last_sent_date', sentKey]),
    supabaseAdmin
      .from('quizzes')
      .select('published, published_at')
      .eq('quiz_date', dateStr)
      .maybeSingle(),
  ]);

  const recordedInSettings = (sentRows || []).some(
    r => (r.key === sentKey && Boolean(r.value)) || (r.key === 'last_sent_date' && r.value === dateStr)
  );
  if (recordedInSettings) return true;

  if (quizRow?.published && typeof quizRow.published_at === 'string' && quizRow.published_at.startsWith(dateStr)) {
    return true;
  }

  return false;
}

/** Records that the daily quiz broadcast was sent for `dateStr`. */
export async function markQuizSentForDate(dateStr: string): Promise<void> {
  const nowIso = new Date().toISOString();
  await supabaseAdmin.from('app_settings').upsert([
    { key: `sent_quiz_${dateStr}`, value: nowIso,  updated_at: nowIso },
    { key: 'last_sent_date',       value: dateStr, updated_at: nowIso },
  ], { onConflict: 'key' });
}
