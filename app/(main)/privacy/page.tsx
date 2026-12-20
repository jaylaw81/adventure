import type { Metadata } from 'next'
import Link from 'next/link'

const SITE_URL = 'https://www.storyquestor.com'

export const metadata: Metadata = {
  title: { absolute: 'Your Privacy Policy | StoryQuestor' },
  description: 'Privacy policy for StoryQuestor — how we collect, use, and protect your data.',
  robots: { index: true, follow: true },
  alternates: { canonical: `${SITE_URL}/privacy` },
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-8">
      <h2 className="text-xl font-bold text-gray-900 mb-3">{title}</h2>
      <div className="text-gray-600 text-sm leading-relaxed space-y-3">{children}</div>
    </section>
  )
}

export default function PrivacyPage() {
  const updated = 'December 19, 2026'

  return (
    <>
    <div className="-mt-16 h-16 w-full"
      style={{ background: 'linear-gradient(135deg, #3d0d7e 0%, #1e1040 60%, #0f172a 100%)' }}
    />
    <div className="max-w-3xl mx-auto px-6 py-12">
      <div className="mb-10">
        <h1 className="text-3xl font-extrabold text-gray-900 mb-2">Privacy Policy</h1>
        <p className="text-sm text-gray-400">Last updated: {updated}</p>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-8">

        <Section title="Overview">
          <p>
            StoryQuestor (&quot;we&quot;, &quot;our&quot;, or &quot;us&quot;) operates the website{' '}
            <a href="https://www.storyquestor.com" className="text-amber-600 hover:underline">
              www.storyquestor.com
            </a>{' '}
            (the &quot;Service&quot;). This policy explains what information we collect, how we use it, and
            your rights regarding your data. By using StoryQuestor you agree to the practices described here.
          </p>
        </Section>

        <Section title="Information We Collect">
          <p><strong>Account information</strong> — when you sign in with Google we receive your name, email address, and profile picture from your Google account. We store your email as your account identifier.</p>
          <p><strong>Payment information</strong> — if you subscribe to StoryQuestor, your payment details (card number, billing address) are collected and stored directly by Stripe. We never see or store your full card number. We store your Stripe customer ID and subscription status in our database to manage your access to the Service, along with a history of your subscription: when it starts, changes or ends, the plan and price, failed payments, and any cancellation reason or comment you give.</p>
          <p><strong>Purchases and tips</strong> — if you buy a paid chapter or a whole story, or tip a creator, Stripe processes the payment. We record what you bought or tipped, the amount, our fee, the payment status and Stripe&apos;s payment reference. Chapter purchases are linked to your account so the chapters stay unlocked for you. Tips can be sent without an account; if you are signed in, the tip is linked to your email address.</p>
          <p><strong>Creator payouts</strong> — if you set up payouts to receive tips or sell chapters, you create a Stripe Express account. Stripe collects your identity, tax and bank details directly to meet its legal obligations; we don&apos;t see or store them. We store your Stripe account ID, whether payouts are active, and the totals of what you have earned.</p>
          <p><strong>Profile information</strong> — you may optionally provide a display name. You are required to provide a date of birth so we can apply age-appropriate content filters. We store this in our database but do not share it with third parties.</p>
          <p><strong>Content you create</strong> — story titles, scene text, choices, tags, and audience settings you author on StoryQuestor are stored in our database and, if you choose to make them public, are visible to other users.</p>
          <p><strong>Usage data</strong> — we collect anonymised analytics data (pages visited, actions taken, browser and device type) via Google Analytics 4. This data is aggregated and used to improve the Service.</p>
          <p><strong>Account activity</strong> — when you&apos;re signed in, we record certain steps against your email address: reaching the free story limit, viewing the pricing or subscribe pages, and starting, completing or abandoning a checkout. This isn&apos;t anonymised, and we use it to understand why people do or don&apos;t subscribe. We also record when you last signed in and when you were last active on the site, to help us support accounts and avoid sending reminder emails to people who are already using the Service.</p>
          <p><strong>Email activity</strong> — for emails about upgrading, unfinished checkouts, failed payments and cancellations, we record against your email address whether each one was sent and delivered, whether it bounced or was marked as spam, and whether it was opened or a link in it was clicked. Opens are detected with a small invisible image in the email, and clicks by routing links through our email provider.</p>
          <p><strong>Follows and chapter alerts</strong> — we store who you follow, and which stories you have asked to hear about when a new chapter is released, so we can send you those notifications. Buying a chapter or story signs you up for that story&apos;s chapter alerts; you can turn them off on the story.</p>
          <p><strong>Story reading statistics</strong> — we count how many times each scene of a story is viewed and how many readers continue from it. These counts aren&apos;t linked to you, and creators can see the totals for their own stories. Your browser temporarily remembers the last scene you viewed so we can count this.</p>
          <p><strong>Cookies</strong> — we use session cookies to keep you signed in and analytics cookies placed by Google Analytics. No advertising cookies are set by StoryQuestor itself; however, see the Advertising section below.</p>
        </Section>

        <Section title="How We Use Your Information">
          <ul className="list-disc list-inside space-y-1">
            <li>To create and manage your account</li>
            <li>To display your stories and allow other users to read them when you make them public</li>
            <li>To unlock the chapters you have bought, and to pay creators for their tips and chapter sales</li>
            <li>To notify you, in the site and by email, when a writer you follow or a story you asked about releases a new chapter</li>
            <li>To enforce our age-based content restrictions (13+ to use the Service; 18+ for Adults Only stories)</li>
            <li>To generate scene images using the content of your scenes (sent to Hugging Face inference API; not stored by that service)</li>
            <li>To translate stories into a reader&apos;s language when they ask (the text is sent to Google Cloud Translation)</li>
            <li>To understand how the Service is used and improve it over time</li>
            <li>To send you emails about your account and subscription, and about upgrading, and to measure whether those emails are useful</li>
            <li>To serve relevant advertisements (see Advertising below)</li>
          </ul>
        </Section>

        <Section title="Third-Party Services">
          <p>We use the following third-party services that may process your data under their own privacy policies:</p>
          <ul className="list-disc list-inside space-y-2 mt-2">
            <li>
              <strong>Google Sign-In (OAuth)</strong> — handles authentication.{' '}
              <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer" className="text-amber-600 hover:underline">Google Privacy Policy</a>
            </li>
            <li>
              <strong>Google Analytics 4</strong> — collects anonymised usage statistics.{' '}
              <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer" className="text-amber-600 hover:underline">Google Privacy Policy</a>
            </li>
            <li>
              <strong>Google AdSense</strong> — serves advertisements on public pages. AdSense may use cookies to show personalised ads based on your browsing activity. You can opt out of personalised ads via{' '}
              <a href="https://www.google.com/settings/ads" target="_blank" rel="noopener noreferrer" className="text-amber-600 hover:underline">Google Ads Settings</a>.{' '}
              <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer" className="text-amber-600 hover:underline">Google Privacy Policy</a>
            </li>
            <li>
              <strong>Neon (database hosting)</strong> — our PostgreSQL database is hosted by Neon. Your data is stored on servers in the United States.{' '}
              <a href="https://neon.tech/privacy-policy" target="_blank" rel="noopener noreferrer" className="text-amber-600 hover:underline">Neon Privacy Policy</a>
            </li>
            <li>
              <strong>Hugging Face (image generation)</strong> — scene content is sent to Hugging Face&apos;s inference API to generate images. Content is not stored by Hugging Face beyond processing.{' '}
              <a href="https://huggingface.co/privacy" target="_blank" rel="noopener noreferrer" className="text-amber-600 hover:underline">Hugging Face Privacy Policy</a>
            </li>
            <li>
              <strong>Stripe (payment processing and payouts)</strong> — subscriptions, chapter purchases and tips are processed by Stripe. When you pay, you interact directly with Stripe&apos;s secure checkout. Stripe collects and stores your payment card details under their own security standards (PCI DSS). We receive a customer ID and details of your subscription and purchases from Stripe, including the plan, price, payment failures and any cancellation reason or comment, but not your card details. Creators who receive money do so through Stripe Connect, which collects their identity and bank details directly.{' '}
              <a href="https://stripe.com/privacy" target="_blank" rel="noopener noreferrer" className="text-amber-600 hover:underline">Stripe Privacy Policy</a>
            </li>
            <li>
              <strong>Google Cloud Translation</strong> — when a reader translates a story, the scene text and choices are sent to Google to be translated.{' '}
              <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer" className="text-amber-600 hover:underline">Google Privacy Policy</a>
            </li>
            <li>
              <strong>Unsplash (stock photos)</strong> — when you search for a photo in the editor, your search words are sent to Unsplash. The photographer of a photo you use is credited in your story.{' '}
              <a href="https://unsplash.com/privacy" target="_blank" rel="noopener noreferrer" className="text-amber-600 hover:underline">Unsplash Privacy Policy</a>
            </li>
            <li>
              <strong>Resend (email delivery)</strong> — sends our emails, so it receives your email address and the content of each email. It also reports delivery, opens, clicks, bounces and spam complaints back to us.{' '}
              <a href="https://resend.com/legal/privacy-policy" target="_blank" rel="noopener noreferrer" className="text-amber-600 hover:underline">Resend Privacy Policy</a>
            </li>
          </ul>
        </Section>

        <Section title="Emails">
          <p>
            You can stop promotional emails, including new-chapter emails, at any time using the unsubscribe link in those emails. We may still send essential messages about your account or payments, such as a notice that a payment failed.
          </p>
        </Section>

        <Section title="Payments and Billing">
          <p>
            Reading and browsing stories is free, and your first story is free to create. Creating more stories and using some features requires a subscription, with the billing options shown on our{' '}
            <Link href="/pricing" className="text-amber-600 hover:underline">pricing page</Link>.
            Some writers sell chapters of their stories; the first chapter of every story is free to read.
          </p>
          <p>
            When you buy a chapter or story, the payment goes to its writer through Stripe, and StoryQuestor keeps a fee. Writers see how many sales their stories have made and what they earned, but not who bought them. When you tip a creator while signed in, they see your display name or username and any note you add.
          </p>
          <p>
            Subscription payments are processed securely by Stripe. We store your Stripe customer ID and subscription status to determine your access level, and a subscription history to understand and report on our business. We do not store full card numbers or CVV codes.
          </p>
          <p>
            You may pause or cancel your subscription at any time from your{' '}
            <Link href="/profile" className="text-amber-600 hover:underline">Profile Settings</Link>.
            If you delete your account, your subscription is cancelled immediately and no further charges will be made.
          </p>
        </Section>

        <Section title="Advertising">
          <p>
            StoryQuestor displays advertisements on public-facing pages (story browsing, story reading, and informational pages) through Google AdSense. Ads are not shown on account management or story editing pages.
          </p>
          <p>
            Google AdSense may use cookies and similar technologies to serve ads based on your prior visits to StoryQuestor and other websites. You can opt out of personalised advertising by visiting{' '}
            <a href="https://www.aboutads.info" target="_blank" rel="noopener noreferrer" className="text-amber-600 hover:underline">aboutads.info</a> or{' '}
            <a href="https://www.google.com/settings/ads" target="_blank" rel="noopener noreferrer" className="text-amber-600 hover:underline">Google Ads Settings</a>.
          </p>
        </Section>

        <Section title="Children's Privacy">
          <p>
            StoryQuestor requires all users to be at least 13 years old. We do not knowingly collect personal information from children under 13. If you believe a child under 13 has created an account, please contact us immediately and we will delete it.
          </p>
          <p>
            Users aged 13–17 are restricted from accessing Adults Only content. Adult content filters are enforced based on the date of birth provided at registration.
          </p>
        </Section>

        <Section title="Data Retention">
          <p>
            We retain your account data and stories for as long as your account is active. You may delete your account at any time from your{' '}
            <Link href="/profile" className="text-amber-600 hover:underline">Profile Settings</Link>.
            Deleting your account permanently removes your profile, your stories and scenes, and your account activity and email activity records.
          </p>
          <p>We keep the following after an account is deleted:</p>
          <ul className="list-disc list-inside space-y-1 mt-1">
            <li>A record of your email address, when you signed up and deleted your account, whether you used a free trial and whether you had a paid subscription, so that free trials can&apos;t be reused and we can understand how long accounts last</li>
            <li>Your subscription history, with your email address and any cancellation comment removed</li>
            <li>Reviews you left on other people&apos;s stories, reports and feedback you sent us, invitations, and delivery records for bulk emails, some of which include your email address</li>
            <li>Tips you sent to other creators, with your email address, so their earnings records stay complete</li>
          </ul>
          <p>
            Deleting your account also removes your chapter purchases, so those chapters will no longer be unlocked, and, if you sold chapters, the sales records for your stories. Stripe keeps its own records of every payment and payout, as the law requires.
          </p>
          <p>
            To ask us to remove any of these, contact us at the address below. Stripe and Resend keep their own records under their own privacy policies.
          </p>
        </Section>

        <Section title="Your Rights">
          <p>Depending on where you live you may have the right to:</p>
          <ul className="list-disc list-inside space-y-1 mt-1">
            <li>Access the personal data we hold about you</li>
            <li>Request correction of inaccurate data</li>
            <li>Request deletion of your data (use the Delete Account feature in Profile Settings)</li>
            <li>Object to or restrict certain processing of your data</li>
            <li>Data portability</li>
          </ul>
          <p>To exercise any of these rights, or if you have questions about this policy, contact us at the address below.</p>
        </Section>

        <Section title="Changes to This Policy">
          <p>
            We may update this policy from time to time. When we do, we will update the &quot;Last updated&quot; date at the top of this page. Continued use of the Service after changes constitutes acceptance of the updated policy.
          </p>
        </Section>

        <Section title="Contact">
          <p>
            If you have any questions about this Privacy Policy, please contact us at:{' '}
            <a href="mailto:privacy@storyquestor.com" className="text-amber-600 hover:underline">
              privacy@storyquestor.com
            </a>
          </p>
        </Section>

      </div>
    </div>
    </>
  )
}
