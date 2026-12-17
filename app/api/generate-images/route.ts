import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { eq, inArray } from 'drizzle-orm'
import { authOptions } from '@/lib/auth'
import { db } from '@/lib/db'
import { adventures, nodes } from '@/lib/schema'
import type { Adventure } from '@/lib/schema'
import { generateSceneImage, isContentPolicyError } from '@/lib/generateImage'
import { canGenerateImages } from '@/lib/subscription'
import { imageAllowance, recordImageGenerated } from '@/lib/imageLimit'

export const maxDuration = 60

export async function POST() {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    if (!await canGenerateImages(session.user.email)) {
      return NextResponse.json({ error: 'AI image generation requires a monthly subscription' }, { status: 403 })
    }

    const userAdventures = await db
      .select({ id: adventures.id, audience: adventures.audience, imageStyle: adventures.imageStyle })
      .from(adventures)
      .where(eq(adventures.userEmail, session.user.email))

    if (userAdventures.length === 0) return NextResponse.json({ processed: 0 })

    const adventureIds = userAdventures.map(a => a.id)

    const allNodes = await db
      .select()
      .from(nodes)
      .where(inArray(nodes.adventureId, adventureIds))

    const pending = allNodes.filter(
      n => n.status === 'completed' && !n.imageUrl && (n.title || n.content).trim()
    )

    const adventureMap = new Map(userAdventures.map(a => [a.id, a]))

    // The automatic fill-in shares the daily allowance; scenes past it wait for a later visit
    const { left } = await imageAllowance(session.user.email)
    if (left < 1) return NextResponse.json({ processed: 0, limited: true })

    // Process sequentially to avoid overwhelming the HF API
    let processed = 0
    for (const node of pending.slice(0, left)) {
      try {
        const adventure = adventureMap.get(node.adventureId)
        const imageUrl = await generateSceneImage(node.title, node.content, adventure?.audience ?? 'all', undefined, adventure?.imageStyle)
        await db.update(nodes).set({ imageUrl, imageCredit: null }).where(eq(nodes.id, node.id))
        await recordImageGenerated(session.user.email, 'scene')
        processed++
      } catch (e) {
        if (isContentPolicyError(e)) console.warn(`Image skipped for node ${node.id}: flagged by the provider's content filter`)
        else console.error(`Failed to generate image for node ${node.id}:`, e)
      }
    }

    // limited: some scenes are still waiting because the day's images ran out
    return NextResponse.json({ processed, limited: pending.length > left })
  } catch (e) {
    return NextResponse.json({ error: 'Batch generation failed' }, { status: 500 })
  }
}
