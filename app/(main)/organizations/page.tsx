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
import WaitlistForm from './WaitlistForm'
import { INK_BG, Section, FeatureList, Steps } from '@/components/marketing/Marketing'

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
    title: 'Sign up for the Organization tier',
    desc: 'Create your organization account and set up your school or classroom profile.',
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

export default function OrganizationsPage() {
  return (
    <div className="flex flex-col">

      {/* ── Hero: the waitlist is the one action on this page ── */}
      <section className="-mt-16 px-4 sm:px-6 pt-28 sm:pt-32 pb-20 sm:pb-24" style={{ background: INK_BG }}>
        <div className="mx-auto grid max-w-6xl items-start gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16">
          <div>
            <h1
              className="font-extrabold text-white leading-[1.05]"
              style={{ fontSize: 'clamp(2.5rem, 5vw, 3.75rem)', letterSpacing: '-0.03em', textWrap: 'balance' } as React.CSSProperties}
            >
              Bring interactive storytelling to your classroom
            </h1>
            <p className="mt-6 max-w-xl text-lg text-violet-100/80 leading-relaxed">
              StoryQuestor Organizations gives educators a private, managed space to run branching story assignments, with full control over student accounts, content and sharing.
            </p>
            <p className="mt-6 text-sm text-violet-200/70">
              The Organization tier is coming soon. Join the waitlist and we&apos;ll be in touch before launch.
            </p>
          </div>
          <div className="lg:pt-2">
            <h2 className="mb-5 text-xl font-bold text-white">Join the waitlist</h2>
            <WaitlistForm />
            <p className="mt-4 text-sm text-violet-200/70">No commitment. We&apos;ll reach out when we&apos;re ready to launch.</p>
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

      <Section
        heading="Pricing"
        intro={<p>Organizations get their own tier, separate from individual subscriptions. Pricing is set before launch, and early adopters get special rates.</p>}
      >
        <p className="text-lg font-bold" style={{ color: '#1e0a3c' }}>What the Organization tier includes</p>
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
              Be the first to know
            </h2>
            <p className="mt-4 text-lg text-violet-100/80 leading-relaxed">
              We&apos;re building this for educators like you. Join the waitlist and we&apos;ll tell you as soon as the Organization tier is available. Early adopters get priority access and special pricing.
            </p>
          </div>
          <WaitlistForm />
        </div>
      </section>
    </div>
  )
}
