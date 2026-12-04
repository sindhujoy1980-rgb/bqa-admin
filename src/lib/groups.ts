import { randomUUID } from 'crypto';
import { supabaseAdmin } from './supabase';

export type CustomGroup = {
  id: string;
  name: string;
  description: string;
  memberIds: string[];
  createdAt: string;
  updatedAt: string;
};

const GROUPS_KEY = 'custom_groups';

function parseGroups(raw: unknown): CustomGroup[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((g): g is Record<string, unknown> => Boolean(g && typeof g === 'object' && typeof g.id === 'string' && typeof g.name === 'string'))
      .map(g => ({
        id: String(g.id),
        name: String(g.name),
        description: typeof g.description === 'string' ? g.description : '',
        memberIds: Array.isArray(g.memberIds) ? Array.from(new Set(g.memberIds.map(String))) : [],
        createdAt: typeof g.createdAt === 'string' ? g.createdAt : new Date().toISOString(),
        updatedAt: typeof g.updatedAt === 'string' ? g.updatedAt : new Date().toISOString(),
      }));
  } catch {
    return [];
  }
}

export async function getGroups(): Promise<CustomGroup[]> {
  const { data } = await supabaseAdmin
    .from('app_settings')
    .select('value')
    .eq('key', GROUPS_KEY)
    .maybeSingle();

  return parseGroups(data?.value);
}

export async function saveGroups(groups: CustomGroup[]): Promise<void> {
  const nowIso = new Date().toISOString();
  const { error } = await supabaseAdmin
    .from('app_settings')
    .upsert(
      { key: GROUPS_KEY, value: JSON.stringify(groups), updated_at: nowIso },
      { onConflict: 'key' }
    );
  if (error) {
    throw new Error(`Failed saving custom groups: ${error.message}`);
  }
}

export async function createGroup(input: {
  name: string;
  description?: string;
  memberIds?: string[];
}): Promise<CustomGroup> {
  const trimmedName = input.name.trim();
  if (!trimmedName) throw new Error('Group name is required.');

  const groups = await getGroups();
  if (groups.some(g => g.name.toLowerCase() === trimmedName.toLowerCase())) {
    throw new Error(`A group named "${trimmedName}" already exists.`);
  }

  const nowIso = new Date().toISOString();
  const group: CustomGroup = {
    id: randomUUID(),
    name: trimmedName,
    description: (input.description || '').trim(),
    memberIds: Array.from(new Set((input.memberIds || []).map(String).filter(Boolean))),
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  groups.push(group);
  await saveGroups(groups);
  return group;
}

export async function updateGroup(
  id: string,
  patch: { name?: string; description?: string; memberIds?: string[] },
): Promise<CustomGroup | null> {
  const groups = await getGroups();
  const idx = groups.findIndex(g => g.id === id);
  if (idx === -1) return null;

  const current = groups[idx];
  const nextName = patch.name !== undefined ? patch.name.trim() : current.name;
  if (!nextName) throw new Error('Group name cannot be empty.');
  if (groups.some(g => g.id !== id && g.name.toLowerCase() === nextName.toLowerCase())) {
    throw new Error(`Another group named "${nextName}" already exists.`);
  }

  const updated: CustomGroup = {
    ...current,
    name: nextName,
    description: patch.description !== undefined ? patch.description.trim() : current.description,
    memberIds: patch.memberIds !== undefined
      ? Array.from(new Set(patch.memberIds.map(String).filter(Boolean)))
      : current.memberIds,
    updatedAt: new Date().toISOString(),
  };

  groups[idx] = updated;
  await saveGroups(groups);
  return updated;
}

export async function deleteGroup(id: string): Promise<boolean> {
  const groups = await getGroups();
  const filtered = groups.filter(g => g.id !== id);
  if (filtered.length === groups.length) return false;
  await saveGroups(filtered);
  return true;
}

export async function assignUserToGroups(userId: string, targetGroupIds: string[]): Promise<void> {
  const targetSet = new Set(targetGroupIds.map(String));
  const groups = await getGroups();
  let changed = false;
  const nowIso = new Date().toISOString();

  const updated = groups.map(g => {
    const isMember = g.memberIds.includes(userId);
    const shouldBeMember = targetSet.has(g.id);
    if (isMember === shouldBeMember) return g;
    changed = true;
    const memberIds = shouldBeMember
      ? [...g.memberIds, userId]
      : g.memberIds.filter(id => id !== userId);
    return { ...g, memberIds, updatedAt: nowIso };
  });

  if (changed) {
    await saveGroups(updated);
  }
}
