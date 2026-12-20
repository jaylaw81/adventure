import type { Metadata } from 'next'
import Link from 'next/link'

const SITE_URL = 'https://www.storyquestor.com'

export const metadata: Metadata = {
  title: { absolute: 'Terms of Service | StoryQuestor' },
  description: 'Terms of service for StoryQuestor — rules for using the platform.',
  robots: { index: true, follow: true },
  alternates: { canonical: `${SITE_URL}/terms` },
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-8">
      <h2 className="text-xl font-bold text-gray-900 mb-3">{title}</h2>
      <div className="text-gray-600 text-sm leading-relaxed space-y-3">{children}</div>
    </section>
  )
}

export default function TermsPage() {
  const updated = 'December 19, 2026'

  return (
    <>
    <div className="-mt-16 h-16 w-full"
      style={{ background: 'linear-gradient(135deg, #3d0d7e 0%, #1e1040 60%, #0f172a 100%)' }}
    />
    <div className="max-w-3xl mx-auto px-6 py-12">
      <div className="mb-10">
        <h1 className="text-3xl font-extrabold text-gray-900 mb-2">Terms of Service</h1>
        <p className="text-sm text-gray-400">Last updated: {updated}</p>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-8">

        <Section title="Acceptance of Terms">
          <p>
            By accessing or using StoryQuestor (&quot;the Service&quot;) at{' '}
            <a href="https://www.storyquestor.com" className="text-amber-600 hover:underline">www.storyquestor.com</a>,
            you agree to be bound by these Terms of Service. If you do not agree, do not use the Service.
          </p>
        </Section>

        <Section title="Eligibility">
          <p>You must be at least 13 years of age to use StoryQuestor. By creating an account, you confirm that you meet this requirement.</p>
          <p>Access to Adults Only content is restricted to users who are 18 years of age or older, as verified by the date of birth you provide at registration. You must provide an accurate date of birth.</p>
        </Section>

        <Section title="Your Account">
          <p>You are responsible for maintaining the confidentiality of your account and for all activity that occurs under it. You may only use StoryQuestor for lawful purposes and in accordance with these Terms.</p>
          <p>We reserve the right to suspend or terminate accounts that violate these Terms, without prior notice.</p>
        </Section>

        <Section title="User-Generated Content">
          <p><strong>Your content</strong> — you retain ownership of the stories, scenes, and other content you create on StoryQuestor (&quot;User Content&quot;). By publishing content on the Service, you grant us a non-exclusive, worldwide, royalty-free licence to host, display, and distribute that content as part of operating the Service.</p>
          <p><strong>Public stories</strong> — when you make a story public, it is accessible to any visitor of the Service, including unauthenticated users. You can make a story private again at any time by toggling the public setting off.</p>
          <p><strong>Prohibited content</strong> — you must not create or publish content that:</p>
          <ul className="list-disc list-inside space-y-1 mt-1">
            <li>Is illegal or promotes illegal activity</li>
            <li>Involves sexual content depicting minors</li>
            <li>Harasses, threatens, or demeans any individual or group</li>
            <li>Infringes the intellectual property rights of others</li>
            <li>Contains malware, spam, or deceptive material</li>
            <li>Is marked &quot;All Ages&quot; or &quot;Teens&quot; but contains adult content</li>
          </ul>
          <p>We reserve the right to remove any User Content that violates these Terms.</p>
        </Section>

        <Section title="Generated Images">
          <p>StoryQuestor provides an image generation feature powered by third-party models. Generated images are stored on our platform and associated with your story. You acknowledge that:</p>
          <ul className="list-disc list-inside space-y-1 mt-1">
            <li>The quality and accuracy of generated images may vary</li>
            <li>We do not guarantee the originality or intellectual property status of generated images</li>
            <li>You must not use the image generation feature to create prohibited content as defined above</li>
          </ul>
        </Section>

        <Section title="Plans and Billing">
          <p>
            <strong>Free plan</strong> — reading and browsing published stories is free and doesn&apos;t require an account. With a free account you can write and publish one story.
          </p>
          <p>
            <strong>Paid plans</strong> — StoryQuestor offers Weekly, Monthly and Yearly subscriptions. Every paid plan includes unlimited stories; Monthly and Yearly also include the features listed on our{' '}
            <Link href="/pricing" className="text-amber-600 hover:underline">pricing page</Link>, such as AI scene art and selling chapters.
          </p>
          <p>
            <strong>Billing</strong> — you are charged when you subscribe and then at the start of each week, month or year, depending on your plan. Payments are processed securely by Stripe. By subscribing, you authorise us to charge your payment method on that recurring basis until you cancel.
          </p>
          <p>
            <strong>Pausing and cancelling</strong> — you may cancel your subscription at any time from your{' '}
            <Link href="/profile" className="text-amber-600 hover:underline">Profile Settings</Link>{' '}
            via the billing portal. Cancellation takes effect at the end of your current billing period; you keep your plan until then. If you cancel, your stories are kept, and you move to the free plan.
          </p>
          <p>
            <strong>Account deletion</strong> — if you delete your account, your subscription is cancelled immediately. No refund is issued for any unused portion of the current billing period.
          </p>
          <p>
            <strong>Refunds</strong> — subscription fees are generally non-refundable. If you believe you have been charged in error, contact us at{' '}
            <a href="mailto:billing@storyquestor.com" className="text-amber-600 hover:underline">billing@storyquestor.com</a>.
          </p>
        </Section>

        <Section title="Buying Chapters and Tipping">
          <p>
            <strong>Paid chapters</strong> — some writers charge for chapters of their stories. You can buy a single chapter, or the whole story where the writer offers it, which unlocks every paid chapter, including chapters the writer releases later. You need an account to buy, and what you buy stays unlocked on that account. The first chapter of every story is free.
          </p>
          <p>
            <strong>Who you are buying from</strong> — paid chapters and tips are paid to the writer. StoryQuestor processes the payment through Stripe and keeps a fee. Writers are responsible for their stories; we don&apos;t guarantee that a story will be finished, or that future chapters will be released on any schedule.
          </p>
          <p>
            <strong>Changes and removal</strong> — a writer may edit, unpublish or delete a story you have bought, and we may remove a story that breaks these Terms. If a story you paid for is removed by us, or you were charged in error, contact us at{' '}
            <a href="mailto:billing@storyquestor.com" className="text-amber-600 hover:underline">billing@storyquestor.com</a>{' '}
            and we will review a refund. Otherwise purchases and tips are final.
          </p>
          <p>
            <strong>Account deletion</strong> — deleting your account removes access to the chapters you bought.
          </p>
        </Section>

        <Section title="Selling Chapters and Receiving Tips">
          <p>
            <strong>Eligibility</strong> — to sell chapters you need a Monthly or Yearly plan and a Stripe Express account for payouts. Anyone with payouts set up can receive tips. You must meet Stripe&apos;s requirements, including its age and identity checks, and accept the{' '}
            <a href="https://stripe.com/connect-account/legal" target="_blank" rel="noopener noreferrer" className="text-amber-600 hover:underline">Stripe Connected Account Agreement</a>.
          </p>
          <p>
            <strong>Fees</strong> — StoryQuestor keeps a platform fee on each sale and tip, currently 10%, and Stripe deducts its processing fee from your share. We will show any change to these fees before it applies to new sales. Payouts are made by Stripe to your bank on Stripe&apos;s schedule.
          </p>
          <p>
            <strong>Your responsibilities</strong> — you must own the rights to what you sell, describe it honestly, and follow the content rules in these Terms. You are responsible for any taxes on your earnings.
          </p>
          <p>
            <strong>After a sale</strong> — readers keep access to what they bought, even if you change your prices or plan. If you stop qualifying to sell, for example because you change plans or payouts stop, readers who haven&apos;t bought can&apos;t buy your paid chapters until you qualify again. If you delete your story or your account, buyers lose access to it.
          </p>
          <p>
            <strong>Refunds and disputes</strong> — we may refund a reader when a story is removed for breaking these Terms, when there was a payment error, or when the law requires it. If a reader&apos;s bank reverses a payment, the amount comes back out of your share.
          </p>
        </Section>

        <Section title="Advertising">
          <p>
            StoryQuestor displays third-party advertisements on public pages. These ads are served by Google AdSense and are subject to{' '}
            <a href="https://policies.google.com/technologies/ads" target="_blank" rel="noopener noreferrer" className="text-amber-600 hover:underline">
              Google&apos;s advertising policies
            </a>. We are not responsible for the content of third-party advertisements.
          </p>
        </Section>

        <Section title="Intellectual Property">
          <p>
            The StoryQuestor name, logo, and the platform itself (excluding User Content) are owned by us and protected by intellectual property laws. You may not reproduce, distribute, or create derivative works from any part of the platform without our express written permission.
          </p>
        </Section>

        <Section title="Disclaimer of Warranties">
          <p>
            The Service is provided &quot;as is&quot; and &quot;as available&quot; without warranties of any kind, either express or implied. We do not warrant that the Service will be uninterrupted, error-free, or free of viruses or other harmful components.
          </p>
        </Section>

        <Section title="Limitation of Liability">
          <p>
            To the fullest extent permitted by law, StoryQuestor and its operators shall not be liable for any indirect, incidental, special, or consequential damages arising from your use of or inability to use the Service, even if we have been advised of the possibility of such damages.
          </p>
        </Section>

        <Section title="Changes to These Terms">
          <p>
            We may revise these Terms at any time by updating this page. The &quot;Last updated&quot; date will reflect any changes. Continued use of the Service after changes are posted constitutes your acceptance of the revised Terms.
          </p>
        </Section>

        <Section title="Contact">
          <p>
            Questions about these Terms? Contact us at:{' '}
            <a href="mailto:legal@storyquestor.com" className="text-amber-600 hover:underline">
              legal@storyquestor.com
            </a>
          </p>
          <p>
            For privacy-related enquiries, see our{' '}
            <Link href="/privacy" className="text-amber-600 hover:underline">Privacy Policy</Link>.
          </p>
        </Section>

      </div>
    </div>
    </>
  )
}
