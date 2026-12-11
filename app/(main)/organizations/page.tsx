import type { Metadata } from 'next'
import {
  Users,
  ShieldCheck,
  Globe,
  Lock,
  LayoutDashboard,
  BookOpen,
  CheckCircle2,
} from 'lucide-react'
import { Suspense } from 'react'
import WaitlistForm from './WaitlistForm'
import OrgPlans from './OrgPlans'
import { INK_BG, Section, FeatureList, Steps, AmberButton } from '@/components/marketing/Marketing'
import { enabledOrgPlans, enabledOrgIntervals, orgPrice, formatCents, type OrgPricingConfig } from '@/lib/orgPlans'
import { getOrgPricingConfig } from '@/lib/orgPricing'

// Prices come from the admin pricing settings; saving them revalidates this page
export const revalidate = 3600

/** One-line price summary for the hero, from the cheapest plan on offer. */
function heroPriceLine(config: OrgPricingConfig): string | null {
  const plan = enabledOrgPlans(config)[0]
  if (!plan) return null
  const interval = enabledOrgIntervals(plan)[0]
  const price = orgPrice(plan, interval)!
  const per = plan.teacherLimit === 1 ? ' per teacher' : ''
  const trial = plan.trialDays > 0 ? `, with a ${plan.trialDays}-day free trial` : ''
  return `${plan.name} plans are ${formatCents(price)} a ${interval}${per}${trial}.`
}

const SITE_URL = 'https://www.storyquestor.com'

export const metadata: Metadata = {
  title: { absolute: 'Organizations — StoryQuestor for Educators & Schools' },
  description: 'Bring interactive branching stories to your classroom. Manage students, review content, and create a private space for your school.',
  alternates: { canonical: `${SITE_URL}/organizations` },
}

const features = [
  {
    icon: LayoutDashboard,
    title: 'Organization Dashboard',
    desc: 'A dedicated admin hub where you manage every student account, story, and permission from one place.',
  },
  {
    icon: Users,
    title: 'Student Invitations',
    desc: 'Invite students by email. They join your organization directly — no public sign-up flow needed.',
  },
  {
    icon: BookOpen,
    title: 'Story Review & Approval',
    desc: 'Review student stories before they go anywhere. Approve, request changes, or keep them org-only.',
  },
  {
    icon: ShieldCheck,
    title: 'Audience & Privacy Controls',
    desc: 'Decide exactly who can read each story — just your org, a password-protected link, or the public.',
  },
  {
    icon: Globe,
    title: 'Branded Organization Page',
    desc: 'A curated public-facing page showcasing your school or classroom\'s published stories.',
  },
  {
    icon: Lock,
    title: 'Password-Protected Sharing',
    desc: 'Share stories with parents, judges, or external audiences using a secure password-gated link.',
  },
]

const steps = [
  {
    number: '01',
    title: 'Choose a plan',
    desc: 'Pick Classroom or School, name your organization and check out. Classroom starts with a free trial.',
  },
  {
    number: '02',
    title: 'Invite your students',
    desc: 'Send email invitations. Students join your private space with a single click.',
  },
  {
    number: '03',
    title: 'Students create stories',
    desc: 'Your class uses the same visual editor — but in a managed, moderated environment.',
  },
  {
    number: '04',
    title: 'Review, publish, and share',
    desc: 'Approve stories, build your org page, and share finished work however you choose.',
  },
]

const orgFeatures = [
  'Visual branching story editor for all members',
  'Organization admin dashboard',
  'Student invitation & management',
  'Story review & approval workflow',
  'Audience & privacy controls',
  'Branded organization page',
  'Password-protected sharing',
  'Priority support',
]

const USE_CASES = [
  { title: 'Creative writing', body: 'Students author branching narratives and share finished work with the class.' },
  { title: 'Language arts', body: 'Use interactive stories as comprehension tools, or have students write their own.' },
  { title: 'History and social studies', body: 'Bring historical events to life through choose-your-path simulations.' },
]

export default async function OrganizationsPage() {
  const pricing = await getOrgPricingConfig()
  const heroLine = heroPriceLine(pricing)
  const maxTeachers = Math.max(...enabledOrgPlans(pricing).map(p => p.teacherLimit), 1)
  return (
    <div className="flex flex-col">

      {/* ── Hero: one action, see the plans ── */}
      <section className="-mt-16 px-4 sm:px-6 pt-28 sm:pt-32 pb-20 sm:pb-24" style={{ background: INK_BG }}>
        <div className="mx-auto max-w-6xl">
          <div className="max-w-3xl">
            <h1
              className="font-extrabold text-white leading-[1.05]"
              style={{ fontSize: 'clamp(2.5rem, 5vw, 3.75rem)', letterSpacing: '-0.03em', textWrap: 'balance' } as React.CSSProperties}
            >
              Bring interactive storytelling to your classroom
            </h1>
            <p className="mt-6 max-w-xl text-lg text-violet-100/80 leading-relaxed">
              StoryQuestor Organizations gives educators a private, managed space to run branching story assignments, with full control over student accounts, content and sharing.
            </p>
            {heroLine && <p className="mt-6 text-lg text-white">{heroLine}</p>}
            <div className="mt-8">
              <AmberButton href="#plans">See plans</AmberButton>
            </div>
          </div>
        </div>
      </section>

      <Section
        heading="Everything your classroom needs"
        intro={<p>The full StoryQuestor editor, inside a safe and structured space that you run.</p>}
      >
        <FeatureList items={features.map(f => ({ title: f.title, body: f.desc }))} />
      </Section>

      <Section heading="How it works" tint>
        <Steps items={steps.map(s => ({ title: s.title, body: s.desc }))} />
      </Section>

      <div id="plans" className="scroll-mt-20" />
      <Section
        heading="Plans"
        intro={<p>Priced per teacher, not per student, and far below a personal subscription for every student. Organizations are billed separately from personal plans.</p>}
      >
        <Suspense fallback={null}>
          <OrgPlans config={pricing} />
        </Suspense>
        <p className="mt-16 text-lg font-bold" style={{ color: '#1e0a3c' }}>What every Organization plan includes</p>
        <ul className="mt-5 grid gap-x-10 gap-y-3 border-t border-gray-200 pt-6 sm:grid-cols-2">
          {orgFeatures.map(f => (
            <li key={f} className="flex items-start gap-3 text-base text-gray-700">
              <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-violet-700" aria-hidden />
              {f}
            </li>
          ))}
        </ul>
      </Section>

      <Section
        heading="Built for every kind of classroom"
        intro={<p>A creative writing unit, a language arts class or an after-school storytelling club: Organizations adapts to how you teach.</p>}
        tint
      >
        <FeatureList items={USE_CASES} />
      </Section>

      {/* ── Closing waitlist ── */}
      <section className="px-4 sm:px-6 py-20 sm:py-24" style={{ background: INK_BG }}>
        <div className="mx-auto grid max-w-6xl items-start gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16">
          <div>
            <h2 className="text-3xl sm:text-4xl font-extrabold text-white leading-[1.1]" style={{ letterSpacing: '-0.025em' }}>
              A district, or a bigger school?
            </h2>
            <p className="mt-4 text-lg text-violet-100/80 leading-relaxed">
              Need more than {maxTeachers} teachers, or to pay by invoice or purchase order? Tell us about your school and we&apos;ll send you a quote.
            </p>
          </div>
          <WaitlistForm />
        </div>
      </section>
    </div>
  )
}
