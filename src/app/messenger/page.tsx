'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Camera,
  Check,
  CheckCheck,
  Clock,
  Download,
  FileText,
  Forward,
  Image as ImageIcon,
  Laptop,
  Lock,
  LogOut,
  Mic,
  MicOff,
  Monitor,
  MonitorUp,
  Phone,
  PhoneCall,
  PhoneOff,
  RefreshCw,
  Reply,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  SwitchCamera,
  UserPlus,
  Users,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X
} from 'lucide-react';
import { decryptE2eeText, encryptE2eeText } from '@/lib/messenger/e2eeClient';
import {
  KovaCallSessionOverlay,
  KovaSettingsModal,
  speakKovaVoice,
  type KovaClientState,
  type KovaLiveCallSession
} from '@/components/messenger/KovaDrawerModal';

interface PeerDevice {
  id: string;
  display_name: string;
  login_id: string;
  mobile_number: string;
  device_type: 'sim_mobile' | 'wifi_only' | 'desktop' | 'laptop';
  group_ids?: string[];
  gps_tracking_enabled?: boolean;
  activity_tracking_enabled?: boolean;
  is_active: boolean;
  last_seen_at: string | null;
  is_online: boolean;
}

interface PrivateGroup {
  id: string;
  name: string;
  description: string;
  is_private: boolean;
  member_count: number;
}

interface MessengerSettings {
  app_name: string;
  app_version: string;
  e2ee_enabled: boolean;
  allow_audio_call: boolean;
  allow_video_call: boolean;
  allow_screen_share: boolean;
  allow_file_share: boolean;
  allow_group_merge: boolean;
  max_file_mb: number;
  release_notes: string;
}

interface ChatMessage {
  id: string;
  room_id: string;
  sender_id: string;
  sender_name: string;
  body: string;
  decryptedBody?: string;
  is_encrypted: boolean;
  message_type: 'text' | 'image' | 'document' | 'system';
  file_name: string;
  file_mime: string;
  file_size: number;
  file_data: string;
  delivered_to?: string[];
  read_by?: string[];
  created_at: string;
  pendingOffline?: boolean;
}

interface ReceiptItem {
  id: string;
  delivered_to: string[];
  read_by: string[];
}

interface SignalRecord {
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

interface IncomingCallState {
  callId: string;
  roomId: string;
  fromUserId: string;
  fromUserName: string;
  mode: 'audio' | 'video' | 'group';
  isMergeInvite?: boolean;
}

interface RemoteStreamEntry {
  peerId: string;
  peerName: string;
  stream: MediaStream;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

declare global {
  interface Window {
    MessengerBridge?: {
      notifyIncomingCall: (caller: string, mode: string) => void;
      stopGpsAlert?: () => void;
      notifyNewMessage?: (title: string, body: string) => void;
      notifyNewMessageEx?: (title: string, body: string, withSound: boolean) => void;
      markUserActive?: () => void;
      playHanumanTone?: () => void;
      getAppVersion: () => string;
      clearCacheAndReload: () => void;
      hasUsageStatsPermission?: () => boolean;
      openUsageAccessSettings?: () => void;
      getDailySocialUsageJson?: () => string;
      hasBackgroundLocationPermission?: () => boolean;
      openBackgroundLocationSettings?: () => void;
      isBatteryOptimizationIgnored?: () => boolean;
      requestBatteryOptimizationExemption?: () => void;
      areNotificationsEnabled?: () => boolean;
      getBatteryPercent?: () => number;
      getDeviceInfoJson?: () => string;
      startBackgroundSync?: () => void;
    };
  }
}

const OUTBOX_STORAGE_KEY = 'ecreation_msg_outbox_v1';
const GPS_QUEUE_STORAGE_KEY = 'ecreation_gps_queue_v1';
const DEVICE_FP_STORAGE_KEY = 'ecreation_device_fp_v1';
const CACHE_STORAGE_PREFIX = 'ecreation_msg_cache_';
const MESSAGE_RETENTION_MS = 30 * 24 * 60 * 60 * 1000; // Auto-disappear after 30 days (1 month)

function filterWithin30Days(list: ChatMessage[]): ChatMessage[] {
  const cutoffIso = new Date(Date.now() - MESSAGE_RETENTION_MS).toISOString();
  return list.filter((m) => !m.created_at || m.created_at >= cutoffIso);
}

function collectClientDeviceInfo(): { deviceId: string; deviceModel: string; deviceOs: string } {
  // 1. Prefer Native Android APK Hardware ID & Model
  if (typeof window !== 'undefined' && window.MessengerBridge?.getDeviceInfoJson) {
    try {
      const parsed = JSON.parse(window.MessengerBridge.getDeviceInfoJson()) as {
        deviceId?: string;
        deviceModel?: string;
        deviceOs?: string;
      };
      if (parsed.deviceId) {
        return {
          deviceId: parsed.deviceId,
          deviceModel: parsed.deviceModel || 'Android Mobile',
          deviceOs: parsed.deviceOs || 'Android APK'
        };
      }
    } catch {
      // fall through
    }
  }

  // 2. Web / PWA / Desktop persistent unique device ID
  let deviceId = '';
  try {
    deviceId = localStorage.getItem(DEVICE_FP_STORAGE_KEY) || '';
    if (!deviceId) {
      const rand =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID().slice(0, 12)
          : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      deviceId = `web-${rand}`;
      localStorage.setItem(DEVICE_FP_STORAGE_KEY, deviceId);
    }
  } catch {
    deviceId = `web-temp-${Date.now().toString(36)}`;
  }

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  let os = 'Web Browser';
  if (/Android/i.test(ua)) os = 'Android Browser / PWA';
  else if (/iPhone|iPad/i.test(ua)) os = 'iOS / Safari PWA';
  else if (/Windows NT 10/i.test(ua)) os = 'Windows 10/11';
  else if (/Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua)) browser = 'Safari';

  const screenTag =
    typeof window !== 'undefined' && window.screen
      ? `${window.screen.width}x${window.screen.height}`
      : '';

  return {
    deviceId,
    deviceModel: `${os} • ${browser}${screenTag ? ` (${screenTag})` : ''}`,
    deviceOs: os
  };
}

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ]
};

function makeDirectRoomId(a: string, b: string): string {
  return `dm:${[a, b].sort().join(':')}`;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

/**
 * Extracts the latest read timestamp from `read_by` entries formatted as `"userId@epochMs"` (or legacy `"userId"`).
 */
function getReadTimeLabel(readBy?: string[]): string {
  if (!Array.isArray(readBy) || readBy.length === 0) return '';
  let latestMs = 0;
  for (const entry of readBy) {
    const idx = entry.lastIndexOf('@');
    if (idx > 0) {
      const ts = Number(entry.slice(idx + 1));
      if (!Number.isNaN(ts) && ts > latestMs) latestMs = ts;
    }
  }
  if (!latestMs) return '';
  try {
    return new Date(latestMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

/**
 * Parses optional `[FWD]` and `[REPLY:Sender|Snippet]` markers inside decrypted message text.
 */
function parseMessageDecorations(rawText: string): {
  isForwarded: boolean;
  isKovaAuto: boolean;
  replyTo: { senderName: string; snippet: string } | null;
  cleanBody: string;
} {
  let text = rawText || '';
  let isForwarded = false;
  let isKovaAuto = false;
  let replyTo: { senderName: string; snippet: string } | null = null;

  if (text.startsWith('[KOVA_AUTO] ')) {
    isKovaAuto = true;
    text = text.slice(12);
  } else if (text === '[KOVA_AUTO]') {
    isKovaAuto = true;
    text = '';
  }

  if (text.startsWith('[FWD]\n')) {
    isForwarded = true;
    text = text.slice(6);
  } else if (text === '[FWD]') {
    isForwarded = true;
    text = '';
  }

  const replyMatch = /^\[REPLY:([^|\]]+)\|([^\]]*)\]\n?([\s\S]*)$/.exec(text);
  if (replyMatch) {
    replyTo = {
      senderName: replyMatch[1].trim(),
      snippet: replyMatch[2].trim()
    };
    text = replyMatch[3] || '';
  }

  return { isForwarded, isKovaAuto, replyTo, cleanBody: text };
}

/**
 * WhatsApp-style client-side HD image compression so large 5-10MB phone camera photos
 * compress cleanly to ~150-350KB (staying well under Vercel's 4.5MB serverless payload limit).
 */
async function compressImageToDataUrl(file: File, maxDim = 1280, quality = 0.78): Promise<{ dataUrl: string; size: number; mime: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.onload = () => {
      const rawUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawUrl) return reject(new Error('Empty image'));
      // If already small (< 450KB), send as-is to preserve exact PNG/GIF/WebP quality
      if (file.size <= 450 * 1024) {
        return resolve({ dataUrl: rawUrl, size: file.size, mime: file.type || 'image/jpeg' });
      }
      const img = new Image();
      img.onerror = () => resolve({ dataUrl: rawUrl, size: file.size, mime: file.type || 'image/jpeg' });
      img.onload = () => {
        let w = img.naturalWidth || img.width;
        let h = img.naturalHeight || img.height;
        if (w > maxDim || h > maxDim) {
          const ratio = Math.min(maxDim / w, maxDim / h);
          w = Math.max(1, Math.round(w * ratio));
          h = Math.max(1, Math.round(h * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          return resolve({ dataUrl: rawUrl, size: file.size, mime: file.type || 'image/jpeg' });
        }
        ctx.drawImage(img, 0, 0, w, h);
        const compressed = canvas.toDataURL('image/jpeg', quality);
        const approxBytes = Math.round((compressed.length * 3) / 4);
        resolve({ dataUrl: compressed, size: approxBytes, mime: 'image/jpeg' });
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

function RemoteVideoTile({ entry }: { entry: RemoteStreamEntry }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = entry.stream;
    }
  }, [entry.stream]);

  return (
    <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-[#111B21] shadow-xl">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        className="h-full min-h-[210px] w-full object-cover"
      />
      <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-full bg-black/60 px-3 py-1 text-xs font-medium text-white backdrop-blur-md">
        <span className="h-2 w-2 rounded-full bg-emerald-400" />
        {entry.peerName}
      </div>
    </div>
  );
}

const MIN_NATIVE_APK_VERSION = '1.7.7';
const IDLE_ALERT_MS = 90_000; // Consider open tab idle after 90s of no touch/typing
const MAX_VOICE_SECONDS = 30;
const MAX_VOICE_BYTES = 350 * 1024; // 350 KB security & bandwidth cap

function compareSemverClient(a: string, b: string): number {
  const pa = String(a || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export default function SecureMessengerPage() {
  // Auth & Boot
  const [booting, setBooting] = useState(true);
  const [me, setMe] = useState<PeerDevice | null>(null);
  const [groups, setGroups] = useState<PrivateGroup[]>([]);
  const [peers, setPeers] = useState<PeerDevice[]>([]);
  const [settings, setSettings] = useState<MessengerSettings>({
    app_name: 'Ecreation SecureComm',
    app_version: '1.0.0',
    e2ee_enabled: true,
    allow_audio_call: true,
    allow_video_call: true,
    allow_screen_share: true,
    allow_file_share: true,
    allow_group_merge: true,
    max_file_mb: 10,
    release_notes: ''
  });
  const [e2eeKey, setE2eeKey] = useState('');

  // Login form + Pending Admin Approval state
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);
  const [pendingApproval, setPendingApproval] = useState<{
    loginId: string;
    password: string;
    displayName: string;
    deviceId: string;
    deviceModel: string;
    deviceOs: string;
    message: string;
  } | null>(null);

  // Network, OTA Update & PWA
  const [isOnline, setIsOnline] = useState(true);
  const [updateAvailable, setUpdateAvailable] = useState<{ version: string; notes: string } | null>(null);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [notifPermission, setNotifPermission] = useState<string>('default');

  // Chat UI
  const [selectedRoomId, setSelectedRoomId] = useState<string>('');
  const [mobileShowChat, setMobileShowChat] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [outboxCount, setOutboxCount] = useState(0);
  const [lightboxImage, setLightboxImage] = useState<{ src: string; name: string } | null>(null);
  const [replyingTo, setReplyingTo] = useState<{
    id: string;
    senderName: string;
    preview: string;
  } | null>(null);
  const [forwardingMsg, setForwardingMsg] = useState<ChatMessage | null>(null);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [voiceSeconds, setVoiceSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceStreamRef = useRef<MediaStream | null>(null);
  const voiceChunksRef = useRef<Blob[]>([]);
  const voiceTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const voiceCancelledRef = useRef(false);
  const voiceStartMsRef = useRef(0);
  const hanumanAudioRef = useRef<HTMLAudioElement | null>(null);
  const [toastMsg, setToastMsg] = useState('');
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({});
  const [needsUsageAccess, setNeedsUsageAccess] = useState(false);
  const [needsBgLocation, setNeedsBgLocation] = useState(false);
  const [needsBatteryExemption, setNeedsBatteryExemption] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [gpsAlert, setGpsAlert] = useState<{
    id: string;
    message: string;
    triggeredAt: string;
  } | null>(null);

  // Call & WebRTC State
  const [incomingCall, setIncomingCall] = useState<IncomingCallState | null>(null);
  const [activeCall, setActiveCall] = useState<{
    callId: string;
    roomId: string;
    mode: 'audio' | 'video' | 'group';
    status: string;
    participants: string[];
  } | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<RemoteStreamEntry[]>([]);
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [screenSharing, setScreenSharing] = useState(false);
  const [showMergePicker, setShowMergePicker] = useState(false);

  // Kova Personal Call & Chat Guard State
  const [kovaState, setKovaState] = useState<KovaClientState>({
    assigned: false,
    effectiveActive: false,
    effectiveReason: ''
  });
  const [kovaModalOpen, setKovaModalOpen] = useState(false);
  const [kovaCallSession, setKovaCallSession] = useState<KovaLiveCallSession | null>(null);
  const [kovaCountdown, setKovaCountdown] = useState<number | null>(null);
  const kovaCallRef = useRef<KovaLiveCallSession | null>(null);
  const kovaStateRef = useRef<KovaClientState>(kovaState);
  kovaStateRef.current = kovaState;
  kovaCallRef.current = kovaCallSession;

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const processedSignalsRef = useRef<Set<string>>(new Set());
  const lastSignalIsoRef = useRef<string>('');
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);
  const ringIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const gpsAlertRingRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const forceCaptureGpsRef = useRef<((forceFresh?: boolean) => void) | null>(null);
  const loadedVersionRef = useRef<string>('1.1.0');
  const inFlightMsgsRef = useRef<Map<string, ChatMessage>>(new Map());
  const meRef = useRef<PeerDevice | null>(null);
  const activeRoomRef = useRef<string>('');
  const fetchAbortRef = useRef<AbortController | null>(null);
  const roomCacheRef = useRef<Map<string, ChatMessage[]>>(new Map());
  const lastSyncedIsoRef = useRef<Map<string, string>>(new Map());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const soundEnabledRef = useRef<boolean>(true);
  const prevTotalUnreadRef = useRef<number>(-1);
  const lastNotifiedMsgIdRef = useRef<string>('');
  const lastBgPollMsRef = useRef<number>(0);
  const lastUserActivityAtRef = useRef<number>(0);
  const hasIdleAlertedRef = useRef<boolean>(false);
  const lastMarkActiveBridgeMsRef = useRef<number>(0);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  // Track user activity & idle state cleanly (resets 1st-message Hanuman Chalisa alert gate when user interacts)
  const markUserInteracted = useCallback(() => {
    const now = Date.now();
    lastUserActivityAtRef.current = now;
    hasIdleAlertedRef.current = false;
    if (now - lastMarkActiveBridgeMsRef.current > 10_000) {
      lastMarkActiveBridgeMsRef.current = now;
      try {
        window.MessengerBridge?.markUserActive?.();
      } catch {
        // ignore
      }
    }
  }, []);

  // Unlock Web Audio on first tap/keypress + track active vs idle sessions
  useEffect(() => {
    lastUserActivityAtRef.current = Date.now();
    try {
      const saved = localStorage.getItem('ecreation_msg_sound_on');
      if (saved === '0') {
        setSoundEnabled(false);
        soundEnabledRef.current = false;
      }
    } catch {
      // ignore
    }

    const onUserActivity = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        markUserInteracted();
      }
      try {
        if (!hanumanAudioRef.current && typeof Audio !== 'undefined') {
          const pre = new Audio('/sounds/hanuman-tone.wav?v=4');
          pre.preload = 'auto';
          pre.load();
          hanumanAudioRef.current = pre;
        }
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        if (!audioCtxRef.current) {
          audioCtxRef.current = new AudioCtx();
        }
        if (audioCtxRef.current.state === 'suspended') {
          audioCtxRef.current.resume().catch(() => {});
        }
      } catch {
        // ignore
      }
    };

    const onVisChange = () => {
      if (document.visibilityState === 'visible') {
        markUserInteracted();
      }
    };

    window.addEventListener('pointerdown', onUserActivity, { passive: true });
    window.addEventListener('keydown', onUserActivity, { passive: true });
    window.addEventListener('touchstart', onUserActivity, { passive: true });
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      window.removeEventListener('pointerdown', onUserActivity);
      window.removeEventListener('keydown', onUserActivity);
      window.removeEventListener('touchstart', onUserActivity);
      document.removeEventListener('visibilitychange', onVisChange);
      if (voiceTimerRef.current) clearInterval(voiceTimerRef.current);
      if (voiceStreamRef.current) {
        voiceStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, [markUserInteracted]);

  // Devotional Hanuman Chalisa-inspired notification chime when a new message arrives
  const playMessageChime = useCallback(() => {
    if (!soundEnabledRef.current) return;
    // Prefer Native Android MediaPlayer so Hanuman Chalisa tone plays reliably without WebView blocks
    if (typeof window !== 'undefined' && window.MessengerBridge?.playHanumanTone) {
      try {
        window.MessengerBridge.playHanumanTone();
        return;
      } catch {
        // fall through to HTML5 Audio
      }
    }
    try {
      const audio = hanumanAudioRef.current || new Audio('/sounds/hanuman-tone.wav?v=4');
      hanumanAudioRef.current = audio;
      audio.currentTime = 0;
      audio.volume = 0.9;
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise.catch(() => {
          // Fallback to Web Audio if blocked
        });
        return;
      }
    } catch {
      // fall through to Web Audio fallback
    }
    try {
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate(110);
      }
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      const now = ctx.currentTime;
      const notes = [
        { freq: 659.25, start: 0, dur: 0.16 }, // E5
        { freq: 880.0, start: 0.11, dur: 0.28 } // A5
      ];
      for (const n of notes) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(n.freq, now + n.start);
        gain.gain.setValueAtTime(0.001, now + n.start);
        gain.gain.exponentialRampToValueAtTime(0.14, now + n.start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + n.start + n.dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + n.start);
        osc.stop(now + n.start + n.dur + 0.02);
      }
    } catch {
      // ignore if browser blocks autoplay before gesture
    }
  }, []);

  // Play Hanuman Chalisa wake-up tone ONLY ONCE on the 1st message when app is closed/backgrounded OR user is idle >= 90s!
  // Never plays on active chats or subsequent messages during the same idle period.
  const maybePlayIdleWakeChime = useCallback((): boolean => {
    if (!soundEnabledRef.current) return false;
    const isAppHidden = typeof document !== 'undefined' && document.visibilityState !== 'visible';
    const isUserIdle =
      lastUserActivityAtRef.current > 0 && Date.now() - lastUserActivityAtRef.current >= IDLE_ALERT_MS;

    if (!isAppHidden && !isUserIdle) {
      return false; // User is actively chatting in the app right now -> silent!
    }
    if (hasIdleAlertedRef.current) {
      return false; // Already played 1st alert for this idle/closed period -> silent!
    }
    hasIdleAlertedRef.current = true;
    playMessageChime();
    return true;
  }, [playMessageChime]);

  useEffect(() => {
    meRef.current = me;
  }, [me]);

  useEffect(() => {
    activeRoomRef.current = selectedRoomId;
  }, [selectedRoomId]);

  const showToast = useCallback((text: string) => {
    setToastMsg(text);
    setTimeout(() => setToastMsg((prev) => (prev === text ? '' : prev)), 3500);
  }, []);

  // Synthesized WhatsApp-like ringtone (no external mp3 required, works offline too)
  const stopRingtone = useCallback(() => {
    if (ringIntervalRef.current) {
      clearInterval(ringIntervalRef.current);
      ringIntervalRef.current = null;
    }
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(0);
      } catch {
        // ignore
      }
    }
  }, []);

  const startRingtone = useCallback(() => {
    stopRingtone();
    const playBeep = () => {
      try {
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          navigator.vibrate([350, 150, 350]);
        }
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const gain = ctx.createGain();
        osc1.frequency.value = 523.25;
        osc2.frequency.value = 659.25;
        gain.gain.value = 0.08;
        osc1.connect(gain);
        osc2.connect(gain);
        gain.connect(ctx.destination);
        osc1.start();
        osc2.start();
        setTimeout(() => {
          osc1.stop();
          osc2.stop();
          ctx.close().catch(() => {});
        }, 420);
      } catch {
        // autoplay may require user gesture
      }
    };
    playBeep();
    ringIntervalRef.current = setInterval(playBeep, 2000);
  }, [stopRingtone]);

  // Trigger incoming call alert across Browser Notification + Native Android APK Bridge
  const triggerIncomingCallAlert = useCallback(
    (callerName: string, mode: string) => {
      startRingtone();
      try {
        if (typeof window !== 'undefined' && window.MessengerBridge?.notifyIncomingCall) {
          window.MessengerBridge.notifyIncomingCall(callerName, mode);
        }
      } catch {
        // ignore
      }
      try {
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          new Notification(`Incoming ${mode.toUpperCase()} Call`, {
            body: `${callerName} is calling you on ${settings.app_name}`,
            icon: '/icons/messenger-192.png',
            tag: 'ecreation-incoming-call'
          });
        }
      } catch {
        // ignore
      }
    },
    [settings.app_name, startRingtone]
  );

  // Stop loud GPS Alert ringtone
  const stopGpsAlertRingtone = useCallback(() => {
    if (gpsAlertRingRef.current) {
      clearInterval(gpsAlertRingRef.current);
      gpsAlertRingRef.current = null;
    }
    try {
      window.MessengerBridge?.stopGpsAlert?.();
    } catch {
      // ignore
    }
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(0);
      } catch {
        // ignore
      }
    }
  }, []);

  // Loud unmistakable Admin GPS Alert ringtone (plays even if message chime is muted, until stopped)
  const triggerGpsAlert = useCallback(
    (alertId: string, message: string, triggeredAt: string) => {
      stopGpsAlertRingtone();
      setGpsAlert({ id: alertId, message, triggeredAt });

      // Immediately force-capture & upload a fresh live GPS fix back to Admin
      try {
        forceCaptureGpsRef.current?.(true);
      } catch {
        // ignore
      }

      const playUrgentRing = () => {
        try {
          if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
            navigator.vibrate([500, 150, 500, 150, 500]);
          }
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          if (!AudioCtx) return;
          const ctx = audioCtxRef.current || new AudioCtx();
          audioCtxRef.current = ctx;
          if (ctx.state === 'suspended') {
            ctx.resume().catch(() => {});
          }
          const now = ctx.currentTime;
          // Distinct urgent 3-pulse siren-like ringtone (880Hz -> 1174Hz -> 880Hz)
          const pulses = [
            { freq: 880, start: 0, dur: 0.22 },
            { freq: 1174.66, start: 0.24, dur: 0.22 },
            { freq: 880, start: 0.48, dur: 0.28 }
          ];
          for (const p of pulses) {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(p.freq, now + p.start);
            gain.gain.setValueAtTime(0.001, now + p.start);
            gain.gain.exponentialRampToValueAtTime(0.32, now + p.start + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, now + p.start + p.dur);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now + p.start);
            osc.stop(now + p.start + p.dur + 0.02);
          }
        } catch {
          // ignore
        }
      };

      playUrgentRing();
      gpsAlertRingRef.current = setInterval(playUrgentRing, 1400);

      // Native Android APK ringtone + notification
      try {
        if (typeof window !== 'undefined' && window.MessengerBridge?.notifyIncomingCall) {
          window.MessengerBridge.notifyIncomingCall('Admin GPS Alert', 'gps_alert');
        }
      } catch {
        // ignore
      }
      // Browser notification
      try {
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          new Notification('GPS Alert Ping from Admin', {
            body: message,
            icon: '/icons/messenger-192.png',
            tag: 'ecreation-gps-alert'
          });
        }
      } catch {
        // ignore
      }
    },
    [stopGpsAlertRingtone]
  );

  // Clean up GPS alert ringtone on unmount
  useEffect(() => {
    return () => stopGpsAlertRingtone();
  }, [stopGpsAlertRingtone]);

  // Decrypt helper
  const hydrateMessages = useCallback(
    async (rawList: ChatMessage[], key: string): Promise<ChatMessage[]> => {
      return Promise.all(
        rawList.map(async (m) => {
          if (m.is_encrypted && m.body.startsWith('E2EE:') && key) {
            const plain = await decryptE2eeText(m.body, key);
            return { ...m, decryptedBody: plain };
          }
          return { ...m, decryptedBody: m.body };
        })
      );
    },
    []
  );

  // Offline Outbox helpers
  const readOutbox = useCallback((): ChatMessage[] => {
    try {
      const raw = localStorage.getItem(OUTBOX_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as ChatMessage[]) : [];
    } catch {
      return [];
    }
  }, []);

  const writeOutbox = useCallback((items: ChatMessage[]) => {
    try {
      localStorage.setItem(OUTBOX_STORAGE_KEY, JSON.stringify(items));
      setOutboxCount(items.length);
    } catch {
      // ignore
    }
  }, []);

  const flushOutbox = useCallback(async () => {
    if (!meRef.current || !navigator.onLine) return;
    const queued = readOutbox();
    if (queued.length === 0) return;

    const remaining: ChatMessage[] = [];
    for (const item of queued) {
      try {
        const res = await fetch('/api/messenger/messages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: item.id,
            roomId: item.room_id,
            messageType: item.message_type,
            body: item.body,
            isEncrypted: item.is_encrypted,
            fileName: item.file_name,
            fileMime: item.file_mime,
            fileSize: item.file_size,
            fileData: item.file_data,
            createdAt: item.created_at
          })
        });
        if (!res.ok) {
          remaining.push(item);
        }
      } catch {
        remaining.push(item);
      }
    }
    writeOutbox(remaining);
    if (remaining.length < queued.length) {
      showToast(`Synced ${queued.length - remaining.length} offline message(s).`);
    }
  }, [readOutbox, writeOutbox, showToast]);

  // Initial session check + PWA/Network listeners (runs ONCE on mount — never loops!)
  useEffect(() => {
    setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
    setOutboxCount(readOutbox().length);
    if (typeof Notification !== 'undefined') {
      setNotifPermission(Notification.permission);
    }

    const handleOnline = () => {
      setIsOnline(true);
      flushOutbox();
    };
    const handleOffline = () => setIsOnline(false);
    const handleInstallPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('beforeinstallprompt', handleInstallPrompt);

    let cancelled = false;
    (async () => {
      try {
        const initVer =
          (typeof window !== 'undefined' && window.MessengerBridge?.getAppVersion?.()) || '';
        const authUrl = initVer
          ? `/api/messenger/auth?cv=${encodeURIComponent(initVer)}`
          : '/api/messenger/auth';
        const res = await fetch(authUrl, { cache: 'no-store' });
        const data = await res.json();
        if (cancelled) return;
        if (data.settings) {
          setSettings((prev) => ({ ...prev, ...data.settings }));
          loadedVersionRef.current = data.settings.app_version || '1.1.0';
        }
        if (data.authenticated && data.user) {
          setMe(data.user);
          const loadedGroups = (data.groups || []) as PrivateGroup[];
          setGroups(loadedGroups);
          setPeers(data.peers || []);
          setE2eeKey(data.e2eeKey || '');
          if (loadedGroups.length > 0) {
            setSelectedRoomId((prev) => prev || `grp:${loadedGroups[0].id}`);
          } else if (Array.isArray(data.peers) && data.peers.length > 0) {
            setSelectedRoomId((prev) => prev || makeDirectRoomId(data.user.id, data.peers[0].id));
          }
        }
      } catch {
        // offline boot
      } finally {
        if (!cancelled) setBooting(false);
      }
    })();

    return () => {
      cancelled = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('beforeinstallprompt', handleInstallPrompt);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fully Automatic Zero-Reinstall OTA Auto-Update Polling (checks every 30s)
  useEffect(() => {
    const checkVersion = async () => {
      if (!navigator.onLine) return;
      try {
        const res = await fetch('/api/messenger/version', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (
          data.version &&
          loadedVersionRef.current &&
          compareSemverClient(data.version, loadedVersionRef.current) > 0
        ) {
          setUpdateAvailable({
            version: data.version,
            notes: data.releaseNotes || 'Auto-updating SecureComm...'
          });
          // Auto-apply OTA update silently without requiring APK reinstall (skip if currently on a call)
          if (!activeCall && !incomingCall) {
            setTimeout(() => {
              if (typeof window !== 'undefined' && window.MessengerBridge?.clearCacheAndReload) {
                window.MessengerBridge.clearCacheAndReload();
              } else {
                window.location.reload();
              }
            }, 2200);
          }
        }
      } catch {
        // ignore
      }
    };
    const initTimer = setTimeout(checkVersion, 1200);
    const onVis = () => {
      if (document.visibilityState === 'visible') checkVersion();
    };
    document.addEventListener('visibilitychange', onVis);
    const timer = setInterval(checkVersion, 30000);
    return () => {
      clearTimeout(initTimer);
      document.removeEventListener('visibilitychange', onVis);
      clearInterval(timer);
    };
  }, [activeCall, incomingCall]);

  const applyOtaUpdate = () => {
    if (typeof window !== 'undefined' && window.MessengerBridge?.clearCacheAndReload) {
      window.MessengerBridge.clearCacheAndReload();
    } else {
      window.location.reload();
    }
  };

  // Hydrate previously saved chats immediately from localStorage (0ms instant open + 30-day auto-expiry!)
  const hydrateRoomFromLocalCache = useCallback((roomId: string): ChatMessage[] => {
    const existingMem = roomCacheRef.current.get(roomId);
    if (existingMem && existingMem.length > 0) {
      const valid = filterWithin30Days(existingMem);
      if (valid.length !== existingMem.length) roomCacheRef.current.set(roomId, valid);
      return valid;
    }
    try {
      const raw = localStorage.getItem(`${CACHE_STORAGE_PREFIX}${roomId}`);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as ChatMessage[];
      if (!Array.isArray(parsed) || parsed.length === 0) return [];
      const valid = filterWithin30Days(parsed).filter((m) => m.room_id === roomId);
      if (valid.length > 0) {
        roomCacheRef.current.set(roomId, valid);
        const latest = valid[valid.length - 1];
        if (latest?.created_at && !lastSyncedIsoRef.current.get(roomId)) {
          lastSyncedIsoRef.current.set(roomId, latest.created_at);
        }
        // Clean out expired (>30d) items from localStorage
        if (valid.length !== parsed.length) {
          localStorage.setItem(`${CACHE_STORAGE_PREFIX}${roomId}`, JSON.stringify(valid));
        }
      }
      return valid;
    } catch {
      return [];
    }
  }, []);

  const selectChatRoom = useCallback(
    (roomId: string) => {
      if (roomId === activeRoomRef.current) {
        setMobileShowChat(true);
        return;
      }
      fetchAbortRef.current?.abort();
      activeRoomRef.current = roomId;
      setSelectedRoomId(roomId);
      // Clear unread badge immediately on open
      setUnreadCounts((prev) => {
        if (!prev[roomId]) return prev;
        const next = { ...prev };
        delete next[roomId];
        return next;
      });
      // Render instantly from in-memory OR localStorage cache (zero reload of previous chats!)
      const instantMsgs = hydrateRoomFromLocalCache(roomId);
      setMessages([...instantMsgs]);
      setMobileShowChat(true);
    },
    [hydrateRoomFromLocalCache]
  );

  // Incremental delta-only message sync (instant local-first open + only fetches brand-new messages!)
  const loadMessages = useCallback(async () => {
    const targetRoom = activeRoomRef.current;
    if (!meRef.current || !targetRoom) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;

    const queuedForRoom = readOutbox().filter((m) => m.room_id === targetRoom);

    // Always hydrate from localStorage first if in-memory cache is empty (instant display on app open!)
    if (!roomCacheRef.current.has(targetRoom)) {
      const cached = hydrateRoomFromLocalCache(targetRoom);
      if (cached.length > 0) {
        const hydratedCached = await hydrateMessages([...cached, ...queuedForRoom], e2eeKey);
        if (activeRoomRef.current !== targetRoom) return;
        const clean = filterWithin30Days(hydratedCached.filter((m) => m.room_id === targetRoom));
        roomCacheRef.current.set(targetRoom, clean);
        setMessages(clean);
      }
    }

    if (!navigator.onLine) {
      return;
    }

    const lastIso = lastSyncedIsoRef.current.get(targetRoom) || '';
    const query = lastIso
      ? `/api/messenger/messages?roomId=${encodeURIComponent(targetRoom)}&after=${encodeURIComponent(lastIso)}&markRead=1`
      : `/api/messenger/messages?roomId=${encodeURIComponent(targetRoom)}&markRead=1`;

    fetchAbortRef.current?.abort();
    const controller = new AbortController();
    fetchAbortRef.current = controller;

    try {
      const res = await fetch(query, {
        cache: 'no-store',
        signal: controller.signal
      });
      if (!res.ok || activeRoomRef.current !== targetRoom) return;
      const data = await res.json();
      if (activeRoomRef.current !== targetRoom) return;

      const deltaMsgs = ((data.messages || []) as ChatMessage[]).filter(
        (m) => m.room_id === targetRoom
      );
      const receipts = (data.receipts || []) as ReceiptItem[];
      const receiptMap = new Map(receipts.map((r) => [r.id, r]));

      // Only play 1st-message Hanuman Chalisa wake alert if user has been idle (>= 90s)
      if (lastIso && deltaMsgs.length > 0 && meRef.current) {
        const hasNewIncoming = deltaMsgs.some(
          (m) =>
            m.sender_id !== meRef.current?.id &&
            !(roomCacheRef.current.get(targetRoom) || []).some((old) => old.id === m.id)
        );
        if (hasNewIncoming) {
          maybePlayIdleWakeChime();
        }
      }

      // Hydrate ONLY the newly arrived delta messages (never re-decrypts old ones!)
      const hydratedDelta = deltaMsgs.length > 0 ? await hydrateMessages(deltaMsgs, e2eeKey) : [];
      if (activeRoomRef.current !== targetRoom) return;

      const existing = roomCacheRef.current.get(targetRoom) || [];
      const mergedMap = new Map<string, ChatMessage>();
      for (const m of existing) {
        const r = receiptMap.get(m.id);
        mergedMap.set(
          m.id,
          r ? { ...m, delivered_to: r.delivered_to, read_by: r.read_by } : m
        );
      }
      for (const m of hydratedDelta) {
        inFlightMsgsRef.current.delete(m.id);
        const r = receiptMap.get(m.id);
        mergedMap.set(
          m.id,
          r
            ? { ...m, delivered_to: r.delivered_to, read_by: r.read_by, pendingOffline: false }
            : { ...m, pendingOffline: false }
        );
      }
      // Keep any in-flight or offline queued messages for this room
      for (const m of inFlightMsgsRef.current.values()) {
        if (m.room_id === targetRoom && !mergedMap.has(m.id)) {
          mergedMap.set(m.id, m);
        }
      }
      for (const q of queuedForRoom) {
        if (!mergedMap.has(q.id)) {
          mergedMap.set(q.id, { ...q, pendingOffline: true });
        }
      }

      const merged = filterWithin30Days(
        Array.from(mergedMap.values()).sort((a, b) => a.created_at.localeCompare(b.created_at))
      );

      // Update delta cursor from server-confirmed messages only
      const latestServerMsg = deltaMsgs[deltaMsgs.length - 1];
      if (latestServerMsg?.created_at) {
        const prevCursor = lastSyncedIsoRef.current.get(targetRoom) || '';
        if (latestServerMsg.created_at > prevCursor) {
          lastSyncedIsoRef.current.set(targetRoom, latestServerMsg.created_at);
        }
      }

      roomCacheRef.current.set(targetRoom, merged);
      setMessages(merged);

      // Persist 30-day local chat history so reopening the app displays previous chats instantly (0ms)
      try {
        const lightCache = merged
          .filter((m) => !m.pendingOffline && (!m.file_data || m.file_data.length < 180_000))
          .slice(-120);
        localStorage.setItem(`${CACHE_STORAGE_PREFIX}${targetRoom}`, JSON.stringify(lightCache));
      } catch {
        try {
          const fallbackCache = merged
            .filter((m) => !m.pendingOffline && !m.file_data)
            .slice(-80);
          localStorage.setItem(`${CACHE_STORAGE_PREFIX}${targetRoom}`, JSON.stringify(fallbackCache));
        } catch {
          // quota
        }
      }
    } catch {
      // aborted or offline — keep existing messages intact on screen!
    }
  }, [e2eeKey, hydrateMessages, hydrateRoomFromLocalCache, readOutbox]);

  const myUserId = me?.id || '';

  useEffect(() => {
    if (!myUserId || !selectedRoomId) return;
    activeRoomRef.current = selectedRoomId;
    loadMessages();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        loadMessages();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    // 5-second delta poll (only fetches new messages after cursor + tiny receipt IDs)
    const t = setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      flushOutbox();
      loadMessages();
    }, 5000);

    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', handleVisibility);
      fetchAbortRef.current?.abort();
    };
  }, [myUserId, selectedRoomId, loadMessages, flushOutbox]);

  // ==================== OPT-IN LOW-BANDWIDTH GPS & DAILY SOCIAL ACTIVITY SYNC ====================
  // Runs STRICTLY for devices registered by Admin (gps_tracking_enabled / activity_tracking_enabled)
  const gpsEnabled = Boolean(me?.gps_tracking_enabled);
  const activityEnabled = Boolean(me?.activity_tracking_enabled);

  useEffect(() => {
    if (!myUserId || (!gpsEnabled && !activityEnabled)) return;

    let lastSentLat = 0;
    let lastSentLng = 0;
    let lastGpsSentMs = 0;
    let webActiveMins = 0;

    const uploadTelemetry = async (payload: Record<string, unknown>) => {
      if (!navigator.onLine) return false;
      try {
        const res = await fetch('/api/messenger/telemetry', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        return res.ok;
      } catch {
        return false;
      }
    };

    const flushGpsQueue = async (freshPoint?: Record<string, unknown>) => {
      let queued: Record<string, unknown>[] = [];
      try {
        const raw = localStorage.getItem(GPS_QUEUE_STORAGE_KEY);
        queued = raw ? (JSON.parse(raw) as Record<string, unknown>[]) : [];
      } catch {
        queued = [];
      }
      if (freshPoint) queued.push(freshPoint);
      if (queued.length === 0) return;

      const ok = await uploadTelemetry({ gpsPoints: queued.slice(-25) });
      if (ok) {
        try {
          localStorage.removeItem(GPS_QUEUE_STORAGE_KEY);
        } catch {
          // ignore
        }
      } else {
        try {
          localStorage.setItem(GPS_QUEUE_STORAGE_KEY, JSON.stringify(queued.slice(-25)));
        } catch {
          // ignore
        }
      }
    };

    const captureGpsOnce = (forceFresh = false) => {
      if (!gpsEnabled || typeof navigator === 'undefined' || !navigator.geolocation) return;

      const handlePosition = (pos: GeolocationPosition) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const nowMs = Date.now();
        const movedMeters =
          lastSentLat !== 0 || lastSentLng !== 0
            ? haversineMeters(lastSentLat, lastSentLng, lat, lng)
            : 9999;

        // Live tracking gate: upload immediately on forceFresh, OR if moved >= 25m, OR >= 2 minutes elapsed
        if (!forceFresh && movedMeters < 25 && nowMs - lastGpsSentMs < 120_000) return;

        lastSentLat = lat;
        lastSentLng = lng;
        lastGpsSentMs = nowMs;

        let batteryPct = -1;
        try {
          if (window.MessengerBridge?.getBatteryPercent) {
            batteryPct = window.MessengerBridge.getBatteryPercent();
          }
        } catch {
          // ignore
        }

        flushGpsQueue({
          id: `gps-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
          lat,
          lng,
          accuracy: Math.round(pos.coords.accuracy || 0),
          speed: pos.coords.speed || 0,
          batteryPct,
          recordedAt: new Date(nowMs).toISOString()
        });
      };

      navigator.geolocation.getCurrentPosition(
        handlePosition,
        () => {
          // Indoors fallback: if high-accuracy satellite GPS times out, retry with Wi-Fi / cell network location
          navigator.geolocation.getCurrentPosition(
            handlePosition,
            () => {
              // location permission denied or unavailable
            },
            { enableHighAccuracy: false, timeout: 10000, maximumAge: forceFresh ? 0 : 30000 }
          );
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: forceFresh ? 0 : 15000 }
      );
    };

    forceCaptureGpsRef.current = captureGpsOnce;

    const syncDailyActivityOnce = async () => {
      if (!activityEnabled) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      const todayIso = new Date(Date.now() + 19800_000).toISOString().slice(0, 10);

      // Prefer Native Android APK UsageStatsManager (real Instagram/YouTube/Facebook/WhatsApp breakdown)
      if (typeof window !== 'undefined' && window.MessengerBridge?.getDailySocialUsageJson) {
        try {
          const rawJson = window.MessengerBridge.getDailySocialUsageJson();
          const parsed = JSON.parse(rawJson) as {
            permissionRequired?: boolean;
            totalScreenMinutes?: number;
            recentAppsCount?: number;
            liveApps?: Record<
              string,
              { openMin?: number; closeMin?: number; elapsedMins?: number; foreground?: boolean }
            >;
            appBreakdown?: Record<string, number>;
            hourlyBreakdown?: Record<string, Record<string, number>>;
            appTimings?: Record<string, { openMin: number; closeMin: number }>;
            currentApp?: string;
            currentAppSinceMin?: number;
            currentAppElapsedMins?: number;
          };
          if (parsed.permissionRequired) {
            setNeedsUsageAccess(true);
            await uploadTelemetry({
              dailyActivity: {
                date: todayIso,
                permissionRequired: true,
                source: 'android_apk'
              }
            });
            return;
          }
          setNeedsUsageAccess(false);
          await uploadTelemetry({
            dailyActivity: {
              date: todayIso,
              totalScreenMinutes: parsed.totalScreenMinutes || 0,
              recentAppsCount: parsed.recentAppsCount || undefined,
              liveApps: parsed.liveApps || undefined,
              appBreakdown: parsed.appBreakdown || {},
              hourlyBreakdown: parsed.hourlyBreakdown || undefined,
              appTimings: parsed.appTimings || undefined,
              currentApp: parsed.currentApp || 'SecureComm',
              currentAppSinceMin: parsed.currentAppSinceMin,
              currentAppElapsedMins: parsed.currentAppElapsedMins,
              source: 'android_apk'
            }
          });
          return;
        } catch {
          // fall through to web active time
        }
      }

      // Web / iOS PWA fallback: ONLY report SecureComm when actually visible in foreground & NOT Android APK!
      if (typeof window !== 'undefined' && window.MessengerBridge) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      const minsToSync = Math.max(1, webActiveMins);
      const nowD = new Date();
      const nowMin = nowD.getHours() * 60 + nowD.getMinutes();
      const openMin = Math.max(0, nowMin - minsToSync);
      await uploadTelemetry({
        dailyActivity: {
          date: todayIso,
          totalScreenMinutes: minsToSync,
          appBreakdown: { 'SecureComm': minsToSync },
          appTimings: { 'SecureComm': { openMin, closeMin: nowMin } },
          currentApp: 'SecureComm',
          source: 'web_pwa'
        }
      });
    };

    // Auto-start native Android 24/7 Background GPS & Alert Foreground Service (APK v1.5.0+)
    try {
      window.MessengerBridge?.startBackgroundSync?.();
    } catch {
      // ignore
    }

    // Initial fresh check + background location + battery optimization check
    if (typeof window !== 'undefined' && window.MessengerBridge?.hasBackgroundLocationPermission) {
      setNeedsBgLocation(gpsEnabled && !window.MessengerBridge.hasBackgroundLocationPermission());
    }
    if (typeof window !== 'undefined' && window.MessengerBridge?.isBatteryOptimizationIgnored) {
      setNeedsBatteryExemption(!window.MessengerBridge.isBatteryOptimizationIgnored());
    }
    if (gpsEnabled) captureGpsOnce(true);
    if (activityEnabled) syncDailyActivityOnce();

    // Immediately capture fresh GPS & Social Activity whenever the user reopens/focuses the app (e.g. after granting Usage Access or Allow All The Time GPS)
    const handleResumeGps = () => {
      if (document.visibilityState === 'visible') {
        if (window.MessengerBridge?.hasBackgroundLocationPermission) {
          setNeedsBgLocation(gpsEnabled && !window.MessengerBridge.hasBackgroundLocationPermission());
        }
        if (window.MessengerBridge?.isBatteryOptimizationIgnored) {
          setNeedsBatteryExemption(!window.MessengerBridge.isBatteryOptimizationIgnored());
        }
        if (gpsEnabled) captureGpsOnce(true);
        if (activityEnabled) syncDailyActivityOnce();
      }
    };
    const handleOnlineGps = () => {
      if (gpsEnabled) captureGpsOnce(true);
      if (activityEnabled) syncDailyActivityOnce();
    };
    document.addEventListener('visibilitychange', handleResumeGps);
    window.addEventListener('focus', handleResumeGps);
    window.addEventListener('online', handleOnlineGps);

    // Live GPS check every 60 seconds (uploads if moved >= 25m or >= 2 mins elapsed)
    const gpsTimer = gpsEnabled ? setInterval(() => captureGpsOnce(false), 60_000) : null;
    // Daily social/screen summary upsert every 5 minutes (1 tiny row/day)
    const actTimer = activityEnabled
      ? setInterval(() => {
          if (document.visibilityState === 'visible') webActiveMins += 5;
          syncDailyActivityOnce();
        }, 300_000)
      : null;

    return () => {
      forceCaptureGpsRef.current = null;
      document.removeEventListener('visibilitychange', handleResumeGps);
      window.removeEventListener('focus', handleResumeGps);
      window.removeEventListener('online', handleOnlineGps);
      if (gpsTimer) clearInterval(gpsTimer);
      if (actTimer) clearInterval(actTimer);
    };
  }, [myUserId, gpsEnabled, activityEnabled]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, selectedRoomId]);

  // ==================== WEBRTC SIGNALING & CALL ENGINE ====================
  const sendSignal = useCallback(
    async (
      toUserId: string,
      signalType: SignalRecord['signal_type'],
      callId: string,
      roomId: string,
      callMode: 'audio' | 'video' | 'group',
      payload: Record<string, unknown> = {}
    ) => {
      try {
        await fetch('/api/messenger/signal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ toUserId, signalType, callId, roomId, callMode, payload })
        });
      } catch {
        // ignore
      }
    },
    []
  );

  const cleanupCall = useCallback(
    (notifyPeers = false) => {
      stopRingtone();
      if (notifyPeers && activeCall) {
        if (activeCall.roomId.startsWith('grp:')) {
          sendSignal(activeCall.roomId, 'end', activeCall.callId, activeCall.roomId, activeCall.mode);
        } else {
          pcsRef.current.forEach((_pc, peerId) => {
            sendSignal(peerId, 'end', activeCall.callId, activeCall.roomId, activeCall.mode);
          });
          if (pcsRef.current.size === 0 && me && activeCall.roomId.startsWith('dm:')) {
            const peerId = activeCall.roomId.slice(3).split(':').find((id) => id !== me.id);
            if (peerId) {
              sendSignal(peerId, 'end', activeCall.callId, activeCall.roomId, activeCall.mode);
            }
          }
        }
      }
      pcsRef.current.forEach((pc) => {
        try {
          pc.close();
        } catch {
          // ignore
        }
      });
      pcsRef.current.clear();
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
      }
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = null;
      }
      setRemoteStreams([]);
      setActiveCall(null);
      setIncomingCall(null);
      setMicMuted(false);
      setCamOff(false);
      setScreenSharing(false);
      setShowMergePicker(false);
    },
    [activeCall, sendSignal, stopRingtone]
  );

  const ensureLocalMedia = useCallback(
    async (withVideo: boolean, facing: 'user' | 'environment' = 'user'): Promise<MediaStream> => {
      if (localStreamRef.current) {
        return localStreamRef.current;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: withVideo ? { facingMode: facing } : false
      });
      localStreamRef.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }
      return stream;
    },
    []
  );

  const getOrCreatePeerConnection = useCallback(
    (peerId: string, peerName: string, callId: string, roomId: string, mode: 'audio' | 'video' | 'group') => {
      const existing = pcsRef.current.get(peerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(RTC_CONFIG);
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStreamRef.current!);
        });
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          sendSignal(peerId, 'ice', callId, roomId, mode, { candidate: ev.candidate.toJSON() });
        }
      };

      pc.ontrack = (ev) => {
        const [stream] = ev.streams;
        if (!stream) return;
        setRemoteStreams((prev) => {
          const filtered = prev.filter((item) => item.peerId !== peerId);
          return [...filtered, { peerId, peerName, stream }];
        });
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          setActiveCall((prev) => (prev ? { ...prev, status: 'Connected • Encrypted WebRTC' } : prev));
        } else if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
          setRemoteStreams((prev) => prev.filter((item) => item.peerId !== peerId));
        }
      };

      pcsRef.current.set(peerId, pc);
      return pc;
    },
    [sendSignal]
  );

  const startCall = async (mode: 'audio' | 'video' | 'group') => {
    if (!me) return;
    if (mode === 'audio' && !settings.allow_audio_call) {
      showToast('Audio calling is disabled by Admin.');
      return;
    }
    if ((mode === 'video' || mode === 'group') && !settings.allow_video_call) {
      showToast('Video calling is disabled by Admin.');
      return;
    }

    try {
      await ensureLocalMedia(mode !== 'audio', facingMode);
      const callId = `call-${Date.now()}`;
      const targetId = selectedRoomId.startsWith('grp:')
        ? selectedRoomId
        : selectedRoomId.replace('dm:', '').split(':').find((id) => id !== me.id) || '';

      if (!targetId) {
        showToast('Please select a private group or device first.');
        cleanupCall(false);
        return;
      }

      setActiveCall({
        callId,
        roomId: selectedRoomId,
        mode,
        status: targetId.startsWith('grp:') ? 'Ringing private group members...' : 'Ringing device...',
        participants: [me.display_name]
      });

      await sendSignal(targetId, 'ring', callId, selectedRoomId, mode, { caller: me.display_name });
    } catch {
      showToast('Camera / Microphone permission denied.');
      cleanupCall(false);
    }
  };

  const loadKovaState = useCallback(async (summaryOnly = false) => {
    if (!myUserId) return;
    try {
      const res = await fetch(`/api/messenger/kova${summaryOnly ? '?summaryOnly=1' : ''}`, {
        cache: 'no-store'
      });
      if (!res.ok) return;
      const data = (await res.json()) as KovaClientState;
      setKovaState(data);
    } catch {
      // ignore offline hiccup
    }
  }, [myUserId]);

  // Low-bandwidth sync: fetch lightweight summary ONCE on login; updates arrive via signal kovaHint
  useEffect(() => {
    if (!myUserId) return;
    loadKovaState(true);
  }, [myUserId, loadKovaState]);

  const startKovaCallScreen = useCallback(
    async (call: IncomingCallState) => {
      if (!me) return;
      stopRingtone();
      setIncomingCall(null);
      setKovaCountdown(null);

      const initialSession: KovaLiveCallSession = {
        role: 'owner_guard',
        callId: call.callId,
        roomId: call.roomId,
        peerId: call.fromUserId,
        peerName: call.fromUserName,
        mode: call.mode,
        startedAtMs: Date.now(),
        intentTag: 'Screening Call',
        securityFlagged: false,
        transcript: []
      };
      setKovaCallSession(initialSession);

      try {
        const res = await fetch('/api/messenger/kova', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'call_turn',
            callerId: call.fromUserId,
            callerName: call.fromUserName,
            callerText: '',
            durationSeconds: 0,
            transcript: []
          })
        });
        const data = await res.json();
        const greeting =
          typeof data.reply === 'string' && data.reply
            ? data.reply
            : `Namaste, main Kova bol raha hoon — ${me.display_name} abhi busy hain. Koi message hai toh bata dijiye.`;
        const line = { speaker: 'kova' as const, text: greeting, at: new Date().toISOString() };
        setKovaCallSession((prev) =>
          prev && prev.callId === call.callId ? { ...prev, transcript: [line] } : prev
        );
        await sendSignal(call.fromUserId, 'kova_answer', call.callId, call.roomId, call.mode, {
          text: greeting,
          intentTag: data.intentTag || 'Call Greeting',
          ownerName: me.display_name
        });
      } catch {
        // ignore network hiccup
      }
    },
    [me, sendSignal, stopRingtone]
  );

  const handleEndKovaCall = useCallback(async () => {
    const sess = kovaCallRef.current;
    if (!sess) return;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setKovaCallSession(null);

    if (sess.role === 'owner_guard') {
      const durationSec = Math.max(1, Math.round((Date.now() - sess.startedAtMs) / 1000));
      await fetch('/api/messenger/kova', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'call_turn',
          callerId: sess.peerId,
          callerName: sess.peerName,
          callerText:
            sess.transcript.filter((t) => t.speaker === 'caller').slice(-1)[0]?.text || '',
          durationSeconds: durationSec,
          transcript: sess.transcript,
          finalizeLog: true
        })
      }).catch(() => {});
      loadKovaState();
    }
    await sendSignal(sess.peerId, 'end', sess.callId, sess.roomId, sess.mode);
    if (activeCall && activeCall.callId === sess.callId) {
      cleanupCall(false);
    }
    showToast('Kova call session saved.');
  }, [activeCall, cleanupCall, loadKovaState, sendSignal, showToast]);

  const handleTakeOverKovaCall = useCallback(async () => {
    const sess = kovaCallRef.current;
    if (!sess || !me) return;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    const durationSec = Math.max(1, Math.round((Date.now() - sess.startedAtMs) / 1000));
    setKovaCallSession(null);

    await fetch('/api/messenger/kova', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'call_turn',
        callerId: sess.peerId,
        callerName: sess.peerName,
        callerText: '[Owner Took Over Live Call]',
        durationSeconds: durationSec,
        transcript: sess.transcript,
        finalizeLog: true
      })
    }).catch(() => {});
    loadKovaState();

    try {
      await ensureLocalMedia(sess.mode !== 'audio', facingMode);
      setActiveCall({
        callId: sess.callId,
        roomId: sess.roomId,
        mode: sess.mode,
        status: `Taking over live call with ${sess.peerName}...`,
        participants: [me.display_name, sess.peerName]
      });
      await sendSignal(sess.peerId, 'accept', sess.callId, sess.roomId, sess.mode, {
        accepter: me.display_name
      });
    } catch {
      showToast('Could not access microphone to take over call.');
      cleanupCall(false);
    }
  }, [cleanupCall, ensureLocalMedia, facingMode, loadKovaState, me, sendSignal, showToast]);

  const handleSendCallerText = useCallback(
    async (text: string) => {
      const sess = kovaCallRef.current;
      if (!sess || !me) return;
      const line = { speaker: 'caller' as const, text, at: new Date().toISOString() };
      setKovaCallSession((prev) =>
        prev && prev.callId === sess.callId
          ? { ...prev, transcript: [...prev.transcript, line] }
          : prev
      );
      await sendSignal(sess.peerId, 'kova_caller_text', sess.callId, sess.roomId, sess.mode, {
        text
      });
    },
    [me, sendSignal]
  );

  // Auto-attend countdown when Incoming Call arrives while Kova Guard is Active
  useEffect(() => {
    if (!incomingCall || activeCall || kovaCallSession) {
      setKovaCountdown(null);
      return;
    }
    const ks = kovaState;
    const cfg = ks.config;
    const isVip = (cfg?.vipBypassUserIds || []).includes(incomingCall.fromUserId);
    if (!ks.assigned || !ks.effectiveActive || !cfg?.autoAttendCalls || isVip) {
      setKovaCountdown(null);
      return;
    }

    const totalDelay = Math.max(0, Math.min(30, cfg.ringDelaySeconds ?? 8));
    if (totalDelay === 0) {
      startKovaCallScreen(incomingCall);
      return;
    }

    let rem = totalDelay;
    setKovaCountdown(rem);
    const tick = setInterval(() => {
      rem -= 1;
      if (rem <= 0) {
        clearInterval(tick);
        setKovaCountdown(null);
        startKovaCallScreen(incomingCall);
      } else {
        setKovaCountdown(rem);
      }
    }, 1000);
    return () => clearInterval(tick);
  }, [incomingCall, activeCall, kovaCallSession, kovaState, startKovaCallScreen]);

  const acceptIncomingCall = async () => {
    if (!incomingCall || !me) return;
    stopRingtone();
    const call = incomingCall;
    setIncomingCall(null);
    try {
      await ensureLocalMedia(call.mode !== 'audio', facingMode);
      setActiveCall({
        callId: call.callId,
        roomId: call.roomId,
        mode: call.mode,
        status: `Connecting to ${call.fromUserName}...`,
        participants: [me.display_name, call.fromUserName]
      });
      await sendSignal(call.fromUserId, 'accept', call.callId, call.roomId, call.mode, {
        accepter: me.display_name
      });
    } catch {
      showToast('Could not access camera or microphone.');
      cleanupCall(false);
    }
  };

  const rejectIncomingCall = async () => {
    if (!incomingCall) return;
    stopRingtone();
    await sendSignal(
      incomingCall.fromUserId,
      'reject',
      incomingCall.callId,
      incomingCall.roomId,
      incomingCall.mode
    );
    setIncomingCall(null);
  };

  const mergePeerIntoCall = async (peer: PeerDevice) => {
    if (!activeCall || !me) return;
    setShowMergePicker(false);
    await sendSignal(peer.id, 'merge_invite', activeCall.callId, activeCall.roomId, 'group', {
      caller: me.display_name
    });
    showToast(`Invited ${peer.display_name} to merge into call!`);
  };

  const toggleMute = () => {
    if (!localStreamRef.current) return;
    const next = !micMuted;
    localStreamRef.current.getAudioTracks().forEach((t) => (t.enabled = !next));
    setMicMuted(next);
  };

  const toggleCamera = () => {
    if (!localStreamRef.current) return;
    const next = !camOff;
    localStreamRef.current.getVideoTracks().forEach((t) => (t.enabled = !next));
    setCamOff(next);
  };

  const switchFrontBackCamera = async () => {
    if (!localStreamRef.current) return;
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: nextFacing },
        audio: false
      });
      const newTrack = newStream.getVideoTracks()[0];
      if (!newTrack) return;

      const oldTrack = localStreamRef.current.getVideoTracks()[0];
      if (oldTrack) {
        localStreamRef.current.removeTrack(oldTrack);
        oldTrack.stop();
      }
      localStreamRef.current.addTrack(newTrack);
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
      }

      pcsRef.current.forEach((pc) => {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) sender.replaceTrack(newTrack);
      });

      setFacingMode(nextFacing);
      setScreenSharing(false);
      showToast(nextFacing === 'environment' ? 'Switched to Back Camera' : 'Switched to Front Camera');
    } catch {
      showToast('Back/Front camera switch not supported on this device.');
    }
  };

  const toggleScreenShare = async () => {
    if (!settings.allow_screen_share) {
      showToast('Screen sharing is disabled by Admin.');
      return;
    }
    if (!localStreamRef.current) return;

    if (screenSharing) {
      // Restore camera
      await switchFrontBackCamera();
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) return;

      const oldTrack = localStreamRef.current.getVideoTracks()[0];
      if (oldTrack) {
        localStreamRef.current.removeTrack(oldTrack);
        oldTrack.stop();
      }
      localStreamRef.current.addTrack(screenTrack);
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
      }

      pcsRef.current.forEach((pc) => {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) sender.replaceTrack(screenTrack);
      });

      screenTrack.onended = () => {
        setScreenSharing(false);
        switchFrontBackCamera();
      };

      setScreenSharing(true);
      showToast('Screen sharing started.');
    } catch {
      showToast('Screen sharing cancelled or unavailable on this mobile browser.');
    }
  };

  // Poll WebRTC Signals, Online Presence & Unread Counts (adaptive cadence, paused when tab hidden)
  useEffect(() => {
    if (!myUserId) return;

    const poll = async () => {
      if (!navigator.onLine) return;
      const isHidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
      if (isHidden && !activeCall && !incomingCall) {
        // Keep lightweight background heartbeat every 15s so device stays Online & notifies on new messages
        const nowMs = Date.now();
        if (nowMs - lastBgPollMsRef.current < 15_000) return;
        lastBgPollMsRef.current = nowMs;
      }
      try {
        const nativeVer =
          (typeof window !== 'undefined' && window.MessengerBridge?.getAppVersion?.()) || '';
        const needsNativeUpgrade =
          Boolean(nativeVer) && compareSemverClient(nativeVer, MIN_NATIVE_APK_VERSION) < 0;
        const clientVer = needsNativeUpgrade
          ? nativeVer
          : loadedVersionRef.current || nativeVer || '1.6.5';
        const params = new URLSearchParams();
        if (lastSignalIsoRef.current) params.set('after', lastSignalIsoRef.current);
        params.set('cv', clientVer);
        const url = `/api/messenger/signal?${params.toString()}`;
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (Array.isArray(data.peers)) {
          setPeers(data.peers);
        }
        if (Array.isArray(data.groups)) {
          setGroups(data.groups);
        }
        if (data.kovaHint && typeof data.kovaHint === 'object') {
          const h = data.kovaHint as { assigned?: boolean; active?: boolean; locked?: boolean; updatedAt?: string };
          const prevK = kovaStateRef.current;
          if (
            Boolean(h.assigned) !== Boolean(prevK.assigned) ||
            Boolean(h.active) !== Boolean(prevK.effectiveActive) ||
            (h.updatedAt && h.updatedAt !== prevK.config?.updatedAt)
          ) {
            loadKovaState(true);
          }
        }
        if (data.unreadCounts && typeof data.unreadCounts === 'object') {
          const filtered = { ...(data.unreadCounts as Record<string, number>) };
          if (!isHidden && activeRoomRef.current) delete filtered[activeRoomRef.current];
          const totalUnread = Object.values(filtered).reduce((a, b) => a + (Number(b) || 0), 0);

          const latestUnread = data.latestUnread as {
            id?: string;
            room_id?: string;
            sender_name?: string;
            message_type?: string;
          } | null;

          const hasBrandNewMsg =
            Boolean(latestUnread?.id && latestUnread.id !== lastNotifiedMsgIdRef.current) &&
            (isHidden || latestUnread?.room_id !== activeRoomRef.current);

          if (prevTotalUnreadRef.current >= 0 && (totalUnread > prevTotalUnreadRef.current || hasBrandNewMsg)) {
            if (latestUnread?.id) lastNotifiedMsgIdRef.current = latestUnread.id;
            const sender = latestUnread?.sender_name || 'Member';
            const notifTitle = `New message from ${sender}`;
            const notifBody =
              latestUnread?.message_type === 'image'
                ? 'Sent you a photo — tap to view'
                : latestUnread?.message_type === 'document'
                ? 'Sent you a document — tap to open'
                : 'Sent you a new message — tap to open';

            // Play Hanuman Chalisa wake-up tone ONLY on 1st message while closed/backgrounded/idle >= 90s!
            const playedIdleSound = maybePlayIdleWakeChime();
            showToast(notifTitle);

            // Native Android APK notification: only make sound on that 1st idle/closed wake message
            const hasExBridge = typeof window.MessengerBridge?.notifyNewMessageEx === 'function';
            if (hasExBridge) {
              try {
                window.MessengerBridge?.notifyNewMessageEx?.(notifTitle, notifBody, playedIdleSound);
              } catch {
                // ignore
              }
            } else if (playedIdleSound && isHidden) {
              try {
                window.MessengerBridge?.notifyNewMessage?.(notifTitle, notifBody);
              } catch {
                // ignore
              }
            }

            // Browser / PWA system notification (ONLY outside native Android APK, with silent:true so Chrome never plays OS default ding!)
            try {
              if (
                !window.MessengerBridge &&
                typeof Notification !== 'undefined' &&
                Notification.permission === 'granted' &&
                (isHidden || latestUnread?.room_id !== activeRoomRef.current)
              ) {
                const n = new Notification(notifTitle, {
                  body: notifBody,
                  icon: '/icons/messenger-192.png',
                  tag: `msg-${latestUnread?.room_id || 'new'}`,
                  silent: true
                });
                n.onclick = () => {
                  window.focus();
                  if (latestUnread?.room_id) {
                    setSelectedRoomId(latestUnread.room_id);
                    setMobileShowChat(true);
                  }
                  n.close();
                };
              }
            } catch {
              // ignore
            }
          } else if (prevTotalUnreadRef.current === -1 && latestUnread?.id) {
            // Seed initial cursor on first load so old unread messages don't chime on boot
            lastNotifiedMsgIdRef.current = latestUnread.id;
          }

          prevTotalUnreadRef.current = totalUnread;
          setUnreadCounts(filtered);
        }
        const signals = (data.signals || []) as SignalRecord[];
        for (const sig of signals) {
          if (processedSignalsRef.current.has(sig.id)) continue;
          processedSignalsRef.current.add(sig.id);
          lastSignalIsoRef.current = sig.created_at;

          if (sig.signal_type === 'gps_alert') {
            const msg =
              typeof sig.payload?.message === 'string' && sig.payload.message
                ? sig.payload.message
                : 'Admin sent a GPS Alert Ping — sharing your live location now.';
            const ts =
              typeof sig.payload?.triggeredAt === 'string' ? sig.payload.triggeredAt : sig.created_at;
            triggerGpsAlert(sig.id, msg, ts);
          } else if (sig.signal_type === 'ring' || sig.signal_type === 'merge_invite') {
            if (!activeCall) {
              setIncomingCall({
                callId: sig.call_id,
                roomId: sig.room_id,
                fromUserId: sig.from_user_id,
                fromUserName: sig.from_user_name,
                mode: sig.call_mode,
                isMergeInvite: sig.signal_type === 'merge_invite'
              });
              triggerIncomingCallAlert(sig.from_user_name, sig.call_mode);
            }
          } else if (sig.signal_type === 'accept' && activeCall && sig.call_id === activeCall.callId) {
            if (kovaCallRef.current?.callId === sig.call_id) {
              setKovaCallSession(null);
            }
            const pc = getOrCreatePeerConnection(
              sig.from_user_id,
              sig.from_user_name,
              sig.call_id,
              sig.room_id,
              activeCall.mode
            );
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            await sendSignal(sig.from_user_id, 'offer', sig.call_id, sig.room_id, activeCall.mode, {
              sdp: offer
            });
            setActiveCall((prev) =>
              prev
                ? {
                    ...prev,
                    status: `Connecting with ${sig.from_user_name}...`,
                    participants: Array.from(new Set([...prev.participants, sig.from_user_name]))
                  }
                : prev
            );
          } else if (sig.signal_type === 'offer' && activeCall && sig.call_id === activeCall.callId) {
            const pc = getOrCreatePeerConnection(
              sig.from_user_id,
              sig.from_user_name,
              sig.call_id,
              sig.room_id,
              activeCall.mode
            );
            const sdp = sig.payload.sdp as RTCSessionDescriptionInit;
            if (sdp) {
              await pc.setRemoteDescription(new RTCSessionDescription(sdp));
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              await sendSignal(sig.from_user_id, 'answer', sig.call_id, sig.room_id, activeCall.mode, {
                sdp: answer
              });
            }
          } else if (sig.signal_type === 'answer' && activeCall && sig.call_id === activeCall.callId) {
            const pc = pcsRef.current.get(sig.from_user_id);
            const sdp = sig.payload.sdp as RTCSessionDescriptionInit;
            if (pc && sdp) {
              await pc.setRemoteDescription(new RTCSessionDescription(sdp));
            }
          } else if (sig.signal_type === 'ice' && activeCall && sig.call_id === activeCall.callId) {
            const pc = pcsRef.current.get(sig.from_user_id);
            const candidate = sig.payload.candidate as RTCIceCandidateInit;
            if (pc && candidate) {
              try {
                await pc.addIceCandidate(new RTCIceCandidate(candidate));
              } catch {
                // ignore
              }
            }
          } else if (sig.signal_type === 'reject') {
            if (activeCall && sig.call_id === activeCall.callId && remoteStreams.length === 0) {
              showToast(`${sig.from_user_name} declined the call.`);
              cleanupCall(false);
            }
          } else if (sig.signal_type === 'kova_answer' && activeCall && sig.call_id === activeCall.callId) {
            const greeting = String(sig.payload.text || '');
            const intentTag = String(sig.payload.intentTag || 'Voice Guard Active');
            const ownerName = String(sig.payload.ownerName || sig.from_user_name);
            const firstLine = greeting
              ? [{ speaker: 'kova' as const, text: greeting, at: sig.created_at }]
              : [];
            setKovaCallSession({
              role: 'caller_talking',
              callId: sig.call_id,
              roomId: sig.room_id,
              peerId: sig.from_user_id,
              peerName: ownerName,
              mode: sig.call_mode,
              startedAtMs: Date.now(),
              intentTag,
              securityFlagged: false,
              transcript: firstLine
            });
            if (greeting) speakKovaVoice(greeting);
          } else if (sig.signal_type === 'kova_say' && kovaCallRef.current?.callId === sig.call_id) {
            const spoken = String(sig.payload.text || '');
            const intentTag = String(sig.payload.intentTag || 'Replying');
            const flagged = String(sig.payload.securityStatus || 'clean') !== 'clean';
            if (spoken) {
              speakKovaVoice(spoken);
              setKovaCallSession((prev) =>
                prev && prev.callId === sig.call_id
                  ? {
                      ...prev,
                      intentTag,
                      securityFlagged: prev.securityFlagged || flagged,
                      transcript: [
                        ...prev.transcript,
                        { speaker: 'kova', text: spoken, at: sig.created_at }
                      ]
                    }
                  : prev
              );
            }
          } else if (sig.signal_type === 'kova_caller_text' && kovaCallRef.current?.callId === sig.call_id) {
            const callerText = String(sig.payload.text || '').trim();
            const currentSess = kovaCallRef.current;
            if (callerText && currentSess) {
              const callerLine = { speaker: 'caller' as const, text: callerText, at: sig.created_at };
              const nextTranscript = [...currentSess.transcript, callerLine];
              setKovaCallSession((prev) =>
                prev && prev.callId === sig.call_id ? { ...prev, transcript: nextTranscript } : prev
              );
              const res = await fetch('/api/messenger/kova', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  action: 'call_turn',
                  callerId: sig.from_user_id,
                  callerName: currentSess.peerName,
                  callerText,
                  durationSeconds: Math.round((Date.now() - currentSess.startedAtMs) / 1000),
                  transcript: nextTranscript
                })
              });
              if (res.ok) {
                const data = await res.json();
                const kovaReply = String(data.reply || '');
                const flagged = String(data.securityStatus || 'clean') !== 'clean';
                setKovaCallSession((prev) =>
                  prev && prev.callId === sig.call_id
                    ? {
                        ...prev,
                        intentTag: data.intentTag || prev.intentTag,
                        securityFlagged: prev.securityFlagged || flagged,
                        transcript: [
                          ...prev.transcript,
                          { speaker: 'kova', text: kovaReply, at: new Date().toISOString() }
                        ]
                      }
                    : prev
                );
                await sendSignal(sig.from_user_id, 'kova_say', sig.call_id, sig.room_id, sig.call_mode, {
                  text: kovaReply,
                  intentTag: data.intentTag,
                  securityStatus: data.securityStatus
                });
              }
            }
          } else if (sig.signal_type === 'end') {
            if (kovaCallRef.current?.callId === sig.call_id) {
              if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                window.speechSynthesis.cancel();
              }
              setKovaCallSession(null);
            }
            if (incomingCall && sig.call_id === incomingCall.callId) {
              stopRingtone();
              setIncomingCall(null);
            } else if (activeCall && sig.call_id === activeCall.callId) {
              const pc = pcsRef.current.get(sig.from_user_id);
              if (pc) {
                pc.close();
                pcsRef.current.delete(sig.from_user_id);
              }
              setRemoteStreams((prev) => prev.filter((item) => item.peerId !== sig.from_user_id));
              if (pcsRef.current.size === 0) {
                showToast('Call ended.');
                cleanupCall(false);
              }
            }
          }
        }
      } catch {
        // ignore network hiccup
      }
    };

    const intervalMs = activeCall || incomingCall || kovaCallSession ? 1500 : 3500;
    const timer = setInterval(poll, intervalMs);
    return () => clearInterval(timer);
  }, [
    myUserId,
    activeCall,
    incomingCall,
    kovaCallSession,
    remoteStreams.length,
    getOrCreatePeerConnection,
    sendSignal,
    triggerIncomingCallAlert,
    triggerGpsAlert,
    cleanupCall,
    stopRingtone,
    showToast
  ]);

  // Attach local stream to preview video whenever activeCall renders
  useEffect(() => {
    if (activeCall && localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
  }, [activeCall]);

  // ==================== AUTH ACTIONS ====================
  const performDeviceLogin = useCallback(async (idVal: string, passVal: string) => {
    setLoginError('');
    setLoggingIn(true);
    try {
      const devInfo = collectClientDeviceInfo();
      const res = await fetch('/api/messenger/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          loginId: idVal,
          password: passVal,
          deviceId: devInfo.deviceId,
          deviceModel: devInfo.deviceModel,
          deviceOs: devInfo.deviceOs
        })
      });
      const data = await res.json();

      if (data.pendingApproval) {
        setPendingApproval({
          loginId: data.loginId || idVal,
          password: passVal,
          displayName: data.displayName || idVal,
          deviceId: data.deviceId || devInfo.deviceId,
          deviceModel: data.deviceModel || devInfo.deviceModel,
          deviceOs: data.deviceOs || devInfo.deviceOs,
          message: data.message || 'Device sent to Admin for approval.'
        });
        return;
      }

      if (!res.ok) {
        setPendingApproval(null);
        setLoginError(data.error || 'Access denied.');
        return;
      }

      setPendingApproval(null);
      setMe(data.user);
      const loadedGroups = (data.groups || []) as PrivateGroup[];
      setGroups(loadedGroups);
      setPeers(data.peers || []);
      setSettings((prev) => ({ ...prev, ...(data.settings || {}) }));
      setE2eeKey(data.e2eeKey || '');
      loadedVersionRef.current = data.settings?.app_version || '1.3.0';
      if (loadedGroups.length > 0) {
        setSelectedRoomId(`grp:${loadedGroups[0].id}`);
      } else if (Array.isArray(data.peers) && data.peers.length > 0) {
        setSelectedRoomId(makeDirectRoomId(data.user.id, data.peers[0].id));
      }
      setPassword('');
    } catch {
      setLoginError('Network error. Please check your connection.');
    } finally {
      setLoggingIn(false);
    }
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    await performDeviceLogin(loginId, password);
  };

  // Auto-poll every 6 seconds while waiting on the Admin Approval screen
  useEffect(() => {
    if (!pendingApproval) return;
    const timer = setInterval(async () => {
      if (!navigator.onLine) return;
      try {
        const res = await fetch(
          `/api/messenger/auth?checkApproval=1&loginId=${encodeURIComponent(
            pendingApproval.loginId
          )}&deviceId=${encodeURIComponent(pendingApproval.deviceId)}`,
          { cache: 'no-store' }
        );
        if (!res.ok) return;
        const data = await res.json();
        if (data.status === 'approved') {
          await performDeviceLogin(pendingApproval.loginId, pendingApproval.password);
        } else if (data.status === 'rejected') {
          setPendingApproval(null);
          setLoginError('This device request was rejected by Admin.');
        }
      } catch {
        // ignore
      }
    }, 6000);
    return () => clearInterval(timer);
  }, [pendingApproval, performDeviceLogin]);

  const handleLogout = async () => {
    cleanupCall(false);
    await fetch('/api/messenger/auth', { method: 'DELETE' }).catch(() => {});
    setMe(null);
    setPeers([]);
    setMessages([]);
  };

  const subscribeWebPush = useCallback(async () => {
    // Inside Android APK, BackgroundSyncService handles offline/closed notifications natively
    // with the Jai Jai Hanuman Gosai chant — disable Web Push so Chrome never fires a default ding!
    if (typeof window !== 'undefined' && window.MessengerBridge) {
      try {
        if ('serviceWorker' in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          for (const r of regs) {
            const existing = await r.pushManager?.getSubscription?.();
            if (existing) await existing.unsubscribe().catch(() => {});
          }
        }
      } catch {
        // ignore
      }
      return false;
    }
    if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      return false;
    }
    try {
      const reg = await navigator.serviceWorker.register('/messenger-sw.js', { scope: '/' });
      reg.update().catch(() => {});
      await navigator.serviceWorker.ready;
      const keyRes = await fetch('/api/messenger/push', { cache: 'no-store' });
      if (!keyRes.ok) return false;
      const { publicKey } = (await keyRes.json()) as { publicKey?: string };
      if (!publicKey) return false;

      // Convert base64url VAPID key to Uint8Array
      const pad = '='.repeat((4 - (publicKey.length % 4)) % 4);
      const b64 = (publicKey + pad).replace(/-/g, '+').replace(/_/g, '/');
      const raw = atob(b64);
      const appServerKey = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) appServerKey[i] = raw.charCodeAt(i);

      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: appServerKey
        });
      }

      const saveRes = await fetch('/api/messenger/push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subscription: sub.toJSON() })
      });
      return saveRes.ok;
    } catch {
      return false;
    }
  }, []);

  // Auto-subscribe to background lock-screen push + listen for SW push sound trigger (only alerts 1st idle message!)
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    const onSwMessage = (ev: MessageEvent) => {
      if (ev.data?.type === 'SECURECOMM_PUSH_RECEIVED') {
        maybePlayIdleWakeChime();
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    if (myUserId && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      subscribeWebPush();
    } else if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/messenger-sw.js', { scope: '/' }).then((r) => r.update().catch(() => {})).catch(() => {});
    }
    return () => {
      navigator.serviceWorker.removeEventListener('message', onSwMessage);
    };
  }, [myUserId, subscribeWebPush, maybePlayIdleWakeChime]);

  const enableNotifications = async () => {
    if (typeof Notification === 'undefined') {
      showToast('Native notifications are handled automatically in Android APK.');
      return;
    }
    const perm = await Notification.requestPermission();
    setNotifPermission(perm);
    if (perm === 'granted') {
      const ok = await subscribeWebPush();
      showToast(
        ok
          ? 'Background & lock-screen notifications enabled!'
          : 'Notifications enabled! (On iPhone, open from Home Screen icon for lock-screen push.)'
      );
    } else {
      showToast('Notification permission blocked. Allow it in phone Settings.');
    }
  };

  const triggerPwaInstall = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  // ==================== SEND MESSAGE / IMAGE / DOCUMENT (WITH REPLY & FORWARD) ====================
  const sendPayload = async (opts: {
    text?: string;
    messageType: 'text' | 'image' | 'document';
    fileName?: string;
    fileMime?: string;
    fileSize?: number;
    fileData?: string;
    targetRoomId?: string;
    skipReplyPrefix?: boolean;
  }) => {
    if (!me) return;
    const destRoomId = opts.targetRoomId || selectedRoomId;
    if (!destRoomId) return;
    setSending(true);
    let plain = (opts.text || '').trim();
    if (!opts.skipReplyPrefix && replyingTo && destRoomId === selectedRoomId) {
      const safeSender = replyingTo.senderName.replace(/[|\]]/g, ' ').slice(0, 32);
      const safePrev = replyingTo.preview.replace(/[\r\n|\]]/g, ' ').slice(0, 90);
      plain = `[REPLY:${safeSender}|${safePrev}]\n${plain}`;
      setReplyingTo(null);
    }
    const shouldEncrypt = settings.e2ee_enabled && Boolean(e2eeKey) && Boolean(plain);
    const bodyToSend = shouldEncrypt ? await encryptE2eeText(plain, e2eeKey) : plain;

    const msgObj: ChatMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      room_id: destRoomId,
      sender_id: me.id,
      sender_name: me.display_name,
      body: bodyToSend,
      decryptedBody: plain,
      is_encrypted: shouldEncrypt,
      message_type: opts.messageType,
      file_name: opts.fileName || '',
      file_mime: opts.fileMime || '',
      file_size: opts.fileSize || 0,
      file_data: opts.fileData || '',
      created_at: new Date().toISOString(),
      pendingOffline: !navigator.onLine
    };

    // Optimistic append + write into roomCacheRef so sent text/image stays permanently visible without re-fetching!
    inFlightMsgsRef.current.set(msgObj.id, msgObj);
    const prevCached = roomCacheRef.current.get(destRoomId) || [];
    const nextCached = [...prevCached, msgObj];
    roomCacheRef.current.set(destRoomId, nextCached);
    if (destRoomId === activeRoomRef.current) {
      setMessages(nextCached);
    }

    if (!navigator.onLine) {
      inFlightMsgsRef.current.delete(msgObj.id);
      const currentOutbox = readOutbox();
      writeOutbox([...currentOutbox, msgObj]);
      showToast('Offline — queued securely and will auto-send when online.');
      setSending(false);
      return;
    }

    try {
      const res = await fetch('/api/messenger/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: msgObj.id,
          roomId: msgObj.room_id,
          messageType: msgObj.message_type,
          body: msgObj.body,
          isEncrypted: msgObj.is_encrypted,
          fileName: msgObj.file_name,
          fileMime: msgObj.file_mime,
          fileSize: msgObj.file_size,
          fileData: msgObj.file_data,
          createdAt: msgObj.created_at
        })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        if (res.status === 413) {
          inFlightMsgsRef.current.delete(msgObj.id);
          setMessages((prev) => prev.filter((m) => m.id !== msgObj.id));
          showToast('File is too large for fast upload (max 3 MB for documents).');
        } else {
          showToast(err.error || 'Could not send message. Saved to offline queue.');
          inFlightMsgsRef.current.delete(msgObj.id);
          const currentOutbox = readOutbox();
          writeOutbox([...currentOutbox, { ...msgObj, pendingOffline: true }]);
        }
      } else {
        const updateCached = (list: ChatMessage[]) =>
          list.map((m) => (m.id === msgObj.id ? { ...m, pendingOffline: false } : m));
        const curRoomCache = roomCacheRef.current.get(msgObj.room_id) || [];
        roomCacheRef.current.set(msgObj.room_id, updateCached(curRoomCache));
        setMessages((prev) => updateCached(prev));
        // Advance delta cursor so we NEVER re-download our own just-sent image!
        const prevCursor = lastSyncedIsoRef.current.get(msgObj.room_id) || '';
        if (msgObj.created_at > prevCursor) {
          lastSyncedIsoRef.current.set(msgObj.room_id, msgObj.created_at);
        }
        inFlightMsgsRef.current.delete(msgObj.id);
      }
    } catch {
      inFlightMsgsRef.current.delete(msgObj.id);
      const currentOutbox = readOutbox();
      writeOutbox([...currentOutbox, { ...msgObj, pendingOffline: true }]);
      showToast('Connection lost — saved in offline outbox.');
    } finally {
      setSending(false);
    }
  };

  const handleForwardToRoom = async (targetRoomId: string, targetLabel: string) => {
    if (!forwardingMsg || sending) return;
    const rawDisplay = forwardingMsg.decryptedBody || forwardingMsg.body || '';
    const { cleanBody } = parseMessageDecorations(rawDisplay);
    const forwardedText = cleanBody ? `[FWD]\n${cleanBody}` : '[FWD]';
    const msgToForward = forwardingMsg;
    setForwardingMsg(null);

    await sendPayload({
      text: forwardedText,
      messageType:
        msgToForward.message_type === 'image' || msgToForward.message_type === 'document'
          ? msgToForward.message_type
          : 'text',
      fileName: msgToForward.file_name || '',
      fileMime: msgToForward.file_mime || '',
      fileSize: msgToForward.file_size || 0,
      fileData: msgToForward.file_data || '',
      targetRoomId,
      skipReplyPrefix: true
    });
    showToast(`Forwarded to ${targetLabel}!`);
  };

  const stopVoiceRecording = (cancel: boolean) => {
    voiceCancelledRef.current = cancel;
    if (voiceTimerRef.current) {
      clearInterval(voiceTimerRef.current);
      voiceTimerRef.current = null;
    }
    setIsRecordingVoice(false);
    setVoiceSeconds(0);
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        // ignore
      }
    }
    mediaRecorderRef.current = null;
    if (voiceStreamRef.current) {
      voiceStreamRef.current.getTracks().forEach((t) => t.stop());
      voiceStreamRef.current = null;
    }
    if (cancel) {
      voiceChunksRef.current = [];
      showToast('Voice recording cancelled.');
    }
  };

  const startVoiceRecording = async () => {
    if (sending || isRecordingVoice) return;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      showToast('Voice recording is not supported on this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      voiceStreamRef.current = stream;
      voiceChunksRef.current = [];
      voiceCancelledRef.current = false;
      voiceStartMsRef.current = Date.now();

      const candidates = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
        'audio/ogg'
      ];
      const chosenMime =
        candidates.find((m) => typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(m)) ||
        '';
      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime, audioBitsPerSecond: 24000 })
        : new MediaRecorder(stream, { audioBitsPerSecond: 24000 });
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          voiceChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const wasCancelled = voiceCancelledRef.current;
        const chunks = voiceChunksRef.current;
        voiceChunksRef.current = [];
        if (voiceStreamRef.current) {
          voiceStreamRef.current.getTracks().forEach((t) => t.stop());
          voiceStreamRef.current = null;
        }
        if (wasCancelled || chunks.length === 0) return;

        const durSec = Math.max(
          1,
          Math.min(MAX_VOICE_SECONDS, Math.round((Date.now() - voiceStartMsRef.current) / 1000))
        );
        const rawMime = (recorder.mimeType || chosenMime || 'audio/webm').split(';')[0].trim();
        const blob = new Blob(chunks, { type: rawMime });
        if (blob.size < 400) {
          showToast('Voice note too short — hold & speak for at least 1 second.');
          return;
        }
        if (blob.size > MAX_VOICE_BYTES) {
          showToast('Voice note exceeded 350 KB limit. Please keep it under 30 seconds.');
          return;
        }

        const ext = rawMime.includes('mp4') ? 'm4a' : rawMime.includes('ogg') ? 'ogg' : 'webm';
        const reader = new FileReader();
        reader.onload = async () => {
          const dataUrl = String(reader.result || '');
          if (!dataUrl) return;
          await sendPayload({
            text: '',
            messageType: 'document',
            fileName: `Voice Note (${durSec}s).${ext}`,
            fileMime: rawMime,
            fileSize: blob.size,
            fileData: dataUrl
          });
        };
        reader.readAsDataURL(blob);
      };

      recorder.start(250);
      setIsRecordingVoice(true);
      setVoiceSeconds(0);

      voiceTimerRef.current = setInterval(() => {
        setVoiceSeconds((prev) => {
          const next = prev + 1;
          if (next >= MAX_VOICE_SECONDS) {
            showToast(`Max ${MAX_VOICE_SECONDS}s limit reached — sending voice message!`);
            stopVoiceRecording(false);
            return MAX_VOICE_SECONDS;
          }
          return next;
        });
      }, 1000);
    } catch {
      showToast('Microphone permission denied. Please allow microphone access to send voice messages.');
    }
  };

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || sending) return;
    markUserInteracted();
    const text = draft;
    setDraft('');
    await sendPayload({ text, messageType: 'text' });
  };

  const handleFileAttach = async (e: React.ChangeEvent<HTMLInputElement>, kind: 'image' | 'document') => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!settings.allow_file_share) {
      showToast('File sharing is disabled by Admin.');
      return;
    }

    if (kind === 'image') {
      showToast(`Compressing & sending image (${file.name})...`);
      try {
        const { dataUrl, size, mime } = await compressImageToDataUrl(file, 1280, 0.78);
        await sendPayload({
          text: '',
          messageType: 'image',
          fileName: file.name,
          fileMime: mime,
          fileSize: size,
          fileData: dataUrl
        });
      } catch {
        showToast('Could not process this image. Please try another photo.');
      }
      return;
    }

    // Document check (keep under 3 MB raw so base64 stays under Vercel's 4.5 MB limit)
    const maxDocMb = Math.min(3, Math.max(1, settings.max_file_mb || 3));
    if (file.size > maxDocMb * 1024 * 1024) {
      showToast(`Document too large. Max allowed size is ${maxDocMb} MB.`);
      return;
    }

    showToast(`Uploading document (${file.name})...`);
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      await sendPayload({
        text: '',
        messageType: 'document',
        fileName: file.name,
        fileMime: file.type || 'application/octet-stream',
        fileSize: file.size,
        fileData: dataUrl
      });
    };
    reader.readAsDataURL(file);
  };

  const filteredPeers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return peers;
    return peers.filter(
      (p) =>
        p.display_name.toLowerCase().includes(q) ||
        p.login_id.toLowerCase().includes(q) ||
        p.mobile_number.toLowerCase().includes(q)
    );
  }, [peers, searchQuery]);

  const activeChatGroup = useMemo(() => {
    if (!selectedRoomId.startsWith('grp:')) return null;
    const gid = selectedRoomId.slice(4);
    return groups.find((g) => g.id === gid) || null;
  }, [selectedRoomId, groups]);

  const activeChatTitle = useMemo(() => {
    if (activeChatGroup) return activeChatGroup.name;
    const peer = peers.find((p) => me && makeDirectRoomId(me.id, p.id) === selectedRoomId);
    return peer ? peer.display_name : 'Private Chat';
  }, [activeChatGroup, selectedRoomId, peers, me]);

  const activeChatPeer = useMemo(() => {
    if (selectedRoomId.startsWith('grp:') || !me) return null;
    return peers.find((p) => makeDirectRoomId(me.id, p.id) === selectedRoomId) || null;
  }, [selectedRoomId, peers, me]);

  // ==================== LOADING VIEW ====================
  if (booting) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#075E54] text-white">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white/15 shadow-lg backdrop-blur">
          <Lock className="h-8 w-8 animate-pulse text-emerald-200" />
        </div>
        <p className="mt-4 text-sm font-medium tracking-wide text-emerald-100">
          Initializing Encrypted Workspace...
        </p>
      </div>
    );
  }

  // ==================== LOGIN / PENDING APPROVAL SCREEN ====================
  if (!me) {
    if (pendingApproval) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-[#075E54] via-[#0B3D38] to-[#0B141A] p-4">
          <div className="w-full max-w-md overflow-hidden rounded-3xl border border-white/10 bg-white shadow-2xl">
            <div className="bg-amber-500 px-7 py-6 text-slate-950">
              <div className="flex items-center justify-between">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-950 text-amber-400 shadow">
                  <Lock className="h-6 w-6 animate-pulse" />
                </div>
                <span className="rounded-full bg-slate-950/15 px-3 py-1 text-xs font-black">
                  Admin Approval Lock
                </span>
              </div>
              <h1 className="mt-4 text-xl font-black tracking-tight">Device Waiting for Admin Approval</h1>
              <p className="mt-1 text-xs font-medium text-slate-900/80">
                Your physical device details have been mapped to {pendingApproval.displayName}.
              </p>
            </div>

            <div className="space-y-4 p-7 text-xs">
              <p className="leading-relaxed text-slate-600">{pendingApproval.message}</p>

              <div className="space-y-1.5 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <p className="font-bold text-slate-900">Auto-Detected Device Profile</p>
                <p className="text-slate-600">
                  <strong>Account:</strong> {pendingApproval.displayName} ({pendingApproval.loginId})
                </p>
                <p className="text-slate-600">
                  <strong>Device Model:</strong> {pendingApproval.deviceModel}
                </p>
                <p className="text-slate-600">
                  <strong>Hardware ID:</strong>{' '}
                  <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-900">
                    {pendingApproval.deviceId}
                  </code>
                </p>
              </div>

              <div className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-[11px] font-semibold text-emerald-800">
                <RefreshCw className="h-4 w-4 shrink-0 animate-spin text-emerald-600" />
                <span>Checking automatically every 6s — unlocks immediately once Admin approves.</span>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => performDeviceLogin(pendingApproval.loginId, pendingApproval.password)}
                  disabled={loggingIn}
                  className="flex-1 rounded-xl bg-[#00A884] py-2.5 font-bold text-white shadow hover:bg-[#008F6F] disabled:opacity-60"
                >
                  {loggingIn ? 'Checking...' : 'Check Approval Now'}
                </button>
                <button
                  type="button"
                  onClick={() => setPendingApproval(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2.5 font-bold text-slate-700 hover:bg-slate-50"
                >
                  Back
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-[#075E54] via-[#0B3D38] to-[#0B141A] p-4">
        <div className="w-full max-w-md overflow-hidden rounded-3xl border border-white/10 bg-white shadow-2xl">
          <div className="bg-[#075E54] px-7 py-7 text-white">
            <div className="flex items-center justify-between">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#00A884] shadow-lg">
                <ShieldCheck className="h-7 w-7 text-white" />
              </div>
              <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-emerald-100">
                v{settings.app_version}
              </span>
            </div>
            <h1 className="mt-4 text-2xl font-bold tracking-tight">{settings.app_name}</h1>
            <p className="mt-1 text-sm text-emerald-100/90">
              Private Encrypted Messaging &amp; Calling — Mobiles, Desktops &amp; Laptops
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4 p-7">
            <div className="flex items-center gap-2 rounded-xl border border-emerald-100 bg-emerald-50/70 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
              <Lock className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>Authorized SIM, Wi-Fi &amp; Desktop/Laptop devices only. Strict Group Isolation.</span>
            </div>

            {loginError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                {loginError}
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                Device Login ID or Mobile Number
              </label>
              <input
                type="text"
                required
                value={loginId}
                onChange={(e) => setLoginId(e.target.value)}
                placeholder="e.g. phone1, phone3, desktop1 or +91..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-[#00A884] focus:bg-white focus:ring-2 focus:ring-[#00A884]/20"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                Device Password
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter admin-assigned password"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-[#00A884] focus:bg-white focus:ring-2 focus:ring-[#00A884]/20"
              />
            </div>

            <button
              type="submit"
              disabled={loggingIn}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#00A884] py-3.5 text-sm font-bold text-white shadow-md transition hover:bg-[#008F6F] disabled:opacity-60"
            >
              <Lock className="h-4 w-4" />
              {loggingIn ? 'Verifying Device...' : 'Unlock Private Messenger'}
            </button>

            <p className="text-center text-[11px] text-slate-400">
              Managed centrally via Ecreation Admin Panel. Unauthorized access is blocked.
            </p>
          </form>
        </div>
      </div>
    );
  }

  // ==================== MAIN WHATSAPP-STYLE MESSENGER UI ====================
  return (
    <div className="flex h-[100dvh] w-full max-w-[100vw] flex-col overflow-hidden bg-[#EFEAE2]">
      {/* Top Emerald Bar (Responsive + iPhone Notch Safe-Area) */}
      <header className="flex shrink-0 items-center justify-between gap-2 bg-[#075E54] px-3 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] text-white shadow-md sm:px-5">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#00A884] text-sm font-bold text-white shadow">
            {me.display_name.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1 leading-tight">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-sm font-bold tracking-tight sm:text-base">{settings.app_name}</span>
              {(() => {
                const nativeApkVer =
                  typeof window !== 'undefined' ? window.MessengerBridge?.getAppVersion?.() || '' : '';
                const needsOneTimeApk =
                  Boolean(nativeApkVer) &&
                  compareSemverClient(nativeApkVer, MIN_NATIVE_APK_VERSION) < 0;
                return (
                  <>
                    <span className="shrink-0 rounded-full bg-white/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-100">
                      v{settings.app_version}
                    </span>
                    {needsOneTimeApk && (
                      <a
                        href={`https://github.com/chiranjibsahoo/ecreation-website-erp/raw/main/public/downloads/ecreation-messenger.apk?v=${MIN_NATIVE_APK_VERSION}`}
                        className="shrink-0 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-black text-slate-950 shadow-xs hover:bg-amber-300"
                      >
                        Sync APK v{MIN_NATIVE_APK_VERSION}
                      </a>
                    )}
                  </>
                );
              })()}
            </div>
            <div className="flex items-center gap-1.5 truncate text-[11px] text-emerald-100/90">
              <span className="truncate">{me.display_name}</span>
              <span className="shrink-0">•</span>
              {isOnline ? (
                <span className="inline-flex shrink-0 items-center gap-1 text-emerald-200">
                  <Wifi className="h-3 w-3" /> Online
                </span>
              ) : (
                <span className="inline-flex shrink-0 items-center gap-1 text-amber-300">
                  <WifiOff className="h-3 w-3" /> Offline
                </span>
              )}
              {outboxCount > 0 && (
                <span className="shrink-0 rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] text-amber-200">
                  {outboxCount} queued
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {kovaState.assigned && (
            <button
              type="button"
              onClick={() => {
                loadKovaState(false);
                setKovaModalOpen(true);
              }}
              title="Kova Personal Call & Chat Twin"
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11px] font-black shadow-xs transition cursor-pointer ${
                kovaState.config?.killSwitchLocked
                  ? 'bg-rose-500 text-white'
                  : kovaState.effectiveActive
                  ? 'bg-emerald-400 text-slate-950 hover:bg-emerald-300'
                  : 'bg-white/15 text-white hover:bg-white/25'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  kovaState.effectiveActive ? 'bg-slate-950 animate-ping' : 'bg-white/70'
                }`}
              />
              <span>Kova{kovaState.effectiveActive ? ' ON' : ''}</span>
            </button>
          )}
          {needsUsageAccess && (
            <button
              onClick={() => window.MessengerBridge?.openUsageAccessSettings?.()}
              className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-3 py-1.5 text-[11px] font-bold text-slate-950 shadow-xs hover:bg-amber-300"
            >
              Allow Usage Access
            </button>
          )}
          {installPrompt && (
            <button
              onClick={triggerPwaInstall}
              className="hidden items-center gap-1 rounded-full bg-[#00A884] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#008F6F] sm:inline-flex"
            >
              <Download className="h-3.5 w-3.5" /> Install App
            </button>
          )}
          <button
            onClick={() => {
              const next = !soundEnabled;
              setSoundEnabled(next);
              soundEnabledRef.current = next;
              try {
                localStorage.setItem('ecreation_msg_sound_on', next ? '1' : '0');
              } catch {
                // ignore
              }
              if (next) {
                playMessageChime();
                showToast('Message sound ON');
              } else {
                showToast('Message sound muted');
              }
            }}
            title={soundEnabled ? 'Mute Message Sound' : 'Unmute Message Sound'}
            className={`rounded-full p-2 transition ${
              soundEnabled
                ? 'bg-white/10 text-emerald-100 hover:bg-white/20'
                : 'bg-amber-400/20 text-amber-200 hover:bg-amber-400/30'
            }`}
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>
          {notifPermission !== 'granted' && (
            <button
              onClick={enableNotifications}
              title="Enable Call Notifications"
              className="rounded-full bg-white/10 p-2 text-emerald-100 transition hover:bg-white/20"
            >
              <Bell className="h-4 w-4" />
            </button>
          )}
          <button
            onClick={handleLogout}
            title="Lock & Sign Out"
            className="rounded-full bg-white/10 p-2 text-emerald-100 transition hover:bg-rose-500/80 hover:text-white"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Mandatory 1-Tap 24/7 Background GPS Permission Banner ("Allow all the time") */}
      {needsBgLocation && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-amber-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-950 sm:px-5">
          <div className="min-w-0 flex-1">
            <p className="font-black">Background Route Tracking Disabled</p>
            <p className="truncate text-[11px] font-medium text-rose-900">
              Tap Fix → Permissions → Location → select <strong>&ldquo;Allow all the time&rdquo;</strong> for Devli-to-destination trip tracking.
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.MessengerBridge?.openBackgroundLocationSettings?.()}
            className="shrink-0 rounded-xl bg-rose-700 px-3.5 py-2 text-[11px] font-black text-white shadow hover:bg-rose-800 cursor-pointer"
          >
            Allow All Time →
          </button>
        </div>
      )}

      {/* Mandatory 1-Tap Battery Unrestricted Banner (prevents OEMs killing Instagram/YouTube background monitor) */}
      {needsBatteryExemption && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-orange-300 bg-orange-50 px-3 py-2 text-xs font-semibold text-orange-950 sm:px-5">
          <div className="min-w-0 flex-1">
            <p className="font-black">Background Protection Needs Unrestricted Battery</p>
            <p className="truncate text-[11px] font-medium text-orange-900">
              Tap Allow so Android never stops GPS road trips, Hanuman alerts or live app tracking when closed.
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.MessengerBridge?.requestBatteryOptimizationExemption?.()}
            className="shrink-0 rounded-xl bg-orange-600 px-3.5 py-2 text-[11px] font-black text-white shadow hover:bg-orange-700 cursor-pointer"
          >
            Allow Unrestricted →
          </button>
        </div>
      )}

      {/* Mandatory 1-Tap Android Usage Access Permission Banner */}
      {needsUsageAccess && (
        <div className="flex shrink-0 items-center justify-between gap-2 bg-amber-400 px-3 py-2 text-xs font-semibold text-slate-950 shadow sm:px-5">
          <div className="min-w-0 flex-1">
            <p className="font-black">App Activity Permission Required</p>
            <p className="truncate text-[11px] font-medium text-slate-900">
              Tap Enable &amp; turn ON Usage Access for Ecreation SecureComm so all apps track live.
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.MessengerBridge?.openUsageAccessSettings?.()}
            className="shrink-0 rounded-xl bg-slate-950 px-3.5 py-2 text-[11px] font-black text-white shadow hover:bg-slate-800 cursor-pointer"
          >
            Enable Now →
          </button>
        </div>
      )}

      {/* 1-Tap Lock-Screen Notification & Sound Banner (Web / PWA) */}
      {notifPermission === 'default' &&
        typeof window !== 'undefined' &&
        !window.MessengerBridge && (
          <div className="flex shrink-0 items-center justify-between gap-2 bg-amber-50 px-3 py-2 text-xs text-amber-950 border-b border-amber-200 sm:px-5">
            <div className="flex min-w-0 items-center gap-2">
              <Bell className="h-4 w-4 shrink-0 text-amber-600 animate-bounce" />
              <span className="truncate font-semibold">
                Turn on screen notifications &amp; 1-time sound for new messages even when app is closed.
              </span>
            </div>
            <button
              type="button"
              onClick={enableNotifications}
              className="shrink-0 rounded-lg bg-[#075E54] px-3 py-1.5 text-[11px] font-black text-white shadow-xs hover:bg-[#064C44] cursor-pointer"
            >
              Enable Alerts
            </button>
          </div>
        )}

      {/* OTA Auto-Update Banner */}
      {updateAvailable && (
        <div className="flex shrink-0 items-center justify-between bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950">
          <div className="flex items-center gap-2">
            <RefreshCw className="h-4 w-4 animate-spin" />
            <span>
              App Update v{updateAvailable.version} is live! {updateAvailable.notes}
            </span>
          </div>
          <button
            onClick={applyOtaUpdate}
            className="rounded-lg bg-slate-950 px-3 py-1 text-xs font-bold text-white hover:bg-slate-800"
          >
            Update Now
          </button>
        </div>
      )}

      {/* Toast Banner */}
      {toastMsg && (
        <div className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-full bg-slate-900/90 px-4 py-2 text-xs font-medium text-white shadow-xl backdrop-blur">
          {toastMsg}
        </div>
      )}

      {/* Main Split View */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* LEFT PANE: Chat & Device List */}
        <aside
          className={`${
            mobileShowChat ? 'hidden md:flex' : 'flex'
          } w-full shrink-0 flex-col border-r border-slate-200 bg-white md:w-[330px] lg:w-[360px]`}
        >
          <div className="border-b border-slate-100 p-3">
            <div className="flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-2">
              <Search className="h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search authorized mobiles..."
                className="w-full bg-transparent text-xs text-slate-800 outline-none placeholder:text-slate-400"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {/* User's Authorized Private Groups */}
            {groups.length > 0 && (
              <div className="bg-slate-50/80 px-4 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Your Private Groups ({groups.length})
              </div>
            )}
            {groups.map((grp) => {
              const roomId = `grp:${grp.id}`;
              const isSelected = selectedRoomId === roomId;
              return (
                <button
                  key={grp.id}
                  onClick={() => selectChatRoom(roomId)}
                  className={`flex w-full items-center gap-3 px-4 py-3.5 text-left transition ${
                    isSelected
                      ? 'border-l-4 border-l-[#25D366] bg-[#075E54] text-white shadow-inner'
                      : 'border-l-4 border-l-transparent bg-white hover:bg-emerald-50/70'
                  }`}
                >
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#00A884] text-white shadow-sm ${
                      isSelected ? 'ring-2 ring-[#25D366]' : ''
                    }`}
                  >
                    <Users className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p
                        className={`flex items-center gap-1 truncate text-sm font-bold ${
                          isSelected ? 'text-white' : 'text-slate-900'
                        }`}
                      >
                        {grp.is_private && (
                          <Lock
                            className={`h-3 w-3 shrink-0 ${
                              isSelected ? 'text-[#25D366]' : 'text-emerald-700'
                            }`}
                          />
                        )}
                        <span className="truncate">{grp.name}</span>
                      </p>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {!isSelected && (unreadCounts[roomId] || 0) > 0 && (
                          <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#25D366] px-1.5 text-[10px] font-black text-slate-950 shadow-xs">
                            {unreadCounts[roomId]}
                          </span>
                        )}
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            isSelected
                              ? 'bg-[#25D366] text-slate-950'
                              : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {isSelected ? 'Active' : `${grp.member_count} Members`}
                        </span>
                      </div>
                    </div>
                    <p
                      className={`truncate text-xs ${
                        isSelected ? 'text-emerald-100' : 'text-slate-500'
                      }`}
                    >
                      {grp.description || 'Private encrypted group & merge call room'}
                    </p>
                  </div>
                </button>
              );
            })}

            {/* Authorized Peers Sharing Your Group(s) */}
            <div className="bg-slate-50/80 px-4 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Group Members ({filteredPeers.length})
            </div>
            {filteredPeers.length === 0 && (
              <p className="px-4 py-6 text-center text-xs text-slate-400">
                No other devices assigned to your private group(s) yet.
              </p>
            )}
            {filteredPeers.map((peer) => {
              const roomId = makeDirectRoomId(me.id, peer.id);
              const isSelected = selectedRoomId === roomId;
              const deviceBadge =
                peer.device_type === 'wifi_only'
                  ? { label: 'Wi-Fi / No SIM', cls: 'bg-sky-100 text-sky-700' }
                  : peer.device_type === 'desktop'
                  ? { label: 'Desktop', cls: 'bg-violet-100 text-violet-700' }
                  : peer.device_type === 'laptop'
                  ? { label: 'Laptop', cls: 'bg-indigo-100 text-indigo-700' }
                  : { label: 'SIM Mobile', cls: 'bg-emerald-100 text-emerald-700' };
              return (
                <button
                  key={peer.id}
                  onClick={() => selectChatRoom(roomId)}
                  className={`flex w-full items-center gap-3 px-4 py-3.5 text-left transition ${
                    isSelected
                      ? 'border-l-4 border-l-[#25D366] bg-[#075E54] text-white shadow-inner'
                      : 'border-l-4 border-l-transparent bg-white hover:bg-emerald-50/70'
                  }`}
                >
                  <div
                    className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white ${
                      isSelected ? 'bg-[#00A884] ring-2 ring-[#25D366]' : 'bg-slate-800'
                    }`}
                  >
                    {peer.device_type === 'desktop' ? (
                      <Monitor className="h-5 w-5" />
                    ) : peer.device_type === 'laptop' ? (
                      <Laptop className="h-5 w-5" />
                    ) : (
                      peer.display_name.charAt(0).toUpperCase()
                    )}
                    <span
                      className={`absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 ${
                        isSelected ? 'border-[#075E54]' : 'border-white'
                      } ${peer.is_online ? 'bg-[#25D366]' : 'bg-slate-300'}`}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p
                        className={`truncate text-sm font-bold ${
                          isSelected ? 'text-white' : 'text-slate-900'
                        }`}
                      >
                        {peer.display_name}
                      </p>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {!isSelected && (unreadCounts[roomId] || 0) > 0 && (
                          <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#25D366] px-1.5 text-[10px] font-black text-slate-950 shadow-xs">
                            {unreadCounts[roomId]}
                          </span>
                        )}
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            isSelected ? 'bg-[#25D366] text-slate-950' : deviceBadge.cls
                          }`}
                        >
                          {isSelected ? 'Active' : deviceBadge.label}
                        </span>
                      </div>
                    </div>
                    <p
                      className={`mt-0.5 truncate text-xs ${
                        isSelected ? 'text-emerald-100' : 'text-slate-500'
                      }`}
                    >
                      {peer.is_online
                        ? 'Online now'
                        : peer.mobile_number
                        ? peer.mobile_number
                        : `ID: ${peer.login_id}`}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        {/* RIGHT PANE: Active Chat Window */}
        <section
          className={`${
            mobileShowChat ? 'flex' : 'hidden md:flex'
          } min-w-0 flex-1 flex-col bg-[#EFEAE2]`}
        >
          {/* Chat Header (Single-line responsive — never breaks on narrow phones) */}
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-[#F0F2F5] px-2.5 py-2 sm:px-5 sm:py-2.5">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <button
                onClick={() => setMobileShowChat(false)}
                className="shrink-0 rounded-full p-1.5 text-slate-600 hover:bg-slate-200 md:hidden"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#075E54] text-white sm:h-10 sm:w-10">
                {activeChatGroup ? (
                  <Users className="h-4 w-4 sm:h-5 sm:w-5" />
                ) : activeChatPeer?.device_type === 'desktop' ? (
                  <Monitor className="h-4 w-4 sm:h-5 sm:w-5" />
                ) : activeChatPeer?.device_type === 'laptop' ? (
                  <Laptop className="h-4 w-4 sm:h-5 sm:w-5" />
                ) : (
                  <Smartphone className="h-4 w-4 sm:h-5 sm:w-5" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="shrink-0 rounded bg-[#075E54] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white">
                    {activeChatGroup ? 'Group' : 'Direct'}
                  </span>
                  <h2 className="truncate text-sm font-black text-slate-950">{activeChatTitle}</h2>
                </div>
                <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-slate-600">
                  <Lock className="h-3 w-3 shrink-0 text-emerald-600" />
                  <span className="truncate">
                    {activeChatPeer
                      ? `${activeChatPeer.is_online ? 'Online' : 'Offline Ready'} • @${activeChatPeer.login_id}`
                      : activeChatGroup
                      ? `${activeChatGroup.member_count} members • Encrypted Group`
                      : 'Private Encrypted Channel'}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {settings.allow_audio_call && (
                <button
                  onClick={() => startCall('audio')}
                  title="Start Encrypted Audio Call"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#075E54] shadow-sm transition hover:bg-emerald-50"
                >
                  <Phone className="h-4 w-4" />
                </button>
              )}
              {settings.allow_video_call && (
                <button
                  onClick={() => startCall('video')}
                  title="Start Encrypted Video Call"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-[#00A884] text-white shadow-sm transition hover:bg-[#008F6F]"
                >
                  <Video className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {/* Messages Feed */}
          <div
            className="flex-1 space-y-2.5 overflow-y-auto px-3 py-4 sm:px-6"
            style={{
              backgroundImage:
                'radial-gradient(rgba(7, 94, 84, 0.08) 1px, transparent 1px)',
              backgroundSize: '18px 18px'
            }}
          >
            <div className="mx-auto mb-3 flex max-w-md items-center justify-center gap-1.5 rounded-xl bg-[#FFF8DB] px-3.5 py-2 text-center text-[11px] font-medium text-amber-900 shadow-sm">
              <Lock className="h-3.5 w-3.5 shrink-0 text-amber-700" />
              <span>
                Messages, images &amp; documents are end-to-end encrypted and restricted strictly to
                your authorized mobile devices.
              </span>
            </div>

            {messages.length === 0 && (
              <div className="py-12 text-center text-xs text-slate-500">
                No messages yet. Send a message, image, or document — works both online &amp; offline.
              </div>
            )}

            {messages.map((msg) => {
              const isMine = msg.sender_id === me.id;
              const rawDisplay = msg.decryptedBody || msg.body || '';
              const { isForwarded, isKovaAuto, replyTo, cleanBody } = parseMessageDecorations(rawDisplay);
              const readTimeLabel = getReadTimeLabel(msg.read_by);
              const replyPreviewText =
                cleanBody ||
                (msg.message_type === 'image'
                  ? 'Photo'
                  : msg.message_type === 'document'
                  ? msg.file_name || 'Document'
                  : 'Message');

              return (
                <div key={msg.id} className={`group flex ${isMine ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[84%] rounded-2xl px-3.5 py-2 shadow-sm sm:max-w-[68%] ${
                      isMine
                        ? 'rounded-tr-sm bg-[#D9FDD3] text-slate-900'
                        : 'rounded-tl-sm bg-white text-slate-900'
                    }`}
                  >
                    {isKovaAuto && (
                      <div className="mb-1 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800 border border-emerald-200">
                        <ShieldCheck className="h-3 w-3" />
                        <span>Kova Guard Auto-Reply</span>
                      </div>
                    )}
                    {isForwarded && (
                      <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold italic text-slate-500">
                        <Forward className="h-3 w-3" />
                        <span>Forwarded</span>
                      </div>
                    )}

                    {!isMine && (
                      <p className="mb-0.5 text-[11px] font-bold text-[#075E54]">{msg.sender_name}</p>
                    )}

                    {replyTo && (
                      <div className="mb-1.5 rounded-lg border-l-4 border-[#075E54] bg-black/5 px-2.5 py-1.5 text-[11px]">
                        <p className="font-bold text-[#075E54]">{replyTo.senderName}</p>
                        <p className="line-clamp-2 text-slate-600">{replyTo.snippet}</p>
                      </div>
                    )}

                    {msg.message_type === 'image' && msg.file_data && (
                      <div className="mb-1.5 overflow-hidden rounded-xl border border-black/10">
                        <img
                          src={msg.file_data}
                          alt={msg.file_name || 'Shared image'}
                          onClick={() => setLightboxImage({ src: msg.file_data, name: msg.file_name || 'image' })}
                          className="max-h-64 w-full cursor-pointer object-cover"
                        />
                      </div>
                    )}

                    {msg.message_type === 'document' &&
                      msg.file_data &&
                      (msg.file_mime?.toLowerCase().startsWith('audio/') ? (
                        <div className="mb-1.5 rounded-xl border border-emerald-200/80 bg-black/5 px-3 py-2">
                          <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px]">
                            <span className="inline-flex items-center gap-1.5 font-bold text-[#075E54]">
                              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#00A884] text-white">
                                <Mic className="h-3 w-3" />
                              </span>
                              {msg.file_name?.replace(/\.(webm|m4a|ogg|mp4)$/i, '') || 'Voice Note'}
                            </span>
                            <span className="text-[10px] font-medium text-slate-500">
                              {formatBytes(msg.file_size)}
                            </span>
                          </div>
                          <audio
                            controls
                            preload="metadata"
                            src={msg.file_data}
                            className="h-9 w-full min-w-[210px] sm:min-w-[240px]"
                          />
                        </div>
                      ) : (
                        <a
                          href={msg.file_data}
                          download={msg.file_name || 'document'}
                          className="mb-1.5 flex items-center gap-2.5 rounded-xl border border-emerald-200/80 bg-black/5 px-3 py-2.5 transition hover:bg-black/10"
                        >
                          <FileText className="h-6 w-6 shrink-0 text-[#075E54]" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-slate-900">
                              {msg.file_name || 'Document'}
                            </p>
                            <p className="text-[10px] text-slate-500">{formatBytes(msg.file_size)}</p>
                          </div>
                          <Download className="h-4 w-4 shrink-0 text-[#075E54]" />
                        </a>
                      ))}

                    {cleanBody && (
                      <p className="whitespace-pre-wrap break-words text-[13.5px] leading-relaxed">
                        {cleanBody}
                      </p>
                    )}

                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
                      {/* Quick Reply & Forward Actions */}
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setReplyingTo({
                              id: msg.id,
                              senderName: isMine ? 'You' : msg.sender_name,
                              preview: replyPreviewText
                            })
                          }
                          title="Reply to this message"
                          className="inline-flex items-center gap-0.5 rounded-md bg-black/5 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 transition hover:bg-black/10 hover:text-[#075E54] cursor-pointer"
                        >
                          <Reply className="h-3 w-3" />
                          <span>Reply</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setForwardingMsg(msg)}
                          title="Forward this message"
                          className="inline-flex items-center gap-0.5 rounded-md bg-black/5 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 transition hover:bg-black/10 hover:text-[#075E54] cursor-pointer"
                        >
                          <Forward className="h-3 w-3" />
                          <span>Fwd</span>
                        </button>
                      </div>

                      {/* Timestamp + Read Time Receipt */}
                      <div className="flex items-center gap-1">
                        <span>{formatTime(msg.created_at)}</span>
                        {isMine &&
                          (() => {
                            if (msg.pendingOffline) {
                              return (
                                <span
                                  title="Undelivered (Queued Offline)"
                                  className="inline-flex items-center gap-0.5 font-semibold text-amber-700"
                                >
                                  <Clock className="h-3 w-3" /> Undelivered
                                </span>
                              );
                            }
                            const isRead = Array.isArray(msg.read_by) && msg.read_by.length > 0;
                            const isDelivered =
                              isRead || (Array.isArray(msg.delivered_to) && msg.delivered_to.length > 0);
                            if (isRead) {
                              return (
                                <span
                                  title={
                                    readTimeLabel
                                      ? `Read at ${readTimeLabel}`
                                      : 'Read by recipient'
                                  }
                                  className="inline-flex items-center gap-0.5 font-semibold text-sky-600"
                                >
                                  <CheckCheck className="h-3.5 w-3.5 text-sky-500" />
                                  {readTimeLabel ? `Read ${readTimeLabel}` : 'Read'}
                                </span>
                              );
                            }
                            if (isDelivered) {
                              return (
                                <span
                                  title="Delivered to recipient device (Unread)"
                                  className="inline-flex items-center gap-0.5 text-slate-500"
                                >
                                  <CheckCheck className="h-3.5 w-3.5 text-slate-500" /> Delivered
                                </span>
                              );
                            }
                            return (
                              <span
                                title="Sent to server (Waiting for recipient to come online)"
                                className="inline-flex items-center gap-0.5 text-slate-400"
                              >
                                <Check className="h-3.5 w-3.5 text-slate-400" /> Sent
                              </span>
                            );
                          })()}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
            <div ref={messagesEndRef} />
          </div>

          {/* Active Recipient Bar + Replying-To Preview + Responsive Composer */}
          <div className="w-full shrink-0 overflow-hidden border-t border-slate-200 bg-[#F0F2F5] pb-[max(0.5rem,env(safe-area-inset-bottom))]">
            {replyingTo && (
              <div className="flex items-center justify-between gap-2 border-b border-emerald-200 bg-white px-3 py-2 text-xs sm:px-4">
                <div className="min-w-0 flex-1 border-l-4 border-[#075E54] pl-2.5">
                  <p className="text-[11px] font-bold text-[#075E54]">
                    Replying to {replyingTo.senderName}
                  </p>
                  <p className="truncate text-[11px] text-slate-600">{replyingTo.preview}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setReplyingTo(null)}
                  className="rounded-full p-1 text-slate-500 hover:bg-slate-100 cursor-pointer"
                  title="Cancel reply"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}
            <div className="flex items-center justify-between gap-2 border-b border-slate-200/70 bg-emerald-50/80 px-3 py-1 text-[11px] font-semibold text-emerald-900 sm:px-4">
              <span className="truncate">
                Sending to: <strong>{activeChatTitle}</strong>
                {activeChatPeer ? ` (@${activeChatPeer.login_id})` : ' (Private Group)'}
              </span>
              {sending && <span className="shrink-0 text-emerald-700">Uploading...</span>}
            </div>
            {isRecordingVoice ? (
              <div className="flex w-full items-center gap-2 px-3 py-2.5 sm:px-4">
                <button
                  type="button"
                  onClick={() => stopVoiceRecording(true)}
                  title="Cancel voice recording"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-600 transition hover:bg-rose-200 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
                <div className="flex min-w-0 flex-1 flex-col gap-1 rounded-full border border-rose-200 bg-white px-3.5 py-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1.5 font-bold text-rose-600">
                      <span className="h-2 w-2 rounded-full bg-rose-600 animate-ping" />
                      Recording Voice...
                    </span>
                    <span className="font-mono font-black text-rose-600">
                      0:{String(voiceSeconds).padStart(2, '0')} / 0:{MAX_VOICE_SECONDS}
                    </span>
                  </div>
                  <div className="h-1 w-full overflow-hidden rounded-full bg-rose-100">
                    <div
                      className="h-full rounded-full bg-rose-600 transition-all duration-300"
                      style={{ width: `${Math.min(100, (voiceSeconds / MAX_VOICE_SECONDS) * 100)}%` }}
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => stopVoiceRecording(false)}
                  title="Send Voice Message"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#00A884] text-white shadow-md transition hover:bg-[#008F6F] cursor-pointer"
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>
            ) : (
            <form
              onSubmit={handleSendText}
              className="flex w-full min-w-0 items-center gap-1.5 px-2 pt-2 sm:gap-2 sm:px-4 sm:py-2.5"
            >
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleFileAttach(e, 'image')}
              />
              <input
                ref={docInputRef}
                type="file"
                accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip,.csv"
                className="hidden"
                onChange={(e) => handleFileAttach(e, 'document')}
              />

              {settings.allow_file_share && (
                <>
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => imageInputRef.current?.click()}
                    title="Send Image"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-600 transition hover:bg-slate-200 disabled:opacity-50 sm:h-10 sm:w-10"
                  >
                    <ImageIcon className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => docInputRef.current?.click()}
                    title="Send Document"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-600 transition hover:bg-slate-200 disabled:opacity-50 sm:h-10 sm:w-10"
                  >
                    <FileText className="h-5 w-5" />
                  </button>
                </>
              )}

              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={
                  isOnline
                    ? `Message ${activeChatTitle}...`
                    : `Offline — queued for ${activeChatTitle}...`
                }
                className="min-w-0 w-full flex-1 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-[#00A884] sm:px-4 sm:py-2.5"
              />

              {draft.trim().length > 0 ? (
                <button
                  type="submit"
                  aria-label="Send message"
                  disabled={sending}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#00A884] text-white shadow-md transition hover:bg-[#008F6F] disabled:bg-[#00A884]/45 cursor-pointer"
                >
                  <Send className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  aria-label="Record voice message (max 30s)"
                  disabled={sending}
                  onClick={startVoiceRecording}
                  title="Record Voice Message (Max 30s)"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#075E54] text-white shadow-md transition hover:bg-[#008F6F] disabled:opacity-45 cursor-pointer"
                >
                  <Mic className="h-4 w-4" />
                </button>
              )}
            </form>
            )}
          </div>
        </section>
      </div>

      {/* IMAGE LIGHTBOX */}
      {lightboxImage && (
        <div
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
        >
          <div className="relative max-h-[90vh] max-w-4xl" onClick={(e) => e.stopPropagation()}>
            <img
              src={lightboxImage.src}
              alt={lightboxImage.name}
              className="max-h-[82vh] rounded-xl object-contain"
            />
            <div className="mt-3 flex items-center justify-between text-white">
              <span className="truncate text-xs">{lightboxImage.name}</span>
              <div className="flex items-center gap-2">
                <a
                  href={lightboxImage.src}
                  download={lightboxImage.name}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#00A884] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Download className="h-3.5 w-3.5" /> Download
                </a>
                <button
                  onClick={() => setLightboxImage(null)}
                  className="rounded-lg bg-white/15 p-1.5 hover:bg-white/25"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* INCOMING CALL FULLSCREEN ALERT */}
      {incomingCall && !activeCall && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-between bg-gradient-to-b from-[#075E54] via-[#0B2E2A] to-[#0B141A] px-6 py-14 text-white">
          <div className="text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-1 text-xs font-semibold text-emerald-200">
              <Lock className="h-3.5 w-3.5" />
              {incomingCall.isMergeInvite
                ? '3-Way Group Call Merge Invite'
                : `Incoming ${incomingCall.mode.toUpperCase()} Call`}
            </span>
            <div className="mx-auto mt-8 flex h-28 w-28 items-center justify-center rounded-full bg-[#00A884]/30 ring-8 ring-[#00A884]/20 animate-pulse">
              <div className="flex h-20 w-20 items-center justify-center rounded-full bg-[#00A884] text-3xl font-bold">
                {incomingCall.fromUserName.charAt(0).toUpperCase()}
              </div>
            </div>
            <h2 className="mt-6 text-2xl font-bold">{incomingCall.fromUserName}</h2>
            <p className="mt-1 text-sm text-emerald-200/80">Calling via {settings.app_name}...</p>
            {kovaCountdown !== null && (
              <div className="mt-4 inline-flex flex-col items-center gap-2 rounded-2xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-2.5">
                <span className="text-xs font-bold text-emerald-200">
                  Kova will attend for you in {kovaCountdown}s...
                </span>
                <button
                  type="button"
                  onClick={() => startKovaCallScreen(incomingCall)}
                  className="rounded-xl bg-emerald-400 px-3 py-1 text-[11px] font-black text-slate-950 cursor-pointer"
                >
                  Let Kova Answer Now
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-12">
            <button
              onClick={rejectIncomingCall}
              className="flex flex-col items-center gap-2"
            >
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-rose-600 shadow-lg transition hover:bg-rose-500">
                <PhoneOff className="h-7 w-7 text-white" />
              </span>
              <span className="text-xs font-semibold text-rose-200">Decline</span>
            </button>
            <button
              onClick={acceptIncomingCall}
              className="flex flex-col items-center gap-2"
            >
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500 shadow-lg transition hover:bg-emerald-400">
                <PhoneCall className="h-7 w-7 text-white" />
              </span>
              <span className="text-xs font-semibold text-emerald-200">Accept</span>
            </button>
          </div>
        </div>
      )}

      {/* ACTIVE CALL / VIDEO / SCREEN SHARE / GROUP MERGE OVERLAY */}
      {activeCall && (
        <div className="fixed inset-0 z-50 flex flex-col bg-[#0B141A] text-white">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <div>
              <p className="text-sm font-bold">{activeCall.status}</p>
              <p className="text-[11px] text-emerald-300">
                Participants: {activeCall.participants.join(', ')} • End-to-End Encrypted
              </p>
            </div>
            {settings.allow_group_merge && (
              <button
                onClick={() => setShowMergePicker((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#00A884] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#008F6F]"
              >
                <UserPlus className="h-3.5 w-3.5" /> Merge Call
              </button>
            )}
          </div>

          {/* Merge 3rd Device Picker */}
          {showMergePicker && (
            <div className="border-b border-white/10 bg-[#111B21] px-4 py-3">
              <p className="mb-2 text-xs font-semibold text-emerald-200">
                Select another authorized mobile to merge into this live call:
              </p>
              <div className="flex flex-wrap gap-2">
                {peers.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => mergePeerIntoCall(p)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-100 hover:bg-emerald-500/30"
                  >
                    <UserPlus className="h-3.5 w-3.5" /> {p.display_name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Video Streams Stage */}
          <div className="relative flex-1 overflow-y-auto p-4">
            {remoteStreams.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center">
                <div className="flex h-24 w-24 items-center justify-center rounded-full bg-[#00A884]/25 ring-4 ring-[#00A884]/20">
                  <Camera className="h-10 w-10 text-emerald-300" />
                </div>
                <p className="mt-4 text-sm font-medium text-slate-200">{activeCall.status}</p>
                <p className="mt-1 text-xs text-slate-400">
                  Waiting for peer mobile to accept the encrypted call...
                </p>
              </div>
            ) : (
              <div
                className={`grid h-full gap-3 ${
                  remoteStreams.length === 1 ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'
                }`}
              >
                {remoteStreams.map((entry) => (
                  <RemoteVideoTile key={entry.peerId} entry={entry} />
                ))}
              </div>
            )}

            {/* Local Self-View PiP */}
            {activeCall.mode !== 'audio' && (
              <div className="absolute bottom-5 right-5 h-36 w-28 overflow-hidden rounded-2xl border-2 border-emerald-400/70 bg-black shadow-2xl sm:h-44 sm:w-32">
                <video
                  ref={localVideoRef}
                  autoPlay
                  muted
                  playsInline
                  className="h-full w-full object-cover"
                />
                <span className="absolute bottom-1 left-1.5 rounded bg-black/60 px-1.5 py-0.5 text-[10px]">
                  {screenSharing ? 'Screen' : facingMode === 'environment' ? 'Back Cam' : 'Front Cam'}
                </span>
              </div>
            )}
          </div>

          {/* Call Controls Dock */}
          <div className="flex shrink-0 flex-wrap items-center justify-center gap-3 border-t border-white/10 bg-[#111B21] px-4 py-4">
            <button
              onClick={toggleMute}
              title={micMuted ? 'Unmute Mic' : 'Mute Mic'}
              className={`flex h-12 w-12 items-center justify-center rounded-full transition ${
                micMuted ? 'bg-amber-500 text-slate-950' : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              {micMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
            </button>

            {activeCall.mode !== 'audio' && (
              <>
                <button
                  onClick={toggleCamera}
                  title={camOff ? 'Turn Camera On' : 'Turn Camera Off'}
                  className={`flex h-12 w-12 items-center justify-center rounded-full transition ${
                    camOff ? 'bg-amber-500 text-slate-950' : 'bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  {camOff ? <VideoOff className="h-5 w-5" /> : <Video className="h-5 w-5" />}
                </button>

                <button
                  onClick={switchFrontBackCamera}
                  title="Switch Front / Back Camera"
                  className="flex h-12 w-12 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
                >
                  <SwitchCamera className="h-5 w-5" />
                </button>

                {settings.allow_screen_share && (
                  <button
                    onClick={toggleScreenShare}
                    title="Share Screen"
                    className={`flex h-12 w-12 items-center justify-center rounded-full transition ${
                      screenSharing ? 'bg-emerald-500 text-white' : 'bg-white/10 text-white hover:bg-white/20'
                    }`}
                  >
                    <MonitorUp className="h-5 w-5" />
                  </button>
                )}
              </>
            )}

            <button
              onClick={() => cleanupCall(true)}
              title="End Call"
              className="flex h-12 w-14 items-center justify-center rounded-full bg-rose-600 text-white shadow-lg transition hover:bg-rose-500"
            >
              <PhoneOff className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}
      {/* Forward Message Modal */}
      {forwardingMsg && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => setForwardingMsg(null)}
        >
          <div
            className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between bg-[#075E54] px-5 py-3.5 text-white">
              <div className="flex items-center gap-2">
                <Forward className="h-4 w-4 text-emerald-300" />
                <h3 className="text-sm font-bold">Forward Message To...</h3>
              </div>
              <button
                type="button"
                onClick={() => setForwardingMsg(null)}
                className="rounded-full p-1 text-white/80 hover:bg-white/15 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Preview of message being forwarded */}
            <div className="border-b border-slate-100 bg-slate-50 px-5 py-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Message Preview
              </p>
              <p className="mt-1 line-clamp-2 text-xs text-slate-700">
                {(() => {
                  const parsed = parseMessageDecorations(
                    forwardingMsg.decryptedBody || forwardingMsg.body || ''
                  );
                  if (parsed.cleanBody) return parsed.cleanBody;
                  if (forwardingMsg.message_type === 'image') return 'Photo attachment';
                  if (forwardingMsg.message_type === 'document') {
                    return forwardingMsg.file_name || 'Document attachment';
                  }
                  return 'Message';
                })()}
              </p>
            </div>

            <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto px-2 py-2">
              {groups.length > 0 && (
                <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Private Groups
                </div>
              )}
              {groups.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => handleForwardToRoom(`grp:${g.id}`, g.name)}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left transition hover:bg-emerald-50 cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-[#075E54]">
                      <Users className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">{g.name}</p>
                      <p className="text-[11px] text-slate-500">Group Chat</p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#075E54] px-3 py-1 text-[11px] font-bold text-white">
                    <Forward className="h-3 w-3" /> Send
                  </span>
                </button>
              ))}

              {peers.length > 0 && (
                <div className="px-3 pt-3 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Authorized Devices / Users
                </div>
              )}
              {peers.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() =>
                    handleForwardToRoom(makeDirectRoomId(me.id, p.id), p.display_name)
                  }
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left transition hover:bg-emerald-50 cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-700">
                      {p.display_name.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {p.display_name}
                      </p>
                      <p className="truncate text-[11px] text-slate-500">
                        {p.mobile_number}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#075E54] px-3 py-1 text-[11px] font-bold text-white">
                    <Forward className="h-3 w-3" /> Send
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Admin GPS Alert Ringtone Overlay */}
      {gpsAlert && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-rose-950/90 p-4 backdrop-blur-md">
          <div className="w-full max-w-sm rounded-3xl border-2 border-amber-400/70 bg-[#111B21] p-6 text-center text-white shadow-2xl">
            <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-rose-600/30 ring-4 ring-rose-500/40 animate-bounce">
              <Bell className="h-10 w-10 text-amber-300" />
            </div>
            <p className="mt-4 text-xs font-black uppercase tracking-widest text-amber-300">
              GPS Alert Ping from Admin
            </p>
            <h3 className="mt-1 text-xl font-black text-white">Location Check-In Requested</h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-300">{gpsAlert.message}</p>
            <p className="mt-2 text-[10px] text-emerald-400">
              Live GPS ping automatically triggered •{' '}
              {new Date(gpsAlert.triggeredAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit'
              })}
            </p>
            <button
              type="button"
              onClick={() => {
                stopGpsAlertRingtone();
                forceCaptureGpsRef.current?.(true);
                setGpsAlert(null);
                showToast('GPS Alert acknowledged & live location sent!');
              }}
              className="mt-6 w-full rounded-2xl bg-emerald-500 px-5 py-3.5 text-sm font-black text-slate-950 shadow-lg transition hover:bg-emerald-400 cursor-pointer"
            >
              Stop Alert Sound &amp; Confirm Location
            </button>
          </div>
        </div>
      )}
      {/* Kova Personal Twin Settings Modal & Live Call Screening Overlay */}
      <KovaSettingsModal
        open={kovaModalOpen}
        onClose={() => setKovaModalOpen(false)}
        kovaState={kovaState}
        onUpdated={loadKovaState}
        showToast={showToast}
      />
      {kovaCallSession && (
        <KovaCallSessionOverlay
          session={kovaCallSession}
          onTakeOver={handleTakeOverKovaCall}
          onEndCall={handleEndKovaCall}
          onSendCallerText={handleSendCallerText}
        />
      )}
    </div>
  );
}
