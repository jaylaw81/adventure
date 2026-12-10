import { and, eq, sql } from 'drizzle-orm'
import { blogPosts } from '@/lib/schema'

/**
 * A blog post is live once it is marked published and its publish date (UTC) has arrived.
 * Posts with a future date are scheduled: the blog pages revalidate every few minutes,
 * so each one appears on its own without a cron job.
 */
export const isLiveBlogPost = () => and(
  eq(blogPosts.published, true),
  sql`${blogPosts.publishedAt} <= to_char(now() at time zone 'UTC', 'YYYY-MM-DD')`,
)
