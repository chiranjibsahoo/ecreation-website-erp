'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FolderKanban,
  Globe,
  PauseCircle,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

interface IndexedProject {
  id: string;
  name: string;
  category: string;
  whyBuilt: string;
  usedFor: string;
  liveUrl: string;
  status: 'active' | 'deactive';
  addedAt: string;
}

const STORAGE_KEY = 'ecreation_live_project_index_v2';

const INITIAL_INDEXED_PROJECTS: IndexedProject[] = [
  {
    id: 'idx-ecreation-erp',
    name: 'Ecreation Website & Admin ERP',
    category: 'Company Website & ERP',
    whyBuilt: 'To showcase Ecreation IT Solution services, capture B2B client leads, automate SEO blogs, and centralize internal ERP operations.',
    usedFor: 'Public client enquiries, AI chat support, CRM lead replies, CMS management, and SecureComm administration.',
    liveUrl: 'https://ecreation.vercel.app/',
    status: 'active',
    addedAt: '2026-10-01'
  },
  {
    id: 'idx-securecomm',
    name: 'Ecreation SecureComm Messenger',
    category: 'Private E2EE Messenger',
    whyBuilt: 'To provide a private, zero-trust WhatsApp-style encrypted communication app with hardware device binding and admin control.',
    usedFor: 'Encrypted group/DM messaging, audio/video calling, live GPS safety tracking, and daily mobile screen-time reporting.',
    liveUrl: 'https://ecreation.vercel.app/messenger',
    status: 'active',
    addedAt: '2026-12-05'
  },
  {
    id: 'idx-rwa-finance',
    name: 'RWA Financial Dashboard (Maa Katyayni Apt.)',
    category: 'FinTech & Society ERP',
    whyBuilt: 'To eliminate manual Excel society accounting and give apartment residents 100% transparent monthly financial audit visibility.',
    usedFor: 'Tracking monthly maintenance collections, operational expenses, surplus/deficit charts, and flat-wise dues.',
    liveUrl: 'https://rwa-financial-dashboard.vercel.app/',
    status: 'active',
    addedAt: '2026-12-07'
  },
  {
    id: 'idx-study-lockon',
    name: 'Study Tracker Lockon',
    category: 'EdTech & Focus Analytics',
    whyBuilt: 'To help competitive exam students stay distraction-free, build consistent daily study streaks, and measure syllabus mastery.',
    usedFor: 'Pomodoro lock-in focus sessions, subject-wise progress tracking, streak analytics, and student leaderboards.',
    liveUrl: 'https://study-tracker-lockon.vercel.app/',
    status: 'active',
    addedAt: '2026-10-10'
  },
  {
    id: 'idx-nsfs-erp',
    name: 'NSFS Multi-Campus Education ERP',
    category: 'Enterprise Education ERP',
    whyBuilt: 'To unify 6 decentralized school campuses onto one cloud platform for fee reconciliation, attendance, and CBSE compliance.',
    usedFor: 'Student directory, UPI fee collection & digital receipts, biometric attendance sync, report cards, and faculty payroll.',
    liveUrl: 'https://portal.nsfserp.org',
    status: 'active',
    addedAt: '2026-09-18'
  },
  {
    id: 'idx-duragrit-qr',
    name: 'Duragrit Vitrified — Retail & QR Admin ERP',
    category: 'Industrial ERP & Logistics',
    whyBuilt: 'To track serialized vitrified tile box QR scans, prevent duplicate fraud claims, and automate instant UPI cashback payouts for contractors.',
    usedFor: 'QR batch allocation, scan velocity analytics, contractor cashback disbursements, fraud safeguard, and regional dealership reporting.',
    liveUrl: 'https://duragrit-virtrified-admin.vercel.app/',
    status: 'active',
    addedAt: '2026-08-25'
  },
  {
    id: 'idx-insurance-tracker',
    name: 'Insurance Tracker & Claims Portal',
    category: 'InsurTech & Claims Automation',
    whyBuilt: 'To cut manual 7-day insurance claim approvals down to ~2.4 hours using OCR bill parsing and fraud scoring.',
    usedFor: 'Cashless hospital pre-authorization, OCR medical bill extraction, policy renewals, and surveyor GPS photo verification.',
    liveUrl: 'https://portal.insurancetracker.io',
    status: 'active',
    addedAt: '2026-07-14'
  },
  {
    id: 'idx-pulseplay',
    name: 'PulsePlay Short-Video Creator Platform',
    category: 'Mobile & Video Streaming',
    whyBuilt: 'To deliver low-latency short-form video streaming and creator monetization even on low-bandwidth tier-2/3 networks.',
    usedFor: 'Infinite short-video feeds, WebRTC live streaming with creator tipping, audience analytics, and automated payouts.',
    liveUrl: 'https://pulseplay.tv',
    status: 'active',
    addedAt: '2026-06-20'
  },
  {
    id: 'idx-gamezone',
    name: 'GameZone 50+ Multi-Genre Games Suite',
    category: 'Gaming & Interactive Web',
    whyBuilt: 'To offer an instant-play cross-platform catalog of 50+ lightweight HTML5/WebGL arcade and puzzle games.',
    usedFor: 'Casual gaming entertainment, live score leaderboards, daily challenges, and ad/reward engagement.',
    liveUrl: 'https://ecreation.vercel.app/projects/game-tracker-suite',
    status: 'active',
    addedAt: '2026-05-12'
  }
];

export default function AdminProjectIndexPage() {
  const [projects, setProjects] = useState<IndexedProject[]>(INITIAL_INDEXED_PROJECTS);
  const [hydrated, setHydrated] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'deactive'>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Modal Form State
  const [formName, setFormName] = useState('');
  const [formCategory, setFormCategory] = useState('');
  const [formWhyBuilt, setFormWhyBuilt] = useState('');
  const [formUsedFor, setFormUsedFor] = useState('');
  const [formLiveUrl, setFormLiveUrl] = useState('');
  const [formStatus, setFormStatus] = useState<'active' | 'deactive'>('active');

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as IndexedProject[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setProjects(parsed);
        }
      }
    } catch {
      // keep defaults
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
    } catch {
      // ignore
    }
  }, [projects, hydrated]);

  // KPI Metrics
  const kpis = useMemo(() => {
    const total = projects.length;
    const active = projects.filter((p) => p.status === 'active').length;
    const deactive = total - active;
    const categories = new Set(projects.map((p) => p.category.trim()).filter(Boolean)).size;
    return { total, active, deactive, categories };
  }, [projects]);

  // Filtered Projects
  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return projects.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.whyBuilt.toLowerCase().includes(q) ||
        p.usedFor.toLowerCase().includes(q) ||
        p.liveUrl.toLowerCase().includes(q)
      );
    });
  }, [projects, searchQuery, statusFilter]);

  const openAddModal = () => {
    setEditingId(null);
    setFormName('');
    setFormCategory('Web Application');
    setFormWhyBuilt('');
    setFormUsedFor('');
    setFormLiveUrl('https://');
    setFormStatus('active');
    setModalOpen(true);
  };

  const openEditModal = (item: IndexedProject) => {
    setEditingId(item.id);
    setFormName(item.name);
    setFormCategory(item.category);
    setFormWhyBuilt(item.whyBuilt);
    setFormUsedFor(item.usedFor);
    setFormLiveUrl(item.liveUrl);
    setFormStatus(item.status);
    setModalOpen(true);
  };

  const handleSaveProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim() || !formLiveUrl.trim()) return;

    const normalizedUrl = /^https?:\/\//i.test(formLiveUrl.trim())
      ? formLiveUrl.trim()
      : `https://${formLiveUrl.trim()}`;

    if (editingId) {
      setProjects((prev) =>
        prev.map((p) =>
          p.id === editingId
            ? {
                ...p,
                name: formName.trim(),
                category: formCategory.trim() || 'Web App',
                whyBuilt: formWhyBuilt.trim(),
                usedFor: formUsedFor.trim(),
                liveUrl: normalizedUrl,
                status: formStatus
              }
            : p
        )
      );
    } else {
      const next: IndexedProject = {
        id: `idx-${Date.now()}`,
        name: formName.trim(),
        category: formCategory.trim() || 'Web App',
        whyBuilt: formWhyBuilt.trim() || 'Built to solve business & operational workflow needs.',
        usedFor: formUsedFor.trim() || 'Daily team & customer production usage.',
        liveUrl: normalizedUrl,
        status: formStatus,
        addedAt: new Date().toISOString().slice(0, 10)
      };
      setProjects((prev) => [next, ...prev]);
    }
    setModalOpen(false);
  };

  const handleToggleStatus = (id: string) => {
    setProjects((prev) =>
      prev.map((p) =>
        p.id === id ? { ...p, status: p.status === 'active' ? 'deactive' : 'active' } : p
      )
    );
  };

  const handleDelete = (id: string, name: string) => {
    if (!confirm(`Remove "${name}" from your Live Projects Index?`)) return;
    setProjects((prev) => prev.filter((p) => p.id !== id));
  };

  const handleCopyUrl = async (id: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      // ignore
    }
  };

  const handleResetDefaults = () => {
    if (!confirm('Reset Live Projects Index back to default live project list?')) return;
    setProjects(INITIAL_INDEXED_PROJECTS);
  };

  const handleExportCsv = () => {
    const rows: string[][] = [
      ['Index', 'Project Name', 'Category', 'Why Built (Purpose)', 'Used For (Use Case)', 'Live URL', 'Status', 'Added Date']
    ];
    filteredProjects.forEach((p, idx) => {
      rows.push([
        String(idx + 1).padStart(2, '0'),
        p.name,
        p.category,
        p.whyBuilt,
        p.usedFor,
        p.liveUrl,
        p.status.toUpperCase(),
        p.addedAt
      ]);
    });
    const csv = rows
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ecreation-live-projects-index.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto w-full max-w-7xl overflow-x-hidden px-3 py-5 sm:px-6 sm:py-8">
      {/* Breadcrumb */}
      <div className="mb-3 flex items-center gap-2 text-xs text-stone-500">
        <Link href="/admin" className="inline-flex items-center gap-1 font-semibold hover:text-stone-900">
          <ArrowLeft className="h-3.5 w-3.5" />
          Admin ERP
        </Link>
        <span>/</span>
        <span className="font-bold text-stone-900">Live Projects Index</span>
      </div>

      {/* Header + Search + Actions */}
      <div className="mb-5 space-y-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:mb-6 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="flex items-center gap-2 text-lg font-black text-stone-950 sm:text-2xl">
              <FolderKanban className="h-6 w-6 text-amber-600" />
              Live Projects Directory &amp; Index
            </h1>
            <p className="mt-0.5 text-xs text-stone-500">
              Central master index of all live projects — why each project was built, what it is used for, live clickable links &amp; active/deactive status.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              className="rounded-xl text-xs font-bold cursor-pointer"
            >
              <Download className="mr-1.5 h-3.5 w-3.5 text-emerald-700" />
              Export CSV
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleResetDefaults}
              className="rounded-xl text-xs font-bold cursor-pointer"
              title="Reset to default projects list"
            >
              <RotateCcw className="mr-1.5 h-3.5 w-3.5 text-stone-600" />
              Reset
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={openAddModal}
              className="rounded-xl bg-stone-950 text-xs font-black text-amber-400 hover:bg-stone-800 cursor-pointer"
            >
              <Plus className="mr-1.5 h-4 w-4" />
              Add Live Project
            </Button>
          </div>
        </div>

        {/* Search & Status Filter Strip in Header */}
        <div className="flex flex-col gap-3 border-t border-stone-100 pt-3.5 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1 md:max-w-lg">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-amber-600" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by project name, purpose, use case, category or URL..."
              className="h-10 rounded-xl border-stone-200 bg-stone-50 pl-10 text-xs focus:bg-white"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `All (${kpis.total})` },
                { id: 'active', label: `Active (${kpis.active})` },
                { id: 'deactive', label: `Deactive (${kpis.deactive})` }
              ] as { id: 'all' | 'active' | 'deactive'; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-stone-950 text-amber-400 shadow-xs'
                    : 'bg-stone-100 text-stone-700 hover:bg-amber-50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="mb-5 grid grid-cols-2 gap-3 sm:mb-6 lg:grid-cols-4">
        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-stone-500">
            <span>Total Projects</span>
            <FolderKanban className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-2 text-3xl font-black text-stone-950">{kpis.total}</p>
          <p className="mt-0.5 text-[11px] text-stone-500">Indexed in master registry</p>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-emerald-800">
            <span>Active Projects</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-3xl font-black text-emerald-950">{kpis.active}</p>
          <p className="mt-0.5 text-[11px] font-semibold text-emerald-700">
            {kpis.total > 0 ? Math.round((kpis.active / kpis.total) * 100) : 0}% currently live
          </p>
        </div>

        <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-rose-800">
            <span>Deactive Projects</span>
            <PauseCircle className="h-4 w-4 text-rose-600" />
          </div>
          <p className="mt-2 text-3xl font-black text-rose-950">{kpis.deactive}</p>
          <p className="mt-0.5 text-[11px] font-semibold text-rose-700">Paused / Archived</p>
        </div>

        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-indigo-800">
            <span>Domains / Verticals</span>
            <Globe className="h-4 w-4 text-indigo-600" />
          </div>
          <p className="mt-2 text-3xl font-black text-indigo-950">{kpis.categories}</p>
          <p className="mt-0.5 text-[11px] font-semibold text-indigo-700">Active industries covered</p>
        </div>
      </div>

      {/* Indexed Projects Table */}
      <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 px-4 py-3.5 sm:px-5">
          <h2 className="text-sm font-black text-stone-950">
            Indexed Projects Table ({filteredProjects.length} shown)
          </h2>
          <span className="text-[11px] font-semibold text-stone-500">
            Click any Live URL to open project • Click status pill to toggle Active / Deactive
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-stone-200 bg-stone-50 text-[10px] font-black uppercase tracking-wider text-stone-500">
                <th className="w-14 px-4 py-3 text-center">#</th>
                <th className="w-56 px-3 py-3">Project Name &amp; Category</th>
                <th className="px-3 py-3">Why Built (Purpose)</th>
                <th className="px-3 py-3">Used For (Key Use Case)</th>
                <th className="w-56 px-3 py-3">Live Clickable Link</th>
                <th className="w-28 px-3 py-3 text-center">Status</th>
                <th className="w-24 px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {filteredProjects.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-stone-500">
                    No projects match &ldquo;{searchQuery}&rdquo;. Try clearing your search or filter.
                  </td>
                </tr>
              ) : (
                filteredProjects.map((project, idx) => (
                  <tr
                    key={project.id}
                    className={`transition hover:bg-amber-50/40 ${
                      project.status === 'deactive' ? 'bg-stone-50/60 opacity-80' : ''
                    }`}
                  >
                    <td className="px-4 py-3.5 text-center align-top">
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-stone-950 font-mono text-[11px] font-black text-amber-400">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                    </td>

                    <td className="px-3 py-3.5 align-top">
                      <p className="font-black text-stone-950 leading-snug">{project.name}</p>
                      <span className="mt-1 inline-block rounded-md border border-amber-300/70 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                        {project.category}
                      </span>
                    </td>

                    <td className="max-w-[260px] px-3 py-3.5 align-top leading-relaxed text-stone-700">
                      {project.whyBuilt}
                    </td>

                    <td className="max-w-[260px] px-3 py-3.5 align-top leading-relaxed text-stone-700">
                      {project.usedFor}
                    </td>

                    <td className="px-3 py-3.5 align-top">
                      <div className="flex flex-col gap-1.5">
                        <a
                          href={project.liveUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 font-bold text-indigo-700 hover:text-indigo-900 hover:underline break-all"
                        >
                          <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                          <span>{project.liveUrl.replace(/^https?:\/\//i, '').replace(/\/$/, '')}</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => handleCopyUrl(project.id, project.liveUrl)}
                          className="inline-flex w-fit items-center gap-1 rounded-md bg-stone-100 px-2 py-0.5 text-[10px] font-bold text-stone-600 hover:bg-stone-200 cursor-pointer"
                        >
                          {copiedId === project.id ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-600" /> Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" /> Copy Link
                            </>
                          )}
                        </button>
                      </div>
                    </td>

                    <td className="px-3 py-3.5 text-center align-top">
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(project.id)}
                        title="Click to switch Active / Deactive"
                        className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-black transition cursor-pointer ${
                          project.status === 'active'
                            ? 'bg-emerald-100 text-emerald-900 ring-1 ring-emerald-300 hover:bg-emerald-200'
                            : 'bg-rose-100 text-rose-900 ring-1 ring-rose-300 hover:bg-rose-200'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            project.status === 'active' ? 'bg-emerald-600' : 'bg-rose-600'
                          }`}
                        />
                        {project.status === 'active' ? 'Active' : 'Deactive'}
                      </button>
                    </td>

                    <td className="px-4 py-3.5 text-right align-top">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(project)}
                          title="Edit Project"
                          className="rounded-lg border border-stone-200 bg-white p-1.5 text-stone-700 hover:bg-amber-50 hover:text-amber-900 cursor-pointer"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(project.id, project.name)}
                          title="Remove Project"
                          className="rounded-lg border border-stone-200 bg-white p-1.5 text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Project Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/65 p-4 backdrop-blur-xs"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-lg overflow-hidden rounded-3xl border border-amber-500/30 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between bg-stone-950 px-5 py-4 text-white">
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-amber-400">
                  Live Projects Index
                </p>
                <h3 className="text-base font-black">
                  {editingId ? 'Edit Indexed Project' : 'Add New Live Project'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-xl bg-white/10 p-1.5 text-white hover:bg-white/20 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProject} className="space-y-3.5 p-5 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-bold text-stone-700">Project Name *</label>
                  <Input
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="e.g. RWA Financial Dashboard"
                    className="h-9 rounded-xl text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-stone-700">Category</label>
                  <Input
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    placeholder="e.g. FinTech & ERP"
                    className="h-9 rounded-xl text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-bold text-stone-700">Live Clickable URL *</label>
                <Input
                  required
                  value={formLiveUrl}
                  onChange={(e) => setFormLiveUrl(e.target.value)}
                  placeholder="https://your-project.vercel.app/"
                  className="h-9 rounded-xl text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block font-bold text-stone-700">
                  Why Built (Purpose) *
                </label>
                <Textarea
                  required
                  rows={2}
                  value={formWhyBuilt}
                  onChange={(e) => setFormWhyBuilt(e.target.value)}
                  placeholder="Why was this project built? What problem does it solve?"
                  className="rounded-xl text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block font-bold text-stone-700">
                  Used For (Key Use Case) *
                </label>
                <Textarea
                  required
                  rows={2}
                  value={formUsedFor}
                  onChange={(e) => setFormUsedFor(e.target.value)}
                  placeholder="Who uses it and for what daily operations?"
                  className="rounded-xl text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block font-bold text-stone-700">Status</label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setFormStatus('active')}
                    className={`flex-1 rounded-xl border py-2 font-bold cursor-pointer ${
                      formStatus === 'active'
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
                        : 'border-stone-200 bg-stone-50 text-stone-600'
                    }`}
                  >
                    Active (Live)
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormStatus('deactive')}
                    className={`flex-1 rounded-xl border py-2 font-bold cursor-pointer ${
                      formStatus === 'deactive'
                        ? 'border-rose-500 bg-rose-50 text-rose-900'
                        : 'border-stone-200 bg-stone-50 text-stone-600'
                    }`}
                  >
                    Deactive (Paused)
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl text-xs cursor-pointer"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  className="rounded-xl bg-stone-950 text-xs font-black text-amber-400 hover:bg-stone-800 cursor-pointer"
                >
                  {editingId ? 'Save Changes' : 'Add to Index'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
