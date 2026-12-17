'use client'

import { useEffect, useState, useCallback } from 'react'
import { useSearchParams } from 'next/navigation'
import { segmentPreset } from '@/lib/segmentPresets'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Underline from '@tiptap/extension-underline'
import Link from '@tiptap/extension-link'
import TextAlign from '@tiptap/extension-text-align'
import Placeholder from '@tiptap/extension-placeholder'
import {
  Bold, Italic, UnderlineIcon, Link2, AlignLeft, AlignCenter,
  List, ListOrdered, Send, History, Users, UserX, ChevronRight, Loader2,
  CheckCircle2, AlertCircle, SlidersHorizontal, Tag, Clock,
} from 'lucide-react'
import SegmentBuilder from '@/components/admin/SegmentBuilder'
import type { SegmentCondition } from '@/lib/segmentTypes'
import { FIELD_LABELS, BILLING_STATUS_LABELS, type BillingStatus } from '@/lib/segmentTypes'
import { ACQUISITION_SOURCE_LABELS } from '@/lib/acquisitionSources'

interface ChangelogEntry {
  date: string
  items: string[]
}

interface BlastDelivery {
  delivered: number
  failed: number
  bounced: number
  pending: number
  queued: number
}

interface Blast {
  id: string
  subject: string
  sentByEmail: string
  recipientCount: number
  sentAt: string
  delivery: BlastDelivery
  audience: string
  segmentConditions: string | null
}

const AUDIENCE_LABELS: Record<string, string> = {
  all:              'All subscribers',
  organization:     'Org users',
  inactive:         'Inactive (30+ days)',
  needs_billing:    'Needs billing',
  custom:           'Custom segment',
  resend_audience:  'Resend Audience',
}

function conditionLabel(c: SegmentCondition): string {
  switch (c.field) {
    case 'billing_status':          return `Billing: ${BILLING_STATUS_LABELS[c.value as BillingStatus]}`
    case 'has_stories':             return c.value ? 'Has stories' : 'No stories'
    case 'has_public_stories':      return c.value ? 'Has public story' : 'No public stories'
    case 'story_count_min':         return `Stories ≥ ${c.value}`
    case 'has_linear_stories':      return c.value ? 'Has linear story' : 'No linear stories'
    case 'has_abandoned_story_days':return `Story idle ${c.value}+ days`
    case 'has_unfinished_story_days': return `Unfinished story idle ${c.value}+ days`
    case 'account_status':          return `Account: ${c.value}`
    case 'joined_last_days':        return `Joined < ${c.value}d ago`
    case 'joined_more_than_days':   return `Joined > ${c.value}d ago`
    case 'trial_ends_within_days':  return `Trial ends < ${c.value}d`
    case 'inactive_days':           return `Inactive ${c.value}+ days`
    case 'acquisition_source':      return `Via: ${ACQUISITION_SOURCE_LABELS[c.value as string] ?? c.value}`
    default:                        return FIELD_LABELS[(c as SegmentCondition).field] ?? ''
  }
}

function ToolbarButton({
  onClick,
  active,
  title,
  children,
}: {
  onClick: () => void
  active?: boolean
  title: string
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`p-1.5 rounded transition-colors ${
        active
          ? 'bg-slate-900 text-white'
          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
      }`}
    >
      {children}
    </button>
  )
}

export default function MessagesPage() {
  // Opened from an Insights action card: start with that card's audience as a custom segment
  const preset = segmentPreset(useSearchParams().get('segment'))
  const [presetNotice, setPresetNotice] = useState(preset?.label ?? null)
  const [subject, setSubject] = useState('')
  const [blasts, setBlasts] = useState<Blast[]>([])
  const [loadingBlasts, setLoadingBlasts] = useState(true)
  const [stats, setStats] = useState<{ subscribed: number; unsubscribed: number; org: number; inactive: number; needsBilling: number; sentToday: number; dailyLimit: number } | null>(null)
  const [resumingBlast, setResumingBlast] = useState<string | null>(null)
  const [changelog, setChangelog] = useState<ChangelogEntry[]>([])
  const [audience, setAudience] = useState<'all' | 'organization' | 'inactive' | 'needs_billing' | 'custom' | 'resend_audience'>(preset ? 'custom' : 'all')
  const [segmentConditions, setSegmentConditions] = useState<SegmentCondition[]>(preset ? [...preset.conditions] : [])
  const [segmentCount, setSegmentCount] = useState<number | null>(null)
  const [resendAudiences, setResendAudiences] = useState<{ id: string; name: string }[]>([])
  const [resendAudienceId, setResendAudienceId] = useState<string>('')
  const [resendAudienceCount, setResendAudienceCount] = useState<number | null>(null)
  const [loadingResendCount, setLoadingResendCount] = useState(false)
  const [sending, setSending] = useState(false)
  const [sendResult, setSendResult] = useState<{ type: 'success' | 'error'; msg: string } | null>(null)
  const [resendingBlast, setResendingBlast] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<'compose' | 'history'>('compose')
  const [changelogOpen, setChangelogOpen] = useState(true)
  const [isLocalhost, setIsLocalhost] = useState(false)

  useEffect(() => {
    setIsLocalhost(
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1'
    )
  }, [])

  const editor = useEditor({
    extensions: [
      StarterKit,
      Underline,
      Link.configure({ openOnClick: false }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Placeholder.configure({ placeholder: 'Write your update email here…' }),
    ],
    editorProps: {
      attributes: {
        class: 'min-h-[220px] px-4 py-3 focus:outline-none text-sm text-slate-800 leading-relaxed',
      },
    },
  })

  const loadMessages = useCallback(() =>
    fetch('/api/admin/messages')
      .then(r => r.json())
      .then(data => { setBlasts(data.blasts ?? []); setStats(data.stats ?? null); setLoadingBlasts(false) })
  , [])

  useEffect(() => {
    loadMessages()
    fetch('/api/admin/changelog')
      .then(r => r.json())
      .then(data => { if (Array.isArray(data)) setChangelog(data) })
    fetch('/api/admin/resend-audiences')
      .then(r => r.json())
      .then(data => { if (Array.isArray(data)) setResendAudiences(data) })
  }, [loadMessages])

  const handleResendAudienceChange = useCallback((id: string) => {
    setResendAudienceId(id)
    setResendAudienceCount(null)
    if (!id) return
    setLoadingResendCount(true)
    fetch(`/api/admin/resend-audiences?audienceId=${id}`)
      .then(r => r.json())
      .then(data => { if (typeof data.count === 'number') setResendAudienceCount(data.count) })
      .finally(() => setLoadingResendCount(false))
  }, [])

  const insertChangelog = useCallback((text: string) => {
    if (!editor) return
    editor.chain().focus().insertContent(`<p>${text}</p>`).run()
  }, [editor])

  const handleSend = useCallback(async () => {
    const bodyHtml = editor?.getHTML() ?? ''
    if (!subject.trim() || !bodyHtml || bodyHtml === '<p></p>') {
      setSendResult({ type: 'error', msg: 'Subject and message body are required.' })
      return
    }
    if (audience === 'resend_audience' && !resendAudienceId) {
      setSendResult({ type: 'error', msg: 'Please select a Resend audience.' })
      return
    }
    if (audience === 'custom' && segmentConditions.length === 0) {
      setSendResult({ type: 'error', msg: 'Add at least one condition to the custom segment.' })
      return
    }
    setSending(true)
    setSendResult(null)
    try {
      const res = await fetch('/api/admin/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject,
          bodyHtml,
          audience,
          ...(audience === 'custom' ? { conditions: segmentConditions } : {}),
          ...(audience === 'resend_audience' ? {
            resendAudienceId,
            resendAudienceName: resendAudiences.find(a => a.id === resendAudienceId)?.name,
          } : {}),
        }),
      })
      if (!res.ok) {
        const data = await res.json()
        setSendResult({ type: 'error', msg: data.error ?? 'Send failed.' })
        return
      }
      const { recipientCount, total, queued } = await res.json()
      const queuedNote = queued > 0 ? ` ${queued.toLocaleString()} queued — will auto-send after midnight.` : ''
      setSendResult({ type: 'success', msg: `Sent to ${recipientCount} of ${total} users.${queuedNote}` })
      setSubject('')
      editor?.commands.clearContent()
      await loadMessages()
      setActiveTab('history')
    } finally {
      setSending(false)
    }
  }, [editor, subject, audience, segmentConditions, resendAudienceId, resendAudiences, loadMessages])

  const handleResume = useCallback(async (blastId: string) => {
    setResumingBlast(blastId)
    try {
      const res = await fetch(`/api/admin/messages/${blastId}/resume`, { method: 'POST' })
      const data = await res.json()
      if (!res.ok) {
        alert(data.error ?? 'Resume failed')
        return
      }
      await loadMessages()
    } finally {
      setResumingBlast(null)
    }
  }, [loadMessages])

  const handleResendFailed = useCallback(async (blastId: string) => {
    setResendingBlast(blastId)
    try {
      const res = await fetch(`/api/admin/messages/${blastId}/resend`, { method: 'POST' })
      const data = await res.json()
      if (!res.ok) {
        alert(data.error ?? 'Resend failed')
        return
      }
      await loadMessages()
    } finally {
      setResendingBlast(null)
    }
  }, [loadMessages])

  return (
    <div className="p-4 md:p-8">

      {isLocalhost && (
        <div className="mb-6 flex items-start gap-4 rounded-2xl border-2 border-red-300 bg-red-50 px-6 py-5">
          <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-red-100 shrink-0 mt-0.5">
            <AlertCircle size={22} className="text-red-600" />
          </div>
          <div>
            <p className="font-bold text-red-800 text-base">Do not send email blasts from localhost</p>
            <p className="text-red-700 text-sm mt-1 leading-relaxed">
              You are running on localhost. Sending a blast here will deliver real emails to real users right now. Use the production admin panel to send blasts.
            </p>
          </div>
        </div>
      )}

      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Email Blast</h1>
        <div className="flex items-center gap-4 mt-1.5 flex-wrap">
          <p className="text-slate-500 text-sm">Send product updates to all subscribed users</p>
          {stats !== null && (
            <>
              <div className="w-px h-3.5 bg-slate-200 shrink-0" />
              <span className="flex items-center gap-1.5 text-sm text-slate-500">
                <Users size={13} className="text-green-600" />
                <span className="font-semibold text-green-600">{stats.subscribed.toLocaleString()}</span> subscribed
              </span>
              <span className="flex items-center gap-1.5 text-sm text-slate-500">
                <UserX size={13} className="text-slate-400" />
                <span className="font-semibold text-slate-500">{stats.unsubscribed.toLocaleString()}</span> unsubscribed
              </span>
            </>
          )}
        </div>
      </div>

      {/* Send quota + queue status cards */}
      {stats !== null && (() => {
        const totalQueued = blasts.reduce((sum, b) => sum + (b.delivery?.queued ?? 0), 0)
        const hasLimit = stats.dailyLimit > 0
        const remaining = hasLimit ? Math.max(0, stats.dailyLimit - stats.sentToday) : null
        const pct = hasLimit ? Math.min(100, Math.round((stats.sentToday / stats.dailyLimit) * 100)) : 0
        const atLimit = hasLimit && remaining === 0
        const isWarning = hasLimit && pct > 80 && !atLimit
        return (
          <div className="mb-6 grid grid-cols-1 sm:grid-cols-3 gap-3">

            {/* Queued */}
            <div className={`rounded-xl border px-5 py-4 flex items-center gap-4 ${
              totalQueued > 0 ? 'bg-blue-50 border-blue-200' : 'bg-slate-50 border-slate-200'
            }`}>
              <div className={`flex items-center justify-center w-10 h-10 rounded-xl shrink-0 ${
                totalQueued > 0 ? 'bg-blue-100' : 'bg-slate-100'
              }`}>
                <Clock size={18} className={totalQueued > 0 ? 'text-blue-600' : 'text-slate-400'} />
              </div>
              <div>
                <p className={`text-2xl font-bold tabular-nums ${totalQueued > 0 ? 'text-blue-700' : 'text-slate-400'}`}>
                  {totalQueued.toLocaleString()}
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {totalQueued > 0 ? 'queued · sends after midnight' : 'none queued'}
                </p>
              </div>
            </div>

            {/* Sent today */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl px-5 py-4 flex items-center gap-4">
              <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-slate-100 shrink-0">
                <Send size={18} className="text-slate-500" />
              </div>
              <div>
                <p className="text-2xl font-bold text-slate-700 tabular-nums">{stats.sentToday.toLocaleString()}</p>
                <p className="text-xs text-slate-500 mt-0.5">sent today</p>
              </div>
            </div>

            {/* Remaining / quota */}
            <div className={`rounded-xl border px-5 py-4 ${
              atLimit ? 'bg-red-50 border-red-200' : isWarning ? 'bg-amber-50 border-amber-200' : 'bg-green-50 border-green-200'
            }`}>
              {hasLimit ? (
                <div className="flex items-center gap-4">
                  <div className={`flex items-center justify-center w-10 h-10 rounded-xl shrink-0 ${
                    atLimit ? 'bg-red-100' : isWarning ? 'bg-amber-100' : 'bg-green-100'
                  }`}>
                    <SlidersHorizontal size={18} className={atLimit ? 'text-red-600' : isWarning ? 'text-amber-600' : 'text-green-600'} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className={`text-2xl font-bold tabular-nums ${atLimit ? 'text-red-700' : isWarning ? 'text-amber-700' : 'text-green-700'}`}>
                      {remaining!.toLocaleString()}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {atLimit ? 'limit reached · resets midnight' : `of ${stats.dailyLimit.toLocaleString()} remaining today`}
                    </p>
                    <div className="mt-2 h-1.5 w-full rounded-full bg-white/60 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${atLimit ? 'bg-red-500' : isWarning ? 'bg-amber-500' : 'bg-green-500'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-4">
                  <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-green-100 shrink-0">
                    <CheckCircle2 size={18} className="text-green-600" />
                  </div>
                  <div>
                    <p className="text-2xl font-bold text-green-700">Unlimited</p>
                    <p className="text-xs text-slate-500 mt-0.5">no daily send limit</p>
                  </div>
                </div>
              )}
            </div>

          </div>
        )
      })()}

      <div className="flex flex-col xl:flex-row gap-6">

        {/* Changelog sidebar */}
        <div className="xl:w-72 shrink-0">
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <button
              onClick={() => setChangelogOpen(v => !v)}
              className="w-full flex items-center justify-between px-4 py-3 border-b border-slate-200 hover:bg-slate-50 transition-colors"
            >
              <span className="text-sm font-semibold text-slate-700">Feature Changelog</span>
              <ChevronRight size={14} className={`text-slate-400 transition-transform ${changelogOpen ? 'rotate-90' : ''}`} />
            </button>
            {changelogOpen && (
              <div className="divide-y divide-slate-100 max-h-[520px] overflow-y-auto">
                {changelog.map(entry => {
                  const label = new Date(entry.date + 'T00:00:00').toLocaleDateString('en-US', {
                    month: 'short', day: 'numeric', year: 'numeric',
                  })
                  return (
                    <div key={entry.date} className="px-4 py-3">
                      <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2">{label}</p>
                      <ul className="space-y-2">
                        {entry.items.map((item, i) => (
                          <li key={i} className="text-xs text-slate-600 leading-relaxed">
                            <button
                              type="button"
                              onClick={() => insertChangelog(item)}
                              className="text-left hover:text-violet-700 transition-colors"
                              title="Click to insert into editor"
                            >
                              {item}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
          <p className="text-xs text-slate-400 mt-2 px-1">Click any changelog item to insert it into the editor.</p>
        </div>

        {/* Main compose area */}
        <div className="flex-1 min-w-0">

          {/* Tabs */}
          <div className="flex gap-1 mb-4 bg-slate-100 p-1 rounded-xl w-fit">
            {(['compose', 'history'] as const).map(tab => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-sm font-medium transition-colors capitalize ${
                  activeTab === tab ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                {tab === 'compose' ? <Send size={13} /> : <History size={13} />}
                {tab === 'compose' ? 'Compose' : 'Sent History'}
              </button>
            ))}
          </div>

          {activeTab === 'compose' && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">

              {/* Subject */}
              <div className="px-4 py-3 border-b border-slate-200">
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Subject</label>
                <input
                  type="text"
                  value={subject}
                  onChange={e => setSubject(e.target.value)}
                  placeholder="What's new in StoryQuestor…"
                  className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-slate-400"
                />
              </div>

              {/* Audience */}
              <div className="px-4 py-3 border-b border-slate-200">
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Audience</p>
                {presetNotice && audience === 'custom' && (
                  <div className="mb-2.5 flex items-start gap-2 rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-xs text-violet-900">
                    <SlidersHorizontal size={13} className="mt-px shrink-0 text-violet-500" />
                    <p className="flex-1">
                      Set up from Insights: <span className="font-semibold">{presetNotice}</span>. The custom segment below matches that card; change it if you need to.
                    </p>
                    <button type="button" onClick={() => setPresetNotice(null)} className="text-violet-500 hover:text-violet-800" aria-label="Dismiss">✕</button>
                  </div>
                )}
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="grid grid-cols-2 gap-2 w-full">
                  {([
                    { value: 'all',           label: 'All subscribers',     count: stats?.subscribed,   desc: 'Every user who has not unsubscribed' },
                    { value: 'organization',  label: 'Organization users',  count: stats?.org,          desc: 'Subscribed users on the org tier' },
                    { value: 'inactive',      label: 'Inactive (30+ days)', count: stats?.inactive,     desc: 'No story activity in 30 days' },
                    { value: 'needs_billing', label: 'Needs billing',       count: stats?.needsBilling, desc: 'No active subscription' },
                  ] as const).map(opt => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setAudience(opt.value)}
                      className={`text-left px-3 py-2.5 rounded-lg border transition-colors ${
                        audience === opt.value
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold">{opt.label}</span>
                        {opt.count !== undefined && (
                          <span className={`text-xs font-bold tabular-nums ${audience === opt.value ? 'text-slate-300' : 'text-slate-400'}`}>
                            {opt.count.toLocaleString()}
                          </span>
                        )}
                      </div>
                      <p className={`text-xs mt-0.5 ${audience === opt.value ? 'text-slate-400' : 'text-slate-400'}`}>{opt.desc}</p>
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setAudience('custom')}
                    className={`text-left px-3 py-2.5 rounded-lg border transition-colors ${
                      audience === 'custom'
                        ? 'border-violet-600 bg-violet-600 text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-semibold">
                        <SlidersHorizontal size={12} /> Custom segment
                      </span>
                      {audience === 'custom' && segmentCount !== null && (
                        <span className="text-xs font-bold tabular-nums text-violet-200">
                          {segmentCount.toLocaleString()}
                        </span>
                      )}
                    </div>
                    <p className={`text-xs mt-0.5 ${audience === 'custom' ? 'text-violet-300' : 'text-slate-400'}`}>
                      Build a custom filter with multiple conditions
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAudience('resend_audience')}
                    className={`text-left px-3 py-2.5 rounded-lg border transition-colors ${
                      audience === 'resend_audience'
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-semibold">
                        <Tag size={12} /> Resend Audience
                      </span>
                      {audience === 'resend_audience' && (
                        <span className="text-xs font-bold tabular-nums text-blue-200">
                          {loadingResendCount ? '…' : resendAudienceCount !== null ? resendAudienceCount.toLocaleString() : ''}
                        </span>
                      )}
                    </div>
                    <p className={`text-xs mt-0.5 ${audience === 'resend_audience' ? 'text-blue-200' : 'text-slate-400'}`}>
                      Send to a Resend audience contact list
                    </p>
                  </button>
                  </div>
                </div>
              </div>

              {/* Resend audience picker */}
              {audience === 'resend_audience' && (
                <div className="px-4 py-3 border-b border-slate-200">
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">
                    Select Audience
                  </label>
                  {resendAudiences.length === 0 ? (
                    <p className="text-sm text-slate-400">No Resend audiences found. Check your API key or add audiences in Resend.</p>
                  ) : (
                    <select
                      value={resendAudienceId}
                      onChange={e => handleResendAudienceChange(e.target.value)}
                      className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-400 bg-white"
                    >
                      <option value="">— Choose an audience —</option>
                      {resendAudiences.map(a => (
                        <option key={a.id} value={a.id}>{a.name}</option>
                      ))}
                    </select>
                  )}
                  {resendAudienceId && resendAudienceCount !== null && (
                    <p className="text-xs text-slate-500 mt-1.5">
                      {resendAudienceCount.toLocaleString()} subscribed contact{resendAudienceCount !== 1 ? 's' : ''} will receive this email
                    </p>
                  )}
                </div>
              )}

              {/* Segment builder */}
              {audience === 'custom' && (
                <div className="px-4 py-4 border-b border-slate-200">
                  <SegmentBuilder
                    conditions={segmentConditions}
                    onChange={setSegmentConditions}
                    recipientCount={segmentCount}
                    onCountChange={setSegmentCount}
                  />
                </div>
              )}

              {/* Toolbar */}
              {editor && (
                <div className="flex flex-wrap items-center gap-0.5 px-3 py-2 border-b border-slate-200 bg-slate-50">
                  <ToolbarButton onClick={() => editor.chain().focus().toggleBold().run()} active={editor.isActive('bold')} title="Bold">
                    <Bold size={14} />
                  </ToolbarButton>
                  <ToolbarButton onClick={() => editor.chain().focus().toggleItalic().run()} active={editor.isActive('italic')} title="Italic">
                    <Italic size={14} />
                  </ToolbarButton>
                  <ToolbarButton onClick={() => editor.chain().focus().toggleUnderline().run()} active={editor.isActive('underline')} title="Underline">
                    <UnderlineIcon size={14} />
                  </ToolbarButton>
                  <div className="w-px h-4 bg-slate-200 mx-1" />
                  <ToolbarButton onClick={() => editor.chain().focus().setTextAlign('left').run()} active={editor.isActive({ textAlign: 'left' })} title="Align left">
                    <AlignLeft size={14} />
                  </ToolbarButton>
                  <ToolbarButton onClick={() => editor.chain().focus().setTextAlign('center').run()} active={editor.isActive({ textAlign: 'center' })} title="Align center">
                    <AlignCenter size={14} />
                  </ToolbarButton>
                  <div className="w-px h-4 bg-slate-200 mx-1" />
                  <ToolbarButton onClick={() => editor.chain().focus().toggleBulletList().run()} active={editor.isActive('bulletList')} title="Bullet list">
                    <List size={14} />
                  </ToolbarButton>
                  <ToolbarButton onClick={() => editor.chain().focus().toggleOrderedList().run()} active={editor.isActive('orderedList')} title="Numbered list">
                    <ListOrdered size={14} />
                  </ToolbarButton>
                  <div className="w-px h-4 bg-slate-200 mx-1" />
                  <ToolbarButton
                    onClick={() => {
                      const url = window.prompt('Enter URL')
                      if (!url) return
                      editor.chain().focus().setLink({ href: url }).run()
                    }}
                    active={editor.isActive('link')}
                    title="Insert link"
                  >
                    <Link2 size={14} />
                  </ToolbarButton>
                </div>
              )}

              {/* Editor */}
              <EditorContent editor={editor} />

              {/* Footer / send */}
              <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex flex-col gap-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm text-slate-500">
                  <Users size={14} />
                  {audience === 'resend_audience' ? (
                    resendAudienceCount !== null
                      ? <>Will send to <span className="font-semibold text-slate-700">{resendAudienceCount.toLocaleString()}</span> contact{resendAudienceCount !== 1 ? 's' : ''}</>
                      : resendAudienceId ? 'Counting contacts…' : 'Select a Resend audience'
                  ) : stats !== null ? (() => {
                    const count = audience === 'custom'
                      ? (segmentCount ?? 0)
                      : audience === 'organization' ? stats.org
                      : audience === 'inactive' ? stats.inactive
                      : audience === 'needs_billing' ? stats.needsBilling
                      : stats.subscribed
                    return <>Will send to <span className="font-semibold text-slate-700">{count.toLocaleString()}</span> user{count !== 1 ? 's' : ''}</>
                  })() : 'Calculating recipients…'}
                </div>
                <div className="flex items-center gap-3">
                  {sendResult && (
                    <span className={`flex items-center gap-1.5 text-sm ${sendResult.type === 'success' ? 'text-green-600' : 'text-red-500'}`}>
                      {sendResult.type === 'success' ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
                      {sendResult.msg}
                    </span>
                  )}
                  <button
                    onClick={handleSend}
                    disabled={sending || isLocalhost}
                    className="flex items-center gap-2 px-5 py-2 bg-slate-900 hover:bg-slate-700 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                    {sending ? 'Sending…' : 'Send Blast'}
                  </button>
                </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'history' && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              {loadingBlasts ? (
                <div className="p-10 text-center text-slate-400 text-sm">Loading…</div>
              ) : blasts.length === 0 ? (
                <div className="p-10 text-center text-slate-400 text-sm">No email blasts sent yet.</div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {blasts.map(blast => {
                    const d = blast.delivery
                    const hasDeliveryData = d.delivered + d.failed + d.bounced + d.pending > 0
                    const undeliverable = d.failed + d.bounced
                    return (
                      <div key={blast.id} className="px-5 py-4">
                        <div className="flex items-start justify-between gap-3 mb-2">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900 truncate">{blast.subject}</p>
                            <p className="text-xs text-slate-400 mt-0.5">
                              {new Date(blast.sentAt).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                              {' · '}{blast.sentByEmail}
                            </p>
                            {/* Audience badge */}
                            <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${
                                blast.audience === 'custom'
                                  ? 'bg-violet-50 text-violet-700 border border-violet-200'
                                  : 'bg-slate-100 text-slate-600'
                              }`}>
                                {blast.audience === 'custom' ? <Tag size={10} /> : <Users size={10} />}
                                {AUDIENCE_LABELS[blast.audience] ?? blast.audience}
                              </span>
                              {blast.audience === 'custom' && blast.segmentConditions && (() => {
                                try {
                                  const conds: SegmentCondition[] = JSON.parse(blast.segmentConditions)
                                  return conds.map((c, i) => (
                                    <span key={i} className="inline-flex items-center px-2 py-0.5 bg-violet-50 text-violet-600 text-xs rounded-full border border-violet-100">
                                      {conditionLabel(c)}
                                    </span>
                                  ))
                                } catch { return null }
                              })()}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {d.queued > 0 && (
                              <button
                                onClick={() => handleResume(blast.id)}
                                disabled={resumingBlast === blast.id}
                                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 transition-colors disabled:opacity-50"
                              >
                                {resumingBlast === blast.id
                                  ? <Loader2 size={11} className="animate-spin" />
                                  : <Send size={11} />
                                }
                                Send {d.queued} queued
                              </button>
                            )}
                            {d.failed > 0 && (
                              <button
                                onClick={() => handleResendFailed(blast.id)}
                                disabled={resendingBlast === blast.id}
                                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 transition-colors disabled:opacity-50"
                              >
                                {resendingBlast === blast.id
                                  ? <Loader2 size={11} className="animate-spin" />
                                  : <Send size={11} />
                                }
                                Resend {d.failed} failed
                              </button>
                            )}
                          </div>
                        </div>

                        {hasDeliveryData ? (
                          <div className="flex flex-wrap items-center gap-3 mt-1">
                            <span className="flex items-center gap-1 text-xs text-green-700">
                              <CheckCircle2 size={11} />
                              <span className="font-semibold">{d.delivered.toLocaleString()}</span> delivered
                            </span>
                            {d.pending > 0 && (
                              <span className="flex items-center gap-1 text-xs text-slate-400">
                                <Loader2 size={11} />
                                <span className="font-semibold">{d.pending.toLocaleString()}</span> pending
                              </span>
                            )}
                            {d.failed > 0 && (
                              <span className="flex items-center gap-1 text-xs text-red-600">
                                <AlertCircle size={11} />
                                <span className="font-semibold">{d.failed.toLocaleString()}</span> failed
                              </span>
                            )}
                            {d.bounced > 0 && (
                              <span className="flex items-center gap-1 text-xs text-orange-600">
                                <UserX size={11} />
                                <span className="font-semibold">{d.bounced.toLocaleString()}</span> bounced
                              </span>
                            )}
                            {d.queued > 0 && (
                              <span className="flex items-center gap-1 text-xs text-blue-600">
                                <Loader2 size={11} />
                                <span className="font-semibold">{d.queued.toLocaleString()}</span> queued
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                            <Users size={11} />
                            {blast.recipientCount.toLocaleString()} sent — delivery tracking starts on next blast
                          </span>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
