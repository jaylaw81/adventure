'use client'

import { useEffect, useState } from 'react'
import { Send, Eye, AlertTriangle, CheckCircle2, ExternalLink } from 'lucide-react'
import { PLATFORM_LABEL, SOCIAL_PLATFORMS, type Platform } from '@/lib/socialPlatforms'

type Kind = 'story' | 'catalog' | 'choose' | 'prompt' | 'tip'
const GENERATED: Kind[] = ['choose', 'prompt', 'tip']
type Preview = {
  kind: string; title?: string; text?: string; skipped?: string; error?: string
  threads?: { text: string; link: string }
  facebook?: { message: string; link: string }
  bluesky?: { text: string; link: string }
  mastodon?: { status: string }
}
type Result = { results?: Record<string, string>; skipped?: string; error?: string; title?: string }

const previewText = (p: Preview, pl: Platform) =>
  pl === 'threads' ? p.threads?.text : pl === 'facebook' ? p.facebook?.message : pl === 'bluesky' ? p.bluesky?.text : p.mastodon?.status

const linkCard = (kind: string) =>
  kind === 'blog' ? 'link card to the blog post'
    : kind === 'prompt' ? 'link card to the story editor'
      : kind === 'tip' ? 'link card to the matching guide'
        : 'link card to the story'

type PollPreview = { poll?: string[] | { options: string[] } | null }
const pollNote = (p: Preview, pl: Platform) => {
  const entry = (p as Record<string, unknown>)[pl] as PollPreview | undefined
  return entry?.poll ? ' · with a poll for the two choices' : ''
}

/** Sends one real featured-story or back-catalog post to just the chosen networks, after a preview. */
export default function TestPostPanel({ onPosted }: { onPosted: () => void }) {
  const [configured, setConfigured] = useState<Platform[] | null>(null)
  const [picked, setPicked] = useState<Platform[]>([])
  const [kind, setKind] = useState<Kind>('story')
  const [preview, setPreview] = useState<Preview | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [busy, setBusy] = useState<'preview' | 'post' | null>(null)

  useEffect(() => {
    fetch('/api/admin/social/test')
      .then(r => r.json())
      .then((d: { configured?: Platform[] }) => {
        const c = d.configured ?? []
        setConfigured(c)
        setPicked(c.filter(p => p === 'threads' || p === 'facebook'))
      })
      .catch(() => setConfigured([]))
  }, [])

  const call = async (mode: 'preview' | 'post') => {
    setBusy(mode)
    if (mode === 'preview') { setPreview(null); setResult(null) }
    try {
      const res = await fetch('/api/admin/social/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // A generated post publishes the previewed copy, not a fresh draft
        body: JSON.stringify({ platforms: picked, kind, preview: mode === 'preview', text: mode === 'post' ? preview?.text : undefined }),
      })
      const out = await res.json()
      if (mode === 'preview') setPreview(out)
      else { setResult(out); setPreview(null); onPosted() }
    } catch {
      if (mode === 'preview') setPreview({ kind, error: 'Request failed' })
      else setResult({ error: 'Request failed' })
    } finally {
      setBusy(null)
    }
  }

  const toggle = (p: Platform) => {
    setPicked(cur => (cur.includes(p) ? cur.filter(x => x !== p) : [...cur, p]))
    setPreview(null); setResult(null)
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden mb-6">
      <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50">
        <h2 className="text-sm font-semibold text-slate-700">Send a test post</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Posts one real post, publicly, to only the networks you pick. Preview it first. Generated posts are written fresh by the model; Preview again for a different draft. Test posts never replace or block the scheduled 9am post.
        </p>
      </div>

      <div className="p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {SOCIAL_PLATFORMS.map(p => {
            const ok = configured?.includes(p)
            const on = picked.includes(p)
            return (
              <button
                key={p}
                type="button"
                disabled={!ok}
                onClick={() => toggle(p)}
                aria-pressed={on}
                className={`px-3 py-1.5 rounded-lg text-sm border transition-colors ${
                  !ok ? 'border-slate-100 text-slate-300 cursor-not-allowed'
                    : on ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
                title={ok ? undefined : 'Not set up: its tokens aren’t in Vercel'}
              >
                {PLATFORM_LABEL[p]}{!ok && configured ? ' (not set up)' : ''}
              </button>
            )
          })}
          <span className="mx-2 h-5 w-px bg-slate-200" aria-hidden />
          <select
            value={kind}
            onChange={e => { setKind(e.target.value as Kind); setPreview(null); setResult(null) }}
            className="px-2 py-1.5 rounded-lg border border-slate-200 text-sm text-slate-700 bg-white"
          >
            <optgroup label="From the site">
              <option value="story">Featured story</option>
              <option value="catalog">Older blog post</option>
            </optgroup>
            <optgroup label="Generated post">
              <option value="choose">What would you choose?</option>
              <option value="prompt">Writing prompt</option>
              <option value="tip">Craft tip</option>
            </optgroup>
          </select>
          <button
            type="button"
            onClick={() => call('preview')}
            disabled={picked.length === 0 || !!busy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Eye size={14} /> {busy === 'preview' ? (GENERATED.includes(kind) ? 'Writing…' : 'Loading…') : preview && !preview.error && !preview.skipped && GENERATED.includes(kind) ? 'New draft' : 'Preview'}
          </button>
        </div>

        {preview && (
          preview.error || preview.skipped ? (
            <p className="text-sm text-amber-700 inline-flex items-center gap-1.5">
              <AlertTriangle size={14} /> {preview.error ?? preview.skipped}
            </p>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-slate-700">
                Will post <span className="font-medium">{preview.title}</span> to {picked.map(p => PLATFORM_LABEL[p]).join(' and ')}:
              </p>
              <div className="grid md:grid-cols-2 gap-3">
                {picked.map(p => (
                  <div key={p} className="border border-slate-200 rounded-lg p-3">
                    <p className="text-xs font-semibold text-slate-500 mb-1.5">{PLATFORM_LABEL[p]}</p>
                    <p className="text-sm text-slate-800 whitespace-pre-line">{previewText(preview, p)}</p>
                    <p className="text-xs text-slate-400 mt-2">+ {linkCard(preview.kind)}{pollNote(preview, p)}</p>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => call('post')}
                disabled={!!busy}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50"
              >
                <Send size={14} /> {busy === 'post' ? 'Posting…' : `Post to ${picked.map(p => PLATFORM_LABEL[p]).join(' and ')}`}
              </button>
            </div>
          )
        )}

        {result && (
          <div className="space-y-1.5">
            {result.error || result.skipped ? (
              <p className="text-sm text-amber-700 inline-flex items-center gap-1.5">
                <AlertTriangle size={14} /> {result.error ?? result.skipped}
              </p>
            ) : Object.keys(result.results ?? {}).length === 0 ? (
              <p className="text-sm text-amber-700">Nothing was posted: this item already went to those networks recently.</p>
            ) : (
              Object.entries(result.results ?? {}).map(([p, r]) => (
                <p key={p} className={`text-sm flex items-start gap-1.5 ${r.startsWith('error') ? 'text-red-600' : 'text-green-700'}`}>
                  {r.startsWith('error') ? <AlertTriangle size={14} className="mt-0.5 shrink-0" /> : <CheckCircle2 size={14} className="mt-0.5 shrink-0" />}
                  <span className="font-medium">{PLATFORM_LABEL[p as Platform] ?? p}:</span>
                  {r.startsWith('error')
                    ? <span className="break-all">{r.replace(/^error:\s*/, '')}</span>
                    : <a href={r} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline">posted <ExternalLink size={12} /></a>}
                </p>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  )
}
