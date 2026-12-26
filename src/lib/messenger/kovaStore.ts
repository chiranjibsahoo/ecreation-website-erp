import fs from 'fs';
import os from 'os';
import path from 'path';
import { isSupabaseConfigured, createAdminSupabaseClient } from '@/lib/supabase/server';
import {
  createDefaultDeviceConfig,
  createDefaultGlobalSettings,
  maskSensitiveDataForLog,
  type KovaActivityLog,
  type KovaDeviceConfig,
  type KovaGlobalSettings
} from '@/lib/messenger/kovaEngine';

interface KovaVaultSnapshot {
  global: KovaGlobalSettings;
  configs: Record<string, KovaDeviceConfig>;
  logs: KovaActivityLog[];
}

const KOVA_DATA_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), 'ecreation-messenger')
  : path.join(process.cwd(), '.data');
const KOVA_LOCAL_FILE = path.join(KOVA_DATA_DIR, 'kova_vault.json');

const VAULT_CONFIG_ID = '__kova_configs__:all';
const VAULT_LOGS_ID = '__kova_logs__:recent';
const VAULT_GLOBAL_ID = '__kova_global__:default';

export const KOVA_RETENTION_DAYS = 30;
const RETENTION_MS = KOVA_RETENTION_DAYS * 24 * 60 * 60 * 1000;
const MAX_LOG_ITEMS = 150;

// In-memory rate limiters (Vercel Free tier bandwidth & flood protection)
const roomCooldownMap = new Map<string, number>();
const deviceHourlyCounter = new Map<string, { windowStartMs: number; count: number }>();
const attackerStrikeMap = new Map<string, { windowStartMs: number; strikes: number }>();

export function canTriggerRoomAutoReply(roomId: string, recipientId: string, cooldownMs = 60_000): boolean {
  const key = `${recipientId}::${roomId}`;
  const prev = roomCooldownMap.get(key) || 0;
  const now = Date.now();
  if (now - prev < cooldownMs) return false;
  roomCooldownMap.set(key, now);
  return true;
}

export function canConsumeHourlyAutoReplyQuota(userId: string, maxPerHour: number): boolean {
  const cap = Math.max(5, Math.min(120, maxPerHour || 25));
  const now = Date.now();
  const entry = deviceHourlyCounter.get(userId);
  if (!entry || now - entry.windowStartMs > 3600_000) {
    deviceHourlyCounter.set(userId, { windowStartMs: now, count: 1 });
    return true;
  }
  if (entry.count >= cap) return false;
  entry.count += 1;
  return true;
}

export function isPeerBlockedByCircuitBreaker(userId: string, peerId: string): boolean {
  if (!peerId) return false;
  const entry = attackerStrikeMap.get(`${userId}::${peerId}`);
  if (!entry) return false;
  if (Date.now() - entry.windowStartMs > 3600_000) {
    attackerStrikeMap.delete(`${userId}::${peerId}`);
    return false;
  }
  return entry.strikes >= 3;
}

export function recordPeerSecurityStrike(userId: string, peerId: string): number {
  if (!peerId) return 0;
  const key = `${userId}::${peerId}`;
  const now = Date.now();
  const entry = attackerStrikeMap.get(key);
  if (!entry || now - entry.windowStartMs > 3600_000) {
    attackerStrikeMap.set(key, { windowStartMs: now, strikes: 1 });
    return 1;
  }
  entry.strikes += 1;
  return entry.strikes;
}

function pruneExpiredLogs(items: KovaActivityLog[]): { kept: KovaActivityLog[]; purgedCount: number } {
  const cutoffMs = Date.now() - RETENTION_MS;
  const kept = items.filter((item) => {
    const t = Date.parse(item.createdAt);
    return Number.isNaN(t) ? true : t >= cutoffMs;
  });
  return { kept, purgedCount: Math.max(0, items.length - kept.length) };
}

function readLocalVault(): KovaVaultSnapshot {
  try {
    if (fs.existsSync(KOVA_LOCAL_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(KOVA_LOCAL_FILE, 'utf8')) as Partial<KovaVaultSnapshot>;
      const rawLogs = Array.isArray(parsed.logs) ? parsed.logs : [];
      const { kept } = pruneExpiredLogs(rawLogs);
      return {
        global: { ...createDefaultGlobalSettings(), ...(parsed.global || {}) },
        configs: parsed.configs || {},
        logs: kept
      };
    }
  } catch {
    // ignore corrupt local file
  }
  return {
    global: createDefaultGlobalSettings(),
    configs: {},
    logs: []
  };
}

function writeLocalVault(snapshot: KovaVaultSnapshot) {
  try {
    if (!fs.existsSync(KOVA_DATA_DIR)) {
      fs.mkdirSync(KOVA_DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(KOVA_LOCAL_FILE, JSON.stringify(snapshot), 'utf8');
  } catch {
    // ignore read-only fs fallback
  }
}

async function readSupabaseRow(rowId: string): Promise<Record<string, unknown> | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const supabase = createAdminSupabaseClient();
    const { data, error } = await supabase
      .from('messenger_daily_activity')
      .select('app_breakdown')
      .eq('id', rowId)
      .maybeSingle();
    if (!error && data && data.app_breakdown && typeof data.app_breakdown === 'object') {
      return data.app_breakdown as Record<string, unknown>;
    }
  } catch {
    // fallback to local
  }
  return null;
}

async function writeSupabaseRow(
  rowId: string,
  userIdKey: string,
  dateKey: string,
  payload: Record<string, unknown>
): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  try {
    const supabase = createAdminSupabaseClient();
    const { error } = await supabase.from('messenger_daily_activity').upsert(
      [
        {
          id: rowId,
          user_id: userIdKey,
          activity_date: dateKey,
          total_screen_minutes: 0,
          app_breakdown: payload,
          source: 'kova_guard',
          updated_at: new Date().toISOString()
        }
      ],
      { onConflict: 'id' }
    );
    return !error;
  } catch {
    return false;
  }
}

export async function loadKovaGlobalSettings(): Promise<KovaGlobalSettings> {
  const remote = await readSupabaseRow(VAULT_GLOBAL_ID);
  if (remote) {
    return { ...createDefaultGlobalSettings(), ...(remote as unknown as Partial<KovaGlobalSettings>) };
  }
  return readLocalVault().global;
}

export async function saveKovaGlobalSettings(
  patch: Partial<KovaGlobalSettings>
): Promise<KovaGlobalSettings> {
  const current = await loadKovaGlobalSettings();
  const next: KovaGlobalSettings = {
    ...current,
    ...patch,
    updatedAt: new Date().toISOString()
  };
  await writeSupabaseRow(VAULT_GLOBAL_ID, '__kova_global__', 'default', next as unknown as Record<string, unknown>);
  const local = readLocalVault();
  local.global = next;
  writeLocalVault(local);
  return next;
}

export async function loadAllKovaDeviceConfigs(): Promise<Record<string, KovaDeviceConfig>> {
  const remote = await readSupabaseRow(VAULT_CONFIG_ID);
  if (remote && typeof remote.items === 'object' && remote.items !== null) {
    return remote.items as Record<string, KovaDeviceConfig>;
  }
  return readLocalVault().configs;
}

export async function getKovaDeviceConfig(userId: string): Promise<KovaDeviceConfig> {
  const all = await loadAllKovaDeviceConfigs();
  if (all[userId]) {
    return { ...createDefaultDeviceConfig(userId), ...all[userId], userId };
  }
  return createDefaultDeviceConfig(userId);
}

export async function upsertKovaDeviceConfig(
  userId: string,
  patch: Partial<KovaDeviceConfig>,
  updatedBy: 'admin' | 'device_user'
): Promise<KovaDeviceConfig> {
  const all = await loadAllKovaDeviceConfigs();
  const prev = all[userId] ? { ...createDefaultDeviceConfig(userId), ...all[userId] } : createDefaultDeviceConfig(userId);

  const next: KovaDeviceConfig = {
    ...prev,
    ...patch,
    userId,
    ringDelaySeconds: Math.max(0, Math.min(30, Number(patch.ringDelaySeconds ?? prev.ringDelaySeconds ?? 8))),
    deviceRegisteredAt:
      patch.assignedByAdmin && !prev.deviceRegisteredAt ? new Date().toISOString() : prev.deviceRegisteredAt,
    updatedAt: new Date().toISOString(),
    updatedBy
  };

  all[userId] = next;
  await writeSupabaseRow(VAULT_CONFIG_ID, '__kova_configs__', 'all', { items: all });
  const local = readLocalVault();
  local.configs = all;
  writeLocalVault(local);
  return next;
}

export async function removeKovaDevicePermanent(userId: string): Promise<void> {
  const all = await loadAllKovaDeviceConfigs();
  delete all[userId];
  await writeSupabaseRow(VAULT_CONFIG_ID, '__kova_configs__', 'all', { items: all });

  const logs = (await listKovaActivityLogs()).filter((l) => l.userId !== userId);
  await writeSupabaseRow(VAULT_LOGS_ID, '__kova_logs__', 'recent', { items: logs });

  const local = readLocalVault();
  delete local.configs[userId];
  local.logs = logs;
  writeLocalVault(local);
}

async function readRawAllLogs(): Promise<KovaActivityLog[]> {
  const remote = await readSupabaseRow(VAULT_LOGS_ID);
  if (remote && Array.isArray(remote.items)) {
    return remote.items as KovaActivityLog[];
  }
  return readLocalVault().logs;
}

/**
 * Purges logs older than 30 days from both Supabase & local backup to keep DB lean.
 */
export async function purgeExpiredKovaLogs(): Promise<{ keptCount: number; purgedCount: number }> {
  const raw = await readRawAllLogs();
  const { kept, purgedCount } = pruneExpiredLogs(raw);
  if (purgedCount > 0) {
    await writeSupabaseRow(VAULT_LOGS_ID, '__kova_logs__', 'recent', { items: kept });
    const local = readLocalVault();
    local.logs = kept;
    writeLocalVault(local);
  }
  return { keptCount: kept.length, purgedCount };
}

export async function listKovaActivityLogs(userId?: string): Promise<KovaActivityLog[]> {
  const raw = await readRawAllLogs();
  const { kept, purgedCount } = pruneExpiredLogs(raw);
  if (purgedCount > 0) {
    // Persist cleanup asynchronously so old (>30d) rows vanish from cloud storage automatically
    writeSupabaseRow(VAULT_LOGS_ID, '__kova_logs__', 'recent', { items: kept }).catch(() => {});
  }
  const filtered = userId ? kept.filter((l) => l.userId === userId) : kept;
  return [...filtered].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function appendKovaActivityLog(
  log: Omit<KovaActivityLog, 'id' | 'createdAt'> & { id?: string; createdAt?: string }
): Promise<KovaActivityLog> {
  // Compact & redact sensitive numbers before saving to 30-day audit storage
  const redactedTranscript = (log.transcript || []).slice(-12).map((line) => ({
    ...line,
    text: maskSensitiveDataForLog(line.text)
  }));

  const entry: KovaActivityLog = {
    ...log,
    id: log.id || `kova-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    incomingText: maskSensitiveDataForLog(log.incomingText),
    kovaReply: String(log.kovaReply || '').slice(0, 280),
    transcript: redactedTranscript,
    createdAt: log.createdAt || new Date().toISOString()
  };

  if (entry.securityStatus !== 'clean' && entry.peerUserId) {
    recordPeerSecurityStrike(entry.userId, entry.peerUserId);
  }

  const existing = await listKovaActivityLogs();
  const next = [entry, ...existing].slice(0, MAX_LOG_ITEMS);
  await writeSupabaseRow(VAULT_LOGS_ID, '__kova_logs__', 'recent', { items: next });

  const local = readLocalVault();
  local.logs = next;
  writeLocalVault(local);

  // Increment device stats safely
  if (entry.kind === 'chat_reply' || entry.kind === 'call_attend' || entry.kind === 'security_block') {
    const cfg = await getKovaDeviceConfig(entry.userId);
    const patch: Partial<KovaDeviceConfig> = {};
    if (entry.kind === 'chat_reply') patch.totalChatsReplied = (cfg.totalChatsReplied || 0) + 1;
    if (entry.kind === 'call_attend') patch.totalCallsHandled = (cfg.totalCallsHandled || 0) + 1;
    if (entry.securityStatus !== 'clean' || entry.kind === 'security_block') {
      patch.blockedPromptAttempts = (cfg.blockedPromptAttempts || 0) + 1;
    }
    if (Object.keys(patch).length > 0) {
      await upsertKovaDeviceConfig(entry.userId, patch, cfg.updatedBy || 'admin');
    }
  }

  return entry;
}

export async function deleteKovaActivityLogs(opts: { logId?: string; userId?: string; clearAll?: boolean }): Promise<number> {
  const existing = await listKovaActivityLogs();
  let next: KovaActivityLog[] = existing;
  if (opts.clearAll) {
    next = [];
  } else if (opts.logId) {
    next = existing.filter((l) => l.id !== opts.logId);
  } else if (opts.userId) {
    next = existing.filter((l) => l.userId !== opts.userId);
  }
  const deletedCount = existing.length - next.length;

  await writeSupabaseRow(VAULT_LOGS_ID, '__kova_logs__', 'recent', { items: next });
  const local = readLocalVault();
  local.logs = next;
  writeLocalVault(local);
  return deletedCount;
}
