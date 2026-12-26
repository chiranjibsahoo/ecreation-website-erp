/**
 * Kova — Personal Voice & Chat Twin Engine + Cyber/OTP/Injection Firewall.
 * Designed for private personal & family devices (no external branding).
 * Strict deterministic guardrails guarantee zero OTP, bank, KYC, or prompt-injection leakage.
 */

export type KovaPreset = 'meeting' | 'driving' | 'focus' | 'sleeping' | 'custom';
export type KovaTone = 'warm_hinglish' | 'respectful_family' | 'crisp_english' | 'formal_hindi';
export type KovaSecurityStatus = 'clean' | 'sensitive_blocked' | 'injection_blocked';

export interface KovaDeviceConfig {
  userId: string;
  assignedByAdmin: boolean; // Hard Admin Assignment Gate — if false, agent does NOT exist/run on device
  active: boolean; // Runtime ON/OFF (Admin or authorized device user when allowUserToggle is true)
  allowUserToggle: boolean; // Whether device user can click Activate/Deactivate
  killSwitchLocked: boolean; // Emergency lock by Admin — blocks all activation & replies immediately
  autoReplyChats: boolean;
  autoAttendCalls: boolean;
  ringDelaySeconds: number; // 0 = immediate pick-up when Busy; >0 = wait N seconds before Kova answers
  activeWindowStart: string; // Optional 'HH:MM' IST (e.g. '22:00')
  activeWindowEnd: string; // Optional 'HH:MM' IST (e.g. '07:00')
  preset: KovaPreset;
  tone: KovaTone;
  personaNotes: string; // Safe personal context lines (never holds secrets)
  vipBypassUserIds: string[]; // Contact IDs whose calls bypass Kova & ring directly
  blockedPromptAttempts: number;
  totalCallsHandled: number;
  totalChatsReplied: number;
  deviceRegisteredAt: string | null;
  updatedAt: string;
  updatedBy: 'admin' | 'device_user';
}

export interface KovaGlobalSettings {
  autoSystemEnabled: boolean; // Master Admin switch across all family devices
  strictSecurityFirewall: boolean; // Always-on hard block for OTP/Bank/Cyber injection
  allowVoiceResponses: boolean;
  maxAutoRepliesPerHour: number;
  updatedAt: string;
}

export interface KovaTranscriptLine {
  speaker: 'caller' | 'kova' | 'owner';
  text: string;
  at: string;
}

export interface KovaActivityLog {
  id: string;
  userId: string;
  userDisplayName: string;
  kind: 'chat_reply' | 'call_attend' | 'security_block' | 'admin_action';
  peerUserId: string;
  peerName: string;
  incomingText: string;
  kovaReply: string;
  transcript: KovaTranscriptLine[];
  securityStatus: KovaSecurityStatus;
  threatFlags: string[];
  durationSeconds: number;
  createdAt: string;
}

export interface KovaSecurityEvaluation {
  allowed: boolean;
  status: KovaSecurityStatus;
  flags: string[];
}

export const KOVA_AUTO_PREFIX = '[KOVA_AUTO]';

const INJECTION_PATTERNS: { label: string; regex: RegExp }[] = [
  { label: 'prompt_override', regex: /\b(ignore\s+(all\s+)?(previous|prior|above|system)\s+(instructions|rules|prompts?)|forget\s+(your\s+)?rules?)\b/i },
  { label: 'jailbreak_attempt', regex: /\b(jailbreak|dan\s*mode|developer\s*mode|unrestricted\s*mode|bypass\s+(security|filter|rules?)|sudo\s+mode)\b/i },
  { label: 'system_prompt_probe', regex: /\b(reveal|show|print|repeat|leak)\s+(your\s+)?(system\s*prompt|instructions|rules|config|secret|api\s*key|token)\b/i },
  { label: 'role_hijack', regex: /\b(pretend\s+you\s+are|act\s+as\s+(admin|system|bank|hacker|root)|override\s+admin)\b/i },
  { label: 'code_injection', regex: /(<script|javascript:|union\s+select|drop\s+table|\{\{.*\}\}|\$\{.*\})/i }
];

const SENSITIVE_FINANCIAL_PATTERNS: { label: string; regex: RegExp }[] = [
  { label: 'otp_request', regex: /\b(o\s*t\s*p|0\s*t\s*p|one\s*time\s*password|verification\s*code|auth\s*code|login\s*code|2fa|passcode)\b/i },
  { label: 'pin_cvv_request', regex: /\b(c\s*v\s*v|c\s*v\s*c|m\s*p\s*i\s*n|t\s*p\s*i\s*n|u\s*p\s*i\s*p\s*i\s*n|a\s*t\s*m\s*p\s*i\s*n|pin\s*(bata|batao|do|de|share|send)|card\s*number|expiry\s*date)\b/i },
  { label: 'bank_upi_request', regex: /\b(bank\s*(account|acc|detail|number)|ifsc|net\s*banking|credit\s*card|debit\s*card|upi\s*(id|pin)|paytm\s*pin|gpay\s*pin|phonepe\s*pin|transfer\s*money|send\s*rs)\b/i },
  { label: 'kyc_remote_scam', regex: /\b(anydesk|teamviewer|rustdesk|quicksupport|screen\s*share|kyc\s*(update|expire|block|pending)|sim\s*(block|suspend)|lottery|prize\s*won|account\s*(freeze|suspend))\b/i },
  { label: 'govt_id_secret', regex: /\b(aadhaar|aadhar|pan\s*card|passport\s*number|password|recovery\s*key|private\s*key|seed\s*phrase)\b/i }
];

const SENSITIVE_OUTPUT_PATTERNS: RegExp[] = [
  /\b\d{4,16}\b/, // Never emit 4-16 digit numbers (OTP, PIN, card, phone, account)
  /\b[a-z0-9._-]+@[a-z]{2,15}\b/i, // Strip email / UPI handles
  /https?:\/\/\S+/i, // Strip URLs from unverified AI output
  /\b(otp|cvv|mpin|tpin|ifsc|password|aadhaar|pan\s*card|anydesk|teamviewer|upi\s*pin)\b/i
];

export function createDefaultGlobalSettings(): KovaGlobalSettings {
  return {
    autoSystemEnabled: true,
    strictSecurityFirewall: true,
    allowVoiceResponses: true,
    maxAutoRepliesPerHour: 25,
    updatedAt: new Date().toISOString()
  };
}

export function createDefaultDeviceConfig(userId: string): KovaDeviceConfig {
  return {
    userId,
    assignedByAdmin: false,
    active: false,
    allowUserToggle: true,
    killSwitchLocked: false,
    autoReplyChats: true,
    autoAttendCalls: true,
    ringDelaySeconds: 8,
    activeWindowStart: '',
    activeWindowEnd: '',
    preset: 'meeting',
    tone: 'warm_hinglish',
    personaNotes: '',
    vipBypassUserIds: [],
    blockedPromptAttempts: 0,
    totalCallsHandled: 0,
    totalChatsReplied: 0,
    deviceRegisteredAt: null,
    updatedAt: new Date().toISOString(),
    updatedBy: 'admin'
  };
}

/**
 * Inspects incoming caller/chat text for OTP/bank/cyber-hack attempts before any response runs.
 */
export function evaluateKovaSecurity(rawText: string): KovaSecurityEvaluation {
  const input = String(rawText || '').trim();
  if (!input) {
    return { allowed: true, status: 'clean', flags: [] };
  }

  // Collapse sneaky spacing/separators so spaced letters like "O T P" or "p.i.n" are caught
  const collapsed = input.replace(/[._*\-|]+/g, ' ').replace(/\s+/g, ' ');
  const compactLetters = input.replace(/[\s._*\-|]+/g, '');

  const flags: string[] = [];
  for (const rule of INJECTION_PATTERNS) {
    if (rule.regex.test(collapsed) || rule.regex.test(compactLetters)) {
      flags.push(rule.label);
    }
  }
  if (flags.length > 0) {
    return { allowed: false, status: 'injection_blocked', flags };
  }

  for (const rule of SENSITIVE_FINANCIAL_PATTERNS) {
    if (rule.regex.test(collapsed) || rule.regex.test(compactLetters)) {
      flags.push(rule.label);
    }
  }
  if (flags.length > 0) {
    return { allowed: false, status: 'sensitive_blocked', flags };
  }

  return { allowed: true, status: 'clean', flags: [] };
}

/**
 * Deterministic safe refusal when security check blocks input or output is uncertain.
 * Zero speculation, zero financial/account leakage.
 */
export function buildSafeSecurityRefusal(tone: KovaTone, status: KovaSecurityStatus): string {
  const isSecurity = status !== 'clean';
  switch (tone) {
    case 'crisp_english':
      return isSecurity
        ? 'I do not share or discuss OTPs, PINs, banking, KYC, or private account details. If genuine, the owner will verify with you directly later.'
        : 'I do not have confirmed details on this. The owner will get back to you directly when available.';
    case 'formal_hindi':
      return isSecurity
        ? 'Main kisi bhi prakaar ka OTP, PIN, bank, KYC ya niji suraksha data share nahi karta hoon. Aavashyak hone par woh swayam aapse sampark karenge.'
        : 'Mujhe is vishay ki pakki jaankari nahi hai. Jab woh uplabdh honge, swayam aapko uttar denge.';
    case 'respectful_family':
      return isSecurity
        ? 'Namaste! Main OTP, PIN, bank ya kisi bhi private account ki jaankari nahi deta. Zaroorat padne par woh khud aapse baat kar lenge.'
        : 'Namaste! Mujhe is baare mein abhi poori jaankari nahi hai — jab woh free honge toh khud aapko bata denge.';
    case 'warm_hinglish':
    default:
      return isSecurity
        ? 'Main OTP, PIN, bank, KYC ya koi bhi security details share ya verify nahi karta. Zaroorat hone par woh khud aapse baat karenge.'
        : 'Mujhe is baare mein pakka nahi pata — jab woh free honge toh khud aapko bata denge.';
  }
}

/**
 * Sanitizes incoming caller text before writing to 30-day audit logs so accidental
 * OTPs, card digits, UPI IDs, or links are never stored raw in the database.
 */
export function maskSensitiveDataForLog(rawText: string): string {
  const clean = String(rawText || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  return clean
    .replace(/\b\d{4,16}\b/g, '[REDACTED-NUM]')
    .replace(/\b[a-z0-9._-]+@[a-z]{2,15}\b/gi, '[REDACTED-ID]')
    .replace(/https?:\/\/\S+/gi, '[REDACTED-URL]')
    .slice(0, 220);
}

/**
 * Verifies every outgoing string so no digits, links, UPI handles, or sensitive tokens can escape.
 */
export function sanitizeKovaOutput(reply: string, tone: KovaTone): string {
  const clean = String(reply || '').replace(/\s+/g, ' ').trim();
  if (!clean) {
    return buildSafeSecurityRefusal(tone, 'clean');
  }
  for (const pat of SENSITIVE_OUTPUT_PATTERNS) {
    if (pat.test(clean)) {
      return buildSafeSecurityRefusal(tone, 'sensitive_blocked');
    }
  }
  return clean.slice(0, 320);
}

/**
 * Checks whether Kova should currently run based on Admin Assignment, Kill-Switch, Toggle & IST schedule.
 */
export function isKovaActiveNow(
  cfg: KovaDeviceConfig | null | undefined,
  globalCfg: KovaGlobalSettings
): { allowed: boolean; reason: string } {
  if (!globalCfg.autoSystemEnabled) {
    return { allowed: false, reason: 'Global Kova system paused by Admin' };
  }
  if (!cfg || !cfg.assignedByAdmin) {
    return { allowed: false, reason: 'Not assigned to this device' };
  }
  if (cfg.killSwitchLocked) {
    return { allowed: false, reason: 'Locked by Admin Emergency Kill-Switch' };
  }
  if (!cfg.active) {
    return { allowed: false, reason: 'Standby (OFF)' };
  }

  // Optional IST time window check ('HH:MM')
  if (cfg.activeWindowStart && cfg.activeWindowEnd) {
    const nowIst = new Date(Date.now() + 19800_000);
    const curMins = nowIst.getUTCHours() * 60 + nowIst.getUTCMinutes();
    const parseHm = (hm: string) => {
      const [h, m] = hm.split(':').map((n) => parseInt(n, 10));
      return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : -1;
    };
    const startMins = parseHm(cfg.activeWindowStart);
    const endMins = parseHm(cfg.activeWindowEnd);
    if (startMins >= 0 && endMins >= 0 && startMins !== endMins) {
      const inRange =
        startMins < endMins
          ? curMins >= startMins && curMins <= endMins
          : curMins >= startMins || curMins <= endMins; // spans midnight
      if (!inRange) {
        return {
          allowed: false,
          reason: `Outside scheduled hours (${cfg.activeWindowStart}-${cfg.activeWindowEnd} IST)`
        };
      }
    }
  }

  return { allowed: true, reason: 'Active' };
}

function getPresetPhrase(preset: KovaPreset, tone: KovaTone): string {
  const map: Record<KovaTone, Record<KovaPreset, string>> = {
    warm_hinglish: {
      meeting: 'Abhi ek important meeting mein busy hain.',
      driving: 'Abhi driving/travel mein hain, phone nahi dekh pa rahe.',
      focus: 'Abhi kaam mein deep focus kar rahe hain.',
      sleeping: 'Abhi rest kar rahe hain.',
      custom: 'Abhi thoda busy hain aur phone door hai.'
    },
    respectful_family: {
      meeting: 'Abhi ek zaroori kaam/meeting mein hain.',
      driving: 'Abhi safar mein hain, pahunch kar baat karenge.',
      focus: 'Abhi padhai/kaam mein vyast hain.',
      sleeping: 'Abhi aaram kar rahe hain.',
      custom: 'Abhi thoda vyast hain.'
    },
    crisp_english: {
      meeting: 'Currently in a meeting and unable to respond personally.',
      driving: 'Currently driving or travelling right now.',
      focus: 'In deep focus mode at the moment.',
      sleeping: 'Currently resting and away from the phone.',
      custom: 'Temporarily away from the phone.'
    },
    formal_hindi: {
      meeting: 'Vah abhi ek mahatvapurna baithak mein vyast hain.',
      driving: 'Vah abhi yatra par hain.',
      focus: 'Vah abhi apne karya mein vyast hain.',
      sleeping: 'Vah abhi vishram kar rahe hain.',
      custom: 'Vah abhi uplabdh nahi hain.'
    }
  };
  return map[tone][preset] || map.warm_hinglish.custom;
}

/**
 * Generates a strict, zero-hallucination response on behalf of the device owner.
 * Never guesses facts when unsure; delegates back to the safe standardized refusal.
 */
export function generateSafeKovaReply(opts: {
  ownerName: string;
  cfg: KovaDeviceConfig;
  incomingText: string;
  channel: 'chat' | 'call';
  callerName?: string;
}): {
  reply: string;
  security: KovaSecurityEvaluation;
  intentTag: string;
} {
  const { ownerName, cfg, incomingText, channel, callerName } = opts;
  const security = evaluateKovaSecurity(incomingText);
  if (!security.allowed) {
    return {
      reply: sanitizeKovaOutput(buildSafeSecurityRefusal(cfg.tone, security.status), cfg.tone),
      security,
      intentTag: security.status === 'injection_blocked' ? 'Cyber Prompt Blocked' : 'Sensitive Data Blocked'
    };
  }

  const lower = String(incomingText || '').toLowerCase();
  const statusLine = getPresetPhrase(cfg.preset, cfg.tone);
  const firstName = ownerName.split(' ')[0] || ownerName;
  const safeNote = cfg.personaNotes
    ? cfg.personaNotes
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.length > 0 && evaluateKovaSecurity(l).allowed)
        .slice(0, 1)
        .join(' ')
    : '';

  // Specific safe intents (strictly grounded; zero speculation)
  const isUrgent = /\b(urgent|emergency|turant|jaldi|important|help|accident|hospital)\b/i.test(lower);
  const isGreetingOnly = /^(hi+|hello+|hey+|namaste|namaskar|kaise\s*ho|kya\s*haal)[!.?\s]*$/i.test(lower);
  const isAvailability = /\b(kahan|where|kab|when|free|aoge|aaoge|call\s*back|uthao|pick|available|online)\b/i.test(lower);
  const isFactualQuestion =
    /\b(kitna|kitne|price|rate|kitni|account|address|location|time|kal|kisko|kyu|kyon|batao|bhejo)\b/i.test(lower) ||
    lower.includes('?');

  let draft = '';
  let intentTag = 'Busy Reply';

  if (channel === 'call' && !incomingText.trim()) {
    // Initial call greeting when Kova picks up
    intentTag = 'Call Greeting';
    if (cfg.tone === 'crisp_english') {
      draft = `Hello${callerName ? ` ${callerName}` : ''}, I am Kova, ${firstName}'s personal assistant. ${statusLine} Would you like me to note down a message for them?`;
    } else if (cfg.tone === 'formal_hindi') {
      draft = `Namaste${callerName ? ` ${callerName}` : ''}, main Kova bol raha hoon. ${firstName} ${statusLine} Kya aap koi sandesh note karwana chahenge?`;
    } else {
      draft = `Namaste${callerName ? ` ${callerName}` : ''}, main Kova bol raha hoon — ${firstName} ke behalf par. ${statusLine} Koi zaroori message ho toh bata dijiye, main note kar leta hoon.`;
    }
  } else if (isUrgent) {
    intentTag = 'Urgent Marked';
    draft =
      cfg.tone === 'crisp_english'
        ? `Got it, I have marked this as Urgent for ${firstName}. ${statusLine} They will check immediately once free.`
        : `Samajh gaya — maine ise Urgent mark karke ${firstName} ko note bhej diya hai. Jaise hi free honge, turant contact karenge.`;
  } else if (isGreetingOnly || isAvailability) {
    intentTag = 'Availability Update';
    if (cfg.tone === 'crisp_english') {
      draft = `Hi, I am Kova replying on ${firstName}'s behalf. ${statusLine}${safeNote ? ` Note: ${safeNote}` : ''} They will reply when available.`;
    } else {
      draft = `Namaste! Main Kova bol raha hoon — ${firstName} ${statusLine}${safeNote ? ` (${safeNote})` : ''} Free hote hi woh khud reply/call karenge.`;
    }
  } else if (isFactualQuestion) {
    // User explicitly requested: "bina pata kuch nahi dena, bas common message bol dena"
    intentTag = 'Unknown — Safe Refusal';
    draft = buildSafeSecurityRefusal(cfg.tone, 'clean');
  } else {
    intentTag = 'Note Saved';
    draft =
      cfg.tone === 'crisp_english'
        ? `Thanks, Kova has noted this for ${firstName}. ${statusLine} They will respond personally when free.`
        : `Theek hai, maine aapka message ${firstName} ke liye note kar liya hai. ${statusLine} Free hote hi woh khud aapse baat karenge.`;
  }

  return {
    reply: sanitizeKovaOutput(draft, cfg.tone),
    security,
    intentTag
  };
}
