'use client';

import React, { useState } from 'react';
import {
  Lock,
  MessageSquare,
  Mic,
  PhoneCall,
  PhoneOff,
  Power,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Volume2,
  X
} from 'lucide-react';
import type {
  KovaActivityLog,
  KovaDeviceConfig,
  KovaPreset,
  KovaTone,
  KovaTranscriptLine
} from '@/lib/messenger/kovaEngine';

export interface KovaClientState {
  assigned: boolean;
  effectiveActive: boolean;
  effectiveReason: string;
  allowVoiceResponses?: boolean;
  config?: KovaDeviceConfig;
  logs?: KovaActivityLog[];
}

export interface KovaLiveCallSession {
  role: 'owner_guard' | 'caller_talking';
  callId: string;
  roomId: string;
  peerId: string;
  peerName: string;
  mode: 'audio' | 'video' | 'group';
  startedAtMs: number;
  intentTag: string;
  securityFlagged: boolean;
  transcript: KovaTranscriptLine[];
}

export function speakKovaVoice(text: string) {
  try {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'en-IN';
    utter.rate = 0.98;
    utter.pitch = 1.0;
    window.speechSynthesis.speak(utter);
  } catch {
    // ignore speech synth errors in unsupported webviews
  }
}

export function KovaSettingsModal({
  open,
  onClose,
  kovaState,
  onUpdated,
  showToast
}: {
  open: boolean;
  onClose: () => void;
  kovaState: KovaClientState;
  onUpdated: () => Promise<void>;
  showToast: (msg: string) => void;
}) {
  const cfg = kovaState.config;
  const [saving, setSaving] = useState(false);
  const [noteInput, setNoteInput] = useState(cfg?.personaNotes || '');
  const [errMsg, setErrMsg] = useState('');

  if (!open || !kovaState.assigned || !cfg) return null;

  const updateSelf = async (patch: Partial<KovaDeviceConfig>, okText: string) => {
    setSaving(true);
    setErrMsg('');
    try {
      const res = await fetch('/api/messenger/kova', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'update_self', ...patch })
      });
      const data = await res.json();
      if (!res.ok) {
        setErrMsg(data.error || 'Could not update Kova settings.');
        return;
      }
      showToast(okText);
      await onUpdated();
    } finally {
      setSaving(false);
    }
  };

  const deleteOwnLog = async (logId: string) => {
    const res = await fetch('/api/messenger/kova', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete_own_log', logId })
    });
    if (res.ok) {
      showToast('Activity item removed');
      await onUpdated();
    }
  };

  const presets: { id: KovaPreset; label: string; hint: string }[] = [
    { id: 'meeting', label: 'Meeting', hint: 'Busy in meeting' },
    { id: 'driving', label: 'Driving / Travel', hint: 'On the road' },
    { id: 'focus', label: 'Deep Focus', hint: 'Urgent only' },
    { id: 'sleeping', label: 'Sleeping', hint: 'Silent rest guard' },
    { id: 'custom', label: 'Custom', hint: 'Use personal note' }
  ];

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/65 p-3 sm:p-5 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between bg-[#0B141A] px-5 py-4 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500 text-slate-950 font-black text-base shadow">
              K
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-black tracking-tight">Kova • Personal Twin</h3>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    cfg.killSwitchLocked
                      ? 'bg-rose-500 text-white'
                      : kovaState.effectiveActive
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-white/15 text-slate-200'
                  }`}
                >
                  {cfg.killSwitchLocked ? 'Locked' : kovaState.effectiveActive ? 'ACTIVE' : 'Standby'}
                </span>
              </div>
              <p className="text-[11px] text-slate-300">{kovaState.effectiveReason}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs">
          {errMsg && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 font-semibold text-rose-800">
              <ShieldAlert className="h-4 w-4 shrink-0 text-rose-600" />
              <span>{errMsg}</span>
            </div>
          )}

          {/* Master 1-Tap Activation Card */}
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
            <div>
              <div className="font-black text-slate-900 text-sm">
                {cfg.active ? 'Kova is Attending For You' : 'Kova is on Standby'}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {cfg.killSwitchLocked
                  ? 'Emergency Kill-Switch locked by policy.'
                  : !cfg.allowUserToggle
                  ? 'Schedule & ON/OFF managed centrally.'
                  : '1 tap to activate safe call screening & chat auto-replies.'}
              </div>
            </div>
            <button
              type="button"
              disabled={saving || cfg.killSwitchLocked || !cfg.allowUserToggle}
              onClick={() =>
                updateSelf(
                  { active: !cfg.active },
                  !cfg.active ? 'Kova Guard Activated!' : 'Kova returned to Standby'
                )
              }
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-black shadow-sm cursor-pointer disabled:opacity-45 ${
                cfg.active
                  ? 'bg-rose-600 text-white hover:bg-rose-700'
                  : 'bg-[#00A884] text-white hover:bg-[#008F6F]'
              }`}
            >
              <Power className="h-3.5 w-3.5" />
              {cfg.active ? 'Turn OFF' : 'Activate'}
            </button>
          </div>

          {/* Situation Presets */}
          <div className="space-y-2">
            <div className="font-bold text-slate-700">Your Current Situation Mode</div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {presets.map((p) => {
                const selected = cfg.preset === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={saving || cfg.killSwitchLocked}
                    onClick={() => updateSelf({ preset: p.id }, `Mode set to ${p.label}`)}
                    className={`rounded-xl border p-2.5 text-left transition cursor-pointer ${
                      selected
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-950'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="font-bold">{p.label}</div>
                    <div className="text-[10px] text-slate-500">{p.hint}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tone & Toggles */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-bold text-slate-700">Speaking Tone</label>
              <select
                value={cfg.tone}
                disabled={saving || cfg.killSwitchLocked}
                onChange={(e) => updateSelf({ tone: e.target.value as KovaTone }, 'Reply tone updated')}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-semibold text-slate-900"
              >
                <option value="warm_hinglish">Warm Hinglish</option>
                <option value="respectful_family">Respectful Family</option>
                <option value="crisp_english">Crisp English</option>
                <option value="formal_hindi">Formal Hindi</option>
              </select>
            </div>

            <div className="flex flex-col justify-end gap-1.5">
              <label className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-1.5 cursor-pointer">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                  <PhoneCall className="h-3.5 w-3.5 text-emerald-700" /> Attend Calls
                </span>
                <input
                  type="checkbox"
                  checked={cfg.autoAttendCalls}
                  disabled={saving || cfg.killSwitchLocked}
                  onChange={(e) =>
                    updateSelf({ autoAttendCalls: e.target.checked }, 'Call auto-attend updated')
                  }
                  className="h-4 w-4 accent-emerald-600"
                />
              </label>
              <label className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-1.5 cursor-pointer">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                  <MessageSquare className="h-3.5 w-3.5 text-emerald-700" /> Reply Chats
                </span>
                <input
                  type="checkbox"
                  checked={cfg.autoReplyChats}
                  disabled={saving || cfg.killSwitchLocked}
                  onChange={(e) =>
                    updateSelf({ autoReplyChats: e.target.checked }, 'Chat auto-reply updated')
                  }
                  className="h-4 w-4 accent-emerald-600"
                />
              </label>
            </div>
          </div>

          {/* Safe Status Note */}
          <div className="space-y-1.5">
            <label className="block font-bold text-slate-700">
              Safe Away Note (Never enter OTP, PIN, or passwords)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                maxLength={220}
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="e.g., 6 PM ke baad call back karunga"
                className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
              />
              <button
                type="button"
                disabled={saving || cfg.killSwitchLocked}
                onClick={() => updateSelf({ personaNotes: noteInput }, 'Safe away note saved')}
                className="shrink-0 rounded-xl bg-slate-900 px-3.5 py-2 font-bold text-white hover:bg-slate-800 cursor-pointer"
              >
                Save
              </button>
            </div>
          </div>

          {/* Security Guarantee Banner */}
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-[11px] text-emerald-950">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700 mt-0.5" />
            <div>
              <strong>Cyber &amp; OTP Shield Active:</strong> Kova automatically blocks &amp; refuses any OTP, PIN, CVV, Bank, KYC, or prompt-injection requests and keeps your mic off during AI call screening.
            </div>
          </div>

          {/* Recent Handled Activity */}
          <div className="space-y-2 border-t border-slate-100 pt-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-800">Recent Activity on This Device</span>
              <span className="text-[11px] text-slate-400">{(kovaState.logs || []).length} items</span>
            </div>
            {(kovaState.logs || []).length === 0 ? (
              <p className="rounded-xl bg-slate-50 p-3 text-center text-[11px] text-slate-500">
                No handled calls or replies yet.
              </p>
            ) : (
              <div className="space-y-2">
                {(kovaState.logs || []).slice(0, 8).map((log) => (
                  <div
                    key={log.id}
                    className={`rounded-xl border p-2.5 text-[11px] space-y-1 ${
                      log.securityStatus !== 'clean'
                        ? 'border-rose-200 bg-rose-50/60'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">
                        {log.peerName} • <span className="capitalize">{log.kind.replace('_', ' ')}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => deleteOwnLog(log.id)}
                        className="rounded p-1 text-slate-400 hover:bg-rose-100 hover:text-rose-700 cursor-pointer"
                        title="Delete entry"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                    <div className="text-slate-600 line-clamp-2">{log.kovaReply}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function KovaCallSessionOverlay({
  session,
  onTakeOver,
  onEndCall,
  onSendCallerText
}: {
  session: KovaLiveCallSession;
  onTakeOver: () => void;
  onEndCall: () => void;
  onSendCallerText: (text: string) => Promise<void>;
}) {
  const [callerInput, setCallerInput] = useState('');
  const [sendingTurn, setSendingTurn] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const msg = callerInput.trim();
    if (!msg || sendingTurn) return;
    setSendingTurn(true);
    setCallerInput('');
    try {
      await onSendCallerText(msg);
    } finally {
      setSendingTurn(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[96] flex flex-col justify-between bg-gradient-to-b from-[#0B141A] via-[#111B21] to-[#071915] p-5 text-white">
      {/* Top Status */}
      <div className="mx-auto flex w-full max-w-lg items-center justify-between border-b border-white/10 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500 font-black text-slate-950">
            K
          </div>
          <div>
            <div className="flex items-center gap-2 text-sm font-bold">
              {session.role === 'owner_guard'
                ? `Kova Attending • ${session.peerName}`
                : `Talking to Kova (${session.peerName}'s Twin)`}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-emerald-300">
              <Lock className="h-3 w-3" />
              <span>
                {session.role === 'owner_guard'
                  ? 'Your real mic is MUTED & locked for privacy'
                  : session.intentTag}
              </span>
            </div>
          </div>
        </div>
        <span
          className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${
            session.securityFlagged ? 'bg-rose-600 text-white' : 'bg-emerald-500/20 text-emerald-200'
          }`}
        >
          {session.securityFlagged ? 'Threat Blocked' : 'Guard Active'}
        </span>
      </div>

      {/* Live Transcript */}
      <div className="mx-auto my-4 w-full max-w-lg flex-1 overflow-y-auto space-y-2.5 rounded-2xl border border-white/10 bg-white/5 p-4">
        {session.transcript.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-xs text-slate-300">
            <Volume2 className="mb-2 h-8 w-8 text-emerald-400 animate-pulse" />
            Connecting voice assistant channel...
          </div>
        ) : (
          session.transcript.map((line, idx) => (
            <div
              key={idx}
              className={`rounded-xl p-3 text-xs ${
                line.speaker === 'kova'
                  ? 'bg-emerald-500/20 border border-emerald-400/30 text-emerald-50'
                  : 'bg-white/10 border border-white/10 text-white'
              }`}
            >
              <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 mb-0.5">
                {line.speaker === 'kova' ? 'Kova Voice Twin' : session.peerName}
              </div>
              <div className="leading-relaxed">{line.text}</div>
            </div>
          ))
        )}
      </div>

      {/* Bottom Actions */}
      <div className="mx-auto w-full max-w-lg space-y-3">
        {session.role === 'caller_talking' && (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-1.5">
              {[
                'Kab tak free honge?',
                'Urgent baat hai, call back bol dena',
                'Theek hai, baad mein baat karunga'
              ].map((quick) => (
                <button
                  key={quick}
                  type="button"
                  disabled={sendingTurn}
                  onClick={() => onSendCallerText(quick)}
                  className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-500/30 cursor-pointer"
                >
                  {quick}
                </button>
              ))}
            </div>
            <form onSubmit={handleSubmit} className="flex gap-2">
              <input
                type="text"
                value={callerInput}
                onChange={(e) => setCallerInput(e.target.value)}
                placeholder="Bol kar ya type karke Kova ko message dein..."
                className="min-w-0 flex-1 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2.5 text-xs text-white placeholder:text-slate-400 outline-none focus:border-emerald-400"
              />
              <button
                type="submit"
                disabled={sendingTurn || !callerInput.trim()}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-slate-950 font-bold disabled:opacity-50 cursor-pointer"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-center gap-3">
          {session.role === 'owner_guard' && (
            <button
              type="button"
              onClick={onTakeOver}
              className="inline-flex items-center gap-2 rounded-2xl bg-emerald-500 px-5 py-3 text-xs font-black text-slate-950 shadow-lg hover:bg-emerald-400 cursor-pointer"
            >
              <Mic className="h-4 w-4" /> Take Over Call Live
            </button>
          )}
          <button
            type="button"
            onClick={onEndCall}
            className="inline-flex items-center gap-2 rounded-2xl bg-rose-600 px-5 py-3 text-xs font-black text-white shadow-lg hover:bg-rose-500 cursor-pointer"
          >
            <PhoneOff className="h-4 w-4" /> End &amp; Save Summary
          </button>
        </div>
      </div>
    </div>
  );
}
