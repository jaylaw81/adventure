import { Resend } from 'resend'
import { getPricingConfig, getMinPriceCopy } from '@/lib/pricing'
import { db } from '@/lib/db'
import { emailEvents } from '@/lib/schema'
import { formatCents as formatPlanPrice, orgPrice, orgYearCents, enabledOrgIntervals } from '@/lib/orgPlans'
import { getOrgPricingConfig } from '@/lib/orgPricing'

const resend = new Resend(process.env.RESEND_API_KEY)

const FROM = process.env.EMAIL_FROM ?? 'StoryQuestor <noreply@storyquestor.com>'
const SITE_URL = process.env.NEXTAUTH_URL ?? 'https://www.storyquestor.com'
const CANONICAL_URL = 'https://www.storyquestor.com'

const RATE_LIMIT_TRIES = 4

/**
 * Sends one email and returns its Resend ID. Every email goes through here: Resend reports a rejected
 * email in `error` instead of throwing, so calling it directly makes a failure look like a success.
 * Waits and retries when we're sending faster than Resend allows.
 */
async function sendEmail(payload: Parameters<typeof resend.emails.send>[0]): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    const { data, error } = await resend.emails.send(payload)
    if (data?.id) return data.id
    if (error?.name !== 'rate_limit_exceeded' || attempt === RATE_LIMIT_TRIES) {
      throw new Error(error?.message ?? 'Resend returned no email ID')
    }
    await new Promise(done => setTimeout(done, attempt * 1000))
  }
}

/** Gap between emails in a batch job, to stay under Resend's per-second limit. */
export const emailGap = () => new Promise(done => setTimeout(done, 600))

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
}

export async function sendWaitlistAccepted(opts: {
  to: string
  name: string | null
  inviteToken: string
  expiresAt: Date
}) {
  const { to, name, inviteToken, expiresAt } = opts
  const setupUrl = `${SITE_URL}/org/setup?token=${encodeURIComponent(inviteToken)}`
  const greeting = name ? escapeHtml(name) : 'there'
  const expiryDate = expiresAt.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })

  await sendEmail({
    from: FROM,
    to,
    replyTo: 'contact@storyquestor.com',
    subject: "You're invited to join the StoryQuestor Organization beta",
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family:sans-serif;max-width:580px;margin:0 auto;padding:32px 16px;color:#111;">
          <h1 style="font-size:22px;font-weight:800;margin-bottom:4px;">
            Story<span style="color:#f59e0b;">Questor</span>
          </h1>
          <hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0;" />

          <p style="font-size:15px;line-height:1.7;color:#1e0a3c;">Hi ${greeting},</p>
          <p style="font-size:15px;line-height:1.7;color:#1e0a3c;">
            Great news — you&apos;ve been accepted into the <strong>StoryQuestor Organization beta</strong>!
            You can now create your school or organization account and start managing stories, members, and groups.
          </p>

          <div style="margin:28px 0;padding:20px 24px;background:#faf5ff;border-radius:12px;border:1px solid #e9d5ff;">
            <p style="font-size:13px;font-weight:700;color:#6d28d9;margin:0 0 8px;">Your personal invite link</p>
            <a href="${setupUrl}"
              style="display:inline-block;padding:12px 28px;background:linear-gradient(135deg,#7c3aed,#6d28d9);color:#fff;
                     font-weight:700;font-size:15px;border-radius:10px;text-decoration:none;margin-bottom:12px;">
              Set Up My Organization
            </a>
            <p style="font-size:12px;color:#7c3aed;margin:8px 0 0;">
              This link is valid until <strong>${expiryDate}</strong> and can only be used with this email address
              (<strong>${escapeHtml(to)}</strong>). Do not share it with others.
            </p>
          </div>

          <p style="font-size:14px;font-weight:700;color:#1e0a3c;margin-bottom:8px;">How it works:</p>
          <ol style="font-size:14px;line-height:1.8;color:#374151;padding-left:20px;margin:0 0 20px;">
            <li>Click the button above to go to the setup page.</li>
            <li>Sign in or create a StoryQuestor account using <strong>${escapeHtml(to)}</strong>.</li>
            <li>Enter your organization name and complete setup.</li>
            <li>You&apos;ll immediately have access to the full Organization dashboard.</li>
          </ol>

          <p style="font-size:13px;color:#6b7280;line-height:1.6;">
            The invite link is tied specifically to <strong>${escapeHtml(to)}</strong> and cannot be used with a
            different email address. If you have any trouble, reply to this email and we&apos;ll help you out.
          </p>

          <hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0 12px;" />
          <p style="font-size:12px;color:#9ca3af;">&copy; ${new Date().getFullYear()} StoryQuestor &mdash; <a href="${SITE_URL}" style="color:#9ca3af;">${SITE_URL.replace('https://', '')}</a></p>
        </body>
      </html>
    `,
  })
}

export async function sendWaitlistDenied(opts: { to: string; name: string | null }) {
  const { to, name } = opts
  const greeting = name ? escapeHtml(name) : 'there'

  await sendEmail({
    from: FROM,
    to,
    replyTo: 'contact@storyquestor.com',
    subject: 'Update on your StoryQuestor Organization application',
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family:sans-serif;max-width:580px;margin:0 auto;padding:32px 16px;color:#111;">
          <h1 style="font-size:22px;font-weight:800;margin-bottom:4px;">
            Story<span style="color:#f59e0b;">Questor</span>
          </h1>
          <hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0;" />

          <p style="font-size:15px;line-height:1.7;color:#1e0a3c;">Hi ${greeting},</p>
          <p style="font-size:15px;line-height:1.7;color:#1e0a3c;">
            Thank you for your interest in the StoryQuestor Organization beta. After reviewing your application,
            we&apos;re not able to offer access at this time. We have limited capacity during the beta period and
            are being selective about who we onboard.
          </p>
          <p style="font-size:15px;line-height:1.7;color:#1e0a3c;">
            You&apos;re welcome to continue using StoryQuestor as an individual creator, and we may reach out again
            as the Organization tier opens up more broadly. If you have questions, just reply to this email.
          </p>

          <hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0 12px;" />
          <p style="font-size:12px;color:#9ca3af;">&copy; ${new Date().getFullYear()} StoryQuestor &mdash; <a href="${SITE_URL}" style="color:#9ca3af;">${SITE_URL.replace('https://', '')}</a></p>
        </body>
      </html>
    `,
  })
}

export async function sendSurveyReply(opts: {
  to: string
  subject: string
  message: string
  originalFeedback: { likes: string | null; dislikes: string | null; featureRequests: string | null }
}) {
  const { to, subject, message, originalFeedback } = opts

  const quoteRow = (label: string, value: string | null) =>
    value
      ? `<tr>
          <td style="padding:6px 10px;font-weight:600;color:#6d28d9;vertical-align:top;white-space:nowrap;width:130px;">${escapeHtml(label)}</td>
          <td style="padding:6px 10px;color:#374151;">${escapeHtml(value)}</td>
        </tr>`
      : ''

  await sendEmail({
    from: FROM,
    to,
    replyTo: 'contact@storyquestor.com',
    subject,
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:32px 16px;color:#111;">
          <h1 style="font-size:22px;font-weight:800;margin-bottom:4px;">
            Story<span style="color:#f59e0b;">Questor</span>
          </h1>
          <hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0;" />

          <div style="font-size:15px;line-height:1.7;color:#1e0a3c;white-space:pre-wrap;">${escapeHtml(message)}</div>

          <hr style="border:none;border-top:1px solid #e5e7eb;margin:28px 0 16px;" />

          <p style="font-size:12px;color:#9ca3af;margin-bottom:8px;">Your original feedback:</p>
          <table style="width:100%;border-collapse:collapse;font-size:13px;background:#f9fafb;border-radius:8px;overflow:hidden;">
            ${quoteRow('What you liked', originalFeedback.likes)}
            ${quoteRow('What could improve', originalFeedback.dislikes)}
            ${quoteRow('Feature requests', originalFeedback.featureRequests)}
          </table>

          <hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0 12px;" />
          <p style="font-size:12px;color:#9ca3af;">&copy; ${new Date().getFullYear()} StoryQuestor &mdash; <a href="https://www.storyquestor.com" style="color:#9ca3af;">storyquestor.com</a></p>
        </body>
      </html>
    `,
  })
}

export async function sendSurveyNotification(opts: {
  userEmail: string | null
  surveyType: string
  likes: string | null
  dislikes: string | null
  featureRequests: string | null
}) {
  const { userEmail, surveyType, likes, dislikes, featureRequests } = opts

  const row = (label: string, value: string | null) =>
    value
      ? `<tr>
          <td style="padding:10px 12px;font-weight:600;color:#6d28d9;white-space:nowrap;vertical-align:top;width:140px;">${escapeHtml(label)}</td>
          <td style="padding:10px 12px;color:#1e0a3c;line-height:1.6;">${escapeHtml(value)}</td>
        </tr>`
      : ''

  await sendEmail({
    from: FROM,
    to: 'contact@storyquestor.com',
    subject: `New survey response (${surveyType}) — StoryQuestor`,
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:32px 16px;color:#111;">
          <h1 style="font-size:22px;font-weight:800;margin-bottom:4px;">
            Story<span style="color:#f59e0b;">Questor</span>
          </h1>
          <p style="color:#6b7280;font-size:14px;margin-top:0;">New Survey Response</p>
          <hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0;" />
          <table style="width:100%;border-collapse:collapse;font-size:14px;">
            <tr>
              <td style="padding:10px 12px;font-weight:600;color:#6d28d9;white-space:nowrap;vertical-align:top;width:140px;">From</td>
              <td style="padding:10px 12px;color:#1e0a3c;">${userEmail ? escapeHtml(userEmail) : '<em style="color:#9ca3af;">anonymous</em>'}</td>
            </tr>
            <tr>
              <td style="padding:10px 12px;font-weight:600;color:#6d28d9;white-space:nowrap;vertical-align:top;width:140px;">Type</td>
              <td style="padding:10px 12px;color:#1e0a3c;">${escapeHtml(surveyType)}</td>
            </tr>
            ${row('What they like', likes)}
            ${row('What they dislike', dislikes)}
            ${row('Feature requests', featureRequests)}
          </table>
          <hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0;" />
          <p style="font-size:12px;color:#9ca3af;">&copy; ${new Date().getFullYear()} StoryQuestor</p>
        </body>
      </html>
    `,
  })
}

export async function sendAdminMessage(opts: {
  to: string
  displayName: string | null
  subject: string
  message: string
}) {
  const { to, displayName, subject, message } = opts
  const greeting = displayName ? escapeHtml(displayName) : 'there'

  await sendEmail({
    from: FROM,
    to,
    replyTo: 'contact@storyquestor.com',
    subject,
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family:sans-serif;max-width:580px;margin:0 auto;padding:32px 16px;color:#111;">
          <h1 style="font-size:22px;font-weight:800;margin-bottom:4px;">
            Story<span style="color:#f59e0b;">Questor</span>
          </h1>
          <hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0;" />

          <p style="font-size:15px;line-height:1.7;color:#1e0a3c;">Hi ${greeting},</p>
          <div style="font-size:15px;line-height:1.7;color:#1e0a3c;white-space:pre-wrap;">${escapeHtml(message)}</div>

          <hr style="border:none;border-top:1px solid #e5e7eb;margin:28px 0 12px;" />
          <p style="font-size:12px;color:#9ca3af;">
            You received this message from the StoryQuestor team. Reply directly to this email to respond.
            &copy; ${new Date().getFullYear()} StoryQuestor &mdash;
            <a href="${SITE_URL}" style="color:#9ca3af;">${SITE_URL.replace('https://', '')}</a>
          </p>
        </body>
      </html>
    `,
  })
}

export async function sendEmailBlast(opts: {
  to: string
  displayName: string | null
  subject: string
  bodyHtml: string
  unsubscribeToken: string
}): Promise<string> {
  const { to, displayName, subject, bodyHtml, unsubscribeToken } = opts
  const greeting = displayName ? escapeHtml(displayName) : 'there'
  const unsubscribeUrl = `${CANONICAL_URL}/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`

  return sendEmail({
    from: FROM,
    to,
    replyTo: 'contact@storyquestor.com',
    subject,
    headers: {
      'List-Unsubscribe': `<${unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family:sans-serif;max-width:600px;margin:0 auto;padding:32px 16px;color:#111;">
          <h1 style="font-size:22px;font-weight:800;margin-bottom:4px;">
            Story<span style="color:#f59e0b;">Questor</span>
          </h1>
          <hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0;" />

          <p style="font-size:15px;line-height:1.7;color:#1e0a3c;">Hi ${greeting},</p>

          <div style="font-size:15px;line-height:1.7;color:#1e0a3c;">${bodyHtml}</div>

          <hr style="border:none;border-top:1px solid #e5e7eb;margin:32px 0 16px;" />
          <p style="font-size:12px;color:#9ca3af;line-height:1.6;">
            You're receiving this because you have a StoryQuestor account.
            &copy; ${new Date().getFullYear()} StoryQuestor &mdash;
            <a href="${SITE_URL}" style="color:#9ca3af;">${SITE_URL.replace('https://', '')}</a>
            &nbsp;&middot;&nbsp;
            <a href="${unsubscribeUrl}" style="color:#9ca3af;">Unsubscribe</a>
          </p>
        </body>
      </html>
    `,
  })
}

export async function sendWaitlistNotification(opts: {
  email: string
  name: string | null
  school: string | null
  role: string | null
}) {
  const { email, name, school, role } = opts

  const row = (label: string, value: string | null) =>
    value
      ? `<tr>
          <td style="padding:10px 12px;font-weight:600;color:#6d28d9;white-space:nowrap;vertical-align:top;width:140px;">${escapeHtml(label)}</td>
          <td style="padding:10px 12px;color:#1e0a3c;">${escapeHtml(value)}</td>
        </tr>`
      : ''

  await sendEmail({
    from: FROM,
    to: ['contact@storyquestor.com', 'jaylaw81@gmail.com'],
    subject: 'New organization waitlist signup — StoryQuestor',
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:32px 16px;color:#111;">
          <h1 style="font-size:22px;font-weight:800;margin-bottom:4px;">
            Story<span style="color:#f59e0b;">Questor</span>
          </h1>
          <p style="color:#6b7280;font-size:14px;margin-top:0;">New Organization Waitlist Signup</p>
          <hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0;" />
          <table style="width:100%;border-collapse:collapse;font-size:14px;">
            <tr>
              <td style="padding:10px 12px;font-weight:600;color:#6d28d9;white-space:nowrap;vertical-align:top;width:140px;">Email</td>
              <td style="padding:10px 12px;color:#1e0a3c;">${escapeHtml(email)}</td>
            </tr>
            ${row('Name', name)}
            ${row('Organization', school)}
            ${row('Role', role)}
          </table>
          <div style="margin:24px 0;">
            <a href="${SITE_URL}/admin/waitlist"
              style="display:inline-block;padding:10px 22px;background:#7c3aed;color:#fff;font-weight:700;font-size:14px;border-radius:8px;text-decoration:none;">
              View in Admin
            </a>
          </div>
          <hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0;" />
          <p style="font-size:12px;color:#9ca3af;">&copy; ${new Date().getFullYear()} StoryQuestor</p>
        </body>
      </html>
    `,
  })
}

export async function sendConsentDeclined(opts: {
  to: string
  orgName: string
  memberEmail: string
}) {
  const { to, orgName, memberEmail } = opts
  await sendEmail({
    from: FROM,
    to,
    replyTo: 'contact@storyquestor.com',
    subject: `A member declined your consent form: ${escapeHtml(orgName)}`,
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:32px 16px;color:#111;">
          <h1 style="font-size:22px;font-weight:800;margin-bottom:4px;">
            Story<span style="color:#f59e0b;">Questor</span>
          </h1>
          <p style="color:#6b7280;font-size:14px;margin-top:0;">Consent Form Declined</p>
          <hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0;" />
          <p style="font-size:15px;line-height:1.7;color:#1e0a3c;">
            A member of <strong>${escapeHtml(orgName)}</strong> has declined your consent form.
          </p>
          <table style="width:100%;border-collapse:collapse;font-size:14px;margin:16px 0;">
            <tr>
              <td style="padding:10px 12px;font-weight:600;color:#6d28d9;white-space:nowrap;width:120px;">Member</td>
              <td style="padding:10px 12px;color:#1e0a3c;">${escapeHtml(memberEmail)}</td>
            </tr>
          </table>
          <p style="font-size:14px;color:#374151;line-height:1.6;">
            This member does not have access to the platform until they accept the consent form.
            You can reset their consent status from your organization's Members page.
          </p>
          <div style="margin:20px 0;">
            <a href="${SITE_URL}/org/members"
              style="display:inline-block;padding:10px 22px;background:#7c3aed;color:#fff;font-weight:700;font-size:14px;border-radius:8px;text-decoration:none;">
              View Members
            </a>
          </div>
          <hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0;" />
          <p style="font-size:12px;color:#9ca3af;">&copy; ${new Date().getFullYear()} StoryQuestor</p>
        </body>
      </html>
    `,
  })
}

/**
 * School and university addresses: US higher-ed (.edu, including subdomains like
 * student.school.edu) and US K-12 schools and districts (*.k12.<state>.us).
 */
export function isEducationEmail(email: string): boolean {
  const domain = email.trim().toLowerCase().split('@')[1] ?? ''
  return /(^|\.)[a-z0-9-]+\.edu$/.test(domain) || /\.k12\.[a-z]{2}\.us$/.test(domain)
}

/** Welcome-email section for school addresses: what organization accounts do, and a forwardable ask. */
async function educationSection(): Promise<string> {
  const orgUrl = `${CANONICAL_URL}/organizations?utm_source=email&utm_medium=welcome&utm_campaign=edu#plans`
  const classroom = (await getOrgPricingConfig()).plans.classroom
  const interval = enabledOrgIntervals(classroom)[0]
  // Plan switched off: still explain organization accounts, without a price
  const priced = classroom.enabled && interval !== undefined
  const price = priced ? formatPlanPrice(orgPrice(classroom, interval)!) : ''
  const perStudent = priced ? formatPlanPrice(Math.round((orgYearCents(classroom) ?? 0) / classroom.studentLimit)) : ''
  const trial = classroom.trialDays > 0 ? `, with a ${classroom.trialDays}-day free trial` : ''
  const per = classroom.teacherLimit === 1 ? ' per teacher' : ''
  const forwardSubject = 'StoryQuestor for our school?'
  const forwardBody = [
    'Hi,',
    '',
    "I came across StoryQuestor, a website where students write and read choose-your-own-adventure stories in the browser. It has organization accounts for schools: managed student accounts, invitations by email, and teacher review of stories before anything is shared.",
    '',
    priced
      ? `A ${classroom.name} plan is ${price} a ${interval}${per} for up to ${classroom.studentLimit} students${trial}:`
      : 'Plans and pricing for schools are here:',
    orgUrl,
  ].join('\n')
  const forwardHref = `mailto:?subject=${encodeURIComponent(forwardSubject)}&body=${encodeURIComponent(forwardBody)}`

  return `<div style="margin:28px 0;padding:20px 22px;border-radius:12px;border:1px solid #e5e7eb;background:#f9fafb;">
      <p style="font-size:15px;font-weight:700;color:#1e0a3c;margin:0 0 8px;">Using StoryQuestor at school?</p>
      <p style="font-size:14px;line-height:1.7;color:#374151;margin:0 0 12px;">
        If your class or school wants to use it, an organization account is a better fit than personal accounts:
      </p>
      <ul style="font-size:14px;line-height:1.8;color:#374151;padding-left:20px;margin:0 0 12px;">
        <li>Teachers invite and manage student accounts in one place</li>
        <li>Stories can be reviewed and approved before they&apos;re shared</li>
        <li>Privacy and audience controls, kept within your school</li>
      </ul>
      <p style="font-size:14px;line-height:1.7;color:#374151;margin:0 0 16px;">
        ${priced
          ? `A ${escapeHtml(classroom.name)} plan is <strong>${price} a ${interval}${per}</strong> for up to ${classroom.studentLimit} students
        (about ${perStudent} per student per year)${trial}.`
          : 'Schools get their own plans, billed separately from personal accounts.'}
        If you&apos;re a student, a teacher, librarian or administrator is the person to tell.
      </p>
      <a href="${orgUrl}"
        style="display:inline-block;padding:10px 20px;background:#1e0a3c;color:#ffffff;font-weight:700;font-size:14px;border-radius:8px;text-decoration:none;margin:0 8px 8px 0;">
        See school plans
      </a>
      <a href="${forwardHref}"
        style="display:inline-block;padding:9px 19px;border:1px solid #1e0a3c;color:#1e0a3c;font-weight:700;font-size:14px;border-radius:8px;text-decoration:none;margin:0 0 8px;">
        Forward to your school
      </a>
    </div>`
}

export async function sendWelcomeEmail(opts: {
  to: string
  displayName: string | null
  unsubscribeToken: string
  trialEndsAt: Date | null // null when trials are switched off in Admin → Pricing
}) {
  const { to, displayName, unsubscribeToken, trialEndsAt } = opts
  const greeting = displayName ? escapeHtml(displayName) : 'there'
  const unsubscribeUrl = `${CANONICAL_URL}/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`

  const pricing = await getPricingConfig()
  const minPriceText = getMinPriceCopy(pricing)

  const trialBox = trialEndsAt
    ? `<div style="margin:24px 0;padding:18px 22px;background:#fffbeb;border-radius:12px;border:1px solid #fde68a;">
        <p style="font-size:13px;font-weight:700;color:#92400e;margin:0 0 4px;">Your free trial has started</p>
        <p style="font-size:13px;color:#78350f;margin:0;">
          Create and publish as many stories as you like. Your trial ends on
          <strong>${trialEndsAt.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}</strong>.
          After that your first story stays free to edit, and plans start at ${minPriceText}.
        </p>
      </div>`
    : `<div style="margin:24px 0;padding:18px 22px;background:#f5f3ff;border-radius:12px;border:1px solid #ddd6fe;">
        <p style="font-size:13px;font-weight:700;color:#5b21b6;margin:0 0 4px;">Your first story is free</p>
        <p style="font-size:13px;color:#4c1d95;margin:0;">
          No card needed. When you want more stories, plans start at <strong>${minPriceText}</strong>.
          Cancel anytime. Know someone who'd love it?
          Invite them and earn a free week when they subscribe.
        </p>
      </div>`

  await sendEmail({
    from: FROM,
    to,
    replyTo: 'contact@storyquestor.com',
    subject: 'Welcome to StoryQuestor — start your first story',
    headers: {
      'List-Unsubscribe': `<${unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family:sans-serif;max-width:580px;margin:0 auto;padding:32px 16px;color:#111;">
          <h1 style="font-size:22px;font-weight:800;margin-bottom:4px;">
            Story<span style="color:#f59e0b;">Questor</span>
          </h1>
          <hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0;" />

          <p style="font-size:15px;line-height:1.7;color:#1e0a3c;">Hi ${greeting},</p>
          <p style="font-size:15px;line-height:1.7;color:#1e0a3c;">
            Welcome to StoryQuestor! You can create branching choose-your-own-adventure stories
            where every reader choice leads somewhere different.
          </p>

          ${trialBox}

          <p style="font-size:14px;font-weight:700;color:#1e0a3c;margin-bottom:8px;">Here's what you can do:</p>
          <ul style="font-size:14px;line-height:1.9;color:#374151;padding-left:20px;margin:0 0 24px;">
            <li>Build stories with ${trialEndsAt ? 'a visual node canvas or a linear block editor' : 'a simple block editor'}</li>
            <li>Add scenes, branching choices, images, and ambient sound</li>
            <li>Share a link so anyone can read your story for free</li>
            <li>Publish to the public explore page to reach new readers</li>
          </ul>

          <a href="${CANONICAL_URL}/create"
            style="display:inline-block;padding:13px 30px;background:linear-gradient(135deg,#f59e0b,#f97316);
                   color:#1a1a1a;font-weight:700;font-size:15px;border-radius:10px;text-decoration:none;">
            Start your first story
          </a>

          ${isEducationEmail(to) ? await educationSection() : ''}

          <p style="font-size:13px;color:#6b7280;line-height:1.6;margin-top:24px;">
            Questions? Just reply to this email — we read everything.
          </p>

          <hr style="border:none;border-top:1px solid #e5e7eb;margin:28px 0 12px;" />
          <p style="font-size:12px;color:#9ca3af;line-height:1.6;">
            &copy; ${new Date().getFullYear()} StoryQuestor &mdash;
            <a href="${CANONICAL_URL}" style="color:#9ca3af;">storyquestor.com</a>
            &nbsp;&middot;&nbsp;
            <a href="${unsubscribeUrl}" style="color:#9ca3af;">Unsubscribe</a>
          </p>
        </body>
      </html>
    `,
  })
}

export async function sendFriendInviteEmail(opts: {
  to: string
  inviterName: string
  token: string
}) {
  const { to, inviterName, token } = opts
  const inviteUrl = `${CANONICAL_URL}/invite/${encodeURIComponent(token)}`
  const safeInviter = escapeHtml(inviterName)

  await sendEmail({
    from: FROM,
    to,
    replyTo: 'contact@storyquestor.com',
    subject: `${inviterName} invited you to StoryQuestor`,
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family:sans-serif;max-width:580px;margin:0 auto;padding:32px 16px;color:#111;">
          <h1 style="font-size:22px;font-weight:800;margin-bottom:4px;">
            Story<span style="color:#f59e0b;">Questor</span>
          </h1>
          <hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0;" />

          <p style="font-size:15px;line-height:1.7;color:#1e0a3c;">
            <strong>${safeInviter}</strong> thinks you'd love StoryQuestor — a platform for creating
            branching choose-your-own-adventure stories where every reader choice leads somewhere different.
          </p>

          <div style="margin:24px 0;padding:20px 24px;background:#f5f3ff;border-radius:12px;border:1px solid #ddd6fe;">
            <p style="font-size:13px;font-weight:700;color:#5b21b6;margin:0 0 8px;">You're invited</p>
            <p style="font-size:13px;color:#4c1d95;margin:0;">
              Build visual node-based stories, add branching choices, images, and ambient sound —
              then share them with the world. Your first story is free.
            </p>
          </div>

          <a href="${inviteUrl}"
            style="display:inline-block;padding:13px 30px;background:linear-gradient(135deg,#7c3aed,#6d28d9);
                   color:#fff;font-weight:700;font-size:15px;border-radius:10px;text-decoration:none;">
            Accept Invitation
          </a>

          <p style="font-size:13px;color:#6b7280;line-height:1.6;margin-top:24px;">
            This invitation was sent by ${safeInviter}. If you weren't expecting it, you can ignore this email.
          </p>

          <hr style="border:none;border-top:1px solid #e5e7eb;margin:28px 0 12px;" />
          <p style="font-size:12px;color:#9ca3af;">&copy; ${new Date().getFullYear()} StoryQuestor &mdash; <a href="${CANONICAL_URL}" style="color:#9ca3af;">storyquestor.com</a></p>
        </body>
      </html>
    `,
  })
}

export async function sendFollowRequestEmail(opts: {
  to: string
  followerName: string
  followerUsername: string | null
}) {
  const { to, followerName, followerUsername } = opts
  const settingsUrl = `${CANONICAL_URL}/profile`
  const safeName = escapeHtml(followerName)
  const handle = followerUsername ? ` (@${escapeHtml(followerUsername)})` : ''

  await sendEmail({
    from: FROM,
    to,
    replyTo: 'contact@storyquestor.com',
    subject: `${followerName} requested to follow you on StoryQuestor`,
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family:sans-serif;max-width:580px;margin:0 auto;padding:32px 16px;color:#111;">
          <h1 style="font-size:22px;font-weight:800;margin-bottom:4px;">
            Story<span style="color:#f59e0b;">Questor</span>
          </h1>
          <hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0;" />

          <p style="font-size:15px;line-height:1.7;color:#1e0a3c;">
            <strong>${safeName}</strong>${handle} requested to follow your profile on StoryQuestor.
            Your profile is private, so they'll need your approval before they can see your public stories.
          </p>

          <a href="${settingsUrl}"
            style="display:inline-block;padding:13px 30px;background:linear-gradient(135deg,#7c3aed,#6d28d9);
                   color:#fff;font-weight:700;font-size:15px;border-radius:10px;text-decoration:none;">
            Review Request
          </a>

          <p style="font-size:13px;color:#6b7280;line-height:1.6;margin-top:24px;">
            You can accept or decline this request from your Profile Settings.
          </p>

          <hr style="border:none;border-top:1px solid #e5e7eb;margin:28px 0 12px;" />
          <p style="font-size:12px;color:#9ca3af;">&copy; ${new Date().getFullYear()} StoryQuestor &mdash; <a href="${CANONICAL_URL}" style="color:#9ca3af;">storyquestor.com</a></p>
        </body>
      </html>
    `,
  })
}

export async function sendTrialExpiryReminder(opts: {
  to: string
  displayName: string | null
  trialEndsAt: Date
  unsubscribeToken: string
}) {
  const { to, displayName, trialEndsAt, unsubscribeToken } = opts
  const greeting = displayName ? escapeHtml(displayName) : 'there'
  const daysLeft = Math.max(1, Math.ceil((trialEndsAt.getTime() - Date.now()) / 86_400_000))
  const trialPricing = await getPricingConfig()
  const trialMinPrice = getMinPriceCopy(trialPricing)
  const trialDate = trialEndsAt.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
  const unsubscribeUrl = `${CANONICAL_URL}/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`

  await sendEmail({
    from: FROM,
    to,
    replyTo: 'contact@storyquestor.com',
    subject: `Your StoryQuestor trial ends in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`,
    headers: {
      'List-Unsubscribe': `<${unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family:sans-serif;max-width:580px;margin:0 auto;padding:32px 16px;color:#111;">
          <h1 style="font-size:22px;font-weight:800;margin-bottom:4px;">
            Story<span style="color:#f59e0b;">Questor</span>
          </h1>
          <hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0;" />

          <p style="font-size:15px;line-height:1.7;color:#1e0a3c;">Hi ${greeting},</p>
          <p style="font-size:15px;line-height:1.7;color:#1e0a3c;">
            Your free trial expires on <strong>${trialDate}</strong>, ${daysLeft === 1 ? 'less than a day from now' : `about ${daysLeft} days from now`}.
            After that you'll move to the free plan.
          </p>

          <div style="margin:24px 0;padding:18px 22px;background:#fef2f2;border-radius:12px;border:1px solid #fecaca;">
            <p style="font-size:13px;font-weight:700;color:#991b1b;margin:0 0 4px;">Keep full access</p>
            <p style="font-size:13px;color:#7f1d1d;margin:0;">
              On the free plan you can keep editing your first story. More stories, World Builder,
              private stories and Twine export need a subscription. Plans start at ${trialMinPrice} — cancel any time.
            </p>
          </div>

          <a href="${CANONICAL_URL}/subscribe?from=email_trial"
            style="display:inline-block;padding:13px 30px;background:linear-gradient(135deg,#f59e0b,#f97316);
                   color:#1a1a1a;font-weight:700;font-size:15px;border-radius:10px;text-decoration:none;">
            Subscribe Now
          </a>

          <p style="font-size:13px;color:#6b7280;margin-top:20px;line-height:1.6;">
            Nothing is deleted when your trial ends. Any stories beyond your first stay saved and
            readable, and you can edit them again whenever you subscribe.
          </p>

          <hr style="border:none;border-top:1px solid #e5e7eb;margin:28px 0 12px;" />
          <p style="font-size:12px;color:#9ca3af;line-height:1.6;">
            &copy; ${new Date().getFullYear()} StoryQuestor &mdash;
            <a href="${CANONICAL_URL}" style="color:#9ca3af;">storyquestor.com</a>
            &nbsp;&middot;&nbsp;
            <a href="${unsubscribeUrl}" style="color:#9ca3af;">Unsubscribe</a>
          </p>
        </body>
      </html>
    `,
  })
}

export async function sendReEngagementEmail(opts: {
  to: string
  displayName: string | null
  storyCount: number
  unsubscribeToken: string
}) {
  const { to, displayName, storyCount, unsubscribeToken } = opts
  const greeting = displayName ? escapeHtml(displayName) : 'there'
  const storyWord = storyCount === 1 ? 'story' : 'stories'
  const unsubscribeUrl = `${CANONICAL_URL}/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`

  await sendEmail({
    from: FROM,
    to,
    replyTo: 'contact@storyquestor.com',
    subject: `Your ${storyCount === 1 ? 'story is' : 'stories are'} waiting for you`,
    headers: {
      'List-Unsubscribe': `<${unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family:sans-serif;max-width:580px;margin:0 auto;padding:32px 16px;color:#111;">
          <h1 style="font-size:22px;font-weight:800;margin-bottom:4px;">
            Story<span style="color:#f59e0b;">Questor</span>
          </h1>
          <hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0;" />

          <p style="font-size:15px;line-height:1.7;color:#1e0a3c;">Hi ${greeting},</p>
          <p style="font-size:15px;line-height:1.7;color:#1e0a3c;">
            It's been a while since you've worked on your ${storyWord}. You have
            <strong>${storyCount} ${storyWord}</strong> on StoryQuestor waiting to be continued —
            or shared with the world.
          </p>
          <p style="font-size:15px;line-height:1.7;color:#1e0a3c;">
            Even finishing a single story and publishing it gives readers something to discover.
            Pick up where you left off.
          </p>

          <a href="${CANONICAL_URL}"
            style="display:inline-block;margin:8px 0 24px;padding:13px 30px;
                   background:linear-gradient(135deg,#f59e0b,#f97316);
                   color:#1a1a1a;font-weight:700;font-size:15px;border-radius:10px;text-decoration:none;">
            Continue Creating
          </a>

          <p style="font-size:13px;color:#6b7280;line-height:1.6;">
            If you've moved on, no worries — you can
            <a href="${unsubscribeUrl}" style="color:#6b7280;">unsubscribe</a> and we won't
            bother you again.
          </p>

          <hr style="border:none;border-top:1px solid #e5e7eb;margin:28px 0 12px;" />
          <p style="font-size:12px;color:#9ca3af;line-height:1.6;">
            &copy; ${new Date().getFullYear()} StoryQuestor &mdash;
            <a href="${CANONICAL_URL}" style="color:#9ca3af;">storyquestor.com</a>
            &nbsp;&middot;&nbsp;
            <a href="${unsubscribeUrl}" style="color:#9ca3af;">Unsubscribe</a>
          </p>
        </body>
      </html>
    `,
  })
}

export async function sendInactivityReminderEmail(opts: {
  to: string
  displayName: string | null
  unsubscribeToken: string
  daysSinceSignup: number
}) {
  const { to, displayName, unsubscribeToken, daysSinceSignup } = opts
  const greeting = displayName ? escapeHtml(displayName) : 'there'
  const unsubscribeUrl = `${CANONICAL_URL}/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`

  await sendEmail({
    from: FROM,
    to,
    replyTo: 'contact@storyquestor.com',
    subject: `Ready to start your story?`,
    headers: {
      'List-Unsubscribe': `<${unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family:sans-serif;max-width:580px;margin:0 auto;padding:32px 16px;color:#111;">
          <h1 style="font-size:22px;font-weight:800;margin-bottom:4px;">
            Story<span style="color:#f59e0b;">Questor</span>
          </h1>
          <hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0;" />

          <p style="font-size:15px;line-height:1.7;color:#1e0a3c;">Hi ${greeting},</p>
          <p style="font-size:15px;line-height:1.7;color:#1e0a3c;">
            You signed up for StoryQuestor ${daysSinceSignup} days ago — and we'd love to see what you create.
          </p>
          <p style="font-size:15px;line-height:1.7;color:#1e0a3c;">
            StoryQuestor lets you build branching interactive stories on a visual canvas.
            Your readers make choices that shape the ending — no coding needed.
          </p>

          <a href="${CANONICAL_URL}"
            style="display:inline-block;margin:8px 0 24px;padding:13px 30px;
                   background:linear-gradient(135deg,#f59e0b,#f97316);
                   color:#1a1a1a;font-weight:700;font-size:15px;border-radius:10px;text-decoration:none;">
            Start Creating
          </a>

          <p style="font-size:14px;line-height:1.7;color:#374151;">
            Not sure where to begin? Try the
            <a href="${CANONICAL_URL}/demo" style="color:#7c3aed;font-weight:600;">free demo</a>
            — it takes less than two minutes and shows you exactly how the editor works.
          </p>

          <p style="font-size:13px;color:#6b7280;line-height:1.6;margin-top:24px;">
            If you're not interested,
            <a href="${unsubscribeUrl}" style="color:#6b7280;">unsubscribe</a> and we won't reach out again.
          </p>

          <hr style="border:none;border-top:1px solid #e5e7eb;margin:28px 0 12px;" />
          <p style="font-size:12px;color:#9ca3af;line-height:1.6;">
            &copy; ${new Date().getFullYear()} StoryQuestor &mdash;
            <a href="${CANONICAL_URL}" style="color:#9ca3af;">storyquestor.com</a>
            &nbsp;&middot;&nbsp;
            <a href="${unsubscribeUrl}" style="color:#9ca3af;">Unsubscribe</a>
          </p>
        </body>
      </html>
    `,
  })
}

// ── Conversion lifecycle emails ─────────────────────────────────────────────
// Optional promo codes are created in the Stripe dashboard (Products → Coupons →
// Promotion codes) and named here via env vars. Checkout accepts promotion codes,
// so the email only needs to tell the reader what to type.

function promoBox(code: string | undefined, text: string | undefined): string {
  if (!code) return ''
  return `<div style="margin:24px 0;padding:18px 22px;background:#fffbeb;border-radius:12px;border:1px solid #fde68a;">
    <p style="font-size:13px;font-weight:700;color:#92400e;margin:0 0 4px;">${escapeHtml(text || 'A little something to get you started')}</p>
    <p style="font-size:13px;color:#78350f;margin:0;">
      Use code <strong style="font-family:monospace;font-size:14px;letter-spacing:0.05em;">${escapeHtml(code)}</strong> at checkout.
    </p>
  </div>`
}

function ctaButton(href: string, label: string): string {
  return `<a href="${href}"
    style="display:inline-block;margin:8px 0 24px;padding:13px 30px;background:linear-gradient(135deg,#f59e0b,#f97316);
           color:#1a1a1a;font-weight:700;font-size:15px;border-radius:10px;text-decoration:none;">
    ${label}
  </a>`
}

function lifecycleEmailHtml(body: string, unsubscribeUrl: string | null): string {
  return `
    <!DOCTYPE html>
    <html>
      <body style="font-family:sans-serif;max-width:580px;margin:0 auto;padding:32px 16px;color:#111;">
        <h1 style="font-size:22px;font-weight:800;margin-bottom:4px;">
          Story<span style="color:#f59e0b;">Questor</span>
        </h1>
        <hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0;" />
        ${body}
        <hr style="border:none;border-top:1px solid #e5e7eb;margin:28px 0 12px;" />
        <p style="font-size:12px;color:#9ca3af;line-height:1.6;">
          &copy; ${new Date().getFullYear()} StoryQuestor &mdash;
          <a href="${CANONICAL_URL}" style="color:#9ca3af;">storyquestor.com</a>
          ${unsubscribeUrl ? `&nbsp;&middot;&nbsp;<a href="${unsubscribeUrl}" style="color:#9ca3af;">Unsubscribe</a>` : ''}
        </p>
      </body>
    </html>
  `
}

const P = 'font-size:15px;line-height:1.7;color:#1e0a3c;'

type TrackedEmailType = 'upgrade_nudge' | 'checkout_reminder' | 'payment_failed' | 'cancellation' | 'win_back' | 'weekly_to_monthly'

/** Sends a lifecycle email and records it, so Resend webhooks can report opens, clicks and bounces against it. */
async function sendTracked(emailType: TrackedEmailType, payload: Parameters<typeof resend.emails.send>[0]) {
  const resendId = await sendEmail(payload)
  const recipient = Array.isArray(payload.to) ? payload.to[0] : payload.to
  await db.insert(emailEvents)
    .values({ resendId, emailType, recipient, event: 'sent' })
    .catch(err => console.error('Email event failed:', emailType, err))
}

/** Sent once to free users who've written their one free story. */
export async function sendUpgradeNudgeEmail(opts: {
  to: string
  displayName: string | null
  storyTitle: string
  unsubscribeToken: string
}) {
  const { to, displayName, storyTitle, unsubscribeToken } = opts
  const greeting = displayName ? escapeHtml(displayName) : 'there'
  const unsubscribeUrl = `${CANONICAL_URL}/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`
  const minPrice = getMinPriceCopy(await getPricingConfig())

  await sendTracked('upgrade_nudge', {
    from: FROM,
    to,
    replyTo: 'contact@storyquestor.com',
    subject: `What's next after "${storyTitle}"?`,
    headers: {
      'List-Unsubscribe': `<${unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
    html: lifecycleEmailHtml(`
      <p style="${P}">Hi ${greeting},</p>
      <p style="${P}">
        You've written <strong>${escapeHtml(storyTitle)}</strong> on StoryQuestor. That's your free story,
        and it's yours to keep sharing.
      </p>
      <p style="${P}">When you're ready for the next one, a subscription unlocks:</p>
      <ul style="font-size:14px;line-height:1.9;color:#374151;padding-left:20px;margin:0 0 8px;">
        <li>As many stories as you want, in every editor</li>
        <li>World Builder: character stats, items and foe combat</li>
        <li>Private stories, tags and audience controls</li>
        <li>Export to Twine</li>
        <li>On Monthly or Yearly: AI scene images, portraits, soundscapes and story analytics</li>
      </ul>
      ${promoBox(process.env.UPGRADE_PROMO_CODE, process.env.UPGRADE_PROMO_TEXT)}
      <p style="${P}">Plans start at ${minPrice}, and you can cancel anytime.</p>
      ${ctaButton(`${CANONICAL_URL}/subscribe?from=email_nudge`, 'See plans')}
      <p style="font-size:13px;color:#6b7280;line-height:1.6;">
        Questions? Just reply to this email. We read everything.
      </p>
    `, unsubscribeUrl),
  })
}

/**
 * One-time win-back for users whose trial ended while the editor was locked to subscribers.
 * Tells them their first story is editable again, and offers a way to unlock the rest.
 */
export async function sendWinBackEmail(opts: {
  to: string
  displayName: string | null
  storyTitle: string
  storyId: string
  unsubscribeToken: string
}) {
  const { to, displayName, storyTitle, storyId, unsubscribeToken } = opts
  const greeting = displayName ? escapeHtml(displayName) : 'there'
  const unsubscribeUrl = `${CANONICAL_URL}/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`
  const minPrice = getMinPriceCopy(await getPricingConfig())

  await sendTracked('win_back', {
    from: FROM,
    to,
    replyTo: 'contact@storyquestor.com',
    subject: `"${storyTitle}" is waiting for you`,
    headers: {
      'List-Unsubscribe': `<${unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
    html: lifecycleEmailHtml(`
      <p style="${P}">Hi ${greeting},</p>
      <p style="${P}">
        Good news: <strong>${escapeHtml(storyTitle)}</strong> is unlocked. On the free plan you can now
        keep writing and editing your first story for as long as you like. No subscription needed.
      </p>
      ${ctaButton(`${CANONICAL_URL}/edit/${storyId}`, 'Keep writing')}
      <p style="${P}">
        Want more stories, World Builder, private stories or AI scene images? Plans start at ${minPrice}.
      </p>
      ${promoBox(process.env.WINBACK_PROMO_CODE ?? process.env.UPGRADE_PROMO_CODE, process.env.WINBACK_PROMO_TEXT ?? process.env.UPGRADE_PROMO_TEXT)}
      <p style="font-size:14px;margin:0 0 24px;">
        <a href="${CANONICAL_URL}/subscribe?from=email_winback" style="color:#7c3aed;font-weight:600;">See plans</a>
      </p>
      <p style="font-size:13px;color:#6b7280;line-height:1.6;">
        Questions? Just reply to this email. We read everything.
      </p>
    `, unsubscribeUrl),
  })
}

/**
 * Sent once to a weekly subscriber after their third weekly charge: what they've paid
 * so far against the monthly price, and what monthly adds. Links to the billing tab with
 * monthly pre-selected; the switch itself needs a signed-in click, never a link.
 */
export async function sendWeeklyToMonthlyEmail(opts: {
  to: string
  displayName: string | null
  weeksPaid: number
  totalPaidCents: number
  weeklyCents: number
  monthlyCents: number
  unsubscribeToken: string
}) {
  const { to, displayName, weeksPaid, totalPaidCents, weeklyCents, monthlyCents, unsubscribeToken } = opts
  const greeting = displayName ? escapeHtml(displayName) : 'there'
  const unsubscribeUrl = `${CANONICAL_URL}/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`
  const fmt = (c: number) => `$${(c / 100).toFixed(2)}`
  const perMonthOnWeekly = Math.round(weeklyCents * 52 / 12)

  await sendTracked('weekly_to_monthly', {
    from: FROM,
    to,
    replyTo: 'contact@storyquestor.com',
    subject: 'Switch to monthly and get AI scene art',
    headers: {
      'List-Unsubscribe': `<${unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
    html: lifecycleEmailHtml(`
      <p style="${P}">Hi ${greeting},</p>
      <p style="${P}">
        Thanks for writing with StoryQuestor for the past ${weeksPaid} weeks. You've paid
        ${fmt(totalPaidCents)} so far on the weekly plan, which works out to about
        ${fmt(perMonthOnWeekly)} a month.
      </p>
      <p style="${P}">
        The monthly plan is <strong>${fmt(monthlyCents)} a month</strong>, and it adds AI scene art,
        character portraits and scene soundscapes to everything you have now.
      </p>
      ${ctaButton(`${CANONICAL_URL}/profile?tab=billing&plan=month`, 'Switch to monthly')}
      <p style="font-size:14px;color:#4b5563;line-height:1.6;margin:0 0 24px;">
        Switching takes effect right away and starts a new monthly billing period. You can switch
        back or cancel any time from your profile.
      </p>
      <p style="font-size:13px;color:#6b7280;line-height:1.6;">
        Questions? Just reply to this email. We read everything.
      </p>
    `, unsubscribeUrl),
  })
}

/** Sent when a Stripe checkout session expires without payment. */
export async function sendCheckoutReminderEmail(opts: {
  to: string
  displayName: string | null
  interval: string | null
  unsubscribeToken: string | null
}) {
  const { to, displayName, interval, unsubscribeToken } = opts
  const greeting = displayName ? escapeHtml(displayName) : 'there'
  const unsubscribeUrl = unsubscribeToken
    ? `${CANONICAL_URL}/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`
    : null
  const resumeUrl = `${CANONICAL_URL}/subscribe${interval ? `?interval=${encodeURIComponent(interval)}` : ''}`

  await sendTracked('checkout_reminder', {
    from: FROM,
    to,
    replyTo: 'contact@storyquestor.com',
    subject: 'Your StoryQuestor subscription is one step away',
    ...(unsubscribeUrl ? { headers: { 'List-Unsubscribe': `<${unsubscribeUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } } : {}),
    html: lifecycleEmailHtml(`
      <p style="${P}">Hi ${greeting},</p>
      <p style="${P}">
        You started subscribing to StoryQuestor but didn't finish checkout. No charge was made.
        If something got in the way, you can pick up where you left off.
      </p>
      ${promoBox(process.env.UPGRADE_PROMO_CODE, process.env.UPGRADE_PROMO_TEXT)}
      ${ctaButton(resumeUrl, 'Finish subscribing')}
      <p style="font-size:13px;color:#6b7280;line-height:1.6;">
        Had a problem with payment, or a question about plans? Reply to this email and we'll help.
      </p>
    `, unsubscribeUrl),
  })
}

/** Transactional: sent on the first failed renewal attempt. */
export async function sendPaymentFailedEmail(opts: { to: string; displayName: string | null }) {
  const { to, displayName } = opts
  const greeting = displayName ? escapeHtml(displayName) : 'there'

  await sendTracked('payment_failed', {
    from: FROM,
    to,
    replyTo: 'contact@storyquestor.com',
    subject: 'Action needed: your StoryQuestor payment didn’t go through',
    html: lifecycleEmailHtml(`
      <p style="${P}">Hi ${greeting},</p>
      <p style="${P}">
        We couldn't process the latest payment for your StoryQuestor subscription. This usually
        means a card expired or the bank declined the charge.
      </p>
      <p style="${P}">
        Update your card to keep your stories and features without interruption.
        We'll retry the payment automatically over the next few days.
      </p>
      ${ctaButton(`${CANONICAL_URL}/api/billing/update-payment`, 'Update payment method')}
      <p style="font-size:13px;color:#6b7280;line-height:1.6;">
        Think this is a mistake? Reply to this email and we'll look into it.
      </p>
    `, null),
  })
}

/** Sent once when a subscription ends. Asks why, and offers a way back. */
export async function sendCancellationEmail(opts: {
  to: string
  displayName: string | null
  unsubscribeToken: string | null
}) {
  const { to, displayName, unsubscribeToken } = opts
  const greeting = displayName ? escapeHtml(displayName) : 'there'
  const unsubscribeUrl = unsubscribeToken
    ? `${CANONICAL_URL}/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`
    : null

  await sendTracked('cancellation', {
    from: FROM,
    to,
    replyTo: 'contact@storyquestor.com',
    subject: 'Your StoryQuestor subscription has ended',
    ...(unsubscribeUrl ? { headers: { 'List-Unsubscribe': `<${unsubscribeUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } } : {}),
    html: lifecycleEmailHtml(`
      <p style="${P}">Hi ${greeting},</p>
      <p style="${P}">
        Your StoryQuestor subscription has ended. Thanks for writing with us. Your stories are still saved,
        and your public stories can still be read.
      </p>
      <p style="${P}">
        <strong>Would you tell us why you left?</strong> Just hit reply. Even one sentence helps us decide
        what to fix or build next.
      </p>
      ${promoBox(process.env.WINBACK_PROMO_CODE, process.env.WINBACK_PROMO_TEXT || 'If you come back')}
      ${ctaButton(`${CANONICAL_URL}/pricing`, 'Resubscribe')}
    `, unsubscribeUrl),
  })
}

export function isQuotaError(reason: unknown): boolean {
  return /(daily|monthly) email sending quota/i.test(String(reason))
}

export async function sendPasswordResetEmail(email: string, token: string) {
  // token is hex (a-f0-9 only) — safe to embed directly in a URL
  const resetUrl = `${SITE_URL}/reset-password?token=${token}`
  const safeEmail = escapeHtml(email)

  await sendEmail({
    from: FROM,
    to: email,
    subject: 'Reset your StoryQuestor password',
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family: sans-serif; max-width: 480px; margin: 0 auto; padding: 32px 16px; color: #111;">
          <h1 style="font-size: 22px; font-weight: 800; margin-bottom: 4px;">
            Story<span style="color: #f59e0b;">Questor</span>
          </h1>
          <p style="color: #6b7280; font-size: 14px; margin-top: 0;">Password Reset</p>

          <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 24px 0;" />

          <p style="font-size: 15px; line-height: 1.6;">
            We received a request to reset the password for your account (<strong>${safeEmail}</strong>).
            Click the button below to choose a new password.
          </p>

          <a href="${resetUrl}"
            style="display: inline-block; margin: 16px 0; padding: 12px 28px; background: #f59e0b; color: white;
                   font-weight: 700; font-size: 15px; border-radius: 10px; text-decoration: none;">
            Reset Password
          </a>

          <p style="font-size: 13px; color: #6b7280; line-height: 1.6;">
            This link expires in <strong>1 hour</strong>. If you didn't request a password reset,
            you can safely ignore this email — your password won't change.
          </p>

          <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 24px 0;" />
          <p style="font-size: 12px; color: #9ca3af;">
            &copy; ${new Date().getFullYear()} StoryQuestor. All rights reserved.
          </p>
        </body>
      </html>
    `,
  })
}

export async function sendPriceReductionOffer(opts: {
  to: string
  displayName: string | null
  currentAmountCents: number
  offeredAmountCents: number
  interval: string
  acceptUrl: string
  unsubscribeToken: string
}) {
  const { to, displayName, currentAmountCents, offeredAmountCents, interval, acceptUrl, unsubscribeToken } = opts
  const safeName = escapeHtml(displayName || 'there')
  const currentPrice = formatCents(currentAmountCents)
  const newPrice = formatCents(offeredAmountCents)
  const unsubUrl = `${CANONICAL_URL}/unsubscribe?token=${unsubscribeToken}`

  await sendEmail({
    from: FROM,
    to,
    subject: `Great news — you qualify for our lower ${newPrice}/${interval} subscription rate`,
    headers: {
      'List-Unsubscribe': `<${unsubUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
                     background: #f9fafb; margin: 0; padding: 0;">
          <div style="max-width: 560px; margin: 32px auto; background: white;
                      border-radius: 16px; overflow: hidden;
                      box-shadow: 0 4px 24px rgba(0,0,0,0.08);">

            <!-- Header bar -->
            <div style="height: 4px; background: linear-gradient(90deg, #f59e0b, #f97316);"></div>

            <div style="padding: 36px 40px;">
              <!-- Icon + heading -->
              <div style="text-align: center; margin-bottom: 28px;">
                <div style="display: inline-block; width: 56px; height: 56px; border-radius: 16px;
                            background: linear-gradient(135deg, #7c3aed, #f59e0b);
                            line-height: 56px; font-size: 26px; margin-bottom: 16px;">📖</div>
                <h1 style="font-size: 22px; font-weight: 800; color: #1e0a3c;
                            margin: 0 0 8px; letter-spacing: -0.02em;">
                  We've lowered our prices!
                </h1>
                <p style="font-size: 15px; color: #6b7280; margin: 0;">
                  Hi ${safeName} — as a valued subscriber, we're offering you our new lower rate.
                </p>
              </div>

              <!-- Price comparison card -->
              <div style="background: #f8fafc; border-radius: 12px; border: 1px solid #e2e8f0;
                          padding: 24px; margin: 24px 0; display: flex; align-items: center;
                          justify-content: space-between;">
                <div style="text-align: center; flex: 1;">
                  <p style="font-size: 11px; font-weight: 700; color: #94a3b8; text-transform: uppercase;
                            letter-spacing: 0.08em; margin: 0 0 6px;">Current plan</p>
                  <p style="font-size: 28px; font-weight: 800; color: #64748b;
                            margin: 0; letter-spacing: -0.02em;">${currentPrice}</p>
                  <p style="font-size: 12px; color: #94a3b8; margin: 2px 0 0;">/${interval}</p>
                </div>
                <div style="font-size: 20px; color: #a3aec0; padding: 0 16px;">→</div>
                <div style="text-align: center; flex: 1;
                            background: white; border-radius: 10px;
                            border: 2px solid #f59e0b; padding: 12px 8px;">
                  <p style="font-size: 11px; font-weight: 700; color: #d97706; text-transform: uppercase;
                            letter-spacing: 0.08em; margin: 0 0 6px;">New offer</p>
                  <p style="font-size: 28px; font-weight: 800; color: #92400e;
                            margin: 0; letter-spacing: -0.02em;">${newPrice}</p>
                  <p style="font-size: 12px; color: #b45309; margin: 2px 0 0;">/${interval}</p>
                </div>
              </div>

              <p style="font-size: 14px; color: #4b5563; line-height: 1.6; margin: 0 0 24px;">
                We've updated our subscription pricing and want to pass the savings on to you.
                Click below to switch to the new lower rate — your access stays exactly the same.
              </p>

              <!-- CTA -->
              <div style="text-align: center; margin: 28px 0;">
                <a href="${acceptUrl}"
                  style="display: inline-block; padding: 14px 32px;
                         background: linear-gradient(135deg, #f59e0b, #f97316);
                         color: #1c1917; font-weight: 800; font-size: 15px;
                         border-radius: 12px; text-decoration: none; letter-spacing: -0.01em;">
                  Accept lower price: ${newPrice}/${interval} →
                </a>
              </div>

              <p style="font-size: 13px; color: #9ca3af; text-align: center; margin: 0 0 8px;">
                This offer expires in 30 days. If you prefer to keep your current plan, you don't need to do anything.
              </p>

              <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 28px 0 20px;" />

              <p style="font-size: 12px; color: #9ca3af; text-align: center; margin: 0; line-height: 1.6;">
                &copy; ${new Date().getFullYear()} StoryQuestor &nbsp;·&nbsp;
                <a href="${unsubUrl}" style="color: #9ca3af;">Unsubscribe from emails</a>
              </p>
            </div>
          </div>
        </body>
      </html>
    `,
  })
}

function formatCents(cents: number): string {
  const d = cents / 100
  return Number.isInteger(d) ? `$${d}` : `$${d.toFixed(2)}`
}

/**
 * "New chapter" emails to a writer's followers and readers who asked for chapter alerts.
 * Sent through Resend's batch endpoint (up to 100 per call) so a large audience fits in one request.
 */
export async function sendNewChapterEmails(opts: {
  recipients: { email: string; displayName: string | null; unsubscribeToken: string | null }[]
  authorName: string
  storyTitle: string
  chapterTitle: string
  readUrl: string
}): Promise<number> {
  const { recipients, authorName, storyTitle, chapterTitle, readUrl } = opts
  const safeAuthor = escapeHtml(authorName)
  const safeStory = escapeHtml(storyTitle)
  const safeChapter = escapeHtml(chapterTitle)
  let sent = 0

  for (let i = 0; i < recipients.length; i += 100) {
    const chunk = recipients.slice(i, i + 100)
    const payloads = chunk.map(r => {
      const unsubscribeUrl = r.unsubscribeToken
        ? `${CANONICAL_URL}/unsubscribe?token=${encodeURIComponent(r.unsubscribeToken)}`
        : `${CANONICAL_URL}/profile?tab=notifications`
      const greeting = r.displayName ? escapeHtml(r.displayName) : 'there'
      return {
        from: FROM,
        to: r.email,
        replyTo: 'contact@storyquestor.com',
        subject: `New chapter of ${storyTitle}: ${chapterTitle}`,
        headers: {
          'List-Unsubscribe': `<${unsubscribeUrl}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
        html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family:sans-serif;max-width:580px;margin:0 auto;padding:32px 16px;color:#111;">
          <h1 style="font-size:22px;font-weight:800;margin-bottom:4px;">
            Story<span style="color:#f59e0b;">Questor</span>
          </h1>
          <hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0;" />

          <p style="font-size:15px;line-height:1.7;color:#1e0a3c;">Hi ${greeting},</p>
          <p style="font-size:15px;line-height:1.7;color:#1e0a3c;">
            <strong>${safeAuthor}</strong> just released a new chapter of <strong>${safeStory}</strong>:
          </p>
          <p style="font-size:18px;font-weight:700;line-height:1.5;color:#1e0a3c;margin:8px 0 20px;">${safeChapter}</p>

          <a href="${readUrl}"
            style="display:inline-block;padding:13px 30px;background:linear-gradient(135deg,#7c3aed,#6d28d9);
                   color:#fff;font-weight:700;font-size:15px;border-radius:10px;text-decoration:none;">
            Read the new chapter
          </a>

          <p style="font-size:13px;color:#6b7280;line-height:1.6;margin-top:24px;">
            You're getting this because you follow ${safeAuthor} or asked to hear about new chapters of this story.
          </p>

          <hr style="border:none;border-top:1px solid #e5e7eb;margin:28px 0 12px;" />
          <p style="font-size:12px;color:#9ca3af;line-height:1.6;">
            &copy; ${new Date().getFullYear()} StoryQuestor &mdash;
            <a href="${CANONICAL_URL}" style="color:#9ca3af;">storyquestor.com</a>
            &nbsp;&middot;&nbsp;
            <a href="${unsubscribeUrl}" style="color:#9ca3af;">Unsubscribe</a>
          </p>
        </body>
      </html>
    `,
      }
    })

    const { data, error } = await resend.batch.send(payloads)
    if (error) {
      console.error('New chapter email batch failed:', error.message)
      continue
    }
    sent += data?.data?.length ?? 0
    if (i + 100 < recipients.length) await emailGap()
  }
  return sent
}
