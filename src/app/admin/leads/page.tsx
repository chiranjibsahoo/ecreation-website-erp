'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
  Users,
  Search,
  ArrowLeft,
  Mail,
  Phone,
  Building,
  CheckCircle2,
  Clock,
  Bot,
  MessageSquareText,
  Gift,
  Send,
  RefreshCw,
  Eye,
  X,
  Calendar
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Lead } from '@/types';

interface LeadReply {
  id: string;
  lead_id: string;
  channel: 'whatsapp' | 'email' | 'call' | 'note';
  message: string;
  sent_by: string;
  created_at: string;
}

const REPLY_TEMPLATES = [
  {
    label: '25% Offer + Demo',
    text: 'Hello {name}! Thank you for reaching out to Ecreation IT Solution regarding {service}. Your Flat 25% Special Business Offer is reserved. When is a good time for a quick 10-minute live demo today?'
  },
  {
    label: 'Pricing & Roadmap',
    text: 'Hello {name}, thanks for your enquiry with Ecreation IT Solution for {service}. Our Solutions Architect has reviewed your scope and prepared a fixed-cost roadmap. Please let us know if we can connect on WhatsApp or call.'
  },
  {
    label: 'Follow-Up Reminder',
    text: 'Hi {name}, following up on your {service} requirement with Ecreation IT Solution. Let us know if you would like to see our live ERP & portfolio demos.'
  }
];

function formatDateParts(iso: string): { date: string; time: string } {
  if (!iso) return { date: '—', time: '' };
  try {
    const d = new Date(iso);
    return {
      date: d.toLocaleDateString([], { day: '2-digit', month: 'short', year: 'numeric' }),
      time: d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };
  } catch {
    return { date: iso.slice(0, 10), time: '' };
  }
}

function stageBadgeClass(status: Lead['status']): string {
  switch (status) {
    case 'new':
      return 'bg-amber-100 text-amber-900 border-amber-200';
    case 'contacted':
      return 'bg-sky-100 text-sky-900 border-sky-200';
    case 'qualified':
      return 'bg-emerald-100 text-emerald-900 border-emerald-200';
    case 'converted':
      return 'bg-purple-100 text-purple-900 border-purple-200';
    default:
      return 'bg-stone-100 text-stone-700 border-stone-200';
  }
}

export default function LeadsAdminPage() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [replies, setReplies] = useState<LeadReply[]>([]);
  const [search, setSearch] = useState('');
  const [replyFilter, setReplyFilter] = useState<'all' | 'pending' | 'replied'>('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'chatbot' | 'offer_popup'>('all');
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [replyFeedback, setReplyFeedback] = useState('');
  const [loading, setLoading] = useState(true);

  const isChatbotLead = (source?: string) => {
    if (!source) return false;
    const lower = source.toLowerCase();
    return lower.includes('ai assistant') || lower.includes('chatbot');
  };

  const isOfferPopupLead = (source?: string) => {
    if (!source) return false;
    const lower = source.toLowerCase();
    return lower.includes('popup') || lower.includes('exit-intent') || lower.includes('offer');
  };

  const fetchLeads = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/leads', { cache: 'no-store' });
      const data = await res.json();
      if (Array.isArray(data.leads)) {
        const normalized: Lead[] = data.leads.map((l: Record<string, unknown>) => ({
          id: String(l.id || ''),
          name: String(l.name || ''),
          email: String(l.email || ''),
          phone: l.phone ? String(l.phone) : undefined,
          company: l.company ? String(l.company) : undefined,
          serviceRequired: String(l.service_required || l.serviceRequired || ''),
          budgetRange:
            l.budget_range || l.budgetRange
              ? String(l.budget_range || l.budgetRange)
              : undefined,
          message: String(l.message || ''),
          source: String(l.source || 'direct'),
          status: (l.status as Lead['status']) || 'new',
          createdAt: String(l.created_at || l.createdAt || '')
        }));
        setLeads(normalized);
        setSelectedLead((prev) =>
          prev ? normalized.find((item) => item.id === prev.id) || null : null
        );
      }
      if (Array.isArray(data.replies)) {
        setReplies(data.replies);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLeads();
    const handleSync = () => fetchLeads();
    window.addEventListener('ecreation:admin-sync', handleSync);
    return () => window.removeEventListener('ecreation:admin-sync', handleSync);
  }, [fetchLeads]);

  const repliesByLeadId = useMemo(() => {
    const map = new Map<string, LeadReply[]>();
    for (const r of replies) {
      const list = map.get(r.lead_id) || [];
      list.push(r);
      map.set(r.lead_id, list);
    }
    return map;
  }, [replies]);

  const hasReplied = useCallback(
    (lead: Lead) => {
      const list = repliesByLeadId.get(lead.id) || [];
      return list.length > 0 || lead.status !== 'new';
    },
    [repliesByLeadId]
  );

  const handleStatusChange = async (id: string, newStatus: Lead['status']) => {
    setLeads((prev) => prev.map((l) => (l.id === id ? { ...l, status: newStatus } : l)));
    if (selectedLead?.id === id) {
      setSelectedLead((prev) => (prev ? { ...prev, status: newStatus } : null));
    }
    try {
      await fetch('/api/leads', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status: newStatus })
      });
    } catch (err) {
      console.error(err);
    }
  };

  const handleSendReply = async (channel: 'whatsapp' | 'email' | 'call' | 'note') => {
    if (!selectedLead) return;
    const text =
      replyText.trim() ||
      `Replied via ${channel.toUpperCase()} regarding ${selectedLead.serviceRequired}.`;

    setSendingReply(true);
    setReplyFeedback('');
    try {
      const adminEmail =
        typeof window !== 'undefined'
          ? localStorage.getItem('ecreation_admin_email') || 'admin@ecreation.in'
          : 'admin@ecreation.in';

      const nextStatus: Lead['status'] =
        selectedLead.status === 'new' ? 'contacted' : selectedLead.status;

      const res = await fetch('/api/leads', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: selectedLead.id,
          status: nextStatus,
          replyMessage: text,
          replyChannel: channel,
          sentBy: adminEmail
        })
      });

      if (res.ok) {
        const data = await res.json();
        if (data.reply) {
          setReplies((prev) => [data.reply, ...prev]);
        }
        setLeads((prev) =>
          prev.map((l) => (l.id === selectedLead.id ? { ...l, status: nextStatus } : l))
        );
        setSelectedLead((prev) => (prev ? { ...prev, status: nextStatus } : null));
        setReplyText('');
        setReplyFeedback(`Reply logged & marked Replied (${nextStatus})!`);
        setTimeout(() => setReplyFeedback(''), 4000);
      }

      const cleanPhone = (selectedLead.phone || '').replace(/[^\d+]/g, '');
      if (channel === 'whatsapp' && cleanPhone) {
        window.open(
          `https://wa.me/${cleanPhone.replace(/^\+/, '')}?text=${encodeURIComponent(text)}`,
          '_blank'
        );
      } else if (channel === 'email' && selectedLead.email) {
        window.location.href = `mailto:${selectedLead.email}?subject=${encodeURIComponent(
          `Re: ${selectedLead.serviceRequired} — Ecreation IT Solution (${selectedLead.id})`
        )}&body=${encodeURIComponent(text)}`;
      } else if (channel === 'call' && cleanPhone) {
        window.location.href = `tel:${cleanPhone}`;
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSendingReply(false);
    }
  };

  const applyTemplate = (tpl: string) => {
    if (!selectedLead) return;
    setReplyText(
      tpl
        .replace('{name}', selectedLead.name.split('(')[0].trim() || 'there')
        .replace('{service}', selectedLead.serviceRequired || 'your project')
    );
  };

  const pendingReplyCount = leads.filter((l) => !hasReplied(l)).length;
  const repliedCount = leads.length - pendingReplyCount;
  const chatbotLeadsCount = leads.filter((l) => isChatbotLead(l.source)).length;
  const offerPopupLeadsCount = leads.filter((l) => isOfferPopupLead(l.source)).length;

  const filteredLeads = leads.filter((lead) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      lead.name.toLowerCase().includes(q) ||
      lead.email.toLowerCase().includes(q) ||
      (lead.phone && lead.phone.toLowerCase().includes(q)) ||
      (lead.company && lead.company.toLowerCase().includes(q)) ||
      lead.serviceRequired.toLowerCase().includes(q) ||
      (lead.source && lead.source.toLowerCase().includes(q));

    const isReplied = hasReplied(lead);
    const matchesReply =
      replyFilter === 'all' ||
      (replyFilter === 'replied' && isReplied) ||
      (replyFilter === 'pending' && !isReplied);

    const matchesStatus = statusFilter === 'all' || lead.status === statusFilter;
    const matchesSource =
      sourceFilter === 'all' ||
      (sourceFilter === 'chatbot' && isChatbotLead(lead.source)) ||
      (sourceFilter === 'offer_popup' && isOfferPopupLead(lead.source));

    return matchesSearch && matchesReply && matchesStatus && matchesSource;
  });

  const selectedReplies = selectedLead ? repliesByLeadId.get(selectedLead.id) || [] : [];

  return (
    <div className="min-h-screen w-full overflow-x-hidden pt-4 pb-10 sm:pt-6">
      <div className="mx-auto max-w-7xl space-y-5 px-3.5 sm:px-6 lg:px-8">
        {/* Clean Header */}
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <Link
              href="/admin"
              className="mb-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Overview
            </Link>
            <h1 className="flex items-center gap-2 text-xl font-black text-foreground sm:text-2xl">
              <Users className="h-5 w-5 text-amber-600 sm:h-6 sm:w-6" />
              Enquiries &amp; Instant Reply CRM
            </h1>
          </div>

          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={fetchLeads}
              className="rounded-xl text-xs font-bold cursor-pointer"
            >
              <RefreshCw className={`mr-1.5 h-3.5 w-3.5 text-amber-600 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
          <button
            type="button"
            onClick={() => setReplyFilter('all')}
            className={`rounded-2xl border p-3 text-left transition cursor-pointer sm:p-4 ${
              replyFilter === 'all'
                ? 'border-stone-950 bg-stone-950 text-white shadow-sm'
                : 'border-stone-200 bg-white text-stone-900 hover:bg-stone-50'
            }`}
          >
            <p className="text-[10px] font-bold uppercase tracking-wider opacity-75">Total Enquiries</p>
            <p className="mt-1 text-xl font-black sm:text-2xl">{leads.length}</p>
          </button>

          <button
            type="button"
            onClick={() => setReplyFilter('pending')}
            className={`rounded-2xl border p-3 text-left transition cursor-pointer sm:p-4 ${
              replyFilter === 'pending'
                ? 'border-amber-500 bg-amber-500 text-stone-950 shadow-sm'
                : 'border-amber-200 bg-amber-50/70 text-amber-950 hover:bg-amber-50'
            }`}
          >
            <p className="text-[10px] font-bold uppercase tracking-wider opacity-80">Pending Reply</p>
            <p className="mt-1 text-xl font-black sm:text-2xl">{pendingReplyCount}</p>
          </button>

          <button
            type="button"
            onClick={() => setReplyFilter('replied')}
            className={`rounded-2xl border p-3 text-left transition cursor-pointer sm:p-4 ${
              replyFilter === 'replied'
                ? 'border-emerald-600 bg-emerald-600 text-white shadow-sm'
                : 'border-emerald-200 bg-emerald-50/70 text-emerald-950 hover:bg-emerald-50'
            }`}
          >
            <p className="text-[10px] font-bold uppercase tracking-wider opacity-80">Replied</p>
            <p className="mt-1 text-xl font-black sm:text-2xl">{repliedCount}</p>
          </button>
        </div>

        {/* Search & Filter Bar */}
        <div className="flex flex-col items-stretch gap-2.5 rounded-2xl border border-stone-200 bg-white p-3.5 shadow-xs md:flex-row md:items-center">
          <div className="relative flex-1">
            <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search enquirer name, phone, email, service..."
              className="h-9 rounded-xl pl-9 text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 rounded-xl border border-stone-200 bg-stone-50 px-3 text-xs font-bold text-stone-800"
            >
              <option value="all">All Stages ({leads.length})</option>
              <option value="new">New</option>
              <option value="contacted">Contacted</option>
              <option value="qualified">Qualified</option>
              <option value="converted">Converted</option>
              <option value="archived">Archived</option>
            </select>

            <button
              type="button"
              onClick={() => setSourceFilter(sourceFilter === 'chatbot' ? 'all' : 'chatbot')}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition cursor-pointer ${
                sourceFilter === 'chatbot'
                  ? 'border-stone-950 bg-stone-950 text-amber-400'
                  : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
              }`}
            >
              <Bot className="h-3.5 w-3.5" /> AI Bot ({chatbotLeadsCount})
            </button>

            <button
              type="button"
              onClick={() => setSourceFilter(sourceFilter === 'offer_popup' ? 'all' : 'offer_popup')}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition cursor-pointer ${
                sourceFilter === 'offer_popup'
                  ? 'border-orange-600 bg-orange-600 text-white'
                  : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
              }`}
            >
              <Gift className="h-3.5 w-3.5" /> 25% Offer ({offerPopupLeadsCount})
            </button>
          </div>
        </div>

        {/* ENQUIRIES TABLE VIEW (Click any row to open full details & reply modal) */}
        <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs">
          <div className="flex items-center justify-between border-b border-stone-100 px-4 py-3 text-xs">
            <span className="font-black text-stone-900">
              All Enquiries ({filteredLeads.length})
            </span>
            <span className="text-[11px] font-medium text-stone-500">
              Click any row to view full details &amp; reply
            </span>
          </div>

          {filteredLeads.length === 0 ? (
            <div className="p-10 text-center text-xs text-stone-500">
              {loading ? 'Loading enquiries...' : 'No enquiries match your current filter.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[740px] border-collapse text-left text-xs">
                <thead>
                  <tr className="bg-stone-950 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                    <th className="px-4 py-3">Date &amp; Time</th>
                    <th className="px-4 py-3">Enquirer (Who)</th>
                    <th className="px-4 py-3">Service &amp; Source</th>
                    <th className="px-4 py-3">Reply Status</th>
                    <th className="px-4 py-3">Stage</th>
                    <th className="px-4 py-3 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {filteredLeads.map((lead) => {
                    const { date, time } = formatDateParts(lead.createdAt);
                    const leadReplies = repliesByLeadId.get(lead.id) || [];
                    const replied = hasReplied(lead);
                    const lastReply = leadReplies[0];

                    return (
                      <tr
                        key={lead.id}
                        onClick={() => {
                          setSelectedLead(lead);
                          setReplyText('');
                          setReplyFeedback('');
                        }}
                        className={`cursor-pointer transition-colors hover:bg-amber-50/60 ${
                          !replied ? 'bg-amber-50/25' : ''
                        }`}
                      >
                        <td className="whitespace-nowrap px-4 py-3.5">
                          <p className="font-mono text-[11px] font-bold text-stone-900">{date}</p>
                          <p className="font-mono text-[10px] text-stone-500">{time}</p>
                        </td>

                        <td className="px-4 py-3.5">
                          <p className="font-bold text-stone-950">{lead.name}</p>
                          <p className="mt-0.5 text-[11px] text-stone-500">
                            {lead.phone || lead.email}
                            {lead.company ? ` • ${lead.company}` : ''}
                          </p>
                        </td>

                        <td className="px-4 py-3.5">
                          <p className="max-w-[200px] truncate font-semibold text-stone-800">
                            {lead.serviceRequired || 'General Enquiry'}
                          </p>
                          <div className="mt-1 flex items-center gap-1.5">
                            {isChatbotLead(lead.source) ? (
                              <span className="inline-flex items-center gap-1 rounded bg-stone-900 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                                <Bot className="h-2.5 w-2.5" /> AI Bot
                              </span>
                            ) : isOfferPopupLead(lead.source) ? (
                              <span className="inline-flex items-center gap-1 rounded bg-orange-100 px-1.5 py-0.5 text-[9px] font-bold text-orange-800">
                                <Gift className="h-2.5 w-2.5" /> 25% Offer
                              </span>
                            ) : (
                              <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[9px] font-semibold text-stone-600">
                                {lead.source || 'Website'}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="whitespace-nowrap px-4 py-3.5">
                          {replied ? (
                            <div>
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-[10px] font-black text-emerald-800">
                                <CheckCircle2 className="h-3 w-3" />
                                Replied{leadReplies.length > 0 ? ` (${leadReplies.length})` : ''}
                              </span>
                              {lastReply && (
                                <p className="mt-0.5 text-[10px] text-stone-500">
                                  via {lastReply.channel.toUpperCase()}
                                </p>
                              )}
                            </div>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-[10px] font-black text-amber-900">
                              <Clock className="h-3 w-3" />
                              Pending Reply
                            </span>
                          )}
                        </td>

                        <td className="whitespace-nowrap px-4 py-3.5">
                          <span
                            className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-bold capitalize ${stageBadgeClass(
                              lead.status
                            )}`}
                          >
                            {lead.status}
                          </span>
                        </td>

                        <td className="whitespace-nowrap px-4 py-3.5 text-right">
                          <span className="inline-flex items-center gap-1 rounded-lg bg-stone-950 px-3 py-1.5 text-[11px] font-bold text-amber-400">
                            <Eye className="h-3.5 w-3.5" /> View
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* FULL ENQUIRY DETAILS & INSTANT REPLY MODAL (Opens when clicking any table row) */}
      {selectedLead && (
        <div
          onClick={() => setSelectedLead(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/70 p-3 backdrop-blur-xs sm:p-5"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-stone-200 bg-white shadow-2xl"
          >
            {/* Modal Top Banner */}
            <div className="flex items-start justify-between gap-3 bg-gradient-to-r from-stone-950 via-stone-900 to-[#075E54] px-5 py-4 text-white">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-white/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                    {selectedLead.id}
                  </span>
                  {hasReplied(selectedLead) ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500 px-2.5 py-0.5 text-[10px] font-black text-stone-950">
                      <CheckCircle2 className="h-3 w-3" /> Replied
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-2.5 py-0.5 text-[10px] font-black text-stone-950">
                      <Clock className="h-3 w-3" /> Pending Reply
                    </span>
                  )}
                </div>
                <h2 className="mt-1.5 truncate text-lg font-black">{selectedLead.name}</h2>
                <p className="flex items-center gap-1.5 text-[11px] text-emerald-100/85">
                  <Calendar className="h-3 w-3" />
                  Received: {formatDateParts(selectedLead.createdAt).date} at{' '}
                  {formatDateParts(selectedLead.createdAt).time}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedLead(null)}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-5 text-xs">
              {/* Contact & Scope Grid */}
              <div className="grid grid-cols-1 gap-2.5 rounded-2xl border border-stone-200 bg-stone-50/70 p-3.5 sm:grid-cols-2">
                <div className="flex items-center gap-2 text-stone-800">
                  <Mail className="h-4 w-4 shrink-0 text-amber-600" />
                  <a href={`mailto:${selectedLead.email}`} className="truncate font-semibold hover:underline">
                    {selectedLead.email || '—'}
                  </a>
                </div>
                <div className="flex items-center gap-2 text-stone-800">
                  <Phone className="h-4 w-4 shrink-0 text-emerald-600" />
                  <a href={`tel:${selectedLead.phone || ''}`} className="truncate font-semibold hover:underline">
                    {selectedLead.phone || 'Not provided'}
                  </a>
                </div>
                <div className="flex items-center gap-2 text-stone-800">
                  <Building className="h-4 w-4 shrink-0 text-stone-500" />
                  <span className="truncate font-semibold">
                    {selectedLead.company || 'Individual / Direct'}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-stone-800">
                  <MessageSquareText className="h-4 w-4 shrink-0 text-violet-600" />
                  <span className="truncate font-semibold">
                    {selectedLead.serviceRequired || 'General Enquiry'}
                    {selectedLead.budgetRange ? ` (${selectedLead.budgetRange})` : ''}
                  </span>
                </div>
              </div>

              {/* Full Enquiry Message */}
              <div className="rounded-2xl border border-stone-200 bg-white p-4">
                <p className="mb-1 text-[10px] font-black uppercase tracking-wider text-stone-500">
                  Full Enquiry Message
                </p>
                <p className="whitespace-pre-wrap text-xs leading-relaxed text-stone-800">
                  {selectedLead.message || 'No additional message text provided.'}
                </p>
              </div>

              {/* Stage Updater */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-stone-200 bg-stone-50/70 px-4 py-3">
                <span className="font-bold text-stone-700">Pipeline Stage:</span>
                <div className="flex flex-wrap gap-1.5">
                  {(['new', 'contacted', 'qualified', 'converted', 'archived'] as Lead['status'][]).map(
                    (st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => handleStatusChange(selectedLead.id, st)}
                        className={`rounded-full px-3 py-1 text-[11px] font-bold capitalize transition cursor-pointer ${
                          selectedLead.status === st
                            ? 'bg-stone-950 text-amber-400 shadow-xs'
                            : 'bg-white text-stone-600 ring-1 ring-stone-200 hover:bg-stone-100'
                        }`}
                      >
                        {st}
                      </button>
                    )
                  )}
                </div>
              </div>

              {/* Instant Reply Composer */}
              <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-black text-emerald-950">Instant Reply</span>
                  <div className="flex flex-wrap gap-1.5">
                    {REPLY_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.label}
                        type="button"
                        onClick={() => applyTemplate(tpl.text)}
                        className="rounded-lg bg-white px-2.5 py-1 text-[10px] font-bold text-emerald-900 ring-1 ring-emerald-200 hover:bg-emerald-100 cursor-pointer"
                      >
                        + {tpl.label}
                      </button>
                    ))}
                  </div>
                </div>

                {replyFeedback && (
                  <div className="rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white">
                    {replyFeedback}
                  </div>
                )}

                <textarea
                  rows={3}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Type your reply to send via WhatsApp, Email, Call, or save as Note..."
                  className="w-full rounded-xl border border-emerald-200 bg-white p-3 text-xs text-stone-900 outline-none focus:border-emerald-600"
                />

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <button
                    type="button"
                    disabled={sendingReply}
                    onClick={() => handleSendReply('whatsapp')}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2 text-[11px] font-bold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" /> WhatsApp
                  </button>
                  <button
                    type="button"
                    disabled={sendingReply}
                    onClick={() => handleSendReply('email')}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-stone-950 py-2 text-[11px] font-bold text-amber-400 shadow-xs hover:bg-stone-800 disabled:opacity-60 cursor-pointer"
                  >
                    <Mail className="h-3.5 w-3.5" /> Email
                  </button>
                  <button
                    type="button"
                    disabled={sendingReply}
                    onClick={() => handleSendReply('call')}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-600 py-2 text-[11px] font-bold text-white shadow-xs hover:bg-sky-700 disabled:opacity-60 cursor-pointer"
                  >
                    <Phone className="h-3.5 w-3.5" /> Call
                  </button>
                  <button
                    type="button"
                    disabled={sendingReply}
                    onClick={() => handleSendReply('note')}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-stone-300 bg-white py-2 text-[11px] font-bold text-stone-800 hover:bg-stone-100 disabled:opacity-60 cursor-pointer"
                  >
                    Save Note
                  </button>
                </div>
              </div>

              {/* Reply History */}
              <div>
                <p className="mb-2 text-[11px] font-black uppercase tracking-wider text-stone-600">
                  Reply History ({selectedReplies.length})
                </p>
                {selectedReplies.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-stone-200 bg-stone-50 p-4 text-center text-[11px] text-stone-500">
                    No replies logged yet for this enquiry.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedReplies.map((r) => (
                      <div
                        key={r.id}
                        className="rounded-xl border border-stone-200 bg-stone-50/80 p-3 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-black uppercase text-emerald-800">
                            {r.channel}
                          </span>
                          <span className="font-mono text-[10px] text-stone-500">
                            {formatDateParts(r.created_at).date} • {formatDateParts(r.created_at).time}
                          </span>
                        </div>
                        <p className="mt-1.5 text-stone-800">{r.message}</p>
                        <p className="mt-1 text-[10px] text-stone-400">By: {r.sent_by}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
