import fs from 'fs';
import os from 'os';
import path from 'path';
import { isSupabaseConfigured, createAdminSupabaseClient } from '@/lib/supabase/server';
import { hashMessengerPassword } from '@/lib/messenger/messengerAuth';

export type DeviceType = 'sim_mobile' | 'wifi_only' | 'desktop' | 'laptop';

export interface MessengerGroupRecord {
  id: string;
  name: string;
  description: string;
  is_private: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface MessengerUserRecord {
  id: string;
  display_name: string;
  login_id: string;
  password_hash: string;
  mobile_number: string;
  device_type: DeviceType;
  group_ids: string[];
  is_active: boolean;
  last_seen_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MessengerMessageRecord {
  id: string;
  room_id: string;
  sender_id: string;
  sender_name: string;
  body: string;
  is_encrypted: boolean;
  message_type: 'text' | 'image' | 'document' | 'system';
  file_name: string;
  file_mime: string;
  file_size: number;
  file_data: string;
  created_at: string;
}

export interface MessengerSignalRecord {
  id: string;
  call_id: string;
  room_id: string;
  from_user_id: string;
  from_user_name: string;
  to_user_id: string;
  signal_type: 'ring' | 'accept' | 'reject' | 'end' | 'offer' | 'answer' | 'ice' | 'merge_invite';
  call_mode: 'audio' | 'video' | 'group';
  payload: Record<string, unknown>;
  created_at: string;
}

export interface MessengerSettingsRecord {
  id: string;
  app_name: string;
  app_version: string;
  max_devices: number;
  strict_group_isolation: boolean;
  e2ee_enabled: boolean;
  allow_audio_call: boolean;
  allow_video_call: boolean;
  allow_screen_share: boolean;
  allow_file_share: boolean;
  allow_group_merge: boolean;
  max_file_mb: number;
  release_notes: string;
  updated_at: string;
}

export const MESSENGER_APK_PATH = '/downloads/ecreation-messenger.apk';
export const MESSENGER_MANIFEST_PATH = '/messenger-manifest.webmanifest';

export const DEFAULT_MESSENGER_SETTINGS: MessengerSettingsRecord = {
  id: 'default',
  app_name: 'Ecreation SecureComm',
  app_version: '1.1.0',
  max_devices: 10,
  strict_group_isolation: true,
  e2ee_enabled: true,
  allow_audio_call: true,
  allow_video_call: true,
  allow_screen_share: true,
  allow_file_share: true,
  allow_group_merge: true,
  max_file_mb: 10,
  release_notes:
    'v1.1.0 — Added Desktop & Laptop device login, expandable device limits, and strict Group-Wise Privatization.',
  updated_at: '2026-12-05T00:00:00.000Z'
};

interface LocalMessengerDb {
  groups: MessengerGroupRecord[];
  users: MessengerUserRecord[];
  messages: MessengerMessageRecord[];
  signals: MessengerSignalRecord[];
  settings: MessengerSettingsRecord;
}

const DATA_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), 'ecreation-messenger')
  : path.join(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'ecreation_messenger.json');

export interface MessengerStorageHealth {
  mode: 'supabase' | 'temporary_local';
  supabaseConfigured: boolean;
  warning: string | null;
}

export async function getMessengerStorageHealth(): Promise<MessengerStorageHealth> {
  if (!isSupabaseConfigured()) {
    return {
      mode: 'temporary_local',
      supabaseConfigured: false,
      warning:
        'Supabase environment variables are not configured on this deployment. Edits are stored in temporary serverless memory and may reset on refresh.'
    };
  }
  try {
    const supabase = createAdminSupabaseClient();
    const { error } = await supabase.from('messenger_users').select('id').limit(1);
    if (error) {
      return {
        mode: 'temporary_local',
        supabaseConfigured: true,
        warning: `Supabase table check failed (${error.message}). Run supabase/migrations/20261205_secure_messenger.sql in your Supabase SQL Editor so device updates persist permanently across refreshes.`
      };
    }
    return { mode: 'supabase', supabaseConfigured: true, warning: null };
  } catch (err) {
    return {
      mode: 'temporary_local',
      supabaseConfigured: true,
      warning: `Supabase connection error (${err instanceof Error ? err.message : 'unknown'}).`
    };
  }
}

function getDefaultGroups(): MessengerGroupRecord[] {
  const ts = '2026-12-05T00:00:00.000Z';
  return [
    {
      id: 'grp-core',
      name: 'Core Private Group',
      description: 'Primary private encrypted group for authorized mobiles & desktop.',
      is_private: true,
      is_active: true,
      created_at: ts,
      updated_at: ts
    },
    {
      id: 'grp-office',
      name: 'Office Desktop & Management',
      description: 'Private management channel isolated from other groups.',
      is_private: true,
      is_active: true,
      created_at: ts,
      updated_at: ts
    }
  ];
}

function getDefaultUsers(): MessengerUserRecord[] {
  const defaultHash = hashMessengerPassword('1234');
  const ts = '2026-12-05T00:00:00.000Z';
  return [
    {
      id: 'dev-1',
      display_name: 'Mobile 1 (Primary SIM)',
      login_id: 'phone1',
      password_hash: defaultHash,
      mobile_number: '+91 90000 00001',
      device_type: 'sim_mobile',
      group_ids: ['grp-core'],
      is_active: true,
      last_seen_at: null,
      created_at: ts,
      updated_at: ts
    },
    {
      id: 'dev-2',
      display_name: 'Mobile 2 (Secondary SIM)',
      login_id: 'phone2',
      password_hash: defaultHash,
      mobile_number: '+91 90000 00002',
      device_type: 'sim_mobile',
      group_ids: ['grp-core'],
      is_active: true,
      last_seen_at: null,
      created_at: ts,
      updated_at: ts
    },
    {
      id: 'dev-3',
      display_name: 'Mobile 3 (Wi-Fi Only / No SIM)',
      login_id: 'phone3',
      password_hash: defaultHash,
      mobile_number: '',
      device_type: 'wifi_only',
      group_ids: ['grp-core'],
      is_active: true,
      last_seen_at: null,
      created_at: ts,
      updated_at: ts
    },
    {
      id: 'dev-4',
      display_name: 'Office Desktop / Laptop',
      login_id: 'desktop1',
      password_hash: defaultHash,
      mobile_number: '',
      device_type: 'desktop',
      group_ids: ['grp-core', 'grp-office'],
      is_active: true,
      last_seen_at: null,
      created_at: ts,
      updated_at: ts
    }
  ];
}

function normalizeUserRecord(u: Partial<MessengerUserRecord>): MessengerUserRecord {
  const rawGroups = Array.isArray(u.group_ids) ? u.group_ids.filter(Boolean) : ['grp-core'];
  return {
    id: u.id || `dev-${Date.now()}`,
    display_name: u.display_name || 'Authorized Device',
    login_id: (u.login_id || '').trim().toLowerCase(),
    password_hash: u.password_hash || '',
    mobile_number: u.mobile_number || '',
    device_type: (['sim_mobile', 'wifi_only', 'desktop', 'laptop'].includes(u.device_type || '')
      ? u.device_type
      : 'sim_mobile') as DeviceType,
    group_ids: rawGroups.length > 0 ? Array.from(new Set(rawGroups)) : ['grp-core'],
    is_active: u.is_active ?? true,
    last_seen_at: u.last_seen_at || null,
    created_at: u.created_at || new Date().toISOString(),
    updated_at: u.updated_at || new Date().toISOString()
  };
}

let memoryDb: LocalMessengerDb | null = null;

function readLocalDb(): LocalMessengerDb {
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<LocalMessengerDb>;
      memoryDb = {
        groups: Array.isArray(parsed.groups) && parsed.groups.length > 0 ? parsed.groups : getDefaultGroups(),
        users:
          Array.isArray(parsed.users) && parsed.users.length > 0
            ? parsed.users.map(normalizeUserRecord)
            : getDefaultUsers(),
        messages: Array.isArray(parsed.messages) ? parsed.messages : [],
        signals: Array.isArray(parsed.signals) ? parsed.signals : [],
        settings: parsed.settings
          ? { ...DEFAULT_MESSENGER_SETTINGS, ...parsed.settings }
          : DEFAULT_MESSENGER_SETTINGS
      };
      return memoryDb;
    }
  } catch {
    // ignore read-only FS
  }

  if (!memoryDb) {
    memoryDb = {
      groups: getDefaultGroups(),
      users: getDefaultUsers(),
      messages: [],
      signals: [],
      settings: DEFAULT_MESSENGER_SETTINGS
    };
    writeLocalDb(memoryDb);
  }
  return memoryDb;
}

function writeLocalDb(db: LocalMessengerDb) {
  memoryDb = db;
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf-8');
  } catch {
    // Vercel serverless filesystem is read-only; Supabase handles durable persistence
  }
}

// ==================== GROUP PRIVATIZATION HELPERS ====================
export function usersShareGroup(
  a: Pick<MessengerUserRecord, 'group_ids'>,
  b: Pick<MessengerUserRecord, 'group_ids'>,
  activeGroupIds: Set<string>
): boolean {
  const aGroups = (a.group_ids || []).filter((gid) => activeGroupIds.has(gid));
  const bSet = new Set((b.group_ids || []).filter((gid) => activeGroupIds.has(gid)));
  return aGroups.some((gid) => bSet.has(gid));
}

export function getSharedGroupIds(
  a: Pick<MessengerUserRecord, 'group_ids'>,
  b: Pick<MessengerUserRecord, 'group_ids'>,
  activeGroupIds: Set<string>
): string[] {
  const bSet = new Set((b.group_ids || []).filter((gid) => activeGroupIds.has(gid)));
  return (a.group_ids || []).filter((gid) => activeGroupIds.has(gid) && bSet.has(gid));
}

// ==================== GROUPS ====================
export async function listMessengerGroups(): Promise<MessengerGroupRecord[]> {
  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminSupabaseClient();
      const { data, error } = await supabase
        .from('messenger_groups')
        .select('*')
        .order('created_at', { ascending: true });
      if (!error && Array.isArray(data) && data.length > 0) {
        return data as MessengerGroupRecord[];
      }
    } catch {
      // fallback
    }
  }
  return readLocalDb().groups;
}

export async function upsertMessengerGroup(group: MessengerGroupRecord): Promise<MessengerGroupRecord> {
  const record: MessengerGroupRecord = {
    ...group,
    name: group.name.trim(),
    description: (group.description || '').trim(),
    updated_at: new Date().toISOString()
  };

  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminSupabaseClient();
      await supabase.from('messenger_groups').upsert([record], { onConflict: 'id' });
    } catch (err) {
      console.error('[Supabase upsert messenger_groups]', err);
    }
  }

  const db = readLocalDb();
  const idx = db.groups.findIndex((g) => g.id === record.id);
  if (idx >= 0) db.groups[idx] = record;
  else db.groups.push(record);
  writeLocalDb(db);
  return record;
}

export async function deleteMessengerGroup(groupId: string): Promise<boolean> {
  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminSupabaseClient();
      await supabase.from('messenger_groups').delete().eq('id', groupId);
    } catch {
      // fallback
    }
  }
  const db = readLocalDb();
  db.groups = db.groups.filter((g) => g.id !== groupId);
  db.users = db.users.map((u) => ({
    ...u,
    group_ids: u.group_ids.filter((gid) => gid !== groupId)
  }));
  writeLocalDb(db);
  return true;
}

// ==================== USERS ====================
export async function listMessengerUsers(): Promise<MessengerUserRecord[]> {
  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminSupabaseClient();
      const { data, error } = await supabase
        .from('messenger_users')
        .select('*')
        .order('created_at', { ascending: true });
      if (!error && Array.isArray(data) && data.length > 0) {
        return (data as Partial<MessengerUserRecord>[]).map(normalizeUserRecord);
      }
    } catch {
      // fallback
    }
  }
  return readLocalDb().users;
}

export async function findMessengerUserByLoginId(loginId: string): Promise<MessengerUserRecord | null> {
  const clean = loginId.trim().toLowerCase();
  const users = await listMessengerUsers();
  return (
    users.find(
      (u) =>
        u.login_id.toLowerCase() === clean ||
        (u.mobile_number &&
          u.mobile_number.replace(/\D/g, '') === clean.replace(/\D/g, '') &&
          clean.replace(/\D/g, '').length >= 10)
    ) || null
  );
}

export async function upsertMessengerUser(
  user: MessengerUserRecord
): Promise<{ record: MessengerUserRecord; persistedToSupabase: boolean; error?: string }> {
  const record: MessengerUserRecord = normalizeUserRecord({
    ...user,
    login_id: user.login_id.trim().toLowerCase(),
    updated_at: new Date().toISOString()
  });

  const db = readLocalDb();
  const idx = db.users.findIndex((u) => u.id === record.id);
  if (idx >= 0) db.users[idx] = record;
  else db.users.push(record);
  writeLocalDb(db);

  let persistedToSupabase = false;
  let errorMsg: string | undefined;

  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminSupabaseClient();
      // If table exists but is empty, seed all current devices + this update together so defaults aren't lost
      const { data: existingRows, error: checkErr } = await supabase
        .from('messenger_users')
        .select('id')
        .limit(1);

      if (checkErr) {
        errorMsg = checkErr.message;
      } else {
        const rowsToUpsert = !existingRows || existingRows.length === 0 ? db.users : [record];
        const { error: upsertErr } = await supabase
          .from('messenger_users')
          .upsert(rowsToUpsert, { onConflict: 'id' });

        if (upsertErr && upsertErr.message.includes('group_ids')) {
          // Graceful fallback if DB still has v1.0.0 schema without group_ids column
          const legacyRows = rowsToUpsert.map((r) => {
            const copy = { ...r } as Record<string, unknown>;
            delete copy.group_ids;
            return copy;
          });
          const { error: retryErr } = await supabase
            .from('messenger_users')
            .upsert(legacyRows, { onConflict: 'id' });
          if (retryErr) errorMsg = retryErr.message;
          else persistedToSupabase = true;
        } else if (upsertErr) {
          errorMsg = upsertErr.message;
        } else {
          persistedToSupabase = true;
        }
      }
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Supabase write failed';
      console.error('[Supabase upsert messenger_users]', err);
    }
  }

  return { record, persistedToSupabase, error: errorMsg };
}

export async function deleteMessengerUser(id: string): Promise<boolean> {
  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminSupabaseClient();
      await supabase.from('messenger_users').delete().eq('id', id);
    } catch {
      // fallback
    }
  }
  const db = readLocalDb();
  db.users = db.users.filter((u) => u.id !== id);
  writeLocalDb(db);
  return true;
}

export async function touchMessengerUserPresence(userId: string): Promise<void> {
  const now = new Date().toISOString();
  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminSupabaseClient();
      await supabase.from('messenger_users').update({ last_seen_at: now }).eq('id', userId);
    } catch {
      // ignore
    }
  }
  const db = readLocalDb();
  db.users = db.users.map((u) => (u.id === userId ? { ...u, last_seen_at: now } : u));
  writeLocalDb(db);
}

// ==================== MESSAGES ====================
export async function listRoomMessages(roomId: string, afterIso?: string): Promise<MessengerMessageRecord[]> {
  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminSupabaseClient();
      let q = supabase
        .from('messenger_messages')
        .select('*')
        .eq('room_id', roomId)
        .order('created_at', { ascending: true })
        .limit(120);
      if (afterIso) q = q.gt('created_at', afterIso);
      const { data, error } = await q;
      if (!error && Array.isArray(data)) {
        return data as MessengerMessageRecord[];
      }
    } catch {
      // fallback
    }
  }
  const db = readLocalDb();
  return db.messages
    .filter((m) => m.room_id === roomId && (!afterIso || m.created_at > afterIso))
    .slice(-120);
}

export async function addMessengerMessage(msg: MessengerMessageRecord): Promise<MessengerMessageRecord> {
  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminSupabaseClient();
      await supabase.from('messenger_messages').insert([msg]);
    } catch (err) {
      console.error('[Supabase insert messenger_messages]', err);
    }
  }
  const db = readLocalDb();
  if (!db.messages.some((m) => m.id === msg.id)) {
    db.messages.push(msg);
    if (db.messages.length > 500) db.messages = db.messages.slice(-500);
    writeLocalDb(db);
  }
  return msg;
}

// ==================== WEBRTC SIGNALS & INCOMING CALLS ====================
export async function pushMessengerSignal(sig: MessengerSignalRecord): Promise<MessengerSignalRecord> {
  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminSupabaseClient();
      await supabase.from('messenger_signals').insert([sig]);
    } catch (err) {
      console.error('[Supabase insert messenger_signals]', err);
    }
  }
  const db = readLocalDb();
  db.signals.push(sig);
  const cutoff = new Date(Date.now() - 120000).toISOString();
  db.signals = db.signals.filter((s) => s.created_at >= cutoff);
  writeLocalDb(db);
  return sig;
}

export async function pollMessengerSignals(
  userId: string,
  allowedTargets: string[],
  afterIso?: string
): Promise<MessengerSignalRecord[]> {
  const cutoff = afterIso || new Date(Date.now() - 35000).toISOString();
  const targets = Array.from(new Set([userId, ...allowedTargets]));
  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminSupabaseClient();
      const { data, error } = await supabase
        .from('messenger_signals')
        .select('*')
        .in('to_user_id', targets)
        .neq('from_user_id', userId)
        .gt('created_at', cutoff)
        .order('created_at', { ascending: true })
        .limit(60);
      if (!error && Array.isArray(data)) {
        return data as MessengerSignalRecord[];
      }
    } catch {
      // fallback
    }
  }
  const targetSet = new Set(targets);
  const db = readLocalDb();
  return db.signals.filter(
    (s) =>
      targetSet.has(s.to_user_id) &&
      s.from_user_id !== userId &&
      s.created_at > cutoff
  );
}

// ==================== SETTINGS ====================
export async function loadMessengerSettings(): Promise<MessengerSettingsRecord> {
  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminSupabaseClient();
      const { data, error } = await supabase
        .from('messenger_settings')
        .select('*')
        .eq('id', 'default')
        .single();
      if (!error && data) {
        return { ...DEFAULT_MESSENGER_SETTINGS, ...(data as Partial<MessengerSettingsRecord>), id: 'default' };
      }
    } catch {
      // fallback
    }
  }
  return readLocalDb().settings;
}

export async function saveMessengerSettings(
  cfg: Partial<MessengerSettingsRecord>
): Promise<MessengerSettingsRecord> {
  const current = await loadMessengerSettings();
  const updated: MessengerSettingsRecord = {
    ...current,
    ...cfg,
    id: 'default',
    updated_at: new Date().toISOString()
  };

  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminSupabaseClient();
      await supabase.from('messenger_settings').upsert([updated], { onConflict: 'id' });
    } catch (err) {
      console.error('[Supabase upsert messenger_settings]', err);
    }
  }

  const db = readLocalDb();
  db.settings = updated;
  writeLocalDb(db);
  return updated;
}
