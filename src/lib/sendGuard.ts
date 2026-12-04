import { supabaseAdmin } from './supabase';

export type DeliveredUserRecord = {
  userId: string;
  phone: string;
  name: string;
  sentAt: string;
};

export type ActiveUserBasic = {
  id: string;
  phone: string;
  name: string;
  joined_date?: string | null;
};

export type QuizDeliverySummary = {
  date: string;
  sentUserIds: string[];
  sentPhones: string[];
  unsentUserIds: string[];
  totalActiveUsers: number;
  sentCount: number;
  unsentCount: number;
  lastSentAt: string | null;
  deliveredMap: Record<string, DeliveredUserRecord>;
};

function parseDeliveredMap(raw: unknown): Record<string, DeliveredUserRecord> {
  if (typeof raw !== 'string' || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, DeliveredUserRecord>;
  } catch {
    return {};
  }
}

/**
 * Returns per-user quiz delivery status for a YYYY-MM-DD date.
 * - Uses exact `sent_quiz_users_<date>` map in `app_settings` when present.
 * - Migrates legacy `sent_quiz_<date>` / same-day `quizzes.published_at` by comparing `joined_date`
 *   so users added AFTER the initial broadcast are still recognized as unsent!
 */
export async function getQuizDeliverySummary(
  dateStr: string,
  activeUsersInput?: ActiveUserBasic[],
): Promise<QuizDeliverySummary> {
  const sentKey = `sent_quiz_${dateStr}`;
  const usersKey = `sent_quiz_users_${dateStr}`;

  const [settingsRes, quizRes, usersRes] = await Promise.all([
    supabaseAdmin
      .from('app_settings')
      .select('key, value')
      .in('key', [sentKey, usersKey, 'last_sent_date']),
    supabaseAdmin
      .from('quizzes')
      .select('published, published_at')
      .eq('quiz_date', dateStr)
      .maybeSingle(),
    activeUsersInput
      ? Promise.resolve({ data: activeUsersInput })
      : supabaseAdmin
          .from('users')
          .select('id, phone, name, joined_date')
          .eq('status', 'active'),
  ]);

  const activeUsers: ActiveUserBasic[] = (usersRes.data || []) as ActiveUserBasic[];
  const rows = settingsRes.data || [];
  const usersRow = rows.find(r => r.key === usersKey);
  const legacyRow = rows.find(r => r.key === sentKey);

  const deliveredMap = parseDeliveredMap(usersRow?.value);
  const legacyTs =
    (typeof legacyRow?.value === 'string' && legacyRow.value) ||
    (quizRes.data?.published &&
    typeof quizRes.data.published_at === 'string' &&
    quizRes.data.published_at.startsWith(dateStr)
      ? quizRes.data.published_at
      : '');

  if (Object.keys(deliveredMap).length === 0 && legacyTs) {
    const legacyMs = Date.parse(legacyTs);
    if (!Number.isNaN(legacyMs)) {
      for (const u of activeUsers) {
        const joinedMs = u.joined_date ? Date.parse(u.joined_date) : 0;
        if (joinedMs <= legacyMs) {
          deliveredMap[u.id] = {
            userId: u.id,
            phone: u.phone,
            name: u.name,
            sentAt: legacyTs,
          };
        }
      }
    }
  }

  const deliveredPhones = new Set(Object.values(deliveredMap).map(d => d.phone));
  const sentUserIds: string[] = [];
  const unsentUserIds: string[] = [];

  for (const u of activeUsers) {
    if (deliveredMap[u.id] || deliveredPhones.has(u.phone)) {
      sentUserIds.push(u.id);
    } else {
      unsentUserIds.push(u.id);
    }
  }

  const timestamps = Object.values(deliveredMap)
    .map(d => d.sentAt)
    .filter(Boolean)
    .sort();
  const lastSentAt = timestamps[timestamps.length - 1] || (legacyTs || null);

  return {
    date: dateStr,
    sentUserIds,
    sentPhones: Array.from(deliveredPhones),
    unsentUserIds,
    totalActiveUsers: activeUsers.length,
    sentCount: sentUserIds.length,
    unsentCount: unsentUserIds.length,
    lastSentAt,
    deliveredMap,
  };
}

/**
 * True when any broadcast has occurred for `dateStr` (legacy compat).
 * Note: New/unsent users can still be sent today's quiz when `unsentCount > 0`.
 */
export async function hasQuizBeenSentForDate(dateStr: string): Promise<boolean> {
  const summary = await getQuizDeliverySummary(dateStr);
  return summary.sentCount > 0 || Boolean(summary.lastSentAt);
}

/** Records delivered user(s) for `dateStr` while merging existing delivery entries. */
export async function recordQuizDeliveries(
  dateStr: string,
  deliveredUsers: Array<{ id: string; phone: string; name: string }>,
): Promise<void> {
  const summary = await getQuizDeliverySummary(dateStr);
  const nowIso = new Date().toISOString();
  const map: Record<string, DeliveredUserRecord> = { ...summary.deliveredMap };

  for (const u of deliveredUsers) {
    map[u.id] = { userId: u.id, phone: u.phone, name: u.name, sentAt: nowIso };
  }

  await supabaseAdmin.from('app_settings').upsert([
    { key: `sent_quiz_${dateStr}`, value: nowIso, updated_at: nowIso },
    { key: `sent_quiz_users_${dateStr}`, value: JSON.stringify(map), updated_at: nowIso },
    { key: 'last_sent_date', value: dateStr, updated_at: nowIso },
  ], { onConflict: 'key' });
}

/** Records that a broadcast ran for `dateStr`. */
export async function markQuizSentForDate(dateStr: string): Promise<void> {
  const nowIso = new Date().toISOString();
  await supabaseAdmin.from('app_settings').upsert([
    { key: `sent_quiz_${dateStr}`, value: nowIso, updated_at: nowIso },
    { key: 'last_sent_date', value: dateStr, updated_at: nowIso },
  ], { onConflict: 'key' });
}
