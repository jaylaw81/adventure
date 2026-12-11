import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { sql, type SQL } from 'drizzle-orm'
import { authOptions } from '@/lib/auth'
import { db } from '@/lib/db'
import { TIP_PLATFORM_FEE_PERCENT } from '@/lib/tips'

export const dynamic = 'force-dynamic'

async function rows<T>(query: SQL): Promise<T[]> {
  const result = await db.execute(query)
  return result.rows as T[]
}

// GET /api/admin/earnings/tips — creator tip breakdown for the admin Earnings page.
// Only 'paid' tips count toward money figures. The platform fee is StoryQuestor's revenue:
// Stripe's processing fee is settled against the creator's account (on_behalf_of).
export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.isAdmin) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const [totals, months, creators, stories, recent, setup] = await Promise.all([
    rows<Record<string, number>>(sql`
      select
        count(*) filter (where status = 'paid')::int as paid_count,
        count(*) filter (where status = 'pending')::int as pending_count,
        count(*) filter (where status = 'failed')::int as failed_count,
        coalesce(sum(amount_cents) filter (where status = 'paid'), 0)::int as gross_cents,
        coalesce(sum(platform_fee_cents) filter (where status = 'paid'), 0)::int as fee_cents,
        coalesce(sum(net_cents) filter (where status = 'paid'), 0)::int as net_cents,
        coalesce(sum(platform_fee_cents) filter (where status = 'paid' and paid_at >= now() - interval '30 days'), 0)::int as fee_30d_cents,
        coalesce(sum(amount_cents) filter (where status = 'paid' and paid_at >= now() - interval '30 days'), 0)::int as gross_30d_cents,
        count(*) filter (where status = 'paid' and paid_at >= now() - interval '30 days')::int as paid_30d_count,
        count(distinct coalesce(from_email, id::text)) filter (where status = 'paid')::int as supporter_count,
        count(distinct to_email) filter (where status = 'paid')::int as tipped_creator_count,
        count(*) filter (where status = 'paid' and from_email is null)::int as anonymous_count
      from tips
    `),
    rows<{ month: string; tips: number; gross_cents: number; fee_cents: number; net_cents: number }>(sql`
      select to_char(date_trunc('month', paid_at), 'YYYY-MM') as month,
        count(*)::int as tips,
        sum(amount_cents)::int as gross_cents,
        sum(platform_fee_cents)::int as fee_cents,
        sum(net_cents)::int as net_cents
      from tips
      where status = 'paid' and paid_at >= date_trunc('month', now()) - interval '11 months'
      group by 1 order by 1 desc
    `),
    rows<{ email: string; display_name: string | null; username: string | null; payouts_enabled: boolean; tips: number; supporters: number; gross_cents: number; fee_cents: number; net_cents: number; last_tip_at: string }>(sql`
      select t.to_email as email, u.display_name, u.username, u.payouts_enabled,
        count(*)::int as tips,
        count(distinct coalesce(t.from_email, t.id::text))::int as supporters,
        sum(t.amount_cents)::int as gross_cents,
        sum(t.platform_fee_cents)::int as fee_cents,
        sum(t.net_cents)::int as net_cents,
        max(t.paid_at) as last_tip_at
      from tips t join users u on u.email = t.to_email
      where t.status = 'paid'
      group by t.to_email, u.display_name, u.username, u.payouts_enabled
      order by gross_cents desc
      limit 25
    `),
    rows<{ id: string; title: string; story_slug: string | null; creator: string | null; tips: number; gross_cents: number }>(sql`
      select a.id, a.title, a.story_slug, u.display_name as creator,
        count(*)::int as tips, sum(t.amount_cents)::int as gross_cents
      from tips t
      join adventures a on a.id = t.adventure_id
      left join users u on u.email = t.to_email
      where t.status = 'paid'
      group by a.id, a.title, a.story_slug, u.display_name
      order by gross_cents desc
      limit 10
    `),
    rows<{ id: string; created_at: string; paid_at: string | null; status: string; amount_cents: number; fee_cents: number; from_name: string | null; to_name: string | null; to_email: string; story_title: string | null; has_message: boolean }>(sql`
      select t.id, t.created_at, t.paid_at, t.status, t.amount_cents, t.platform_fee_cents as fee_cents,
        fu.display_name as from_name, tu.display_name as to_name, t.to_email,
        a.title as story_title, (t.message is not null) as has_message
      from tips t
      left join users fu on fu.email = t.from_email
      left join users tu on tu.email = t.to_email
      left join adventures a on a.id = t.adventure_id
      order by t.created_at desc
      limit 25
    `),
    rows<Record<string, number>>(sql`
      select
        count(*) filter (where stripe_connect_account_id is not null)::int as connected,
        count(*) filter (where payouts_enabled)::int as payouts_enabled,
        count(*) filter (where stripe_connect_account_id is not null and not payouts_enabled)::int as onboarding_incomplete,
        count(*) filter (where payouts_enabled and not tips_enabled)::int as tips_hidden
      from users
    `),
  ])

  const t = totals[0] ?? {}
  return NextResponse.json({
    feePercent: TIP_PLATFORM_FEE_PERCENT,
    totals: {
      paidCount: t.paid_count ?? 0,
      pendingCount: t.pending_count ?? 0,
      failedCount: t.failed_count ?? 0,
      grossCents: t.gross_cents ?? 0,
      feeCents: t.fee_cents ?? 0,
      netCents: t.net_cents ?? 0,
      fee30dCents: t.fee_30d_cents ?? 0,
      gross30dCents: t.gross_30d_cents ?? 0,
      paid30dCount: t.paid_30d_count ?? 0,
      supporterCount: t.supporter_count ?? 0,
      tippedCreatorCount: t.tipped_creator_count ?? 0,
      anonymousCount: t.anonymous_count ?? 0,
    },
    setup: {
      connected: setup[0]?.connected ?? 0,
      payoutsEnabled: setup[0]?.payouts_enabled ?? 0,
      onboardingIncomplete: setup[0]?.onboarding_incomplete ?? 0,
      tipsHidden: setup[0]?.tips_hidden ?? 0,
    },
    months: months.map(m => ({ month: m.month, tips: m.tips, grossCents: m.gross_cents, feeCents: m.fee_cents, netCents: m.net_cents })),
    creators: creators.map(c => ({
      email: c.email, displayName: c.display_name, username: c.username, payoutsEnabled: c.payouts_enabled,
      tips: c.tips, supporters: c.supporters, grossCents: c.gross_cents, feeCents: c.fee_cents, netCents: c.net_cents, lastTipAt: c.last_tip_at,
    })),
    stories: stories.map(s => ({ id: s.id, title: s.title, storySlug: s.story_slug, creator: s.creator, tips: s.tips, grossCents: s.gross_cents })),
    recent: recent.map(r => ({
      id: r.id, createdAt: r.created_at, paidAt: r.paid_at, status: r.status, amountCents: r.amount_cents, feeCents: r.fee_cents,
      fromName: r.from_name, toName: r.to_name, toEmail: r.to_email, storyTitle: r.story_title, hasMessage: r.has_message,
    })),
  })
}
