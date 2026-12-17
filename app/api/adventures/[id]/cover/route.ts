import { NextResponse } from 'next/server'
import { eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { adventures } from '@/lib/schema'
import { requireOwner } from '@/lib/requireOwner'
import { generateStorybookCoverImage, isContentPolicyError, CONTENT_POLICY_MESSAGE } from '@/lib/generateImage'
import { imageStyleFor } from '@/lib/imageStyles'
import { canGenerateImages } from '@/lib/subscription'
import { imageAllowance, imageLimitMessage, recordImageGenerated } from '@/lib/imageLimit'
import { readPhotoToken, reportUnsplashUse } from '@/lib/unsplash'
import { validateImageDataUrl } from '@/lib/imageValidation'
import { uploadDataUrlToBlob, deleteBlobImage } from '@/lib/blobStorage'

export const maxDuration = 60

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const owned = await requireOwner(id)
    if (owned.error) return owned.error
    if (!await canGenerateImages(owned.email)) {
      return NextResponse.json({ error: 'Cover art requires a monthly subscription' }, { status: 403 })
    }

    const body = await req.json().catch(() => ({})) as { source?: 'upload' | 'draw' | 'unsplash'; dataUrl?: string; token?: string; style?: string | null }

    let coverImageUrl: string
    let coverImageCredit: string | null = null
    if (body.source === 'upload' || body.source === 'draw') {
      const validated = validateImageDataUrl(body.dataUrl)
      if (!validated) return NextResponse.json({ error: 'Invalid image data' }, { status: 400 })
      const uploaded = await uploadDataUrlToBlob(validated, 'covers')
      if (!uploaded) return NextResponse.json({ error: 'Invalid image data' }, { status: 400 })
      coverImageUrl = uploaded
    } else if (body.source === 'unsplash') {
      const photo = readPhotoToken(body.token)
      if (!photo) return NextResponse.json({ error: 'That photo couldn\'t be used. Search again and pick another.' }, { status: 400 })
      await reportUnsplashUse(photo)
      coverImageUrl = photo.url
      coverImageCredit = JSON.stringify(photo.credit)
    } else {
      const allowance = await imageAllowance(owned.email)
      if (allowance.left < 1) return NextResponse.json({ error: imageLimitMessage(allowance.resetsAt), code: 'daily_image_limit' }, { status: 429 })
      coverImageUrl = await generateStorybookCoverImage(
        owned.adventure.title,
        owned.adventure.description ?? '',
        owned.adventure.audience ?? 'all',
        imageStyleFor(body.style, owned.adventure.imageStyle)
      )
      await recordImageGenerated(owned.email, 'cover')
    }

    await deleteBlobImage(owned.adventure.coverImageUrl)

    const [updated] = await db
      .update(adventures)
      .set({ coverImageUrl, coverImageCredit })
      .where(eq(adventures.id, id))
      .returning()

    return NextResponse.json(updated)
  } catch (e) {
    if (isContentPolicyError(e)) {
      return NextResponse.json({ error: CONTENT_POLICY_MESSAGE, code: 'content_policy' }, { status: 422 })
    }
    console.error('Cover generation failed:', e)
    return NextResponse.json({ error: 'Failed to generate cover' }, { status: 500 })
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const owned = await requireOwner(id)
    if (owned.error) return owned.error

    await deleteBlobImage(owned.adventure.coverImageUrl)

    const [updated] = await db
      .update(adventures)
      .set({ coverImageUrl: null, coverImageCredit: null })
      .where(eq(adventures.id, id))
      .returning()

    return NextResponse.json(updated)
  } catch {
    return NextResponse.json({ error: 'Failed to remove cover' }, { status: 500 })
  }
}
