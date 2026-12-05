'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Edit3,
  Lock,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users
} from 'lucide-react';
import { MessengerSubNav } from '@/components/admin/MessengerSubNav';

interface GroupItem {
  id: string;
  name: string;
  description: string;
  is_private: boolean;
  is_active: boolean;
  member_count: number;
}

interface DeviceSummary {
  id: string;
  display_name: string;
  login_id: string;
  device_type: string;
  group_ids: string[];
}

const EMPTY_GROUP = {
  id: '',
  name: '',
  description: '',
  is_private: true,
  is_active: true
};

export default function AdminMessengerGroupsPage() {
  const [groups, setGroups] = useState<GroupItem[]>([]);
  const [users, setUsers] = useState<DeviceSummary[]>([]);
  const [version, setVersion] = useState('1.1.0');
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(EMPTY_GROUP);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/messenger/admin', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setGroups(data.groups || []);
        setUsers(data.users || []);
        setVersion(data.settings?.app_version || '1.1.0');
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
        body: JSON.stringify({ action: 'upsert_group', group: form })
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMsg({ type: 'err', text: data.error || 'Could not save group.' });
      } else {
        setStatusMsg({
          type: 'ok',
          text: form.id
            ? `Updated private group "${form.name}".`
            : `Created private group "${form.name}". Now assign mobiles/desktops to it.`
        });
        setForm(EMPTY_GROUP);
        await loadData();
      }
    } catch {
      setStatusMsg({ type: 'err', text: 'Network error while saving group.' });
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (g: GroupItem) => {
    setForm({
      id: g.id,
      name: g.name,
      description: g.description,
      is_private: g.is_private,
      is_active: g.is_active
    });
    setStatusMsg(null);
  };

  const handleDelete = async (g: GroupItem) => {
    if (!confirm(`Delete private group "${g.name}"? Members will lose access to this group channel.`)) {
      return;
    }
    const res = await fetch(`/api/messenger/admin?groupId=${encodeURIComponent(g.id)}`, {
      method: 'DELETE'
    });
    if (res.ok) {
      setStatusMsg({ type: 'ok', text: `Deleted group "${g.name}".` });
      await loadData();
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <MessengerSubNav version={version} />

      <div className="mb-5 flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/80 p-4 text-xs text-emerald-950">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
        <div>
          <p className="font-bold">Strict Group-Wise Privatization Active</p>
          <p className="mt-0.5 text-emerald-900/80">
            Devices (Mobiles, Desktops &amp; Laptops) can ONLY see, message, share files, and call other devices
            that belong to the <strong>same Private Group</strong>. Members of different groups are 100% isolated from each other.
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        {/* Create / Edit Private Group Form */}
        <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-black text-stone-950">
              {form.id ? <Edit3 className="h-4 w-4 text-emerald-600" /> : <Plus className="h-4 w-4 text-emerald-600" />}
              {form.id ? 'Edit Private Group' : 'Create Private Group'}
            </h2>
            {form.id && (
              <button
                type="button"
                onClick={() => setForm(EMPTY_GROUP)}
                className="text-xs font-semibold text-stone-500 hover:text-stone-900"
              >
                Cancel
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
              <label className="mb-1 block text-xs font-bold text-stone-700">Group Name</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Sales Field Team, Directors Private, Accounts Desk"
                className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs text-stone-900 outline-none focus:border-emerald-600 focus:bg-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-stone-700">Group Purpose / Description</label>
              <textarea
                rows={3}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="e.g. Isolated encrypted channel for 3 field mobiles + office desktop."
                className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs text-stone-900 outline-none focus:border-emerald-600 focus:bg-white"
              />
            </div>

            <label className="flex items-center gap-2 text-xs font-semibold text-stone-700">
              <input
                type="checkbox"
                checked={form.is_private}
                onChange={(e) => setForm({ ...form, is_private: e.target.checked })}
                className="h-4 w-4 rounded accent-emerald-600"
              />
              Private Group Isolation (Hidden from non-members)
            </label>

            <label className="flex items-center gap-2 text-xs font-semibold text-stone-700">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                className="h-4 w-4 rounded accent-emerald-600"
              />
              Group Active (Uncheck to temporarily freeze group access)
            </label>

            <button
              type="submit"
              disabled={saving}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#075E54] py-2.5 text-xs font-bold text-white shadow transition hover:bg-[#064C44] disabled:opacity-60"
            >
              <Lock className="h-4 w-4" />
              {saving ? 'Saving Group...' : form.id ? 'Update Private Group' : 'Create Private Group'}
            </button>
          </form>
        </div>

        {/* Existing Private Groups List */}
        <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs lg:col-span-3">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-black text-stone-950">
              Configured Private Groups ({groups.length})
            </h2>
            <Link
              href="/admin/messenger/users"
              className="text-xs font-bold text-emerald-700 hover:underline"
            >
              Assign Devices to Groups →
            </Link>
          </div>

          {loading ? (
            <p className="py-10 text-center text-xs text-stone-400">Loading private groups...</p>
          ) : (
            <div className="space-y-3">
              {groups.map((g) => {
                const members = users.filter((u) => (u.group_ids || []).includes(g.id));
                return (
                  <div
                    key={g.id}
                    className="rounded-xl border border-stone-200 bg-stone-50/70 p-4"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="flex items-start gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#075E54] text-white">
                          <Users className="h-5 w-5" />
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-bold text-stone-950">{g.name}</p>
                            {g.is_private && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                <Lock className="h-2.5 w-2.5" /> Private
                              </span>
                            )}
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                g.is_active
                                  ? 'bg-stone-200 text-stone-800'
                                  : 'bg-rose-100 text-rose-700'
                              }`}
                            >
                              {g.is_active ? `${members.length} Member(s)` : 'Paused'}
                            </span>
                          </div>
                          {g.description && (
                            <p className="mt-1 text-xs text-stone-600">{g.description}</p>
                          )}
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {members.length === 0 ? (
                              <span className="text-[11px] italic text-stone-400">
                                No devices assigned yet
                              </span>
                            ) : (
                              members.map((m) => (
                                <span
                                  key={m.id}
                                  className="rounded-md border border-stone-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-stone-700"
                                >
                                  {m.display_name} ({m.login_id})
                                </span>
                              ))
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          onClick={() => handleEdit(g)}
                          className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-bold text-stone-700 hover:bg-emerald-50 hover:text-emerald-800"
                        >
                          <Edit3 className="h-3.5 w-3.5" /> Edit
                        </button>
                        <button
                          onClick={() => handleDelete(g)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Delete
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
