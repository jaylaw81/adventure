import { sql, type SQL } from 'drizzle-orm'
import { db } from '@/lib/db'
import { CHAPTER_PLATFORM_FEE_PERCENT } from '@/lib/chapterSales'
import { ADMIN_EMAIL } from '@/lib/subscription'

async function rows<T>(query: SQL): Promise<T[]> {
  const result = await db.execute(query)
  return result.rows as T[]
}

// A writer whose plan lets them sell (mirrors canSellChapters in lib/chapterSales.ts).
const canSell = (alias: string) => {
  const u = sql.raw(alias) // a fixed table alias written in this file, never user input
  return sql`(
    ${u}.email = ${ADMIN_EMAIL}
    or (${u}.tier <> 'organization' and (
      ${u}.grandfathered
      or (${u}.subscription_status in ('active', 'trialing') and ${u}.subscription_interval in ('month', 'year'))
    ))
  )`
}

/**
 * Paid chapter sales, releases and alerts for the admin Earnings page. Only 'paid' purchases count
 * toward money. The platform fee is StoryQuestor's revenue; Stripe's processing fee is settled against
 * the writer's account (on_behalf_of), as with tips.
 */
export async function getAdminChapterSales() {
  const [totals, tipFees, months, writers, stories, recent, setup, releases] = await Promise.all([
    rows<Record<string, number>>(sql`
      select
        count(*) filter (where status = 'paid')::int as paid_count,
        count(*) filter (where status = 'pending')::int as pending_count,
        count(*) filter (where status = 'pending' and created_at < now() - interval '1 day')::int as stale_pending_count,
        count(*) filter (where status = 'failed')::int as failed_count,
        count(*) filter (where status = 'paid' and scope = 'story')::int as story_count,
        count(*) filter (where status = 'paid' and scope = 'chapter')::int as chapter_count,
        coalesce(sum(amount_cents) filter (where status = 'paid'), 0)::int as gross_cents,
        coalesce(sum(platform_fee_cents) filter (where status = 'paid'), 0)::int as fee_cents,
        coalesce(sum(net_cents) filter (where status = 'paid'), 0)::int as net_cents,
        coalesce(sum(platform_fee_cents) filter (where status = 'paid' and paid_at >= now() - interval '30 days'), 0)::int as fee_30d_cents,
        coalesce(sum(amount_cents) filter (where status = 'paid' and paid_at >= now() - interval '30 days'), 0)::int as gross_30d_cents,
        count(*) filter (where status = 'paid' and paid_at >= now() - interval '30 days')::int as paid_30d_count,
        count(distinct buyer_email) filter (where status = 'paid')::int as buyer_count,
        count(distinct seller_email) filter (where status = 'paid')::int as seller_count
      from chapter_purchases
    `),
    rows<Record<string, number>>(sql`
      select
        coalesce(sum(platform_fee_cents) filter (where status = 'paid'), 0)::int as fee_cents,
        coalesce(sum(platform_fee_cents) filter (where status = 'paid' and paid_at >= now() - interval '30 days'), 0)::int as fee_30d_cents
      from tips
    `),
    rows<{ month: string; sales: number; gross_cents: number; fee_cents: number }>(sql`
      select to_char(date_trunc('month', paid_at), 'YYYY-MM') as month,
        count(*)::int as sales,
        sum(amount_cents)::int as gross_cents,
        sum(platform_fee_cents)::int as fee_cents
      from chapter_purchases
      where status = 'paid' and paid_at >= date_trunc('month', now()) - interval '11 months'
      group by 1 order by 1 desc
    `),
    rows<{ email: string; display_name: string | null; username: string | null; payouts_enabled: boolean; can_sell: boolean; story_sales: number; chapter_sales: number; buyers: number; gross_cents: number; fee_cents: number; net_cents: number }>(sql`
      select p.seller_email as email, u.display_name, u.username, u.payouts_enabled, ${canSell('u')} as can_sell,
        count(*) filter (where p.scope = 'story')::int as story_sales,
        count(*) filter (where p.scope = 'chapter')::int as chapter_sales,
        count(distinct p.buyer_email)::int as buyers,
        sum(p.amount_cents)::int as gross_cents,
        sum(p.platform_fee_cents)::int as fee_cents,
        sum(p.net_cents)::int as net_cents
      from chapter_purchases p join users u on u.email = p.seller_email
      where p.status = 'paid'
      group by p.seller_email, u.display_name, u.username, u.payouts_enabled, u.email, u.tier, u.grandfathered, u.subscription_status, u.subscription_interval
      order by gross_cents desc
      limit 25
    `),
    rows<{ id: string; title: string; story_slug: string | null; creator: string | null; story_price_cents: number | null; paid_chapters: number; story_sales: number; chapter_sales: number; gross_cents: number }>(sql`
      select a.id, a.title, a.story_slug, u.display_name as creator, a.story_price_cents,
        (select count(*)::int from chapters c where c.adventure_id = a.id and c.is_paid) as paid_chapters,
        count(*) filter (where p.scope = 'story')::int as story_sales,
        count(*) filter (where p.scope = 'chapter')::int as chapter_sales,
        sum(p.amount_cents)::int as gross_cents
      from chapter_purchases p
      join adventures a on a.id = p.adventure_id
      left join users u on u.email = a.user_email
      where p.status = 'paid'
      group by a.id, a.title, a.story_slug, u.display_name, a.story_price_cents
      order by gross_cents desc
      limit 10
    `),
    rows<{ id: string; created_at: string; paid_at: string | null; status: string; scope: string; amount_cents: number; fee_cents: number; buyer_name: string | null; buyer_email: string; seller_name: string | null; seller_email: string; story_title: string | null; chapter_title: string | null }>(sql`
      select p.id, p.created_at, p.paid_at, p.status, p.scope, p.amount_cents, p.platform_fee_cents as fee_cents,
        bu.display_name as buyer_name, p.buyer_email, su.display_name as seller_name, p.seller_email,
        a.title as story_title, c.title as chapter_title
      from chapter_purchases p
      left join users bu on bu.email = p.buyer_email
      left join users su on su.email = p.seller_email
      left join adventures a on a.id = p.adventure_id
      left join chapters c on c.id = p.chapter_id
      order by p.created_at desc
      limit 25
    `),
    rows<Record<string, number>>(sql`
      with selling as (
        select a.id, a.user_email, a.is_public, a.status
        from adventures a
        where exists (select 1 from chapters c where c.adventure_id = a.id and c.is_paid)
      )
      select
        count(*)::int as stories_with_paid,
        count(*) filter (where s.is_public and s.status = 'active')::int as live_stories_with_paid,
        count(distinct s.user_email)::int as writers_with_paid,
        count(distinct s.user_email) filter (where u.payouts_enabled and ${canSell('u')})::int as writers_ready,
        count(*) filter (where s.is_public and s.status = 'active' and not (coalesce(u.payouts_enabled, false) and ${canSell('u')}))::int as unbuyable_stories,
        (select count(*)::int from chapters where is_paid) as paid_chapters
      from selling s left join users u on u.email = s.user_email
    `),
    rows<Record<string, number>>(sql`
      select
        (select count(*)::int from chapters where release_status = 'scheduled' and release_at > now()) as scheduled,
        (select count(*)::int from chapters where release_status = 'unreleased') as unreleased,
        (select count(*)::int from chapters where release_notified_at >= now() - interval '30 days') as announced_30d,
        (select count(*)::int from notifications where type = 'new_chapter' and created_at >= now() - interval '30 days') as notifications_30d,
        (select count(*)::int from story_alerts) as alert_signups,
        (select count(distinct adventure_id)::int from story_alerts) as alert_stories,
        (select count(*)::int from story_alerts where created_at >= now() - interval '30 days') as alert_signups_30d
    `),
  ])

  const t = totals[0] ?? {}
  const tf = tipFees[0] ?? {}
  const s = setup[0] ?? {}
  const r = releases[0] ?? {}
  return {
    feePercent: CHAPTER_PLATFORM_FEE_PERCENT,
    totals: {
      paidCount: t.paid_count ?? 0,
      pendingCount: t.pending_count ?? 0,
      stalePendingCount: t.stale_pending_count ?? 0,
      failedCount: t.failed_count ?? 0,
      storyCount: t.story_count ?? 0,
      chapterCount: t.chapter_count ?? 0,
      grossCents: t.gross_cents ?? 0,
      feeCents: t.fee_cents ?? 0,
      netCents: t.net_cents ?? 0,
      fee30dCents: t.fee_30d_cents ?? 0,
      gross30dCents: t.gross_30d_cents ?? 0,
      paid30dCount: t.paid_30d_count ?? 0,
      buyerCount: t.buyer_count ?? 0,
      sellerCount: t.seller_count ?? 0,
    },
    readerFees: {
      tipFeeCents: tf.fee_cents ?? 0,
      tipFee30dCents: tf.fee_30d_cents ?? 0,
    },
    setup: {
      storiesWithPaid: s.stories_with_paid ?? 0,
      liveStoriesWithPaid: s.live_stories_with_paid ?? 0,
      writersWithPaid: s.writers_with_paid ?? 0,
      writersReady: s.writers_ready ?? 0,
      unbuyableStories: s.unbuyable_stories ?? 0,
      paidChapters: s.paid_chapters ?? 0,
    },
    releases: {
      scheduled: r.scheduled ?? 0,
      unreleased: r.unreleased ?? 0,
      announced30d: r.announced_30d ?? 0,
      notifications30d: r.notifications_30d ?? 0,
      alertSignups: r.alert_signups ?? 0,
      alertStories: r.alert_stories ?? 0,
      alertSignups30d: r.alert_signups_30d ?? 0,
    },
    months: months.map(m => ({ month: m.month, sales: m.sales, grossCents: m.gross_cents, feeCents: m.fee_cents })),
    writers: writers.map(w => ({
      email: w.email, displayName: w.display_name, username: w.username, payoutsEnabled: w.payouts_enabled, canSell: w.can_sell,
      storySales: w.story_sales, chapterSales: w.chapter_sales, buyers: w.buyers,
      grossCents: w.gross_cents, feeCents: w.fee_cents, netCents: w.net_cents,
    })),
    stories: stories.map(st => ({
      id: st.id, title: st.title, storySlug: st.story_slug, creator: st.creator, storyPriceCents: st.story_price_cents,
      paidChapters: st.paid_chapters, storySales: st.story_sales, chapterSales: st.chapter_sales, grossCents: st.gross_cents,
    })),
    recent: recent.map(p => ({
      id: p.id, createdAt: p.created_at, paidAt: p.paid_at, status: p.status, scope: p.scope,
      amountCents: p.amount_cents, feeCents: p.fee_cents,
      buyerName: p.buyer_name, buyerEmail: p.buyer_email, sellerName: p.seller_name, sellerEmail: p.seller_email,
      storyTitle: p.story_title, chapterTitle: p.chapter_title,
    })),
  }
}

export type AdminChapterSales = Awaited<ReturnType<typeof getAdminChapterSales>>
