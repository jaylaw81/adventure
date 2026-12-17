import { sql, type SQL } from 'drizzle-orm'
import { db } from '@/lib/db'
import { CRON_JOBS, parseRunLog } from '@/lib/cronJobs'

async function rows<T>(query: SQL): Promise<T[]> {
  const result = await db.execute(query)
  return result.rows as T[]
}

const FUNNEL_STEPS = ['free_limit_hit', 'pricing_viewed', 'subscribe_viewed', 'checkout_started', 'checkout_completed', 'checkout_expired'] as const

/**
 * Everything on Admin → Overview: today's numbers, upgrade funnel, subscription trends,
 * failed-payment recovery, activation cohorts, lifecycle email results and scheduled-job health.
 * Read-only.
 */
export async function getAdminOverview() {
  const [
    signups, subTotals, weekly, funnel30, funnelAll, failedPayments, cancelReasons,
    cohorts, emailTypes, emailTracking, attention, cron, deletions, subscribeSpeed,
  ] = await Promise.all([
    rows<{ today: number; d7: number; d30: number; prev7: number; total: number }>(sql`
      select
        count(*) filter (where created_at >= date_trunc('day', now()))::int as today,
        count(*) filter (where created_at >= now() - interval '7 days')::int as d7,
        count(*) filter (where created_at >= now() - interval '30 days')::int as d30,
        count(*) filter (where created_at >= now() - interval '14 days' and created_at < now() - interval '7 days')::int as prev7,
        count(*)::int as total
      from users`),

    rows<{ type: string; d7: number; d30: number; prev30: number }>(sql`
      select type,
        count(*) filter (where created_at >= now() - interval '7 days')::int as d7,
        count(*) filter (where created_at >= now() - interval '30 days')::int as d30,
        count(*) filter (where created_at >= now() - interval '60 days' and created_at < now() - interval '30 days')::int as prev30
      from subscription_events group by type`),

    // Last 12 weeks, Monday-start weeks
    rows<{ week: string; signups: number; subscribed: number; canceled: number; payment_failed: number }>(sql`
      with weeks as (
        select generate_series(date_trunc('week', now()) - interval '11 weeks', date_trunc('week', now()), interval '1 week') as week
      )
      select to_char(w.week, 'YYYY-MM-DD') as week,
        (select count(*) from users u where u.created_at >= w.week and u.created_at < w.week + interval '1 week')::int as signups,
        (select count(*) from subscription_events e where e.type = 'subscribed' and e.created_at >= w.week and e.created_at < w.week + interval '1 week')::int as subscribed,
        (select count(*) from subscription_events e where e.type = 'canceled' and e.created_at >= w.week and e.created_at < w.week + interval '1 week')::int as canceled,
        (select count(*) from subscription_events e where e.type = 'payment_failed' and e.created_at >= w.week and e.created_at < w.week + interval '1 week')::int as payment_failed
      from weeks w order by w.week`),

    rows<{ event: string; users: number; events: number }>(sql`
      select event, count(distinct user_email)::int as users, count(*)::int as events
      from funnel_events where created_at >= now() - interval '30 days' group by event`),

    rows<{ event: string; users: number; events: number }>(sql`
      select event, count(distinct user_email)::int as users, count(*)::int as events
      from funnel_events group by event`),

    // Most recent failed payments and where each of those people stands now
    rows<{ email: string; user_id: string | null; failed_at: string; amount_cents: number | null; status: string | null; recovered: boolean }>(sql`
      select distinct on (e.user_email) e.user_email as email, u.id as user_id, to_char(e.created_at, 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as failed_at,
        e.amount_cents, u.subscription_status as status,
        exists (
          select 1 from subscription_events s
          where s.user_email = e.user_email and s.created_at > e.created_at and s.type in ('subscribed', 'plan_changed')
        ) or coalesce(u.subscription_status = 'active', false) as recovered
      from subscription_events e
      left join users u on u.email = e.user_email
      where e.type = 'payment_failed' and e.created_at >= now() - interval '90 days'
      order by e.user_email, e.created_at desc`),

    rows<{ reason: string; count: number }>(sql`
      select coalesce(nullif(detail, ''), 'not given') as reason, count(*)::int as count
      from subscription_events
      where type in ('canceled', 'cancel_scheduled') and created_at >= now() - interval '180 days'
      group by 1 order by 2 desc limit 8`),

    // Weekly signup cohorts: did they write, publish, and keep writing after week one?
    rows<{ week: string; signups: number; created: number; published: number; week2: number; paid: number }>(sql`
      with c as (
        select u.email, u.created_at, date_trunc('week', u.created_at) as week
        from users u where u.created_at >= date_trunc('week', now()) - interval '7 weeks'
      )
      select to_char(c.week, 'YYYY-MM-DD') as week,
        count(*)::int as signups,
        count(*) filter (where exists (select 1 from adventures a where a.user_email = c.email))::int as created,
        count(*) filter (where exists (select 1 from adventures a where a.user_email = c.email and a.is_public))::int as published,
        count(*) filter (where exists (
          select 1 from adventures a where a.user_email = c.email and a.updated_at >= c.created_at + interval '7 days'
        ))::int as week2,
        count(*) filter (where exists (
          select 1 from subscription_events s where s.user_email = c.email and s.type = 'subscribed'
        ))::int as paid
      from c group by c.week order by c.week`),

    // Lifecycle emails, last 90 days: one row per message (resend_id), then rolled up per type.
    // "Upgraded" = the recipient subscribed within 7 days of the email being sent.
    rows<{ email_type: string; sent: number; delivered: number; opened: number; clicked: number; bounced: number; complained: number; upgraded: number }>(sql`
      with msg as (
        select resend_id, email_type, recipient,
          min(created_at) filter (where event = 'sent') as sent_at,
          bool_or(event = 'delivered') as delivered,
          bool_or(event = 'opened') as opened,
          bool_or(event = 'clicked') as clicked,
          bool_or(event = 'bounced') as bounced,
          bool_or(event = 'complained') as complained
        from email_events
        where created_at >= now() - interval '90 days'
        group by resend_id, email_type, recipient
      )
      select email_type,
        count(*) filter (where sent_at is not null)::int as sent,
        count(*) filter (where delivered)::int as delivered,
        count(*) filter (where opened)::int as opened,
        count(*) filter (where clicked)::int as clicked,
        count(*) filter (where bounced)::int as bounced,
        count(*) filter (where complained)::int as complained,
        count(*) filter (where sent_at is not null and exists (
          select 1 from subscription_events s
          where s.user_email = msg.recipient and s.type = 'subscribed'
            and s.created_at >= msg.sent_at and s.created_at < msg.sent_at + interval '7 days'
        ))::int as upgraded
      from msg group by email_type order by sent desc`),

    rows<{ opened: number; clicked: number }>(sql`
      select count(*) filter (where event = 'opened')::int as opened,
             count(*) filter (where event = 'clicked')::int as clicked
      from email_events`),

    rows<{ story_reports: number; review_reports: number; feedback: number }>(sql`
      select
        (select count(*) from story_reports where status = 'pending')::int as story_reports,
        (select count(*) from review_reports where status = 'pending')::int as review_reports,
        (select count(*) from site_feedback where status = 'new')::int as feedback`),

    rows<{ job_name: string; last_run_at: string; last_run_result: string | null }>(sql`
      select job_name, to_char(last_run_at, 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as last_run_at, last_run_result from cron_logs`),

    rows<{ d30: number; paid: number; total: number; by_admin: number; median_days: number | null }>(sql`
      select count(*) filter (where deleted_at >= now() - interval '30 days')::int as d30,
             count(*) filter (where deleted_at >= now() - interval '30 days' and had_paid_subscription)::int as paid,
             count(*)::int as total,
             count(*) filter (where reason = 'admin_deleted')::int as by_admin,
             (percentile_cont(0.5) within group (order by extract(epoch from deleted_at - signed_up_at) / 86400))::float as median_days
      from deleted_accounts`),

    // How long people take to subscribe after signing up (from when subscription tracking began)
    rows<{ median_days: number | null; n: number }>(sql`
      select (percentile_cont(0.5) within group (order by extract(epoch from e.created_at - u.created_at) / 86400))::float as median_days,
             count(e.id)::int as n
      from subscription_events e join users u on u.email = e.user_email where e.type = 'subscribed'`),
  ])

  const funnelMap = (list: { event: string; users: number; events: number }[]) =>
    FUNNEL_STEPS.map(step => {
      const r = list.find(x => x.event === step)
      return { step, users: r?.users ?? 0, events: r?.events ?? 0 }
    })

  const now = Date.now()
  const logs = new Map(cron.map(c => [c.job_name, c]))
  const jobs = CRON_JOBS.map(job => {
    const row = logs.get(job.name)
    const lastRunAt = row ? new Date(row.last_run_at) : null
    const ageHours = lastRunAt ? (now - lastRunAt.getTime()) / 3_600_000 : null
    const log = parseRunLog(row?.last_run_result ?? null)
    const health =
      !lastRunAt ? 'never' :
      ageHours! > job.maxGapHours ? 'overdue' :
      log?.outcome ?? 'ok'
    return {
      name: job.name, label: job.label, schedule: job.schedule,
      lastRunAt: lastRunAt?.toISOString() ?? null, health,
      ms: log?.ms ?? null, summary: log?.summary ?? {}, errors: log?.errors ?? [],
    }
  })

  const sub = (type: string) => subTotals.find(s => s.type === type) ?? { d7: 0, d30: 0, prev30: 0 }
  const failedFollowUps = failedPayments
    .sort((a, b) => new Date(b.failed_at).getTime() - new Date(a.failed_at).getTime())

  const a = attention[0]
  return {
    generatedAt: new Date().toISOString(),
    signups: signups[0],
    subscriptions: {
      subscribed: sub('subscribed'),
      canceled: sub('canceled'),
      cancelScheduled: sub('cancel_scheduled'),
      paymentFailed: sub('payment_failed'),
      planChanged: sub('plan_changed'),
    },
    weekly,
    funnel: { last30: funnelMap(funnel30), allTime: funnelMap(funnelAll) },
    failedPayments: {
      people: failedFollowUps.length,
      recovered: failedFollowUps.filter(f => f.recovered).length,
      list: failedFollowUps.slice(0, 12),
    },
    cancelReasons,
    cohorts,
    email: {
      types: emailTypes,
      trackingEnabled: (emailTracking[0]?.opened ?? 0) + (emailTracking[0]?.clicked ?? 0) > 0,
    },
    attention: {
      pendingReports: (a?.story_reports ?? 0) + (a?.review_reports ?? 0),
      newFeedback: a?.feedback ?? 0,
      failingJobs: jobs.filter(j => j.health === 'fail' || j.health === 'overdue').length,
    },
    deletions: deletions[0],
    subscribeSpeed: subscribeSpeed[0],
    jobs,
  }
}
