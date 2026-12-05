'use client';

import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  KeyRound,
  Plus,
  ShieldAlert,
  Smartphone,
  Trash2,
  Wifi
} from 'lucide-react';
import { MessengerSubNav } from '@/components/admin/MessengerSubNav';

interface DeviceUser {
  id: string;
  display_name: string;
  login_id: string;
  mobile_number: string;
  device_type: 'sim_mobile' | 'wifi_only' | 'desktop';
  is_active: boolean;
  is_online: boolean;
  last_seen_at: string | null;
}

const EMPTY_FORM = {
  id: '',
  display_name: '',
  login_id: '',
  password: '',
  mobile_number: '',
  device_type: 'sim_mobile' as 'sim_mobile' | 'wifi_only' | 'desktop',
  is_active: true
};

export default function AdminMessengerUsersPage() {
  const [users, setUsers] = useState<DeviceUser[]>([]);
  const [version, setVersion] = useState('1.0.0');
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/messenger/admin', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setUsers(data.users || []);
        setVersion(data.settings?.app_version || '1.0.0');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/messenger/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'upsert_user', user: form })
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMsg({ type: 'err', text: data.error || 'Could not save device.' });
      } else {
        setStatusMsg({
          type: 'ok',
          text: form.id
            ? `Updated "${form.display_name}" successfully.`
            : `Added new authorized device "${form.display_name}".`
        });
        setForm(EMPTY_FORM);
        await loadData();
      }
    } catch {
      setStatusMsg({ type: 'err', text: 'Network error while saving device.' });
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (u: DeviceUser) => {
    setForm({
      id: u.id,
      display_name: u.display_name,
      login_id: u.login_id,
      password: '',
      mobile_number: u.mobile_number,
      device_type: u.device_type,
      is_active: u.is_active
    });
    setStatusMsg(null);
  };

  const handleDelete = async (u: DeviceUser) => {
    if (!confirm(`Remove "${u.display_name}" from authorized messenger devices?`)) return;
    const res = await fetch(`/api/messenger/admin?userId=${encodeURIComponent(u.id)}`, {
      method: 'DELETE'
    });
    if (res.ok) {
      setStatusMsg({ type: 'ok', text: `Removed "${u.display_name}".` });
      await loadData();
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <MessengerSubNav version={version} />

      <div className="grid gap-6 lg:grid-cols-5">
        {/* Add / Edit Authorized Mobile Form */}
        <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-black text-stone-950">
              {form.id ? <Edit3 className="h-4 w-4 text-emerald-600" /> : <Plus className="h-4 w-4 text-emerald-600" />}
              {form.id ? 'Edit Authorized Mobile' : 'Add Authorized Mobile'}
            </h2>
            {form.id && (
              <button
                type="button"
                onClick={() => setForm(EMPTY_FORM)}
                className="text-xs font-semibold text-stone-500 hover:text-stone-900"
              >
                Cancel Edit
              </button>
            )}
          </div>

          {statusMsg && (
            <div
              className={`mb-4 flex items-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold ${
                statusMsg.type === 'ok'
                  ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border border-rose-200 bg-rose-50 text-rose-700'
              }`}
            >
              {statusMsg.type === 'ok' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <ShieldAlert className="h-4 w-4 shrink-0" />
              )}
              <span>{statusMsg.text}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="mb-1 block text-xs font-bold text-stone-700">Device / Person Name</label>
              <input
                type="text"
                required
                value={form.display_name}
                onChange={(e) => setForm({ ...form, display_name: e.target.value })}
                placeholder="e.g. Mobile 1 (Office SIM)"
                className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs text-stone-900 outline-none focus:border-emerald-600 focus:bg-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-stone-700">Device Type</label>
              <select
                value={form.device_type}
                onChange={(e) =>
                  setForm({
                    ...form,
                    device_type: e.target.value as 'sim_mobile' | 'wifi_only' | 'desktop'
                  })
                }
                className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs text-stone-900 outline-none focus:border-emerald-600 focus:bg-white"
              >
                <option value="sim_mobile">SIM Mobile Phone</option>
                <option value="wifi_only">Wi-Fi Only / No SIM Mobile</option>
                <option value="desktop">Desktop / Tablet</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-stone-700">
                Mobile Number {form.device_type === 'wifi_only' ? '(Optional — No SIM)' : '(SIM Number)'}
              </label>
              <input
                type="text"
                value={form.mobile_number}
                onChange={(e) => setForm({ ...form, mobile_number: e.target.value })}
                placeholder={form.device_type === 'wifi_only' ? 'Leave blank for No-SIM phone' : '+91 98XXXXXXXX'}
                className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs text-stone-900 outline-none focus:border-emerald-600 focus:bg-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-stone-700">Login ID (Unique)</label>
              <input
                type="text"
                required
                value={form.login_id}
                onChange={(e) => setForm({ ...form, login_id: e.target.value })}
                placeholder="e.g. phone1, phone3, office_tab"
                className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs text-stone-900 outline-none focus:border-emerald-600 focus:bg-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-stone-700">
                Login Password {form.id ? '(Leave blank to keep current password)' : '(Required)'}
              </label>
              <input
                type="password"
                required={!form.id}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder={form.id ? 'Enter new password to reset' : 'Create strong device password'}
                className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs text-stone-900 outline-none focus:border-emerald-600 focus:bg-white"
              />
            </div>

            <label className="flex items-center gap-2 pt-1 text-xs font-semibold text-stone-700">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                className="h-4 w-4 rounded accent-emerald-600"
              />
              Device Authorized &amp; Active (uncheck to revoke access instantly)
            </label>

            <button
              type="submit"
              disabled={saving}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#075E54] py-2.5 text-xs font-bold text-white shadow transition hover:bg-[#064C44] disabled:opacity-60"
            >
              <KeyRound className="h-4 w-4" />
              {saving ? 'Encrypting & Saving...' : form.id ? 'Update Device Credentials' : 'Authorize Device'}
            </button>
          </form>
        </div>

        {/* Registered Devices List */}
        <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs lg:col-span-3">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-black text-stone-950">
              Configured Mobile Devices ({users.length})
            </h2>
            <span className="text-[11px] font-medium text-stone-500">
              Passwords are salted PBKDF2-SHA256 hashed
            </span>
          </div>

          {loading ? (
            <p className="py-10 text-center text-xs text-stone-400">Loading devices...</p>
          ) : (
            <div className="space-y-3">
              {users.map((u) => (
                <div
                  key={u.id}
                  className="flex flex-col gap-3 rounded-xl border border-stone-200 bg-stone-50/70 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        u.device_type === 'wifi_only'
                          ? 'bg-sky-100 text-sky-700'
                          : 'bg-emerald-100 text-emerald-700'
                      }`}
                    >
                      {u.device_type === 'wifi_only' ? (
                        <Wifi className="h-5 w-5" />
                      ) : (
                        <Smartphone className="h-5 w-5" />
                      )}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-stone-950">{u.display_name}</p>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            u.is_active
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-700'
                          }`}
                        >
                          {u.is_active ? (u.is_online ? 'Online' : 'Active') : 'Revoked'}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-stone-600">
                        Login ID: <code className="rounded bg-white px-1.5 py-0.5 font-mono text-stone-900">{u.login_id}</code>
                        {' • '}
                        {u.mobile_number ? `SIM: ${u.mobile_number}` : 'Wi-Fi Only (No SIM)'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleEdit(u)}
                      className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-bold text-stone-700 hover:bg-emerald-50 hover:text-emerald-800"
                    >
                      <Edit3 className="h-3.5 w-3.5" /> Edit
                    </button>
                    <button
                      onClick={() => handleDelete(u)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
