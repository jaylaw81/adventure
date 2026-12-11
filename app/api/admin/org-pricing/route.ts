import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { getOrgPricingConfig, saveOrgPricingConfig, normalizeOrgPricing, validateOrgPricing } from '@/lib/orgPricing'

async function requireAdmin() {
  const session = await getServerSession(authOptions)
  return session?.user?.isAdmin ? session : null
}

// GET /api/admin/org-pricing — the organization plan settings
export async function GET() {
  if (!await requireAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  return NextResponse.json({ config: await getOrgPricingConfig() })
}

// POST /api/admin/org-pricing — save them. Applies to new purchases; existing school subscriptions keep their price and seats.
export async function POST(req: Request) {
  if (!await requireAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  let body: unknown
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Invalid body' }, { status: 400 }) }

  const config = normalizeOrgPricing(body)
  const problem = validateOrgPricing(config)
  if (problem) return NextResponse.json({ error: problem }, { status: 400 })

  await saveOrgPricingConfig(config)
  revalidatePath('/organizations')
  return NextResponse.json({ config })
}
