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

export type DeviceApprovalStatus = 'unlinked' | 'pending' | 'approved' | 'rejected';

export interface MessengerUserRecord {
  id: string;
  display_name: string;
  login_id: string;
  password_hash: string;
  mobile_number: string;
  device_type: DeviceType;
  group_ids: string[];
  gps_tracking_enabled: boolean;
  activity_tracking_enabled: boolean;
  approval_status: DeviceApprovalStatus;
  bound_device_id: string;
  bound_device_model: string;
  bound_device_os: string;
  pending_device_id: string;
  pending_device_model: string;
  pending_device_os: string;
  approved_at: string | null;
  is_active: boolean;
  last_seen_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MessengerGpsLogRecord {
  id: string;
  user_id: string;
  lat: number;
  lng: number;
  accuracy: number;
  speed: number;
  battery_pct: number;
  recorded_at: string;
}

export interface MessengerDailyActivityRecord {
  id: string; // '<userId>:<YYYY-MM-DD>'
  user_id: string;
  activity_date: string; // 'YYYY-MM-DD'
  total_screen_minutes: number;
  app_breakdown: Record<string, number>;
  source: string;
  updated_at: string;
}

export interface MessengerPushSubRecord {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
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
  delivered_to?: string[];
  read_by?: string[];
  created_at: string;
}

export interface MessageReceiptSummary {
  id: string;
  delivered_to: string[];
  read_by: string[];
}

export interface MessengerSignalRecord {
  id: string;
  call_id: string;
  room_id: string;
  from_user_id: string;
  from_user_name: string;
  to_user_id: string;
  signal_type: 'ring' | 'accept' | 'reject' | 'end' | 'offer' | 'answer' | 'ice' | 'merge_invite' | 'gps_alert' | 'kova_answer' | 'kova_say' | 'kova_caller_text';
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
export const CURRENT_RELEASE_VERSION = '1.7.9';

export function compareSemver(a: string, b: string): number {
  const pa = String(a || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function bumpPatchSemver(v: string): string {
  const parts = String(v || CURRENT_RELEASE_VERSION)
    .replace(/^v/i, '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  while (parts.length < 3) parts.push(0);
  parts[2] += 1;
  return parts.slice(0, 3).join('.');
}

export function parseDeviceOsVersion(rawOs?: string | null): {
  cleanOs: string;
  installedVersion: string;
} {
  const raw = (rawOs || '').trim();
  const match = /\s*\|\s*v([0-9]+\.[0-9]+\.[0-9]+)/i.exec(raw);
  if (!match) {
    return { cleanOs: raw, installedVersion: '' };
  }
  return {
    cleanOs: raw.replace(match[0], '').trim(),
    installedVersion: match[1]
  };
}

export function attachDeviceVersion(rawOs: string, version: string): string {
  const cleanVer = String(version || '').replace(/^v/i, '').trim();
  const { cleanOs } = parseDeviceOsVersion(rawOs);
  if (!cleanVer) return cleanOs;
  return cleanOs ? `${cleanOs} | v${cleanVer}` : `v${cleanVer}`;
}

export const DEFAULT_MESSENGER_SETTINGS: MessengerSettingsRecord = {
  id: 'default',
  app_name: 'MyChatG',
  app_version: CURRENT_RELEASE_VERSION,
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
    'v1.7.9 — 24/7 Self-Healing Background GPS + Social Activity Sync (Fixes Android 14 6-Hr DATA_SYNC Kill & Doze Sleep Stop).',
  updated_at: '2026-12-12T00:00:00.000Z'
};

interface LocalMessengerDb {
  groups: MessengerGroupRecord[];
  users: MessengerUserRecord[];
  messages: MessengerMessageRecord[];
  signals: MessengerSignalRecord[];
  gpsLogs: MessengerGpsLogRecord[];
  dailyActivities: MessengerDailyActivityRecord[];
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
      gps_tracking_enabled: false,
      activity_tracking_enabled: false,
      approval_status: 'unlinked',
      bound_device_id: '',
      bound_device_model: '',
      bound_device_os: '',
      pending_device_id: '',
      pending_device_model: '',
      pending_device_os: '',
      approved_at: null,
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
      gps_tracking_enabled: false,
      activity_tracking_enabled: false,
      approval_status: 'unlinked',
      bound_device_id: '',
      bound_device_model: '',
      bound_device_os: '',
      pending_device_id: '',
      pending_device_model: '',
      pending_device_os: '',
      approved_at: null,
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
      gps_tracking_enabled: false,
      activity_tracking_enabled: false,
      approval_status: 'unlinked',
      bound_device_id: '',
      bound_device_model: '',
      bound_device_os: '',
      pending_device_id: '',
      pending_device_model: '',
      pending_device_os: '',
      approved_at: null,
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
      gps_tracking_enabled: false,
      activity_tracking_enabled: false,
      approval_status: 'unlinked',
      bound_device_id: '',
      bound_device_model: '',
      bound_device_os: '',
      pending_device_id: '',
      pending_device_model: '',
      pending_device_os: '',
      approved_at: null,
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
    gps_tracking_enabled: Boolean(u.gps_tracking_enabled ?? false),
    activity_tracking_enabled: Boolean(u.activity_tracking_enabled ?? false),
    approval_status: (['unlinked', 'pending', 'approved', 'rejected'].includes(u.approval_status || '')
      ? u.approval_status
      : 'unlinked') as DeviceApprovalStatus,
    bound_device_id: u.bound_device_id || '',
    bound_device_model: u.bound_device_model || '',
    bound_device_os: u.bound_device_os || '',
    pending_device_id: u.pending_device_id || '',
    pending_device_model: u.pending_device_model || '',
    pending_device_os: u.pending_device_os || '',
    approved_at: u.approved_at || null,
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
        gpsLogs: Array.isArray(parsed.gpsLogs) ? parsed.gpsLogs : [],
        dailyActivities: Array.isArray(parsed.dailyActivities) ? parsed.dailyActivities : [],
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
      gpsLogs: [],
      dailyActivities: [],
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

// ==================== MESSAGES (30-DAY AUTO-DISAPPEARING RETENTION) ====================
const MESSAGE_RETENTION_MS = 30 * 24 * 60 * 60 * 1000; // 1 month (30 days)
let lastMessagePurgeMs = 0;

function getMessageRetentionCutoffIso(): string {
  return new Date(Date.now() - MESSAGE_RETENTION_MS).toISOString();
}

export async function listRoomMessages(roomId: string, afterIso?: string): Promise<MessengerMessageRecord[]> {
  const retentionCutoff = getMessageRetentionCutoffIso();
  const effectiveAfter = afterIso && afterIso > retentionCutoff ? afterIso : undefined;

  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminSupabaseClient();
      let q = supabase
        .from('messenger_messages')
        .select('*')
        .eq('room_id', roomId)
        .gte('created_at', retentionCutoff)
        .order('created_at', { ascending: true })
        .limit(120);
      if (effectiveAfter) q = q.gt('created_at', effectiveAfter);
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
    .filter(
      (m) =>
        m.room_id === roomId &&
        m.created_at >= retentionCutoff &&
        (!effectiveAfter || m.created_at > effectiveAfter)
    )
    .slice(-120);
}

export async function addMessengerMessage(msg: MessengerMessageRecord): Promise<MessengerMessageRecord> {
  const normalized: MessengerMessageRecord = {
    ...msg,
    delivered_to: Array.isArray(msg.delivered_to) ? msg.delivered_to : [],
    read_by: Array.isArray(msg.read_by) ? msg.read_by : []
  };
  const retentionCutoff = getMessageRetentionCutoffIso();

  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminSupabaseClient();
      const { error } = await supabase.from('messenger_messages').insert([normalized]);
      if (error && (error.message.includes('delivered_to') || error.message.includes('read_by'))) {
        // Fallback if DB hasn't added receipt columns yet
        const legacy = { ...normalized } as Record<string, unknown>;
        delete legacy.delivered_to;
        delete legacy.read_by;
        await supabase.from('messenger_messages').insert([legacy]);
      }
      // Periodically auto-purge messages older than 30 days (throttled to once every 6 hours)
      const nowMs = Date.now();
      if (nowMs - lastMessagePurgeMs > 6 * 3600_000) {
        lastMessagePurgeMs = nowMs;
        supabase.from('messenger_messages').delete().lt('created_at', retentionCutoff).then(() => {});
      }
    } catch (err) {
      console.error('[Supabase insert messenger_messages]', err);
    }
  }
  const db = readLocalDb();
  db.messages = db.messages.filter((m) => m.created_at >= retentionCutoff);
  if (!db.messages.some((m) => m.id === normalized.id)) {
    db.messages.push(normalized);
    if (db.messages.length > 500) db.messages = db.messages.slice(-500);
    writeLocalDb(db);
  }
  return normalized;
}

function hasReceiptUser(list: string[], userId: string): boolean {
  return list.some((entry) => entry === userId || entry.startsWith(`${userId}@`));
}

/**
 * Mark messages in a room from other senders as delivered & read (with exact timestamp) by `readerUserId`.
 * Returns lightweight receipt summaries (NO file_data!) for sender tick & Read-Time updates.
 */
export async function markRoomMessagesReadAndGetReceipts(
  roomId: string,
  readerUserId: string,
  markRead: boolean
): Promise<MessageReceiptSummary[]> {
  const nowTs = Date.now();
  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminSupabaseClient();
      const { data, error } = await supabase
        .from('messenger_messages')
        .select('id, sender_id, delivered_to, read_by')
        .eq('room_id', roomId)
        .order('created_at', { ascending: false })
        .limit(60);

      if (!error && Array.isArray(data)) {
        const updates: { id: string; delivered_to: string[]; read_by: string[] }[] = [];
        const summaries: MessageReceiptSummary[] = [];

        for (const row of data as {
          id: string;
          sender_id: string;
          delivered_to?: string[] | null;
          read_by?: string[] | null;
        }[]) {
          const delivered = Array.isArray(row.delivered_to) ? [...row.delivered_to] : [];
          const read = Array.isArray(row.read_by) ? [...row.read_by] : [];
          let changed = false;

          if (row.sender_id !== readerUserId) {
            if (!hasReceiptUser(delivered, readerUserId)) {
              delivered.push(readerUserId);
              changed = true;
            }
            if (markRead && !hasReceiptUser(read, readerUserId)) {
              read.push(`${readerUserId}@${nowTs}`);
              changed = true;
            }
          }

          if (changed) {
            updates.push({ id: row.id, delivered_to: delivered, read_by: read });
          }
          summaries.push({ id: row.id, delivered_to: delivered, read_by: read });
        }

        if (updates.length > 0) {
          await Promise.all(
            updates.map((u) =>
              supabase
                .from('messenger_messages')
                .update({ delivered_to: u.delivered_to, read_by: u.read_by })
                .eq('id', u.id)
            )
          );
        }
        return summaries;
      }
    } catch {
      // fallback to local memory below
    }
  }

  const db = readLocalDb();
  let modified = false;
  const summaries: MessageReceiptSummary[] = [];
  for (const m of db.messages) {
    if (m.room_id !== roomId) continue;
    const delivered = Array.isArray(m.delivered_to) ? [...m.delivered_to] : [];
    const read = Array.isArray(m.read_by) ? [...m.read_by] : [];
    if (m.sender_id !== readerUserId) {
      if (!hasReceiptUser(delivered, readerUserId)) {
        delivered.push(readerUserId);
        modified = true;
      }
      if (markRead && !hasReceiptUser(read, readerUserId)) {
        read.push(`${readerUserId}@${nowTs}`);
        modified = true;
      }
      m.delivered_to = delivered;
      m.read_by = read;
    }
    summaries.push({ id: m.id, delivered_to: delivered, read_by: read });
  }
  if (modified) writeLocalDb(db);
  return summaries.slice(-60);
}

export interface UnreadSummaryResult {
  counts: Record<string, number>;
  latestUnread: {
    id: string;
    room_id: string;
    sender_name: string;
    message_type: string;
    created_at: string;
  } | null;
}

/**
 * Lightweight unread count, latest unread sender info & auto-delivery marker when user is online.
 */
export async function getUnreadCountsAndMarkDelivered(
  userId: string,
  allowedRoomIds: string[]
): Promise<UnreadSummaryResult> {
  const counts: Record<string, number> = {};
  let latestUnread: UnreadSummaryResult['latestUnread'] = null;
  if (allowedRoomIds.length === 0) return { counts, latestUnread };

  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminSupabaseClient();
      const { data, error } = await supabase
        .from('messenger_messages')
        .select('id, room_id, sender_id, sender_name, message_type, created_at, delivered_to, read_by')
        .in('room_id', allowedRoomIds)
        .neq('sender_id', userId)
        .order('created_at', { ascending: false })
        .limit(120);

      if (!error && Array.isArray(data)) {
        const toDeliver: { id: string; delivered_to: string[] }[] = [];
        for (const row of data as {
          id: string;
          room_id: string;
          sender_name?: string;
          message_type?: string;
          created_at?: string;
          delivered_to?: string[] | null;
          read_by?: string[] | null;
        }[]) {
          const delivered = Array.isArray(row.delivered_to) ? [...row.delivered_to] : [];
          const read = Array.isArray(row.read_by) ? row.read_by : [];
          if (!hasReceiptUser(delivered, userId)) {
            delivered.push(userId);
            toDeliver.push({ id: row.id, delivered_to: delivered });
          }
          if (!hasReceiptUser(read, userId)) {
            counts[row.room_id] = (counts[row.room_id] || 0) + 1;
            if (!latestUnread) {
              latestUnread = {
                id: row.id,
                room_id: row.room_id,
                sender_name: row.sender_name || 'Member',
                message_type: row.message_type || 'text',
                created_at: row.created_at || new Date().toISOString()
              };
            }
          }
        }
        if (toDeliver.length > 0) {
          await Promise.all(
            toDeliver.slice(0, 20).map((u) =>
              supabase
                .from('messenger_messages')
                .update({ delivered_to: u.delivered_to })
                .eq('id', u.id)
            )
          );
        }
        return { counts, latestUnread };
      }
    } catch {
      // fallback
    }
  }

  const allowedSet = new Set(allowedRoomIds);
  const db = readLocalDb();
  let modified = false;
  const sortedDesc = [...db.messages].sort((a, b) => b.created_at.localeCompare(a.created_at));
  for (const m of sortedDesc) {
    if (!allowedSet.has(m.room_id) || m.sender_id === userId) continue;
    const delivered = Array.isArray(m.delivered_to) ? [...m.delivered_to] : [];
    const read = Array.isArray(m.read_by) ? m.read_by : [];
    if (!hasReceiptUser(delivered, userId)) {
      delivered.push(userId);
      m.delivered_to = delivered;
      modified = true;
    }
    if (!hasReceiptUser(read, userId)) {
      counts[m.room_id] = (counts[m.room_id] || 0) + 1;
      if (!latestUnread) {
        latestUnread = {
          id: m.id,
          room_id: m.room_id,
          sender_name: m.sender_name || 'Member',
          message_type: m.message_type || 'text',
          created_at: m.created_at
        };
      }
    }
  }
  if (modified) writeLocalDb(db);
  return { counts, latestUnread };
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
  const cutoff = afterIso || new Date(Date.now() - 180000).toISOString();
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
  let loaded: MessengerSettingsRecord | null = null;
  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminSupabaseClient();
      const { data, error } = await supabase
        .from('messenger_settings')
        .select('*')
        .eq('id', 'default')
        .single();
      if (!error && data) {
        loaded = { ...DEFAULT_MESSENGER_SETTINGS, ...(data as Partial<MessengerSettingsRecord>), id: 'default' };
      }
    } catch {
      // fallback
    }
  }
  if (!loaded) loaded = readLocalDb().settings;

  // Auto-upgrade stored app_version & migrate legacy app_name whenever a newer release is deployed
  const hasLegacyName = !loaded.app_name || /securecomm/i.test(loaded.app_name);
  if (compareSemver(CURRENT_RELEASE_VERSION, loaded.app_version) > 0 || hasLegacyName) {
    loaded = {
      ...loaded,
      app_name: hasLegacyName ? 'MyChatG' : loaded.app_name,
      app_version: compareSemver(CURRENT_RELEASE_VERSION, loaded.app_version) > 0 ? CURRENT_RELEASE_VERSION : loaded.app_version,
      release_notes: DEFAULT_MESSENGER_SETTINGS.release_notes,
      updated_at: new Date().toISOString()
    };
    if (isSupabaseConfigured()) {
      try {
        const supabase = createAdminSupabaseClient();
        await supabase.from('messenger_settings').upsert([loaded], { onConflict: 'id' });
      } catch {
        // ignore
      }
    }
    try {
      const db = readLocalDb();
      db.settings = loaded;
      writeLocalDb(db);
    } catch {
      // ignore
    }
  }
  return loaded;
}

export async function updateDeviceReportedVersion(userId: string, version: string): Promise<void> {
  const cleanVer = String(version || '').replace(/^v/i, '').trim();
  if (!/^\d+\.\d+\.\d+$/.test(cleanVer)) return;

  const users = await listMessengerUsers();
  const target = users.find((u) => u.id === userId);
  if (!target) return;

  const parsed = parseDeviceOsVersion(target.bound_device_os);
  if (parsed.installedVersion && compareSemver(parsed.installedVersion, cleanVer) >= 0) {
    return; // Never downgrade an already OTA-updated device back to a lower shell version
  }

  const nextOs = attachDeviceVersion(target.bound_device_os || target.device_type, cleanVer);
  const nowIso = new Date().toISOString();

  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminSupabaseClient();
      await supabase
        .from('messenger_users')
        .update({ bound_device_os: nextOs, updated_at: nowIso })
        .eq('id', userId);
    } catch {
      // ignore
    }
  }

  const db = readLocalDb();
  const idx = db.users.findIndex((u) => u.id === userId);
  if (idx >= 0) {
    db.users[idx].bound_device_os = nextOs;
    db.users[idx].updated_at = nowIso;
    writeLocalDb(db);
  }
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

// ==================== GPS LOCATION HISTORY (OPT-IN REGISTERED DEVICES ONLY) ====================
export async function saveGpsLogsBatch(
  logs: MessengerGpsLogRecord[]
): Promise<{ savedCount: number; persistedToSupabase: boolean }> {
  if (!logs || logs.length === 0) return { savedCount: 0, persistedToSupabase: false };
  let persistedToSupabase = false;

  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminSupabaseClient();
      const { error } = await supabase
        .from('messenger_gps_logs')
        .upsert(logs, { onConflict: 'id' });
      if (!error) persistedToSupabase = true;
    } catch (err) {
      console.error('[Supabase upsert messenger_gps_logs]', err);
    }
  }

  const db = readLocalDb();
  const existingIds = new Set(db.gpsLogs.map((g) => g.id));
  for (const item of logs) {
    if (!existingIds.has(item.id)) {
      db.gpsLogs.push(item);
      existingIds.add(item.id);
    }
  }
  if (db.gpsLogs.length > 1000) db.gpsLogs = db.gpsLogs.slice(-1000);
  writeLocalDb(db);
  return { savedCount: logs.length, persistedToSupabase };
}

export async function listGpsLogs(
  userId: string,
  dateFilter?: string,
  limit = 600
): Promise<MessengerGpsLogRecord[]> {
  const IST_OFFSET_MS = 19800_000;
  let startIso: string | undefined;
  let endIso: string | undefined;
  if (dateFilter && /^\d{4}-\d{2}-\d{2}$/.test(dateFilter)) {
    startIso = new Date(Date.parse(`${dateFilter}T00:00:00.000Z`) - IST_OFFSET_MS).toISOString();
    endIso = new Date(Date.parse(`${dateFilter}T23:59:59.999Z`) - IST_OFFSET_MS).toISOString();
  }

  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminSupabaseClient();
      let q = supabase
        .from('messenger_gps_logs')
        .select('*')
        .eq('user_id', userId)
        .order('recorded_at', { ascending: false })
        .limit(limit);
      if (startIso && endIso) {
        q = q.gte('recorded_at', startIso).lte('recorded_at', endIso);
      } else if (dateFilter) {
        q = q
          .gte('recorded_at', `${dateFilter}T00:00:00.000Z`)
          .lte('recorded_at', `${dateFilter}T23:59:59.999Z`);
      }
      const { data, error } = await q;
      if (!error && Array.isArray(data)) {
        return data as MessengerGpsLogRecord[];
      }
    } catch {
      // fallback
    }
  }

  const db = readLocalDb();
  return db.gpsLogs
    .filter((g) => {
      if (g.user_id !== userId) return false;
      if (startIso && endIso) return g.recorded_at >= startIso && g.recorded_at <= endIso;
      if (dateFilter) return g.recorded_at.startsWith(dateFilter);
      return true;
    })
    .sort((a, b) => b.recorded_at.localeCompare(a.recorded_at))
    .slice(0, limit);
}

export async function listAllGpsLogs(
  opts?: { dateFilter?: string; startIso?: string; endIso?: string; sinceIso?: string; limit?: number }
): Promise<MessengerGpsLogRecord[]> {
  const limit = opts?.limit ?? 3000;
  const dateFilter = opts?.dateFilter;
  const startIso = opts?.startIso ?? (dateFilter ? `${dateFilter}T00:00:00.000Z` : undefined);
  const endIso = opts?.endIso ?? (dateFilter ? `${dateFilter}T23:59:59.999Z` : undefined);
  const sinceIso = opts?.sinceIso;

  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminSupabaseClient();
      const collected: MessengerGpsLogRecord[] = [];
      const pageSize = 1000;
      for (let offset = 0; offset < limit; offset += pageSize) {
        let q = supabase
          .from('messenger_gps_logs')
          .select('*')
          .order('recorded_at', { ascending: false })
          .range(offset, Math.min(limit - 1, offset + pageSize - 1));
        if (startIso && endIso) {
          q = q.gte('recorded_at', startIso).lte('recorded_at', endIso);
        } else if (sinceIso) {
          q = q.gte('recorded_at', sinceIso);
        }
        const { data, error } = await q;
        if (error || !Array.isArray(data) || data.length === 0) break;
        collected.push(...(data as MessengerGpsLogRecord[]));
        if (data.length < pageSize) break;
      }
      if (collected.length > 0 || isSupabaseConfigured()) {
        return collected;
      }
    } catch {
      // fallback
    }
  }

  const db = readLocalDb();
  return db.gpsLogs
    .filter((g) => {
      if (startIso && endIso) return g.recorded_at >= startIso && g.recorded_at <= endIso;
      if (dateFilter) return g.recorded_at.startsWith(dateFilter);
      if (sinceIso) return g.recorded_at >= sinceIso;
      return true;
    })
    .sort((a, b) => b.recorded_at.localeCompare(a.recorded_at))
    .slice(0, limit);
}

// ==================== DAILY SOCIAL ACTIVITY & SCREEN TIME SUMMARY ====================
export async function upsertDailyActivity(
  record: MessengerDailyActivityRecord
): Promise<{ record: MessengerDailyActivityRecord; persistedToSupabase: boolean }> {
  const clean: MessengerDailyActivityRecord = {
    ...record,
    id: `${record.user_id}:${record.activity_date}`,
    total_screen_minutes: Math.max(0, Math.round(record.total_screen_minutes || 0)),
    app_breakdown: record.app_breakdown || {},
    updated_at: new Date().toISOString()
  };

  let persistedToSupabase = false;
  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminSupabaseClient();
      const { error } = await supabase
        .from('messenger_daily_activity')
        .upsert([clean], { onConflict: 'id' });
      if (!error) persistedToSupabase = true;
    } catch (err) {
      console.error('[Supabase upsert messenger_daily_activity]', err);
    }
  }

  const db = readLocalDb();
  const idx = db.dailyActivities.findIndex((a) => a.id === clean.id);
  if (idx >= 0) db.dailyActivities[idx] = clean;
  else db.dailyActivities.push(clean);
  if (db.dailyActivities.length > 365) db.dailyActivities = db.dailyActivities.slice(-365);
  writeLocalDb(db);
  return { record: clean, persistedToSupabase };
}

export async function listDailyActivities(
  userId: string,
  days = 14
): Promise<MessengerDailyActivityRecord[]> {
  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminSupabaseClient();
      const { data, error } = await supabase
        .from('messenger_daily_activity')
        .select('*')
        .eq('user_id', userId)
        .order('activity_date', { ascending: false })
        .limit(days);
      if (!error && Array.isArray(data)) {
        return data as MessengerDailyActivityRecord[];
      }
    } catch {
      // fallback
    }
  }

  const db = readLocalDb();
  return db.dailyActivities
    .filter((a) => a.user_id === userId)
    .sort((a, b) => b.activity_date.localeCompare(a.activity_date))
    .slice(0, days);
}

export async function listAllDailyActivities(sinceDateIso?: string, limit = 500): Promise<MessengerDailyActivityRecord[]> {
  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminSupabaseClient();
      let q = supabase
        .from('messenger_daily_activity')
        .select('*')
        .order('activity_date', { ascending: false })
        .limit(limit);
      if (sinceDateIso) {
        q = q.gte('activity_date', sinceDateIso);
      }
      const { data, error } = await q;
      if (!error && Array.isArray(data)) {
        return (data as MessengerDailyActivityRecord[]).filter(
          (a) => !String(a.user_id || '').startsWith('__kova_')
        );
      }
    } catch {
      // fallback
    }
  }

  const db = readLocalDb();
  return db.dailyActivities
    .filter((a) => !String(a.user_id || '').startsWith('__kova_') && (!sinceDateIso || a.activity_date >= sinceDateIso))
    .sort((a, b) => b.activity_date.localeCompare(a.activity_date))
    .slice(0, limit);
}

// ==================== WEB PUSH SUBSCRIPTIONS (BACKGROUND LOCK-SCREEN ALERTS) ====================
const memoryPushSubs: MessengerPushSubRecord[] = [];

export async function savePushSubscription(sub: MessengerPushSubRecord): Promise<boolean> {
  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminSupabaseClient();
      const { error } = await supabase
        .from('messenger_push_subscriptions')
        .upsert([sub], { onConflict: 'endpoint' });
      if (!error) return true;
    } catch (err) {
      console.error('[Supabase upsert messenger_push_subscriptions]', err);
    }
  }
  const idx = memoryPushSubs.findIndex((s) => s.endpoint === sub.endpoint);
  if (idx >= 0) memoryPushSubs[idx] = sub;
  else memoryPushSubs.push(sub);
  return true;
}

export async function listPushSubscriptionsForUsers(
  userIds: string[]
): Promise<MessengerPushSubRecord[]> {
  if (!userIds || userIds.length === 0) return [];
  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminSupabaseClient();
      const { data, error } = await supabase
        .from('messenger_push_subscriptions')
        .select('*')
        .in('user_id', userIds);
      if (!error && Array.isArray(data)) {
        return data as MessengerPushSubRecord[];
      }
    } catch {
      // fallback
    }
  }
  const set = new Set(userIds);
  return memoryPushSubs.filter((s) => set.has(s.user_id));
}

export async function deletePushSubscriptionByEndpoint(endpoint: string): Promise<void> {
  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminSupabaseClient();
      await supabase.from('messenger_push_subscriptions').delete().eq('endpoint', endpoint);
    } catch {
      // ignore
    }
  }
  const idx = memoryPushSubs.findIndex((s) => s.endpoint === endpoint);
  if (idx >= 0) memoryPushSubs.splice(idx, 1);
}
