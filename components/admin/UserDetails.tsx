'use client'

import { useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { Activity, ClipboardList, CreditCard, MessageCircle, UserRound } from 'lucide-react'
import { ACQUISITION_SOURCE_LABELS } from '@/lib/acquisitionSources'
import { formatCents } from '@/lib/pricing'

interface Money { count: number; cents: number }

interface Details {
  profile: {
    username: string | null
    age: number | null
    languagePreference: string
    acquisitionSource: string | null
    hasPassword: boolean
    emailSubscribed: boolean
    signupIp: string | null
    lastLoginAt: string | null
    lastSeenAt: string | null
    invitedBy: { id: string; email: string; displayName: string } | null
    organizations: { id: string; name: string; role: string }[]
  }
  billing: {
    grandfathered: boolean
    subscriptionStatus: string | null
    subscriptionAmountCents: number | null
    subscriptionInterval: string | null
    gracePeriodEndsAt: string | null
    stripeCustomerId: string | null
    payoutsEnabled: boolean
    hasPayoutAccount: boolean
    events: {
      id: string; type: string; interval: string | null; amountCents: number | null
      detail: string | null; comment: string | null; createdAt: string
    }[]
    funnel: { event: string; count: number }[]
  }
  activity: {
    publishedStories: number
    lastEditedAt: string | null
    reviewsWritten: number
    followers: number
    following: number
    tipsReceived: Money
    tipsSent: Money
    sales: Money
    purchases: Money
    invitesSent: number
    invitesJoined: number
    emails: { event: string; count: number }[]
  }
  surveys: {
    id: string; title: string; completedAt: string
    answers: { key: string; question: string; type: string; value: string }[]
  }[]
  surveysShown: number
  surveysDismissed: number
  legacySurveys: {
    id: string; surveyType: string; likes: string | null; dislikes: string | null
    featureRequests: string | null; createdAt: string; replyCount: number
  }[]
  feedback: { id: string; type: string; message: string; pageUrl: string | null; status: string; createdAt: string }[]
}

const BILLING_EVENT_LABEL: Record<string, string> = {
  subscribed: 'Subscribed',
  plan_changed: 'Changed plan',
  cancel_scheduled: 'Scheduled cancellation',
  cancel_reverted: 'Kept subscription',
  canceled: 'Canceled',
  payment_failed: 'Payment failed',
}

const FUNNEL_STEPS: [string, string][] = [
  ['free_limit_hit', 'Hit the free limit'],
  ['pricing_viewed', 'Viewed pricing'],
  ['subscribe_viewed', 'Viewed subscribe page'],
  ['checkout_started', 'Started checkout'],
  ['checkout_completed', 'Completed checkout'],
  ['checkout_expired', 'Abandoned checkout'],
]

const date = (s: string) => new Date(s).toLocaleDateString()
const dateTime = (s: string) => new Date(s).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const words = (s: string) => s.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase())
const money = (m: Money) => m.count ? `${m.count} (${formatCents(m.cents)})` : '0'

function languageName(code: string) {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) ?? code
  } catch {
    return code
  }
}

function answerText(type: string, value: string) {
  if (type === 'stars') return `${value} out of 5 stars`
  if (type === 'nps') return `${value} out of 10`
  return type === 'yes_no_maybe' ? words(value) : value
}

function Card({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <section className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm min-w-0">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 mb-3">
        <span className="text-slate-500">{icon}</span> {title}
      </h2>
      {children}
    </section>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5 text-sm">
      <dt className="text-slate-500 shrink-0">{label}</dt>
      <dd className="text-slate-800 text-right min-w-0 break-words">{children}</dd>
    </div>
  )
}

function QA({ question, children }: { question: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-slate-500">{question}</dt>
      <dd className="text-sm text-slate-800 whitespace-pre-wrap break-words">{children}</dd>
    </div>
  )
}

const None = ({ children }: { children: ReactNode }) => <span className="text-slate-400">{children}</span>

export default function UserDetails({ userId }: { userId: string }) {
  const [details, setDetails] = useState<Details | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    fetch(`/api/admin/users/${userId}/details`)
      .then(r => { if (!r.ok) throw new Error(); return r.json() })
      .then(d => setDetails(d))
      .catch(() => setFailed(true))
  }, [userId])

  if (failed) return <p className="mb-10 text-sm text-red-700">Couldn&apos;t load this user&apos;s details. Refresh to try again.</p>
  if (!details) return <p className="mb-10 text-sm text-slate-400">Loading details…</p>

  const { profile, billing, activity, surveys, legacySurveys, feedback } = details
  const funnel = new Map(billing.funnel.map(f => [f.event, f.count]))
  const emails = new Map(activity.emails.map(e => [e.event, e.count]))
  const surveyCount = surveys.length + legacySurveys.length

  return (
    <div className="mb-10 grid gap-4 lg:grid-cols-2 xl:grid-cols-3 items-start">
      <Card icon={<UserRound size={15} />} title="About">
        <dl className="divide-y divide-slate-100">
          <Row label="Found us through">
            {profile.acquisitionSource
              ? <span className="font-medium">{ACQUISITION_SOURCE_LABELS[profile.acquisitionSource] ?? profile.acquisitionSource}</span>
              : <None>Not answered</None>}
          </Row>
          {profile.invitedBy && (
            <Row label="Invited by">
              <Link href={`/admin/users/${profile.invitedBy.id}`} className="text-blue-600 hover:underline">
                {profile.invitedBy.displayName || profile.invitedBy.email}
              </Link>
            </Row>
          )}
          <Row label="Username">
            {profile.username
              ? <Link href={`/u/${profile.username}`} target="_blank" className="text-blue-600 hover:underline">@{profile.username}</Link>
              : <None>Not set (profile unfinished)</None>}
          </Row>
          <Row label="Age">{profile.age ?? <None>Not given</None>}</Row>
          <Row label="Language">{languageName(profile.languagePreference)}</Row>
          <Row label="Sign-in">{profile.hasPassword ? 'Email and password' : 'Google'}</Row>
          <Row label="Last seen">{profile.lastSeenAt ? dateTime(profile.lastSeenAt) : <None>Not recorded</None>}</Row>
          <Row label="Last login">{profile.lastLoginAt ? dateTime(profile.lastLoginAt) : <None>Not recorded</None>}</Row>
          <Row label="Marketing emails">{profile.emailSubscribed ? 'Subscribed' : 'Unsubscribed'}</Row>
          <Row label="Signup IP">{profile.signupIp ? <span className="font-mono text-xs">{profile.signupIp}</span> : <None>Not recorded</None>}</Row>
          {profile.organizations.map(o => (
            <Row key={o.id} label="Organization">{o.name} ({o.role})</Row>
          ))}
        </dl>
      </Card>

      <Card icon={<Activity size={15} />} title="Activity">
        <dl className="divide-y divide-slate-100">
          <Row label="Public stories">{activity.publishedStories}</Row>
          <Row label="Last story edit">{activity.lastEditedAt ? dateTime(activity.lastEditedAt) : <None>No stories</None>}</Row>
          <Row label="Reviews written">{activity.reviewsWritten}</Row>
          <Row label="Followers / following">{activity.followers} / {activity.following}</Row>
          <Row label="Friends invited">
            {activity.invitesSent}{activity.invitesSent > 0 && ` (${activity.invitesJoined} joined)`}
          </Row>
          <Row label="Story and chapter sales">{money(activity.sales)}</Row>
          <Row label="Stories and chapters bought">{money(activity.purchases)}</Row>
          <Row label="Tips received">{money(activity.tipsReceived)}</Row>
          <Row label="Tips sent">{money(activity.tipsSent)}</Row>
          <Row label="Billing emails sent">
            {emails.get('sent') ?? 0}
            {!!emails.get('sent') && ` (${emails.get('opened') ?? 0} opened, ${emails.get('clicked') ?? 0} clicked)`}
          </Row>
          {!!emails.get('bounced') && <Row label="Emails bounced">{emails.get('bounced')}</Row>}
          {!!emails.get('complained') && <Row label="Marked as spam">{emails.get('complained')}</Row>}
        </dl>
      </Card>

      <Card icon={<CreditCard size={15} />} title="Billing">
        <dl className="divide-y divide-slate-100">
          <Row label="Subscription">
            {billing.grandfathered ? 'Grandfathered'
              : billing.subscriptionStatus ? words(billing.subscriptionStatus)
              : <None>Never subscribed</None>}
          </Row>
          {billing.subscriptionStatus && billing.subscriptionAmountCents != null && (
            <Row label="Price">{formatCents(billing.subscriptionAmountCents)}/{billing.subscriptionInterval ?? 'month'}</Row>
          )}
          {billing.gracePeriodEndsAt && <Row label="Grace period ends">{date(billing.gracePeriodEndsAt)}</Row>}
          {billing.stripeCustomerId && (
            <Row label="Stripe customer"><span className="font-mono text-xs break-all">{billing.stripeCustomerId}</span></Row>
          )}
          <Row label="Creator payouts">
            {billing.payoutsEnabled ? 'Enabled' : billing.hasPayoutAccount ? 'Setup unfinished' : <None>Not set up</None>}
          </Row>
          {FUNNEL_STEPS.filter(([event]) => funnel.has(event)).map(([event, label]) => (
            <Row key={event} label={label}>{funnel.get(event)}×</Row>
          ))}
        </dl>
        {billing.events.length > 0 && (
          <>
            <h3 className="text-xs font-semibold text-slate-500 mt-4 mb-2">Subscription history</h3>
            <ul className="space-y-2 max-h-64 overflow-y-auto">
              {billing.events.map(e => (
                <li key={e.id} className="text-sm text-slate-700">
                  <div className="flex items-baseline justify-between gap-3">
                    <span>
                      {BILLING_EVENT_LABEL[e.type] ?? words(e.type)}
                      {e.amountCents != null && e.interval && ` (${formatCents(e.amountCents)}/${e.interval})`}
                    </span>
                    <span className="text-xs text-slate-400 whitespace-nowrap">{date(e.createdAt)}</span>
                  </div>
                  {e.detail && <p className="text-xs text-slate-500">{words(e.detail.replace('->', ' to '))}</p>}
                  {e.comment && <p className="text-xs text-slate-600 whitespace-pre-wrap break-words">“{e.comment}”</p>}
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      <div className="lg:col-span-2 xl:col-span-3 grid gap-4 lg:grid-cols-2 items-start">
        <Card icon={<ClipboardList size={15} />} title={`Surveys submitted (${surveyCount})`}>
          {surveyCount === 0 && (
            <p className="text-sm text-slate-400">
              {details.surveysShown === 0
                ? 'No surveys submitted.'
                : `No surveys submitted. Shown ${details.surveysShown}, dismissed ${details.surveysDismissed}.`}
            </p>
          )}
          <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
            {surveys.map(s => (
              <article key={s.id} className="py-3">
                <div className="flex items-baseline justify-between gap-3 mb-2">
                  <h3 className="text-sm font-medium text-slate-900">{s.title}</h3>
                  <span className="text-xs text-slate-400 whitespace-nowrap">{date(s.completedAt)}</span>
                </div>
                <dl className="space-y-2">
                  {s.answers.map(a => <QA key={a.key} question={a.question}>{answerText(a.type, a.value)}</QA>)}
                </dl>
              </article>
            ))}
            {legacySurveys.map(s => (
              <article key={s.id} className="py-3">
                <div className="flex items-baseline justify-between gap-3 mb-2">
                  <h3 className="text-sm font-medium text-slate-900">
                    {s.surveyType === 'followup' ? 'Follow-up survey' : 'Original survey'}
                    {s.replyCount > 0 && <span className="ml-2 text-xs font-normal text-green-700">Replied</span>}
                  </h3>
                  <span className="text-xs text-slate-400 whitespace-nowrap">{date(s.createdAt)}</span>
                </div>
                <dl className="space-y-2">
                  {s.likes && <QA question="Likes">{s.likes}</QA>}
                  {s.dislikes && <QA question="Dislikes">{s.dislikes}</QA>}
                  {s.featureRequests && <QA question="Feature requests">{s.featureRequests}</QA>}
                </dl>
              </article>
            ))}
          </div>
        </Card>

        <Card icon={<MessageCircle size={15} />} title={`Feedback sent (${feedback.length})`}>
          {feedback.length === 0 && <p className="text-sm text-slate-400">No feedback sent.</p>}
          <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
            {feedback.map(f => (
              <article key={f.id} className="py-3">
                <div className="flex items-baseline justify-between gap-3 mb-1">
                  <h3 className="text-sm font-medium text-slate-900">
                    {words(f.type)} <span className="ml-1 text-xs font-normal text-slate-500">{words(f.status)}</span>
                  </h3>
                  <span className="text-xs text-slate-400 whitespace-nowrap">{date(f.createdAt)}</span>
                </div>
                <p className="text-sm text-slate-800 whitespace-pre-wrap break-words">{f.message}</p>
                {f.pageUrl && <p className="text-xs text-slate-400 mt-1 break-all">Sent from {f.pageUrl}</p>}
              </article>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}
