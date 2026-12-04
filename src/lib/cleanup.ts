import { supabaseAdmin } from './supabase';
import { getTodayIST } from './date';

/**
 * Remove all generated questions from previous days (quiz_date < todayIST),
 * regardless of review status (pending, approved, or rejected).
 * Scores and quiz publish history tables remain intact.
 */
export async function cleanupExpiredQuestions(todayIST: string = getTodayIST()): Promise<number> {
  try {
    const { error, count } = await supabaseAdmin
      .from('questions')
      .delete({ count: 'exact' })
      .lt('quiz_date', todayIST);

    if (error) {
      console.error('[Cleanup] Failed deleting previous-day questions:', error.message);
      return 0;
    }

    if ((count ?? 0) > 0) {
      console.log(`[Cleanup] Removed ${count} previous-day question(s) before ${todayIST}`);
    }
    return count ?? 0;
  } catch (err) {
    console.error('[Cleanup] Unexpected error:', err instanceof Error ? err.message : String(err));
    return 0;
  }
}
