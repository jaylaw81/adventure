import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { isAudience } from '@/lib/audiences'
import { isNull, eq, sql } from 'drizzle-orm'
import { authOptions } from '@/lib/auth'
import { db } from '@/lib/db'
import { adventures, chapters, nodes, choices } from '@/lib/schema'
import { getAdventures } from '@/lib/queries'
import { canCreateStories, canHavePrivateStories, canGenerateImages } from '@/lib/subscription'
import { generateUniqueSlug } from '@/lib/ensureStorySlug'
import { TEMPLATES, type ChoiceDef } from '@/lib/storyTemplates'

const ORIGINAL_OWNER = 'jaylaw81@gmail.com'


// Maps a phase (0..maxPhase) to a 0-based chapter index
function phaseToChapterIndex(phase: number, maxPhase: number, chapterCount: number): number {
  if (chapterCount <= 1) return 0
  const ratio = phase / maxPhase
  return Math.min(Math.floor(ratio * chapterCount), chapterCount - 1)
}

// ── Route handlers ──────────────────────────────────────────────────────────

export async function GET() {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const email = session.user.email

    if (email === ORIGINAL_OWNER) {
      await db
        .update(adventures)
        .set({ userEmail: ORIGINAL_OWNER })
        .where(isNull(adventures.userEmail))
    }

    const all = await getAdventures(email)

    // Trial users cannot have private stories — force any private active ones to public.
    // Draft stories (status: 'draft') are intentionally private until explicitly published.
    const canPrivate = await canHavePrivateStories(email)
    if (!canPrivate) {
      const toPublish = all.filter(a => !a.isPublic && a.status === 'active')
      if (toPublish.length > 0) {
        const slugById = new Map<string, string>()
        for (const a of toPublish) {
          const slug = a.storySlug ?? await generateUniqueSlug(a.title, a.id)
          slugById.set(a.id, slug)
          await db.update(adventures).set({ isPublic: true, storySlug: slug }).where(eq(adventures.id, a.id))
        }
        return NextResponse.json(all.map(a =>
          slugById.has(a.id) ? { ...a, isPublic: true, storySlug: slugById.get(a.id) } : a
        ))
      }
    }

    return NextResponse.json(all)
  } catch {
    return NextResponse.json({ error: 'Failed to fetch adventures' }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const allowed = await canCreateStories(session.user.email)
    let isFree = false

    if (!allowed) {
      // Free tier: allow creation of exactly 1 public story using Block Builder
      const [{ storyCount }] = await db
        .select({ storyCount: sql<number>`count(*)::int` })
        .from(adventures)
        .where(eq(adventures.userEmail, session.user.email))
      if ((storyCount ?? 0) >= 1) {
        return NextResponse.json(
          { error: 'Free plan allows 1 story. Upgrade to create more.', code: 'free_tier_limit' },
          { status: 402 },
        )
      }
      isFree = true
    }

    const body = await req.json()
    const { title, description, template, chapterCount = 0, editorMode = 'node', storyType, audience } = body as {
      title: string
      description?: string
      template?: 'small' | 'medium' | 'large'
      chapterCount?: number
      editorMode?: 'node' | 'block'
      storyType?: 'path' | 'world' | 'storybook'
      audience?: string // optional: skipped on the create screen means the default, All Ages
    }

    if (!title) return NextResponse.json({ error: 'Title required' }, { status: 400 })
    if (audience !== undefined && !isAudience(audience)) return NextResponse.json({ error: 'Unknown audience' }, { status: 400 })

    // Free tier enforcement: block builder only, no world builder
    if (isFree) {
      if (storyType === 'world' || storyType === 'storybook') {
        return NextResponse.json(
          { error: 'This story type requires a subscription.', code: 'subscription_required' },
          { status: 402 },
        )
      }
      if (editorMode && editorMode !== 'block') {
        return NextResponse.json(
          { error: 'Free plan supports Block Builder only. Upgrade for Node Graph and World Builder.', code: 'free_tier_restriction' },
          { status: 402 },
        )
      }
    }

    // Storybook requires specifically a monthly plan (matches its image/sound/cover gating).
    if (storyType === 'storybook' && !await canGenerateImages(session.user.email)) {
      return NextResponse.json(
        { error: 'Storybook requires a monthly subscription.', code: 'subscription_required' },
        { status: 402 },
      )
    }

    // Storybook has no ready-made templates — the "blank story" scaffold below applies.
    const effectiveTemplate = storyType === 'storybook' ? undefined : template

    // Storybook is always Block Builder — its linear page flow has no use for a
    // freeform canvas — regardless of what the client sent.
    const effectiveEditorMode = storyType === 'storybook' ? 'block' : editorMode

    // All stories start as drafts — the author must explicitly publish to make a story
    // visible on Explore. This applies to every plan (free, trial, paid).
    const [adventure] = await db
      .insert(adventures)
      .values({
        title,
        description: description ?? '',
        userEmail: session.user.email,
        editorMode: effectiveEditorMode,
        storyType: storyType ?? null,
        ...(audience ? { audience } : {}),
        createdFrom: effectiveTemplate ? 'template' : 'blank',
        status: 'draft',
        isPublic: false,
      })
      .returning()

    const tpl = effectiveTemplate ? TEMPLATES[effectiveTemplate] : null

    if (!tpl) {
      if (effectiveEditorMode === 'block') {
        // Block editor: no chapters, just a bare start node
        await db.insert(nodes).values({
          adventureId: adventure.id,
          chapterId: null,
          title: 'Story Start',
          content: '',
          nodeType: 'start',
          positionX: 0,
          positionY: 0,
        })
      } else {
        // Node editor: one chapter + one start node
        const [chapter1] = await db
          .insert(chapters)
          .values({ adventureId: adventure.id, title: 'Chapter 1', orderIndex: 0 })
          .returning()
        await db.insert(nodes).values({
          adventureId: adventure.id,
          chapterId: chapter1.id,
          title: 'Chapter Start',
          content: '',
          nodeType: 'start',
          positionX: 100,
          positionY: 100,
        })
      }
      return NextResponse.json(adventure, { status: 201 })
    }

    // Template: create chapters (if requested), then nodes, then choices
    const resolvedChapterCount = Math.max(0, chapterCount)

    // Build chapter records
    const chapterRecords: { id: string; orderIndex: number }[] = []
    if (resolvedChapterCount >= 1) {
      const chapterNames = resolvedChapterCount <= 3
        ? ['Chapter 1', 'Chapter 2', 'Chapter 3'].slice(0, resolvedChapterCount)
        : Array.from({ length: resolvedChapterCount }, (_, i) => `Chapter ${i + 1}`)

      const inserted = await db
        .insert(chapters)
        .values(chapterNames.map((chTitle, i) => ({
          adventureId: adventure.id,
          title: chTitle,
          orderIndex: i,
        })))
        .returning()
      chapterRecords.push(...inserted.map(c => ({ id: c.id, orderIndex: c.orderIndex })))
    }

    // Insert nodes and build key→id / key→chapterIdx / key→position maps
    const keyToId = new Map<string, string>()
    const keyToChapterIdx = new Map<string, number>()
    const keyToPos = new Map<string, { x: number; y: number }>()
    for (const nodeDef of tpl.nodes) {
      let chapterId: string | null = null
      let chapterIdx = -1
      if (chapterRecords.length > 0) {
        chapterIdx = phaseToChapterIndex(nodeDef.phase, tpl.maxPhase, chapterRecords.length)
        chapterId = chapterRecords[chapterIdx]?.id ?? null
      }
      const [inserted] = await db
        .insert(nodes)
        .values({
          adventureId: adventure.id,
          chapterId,
          title: nodeDef.title,
          content: nodeDef.content,
          nodeType: nodeDef.nodeType,
          positionX: nodeDef.positionX,
          positionY: nodeDef.positionY,
        })
        .returning()
      keyToId.set(nodeDef.key, inserted.id)
      keyToChapterIdx.set(nodeDef.key, chapterIdx)
      keyToPos.set(nodeDef.key, { x: nodeDef.positionX, y: nodeDef.positionY })
    }

    // When chapters exist, replace cross-chapter choices with chapter_end nodes.
    // Group cross-chapter choices by (sourceKey, targetChapterIdx) so each
    // source→targetChapter boundary gets exactly one chapter_end node.
    const choiceInserts: {
      adventureId: string
      sourceNodeId: string
      targetNodeId: string
      label: string
      orderIndex: number
    }[] = []

    if (chapterRecords.length > 0) {
      // Separate same-chapter vs cross-chapter choices
      const sameChapter: ChoiceDef[] = []
      // key: `${fromKey}|${targetChapterIdx}`
      const crossGroups = new Map<string, { fromKey: string; targetChapterIdx: number; defs: ChoiceDef[] }>()

      for (const c of tpl.choices) {
        if (!keyToId.has(c.from) || !keyToId.has(c.to)) continue
        const srcIdx = keyToChapterIdx.get(c.from) ?? -1
        const tgtIdx = keyToChapterIdx.get(c.to) ?? -1
        if (srcIdx !== tgtIdx && srcIdx >= 0 && tgtIdx >= 0) {
          const gk = `${c.from}|${tgtIdx}`
          if (!crossGroups.has(gk)) crossGroups.set(gk, { fromKey: c.from, targetChapterIdx: tgtIdx, defs: [] })
          crossGroups.get(gk)!.defs.push(c)
        } else {
          sameChapter.push(c)
        }
      }

      // Same-chapter choices insert as normal
      for (const c of sameChapter) {
        choiceInserts.push({
          adventureId: adventure.id,
          sourceNodeId: keyToId.get(c.from)!,
          targetNodeId: keyToId.get(c.to)!,
          label: c.label,
          orderIndex: c.order,
        })
      }

      // For each cross-chapter group: create a chapter_end node, then wire choices
      for (const group of crossGroups.values()) {
        const srcPos = keyToPos.get(group.fromKey) ?? { x: 350, y: 80 }
        const targetChapterId = chapterRecords[group.targetChapterIdx]?.id ?? null
        const srcChapterIdx = keyToChapterIdx.get(group.fromKey) ?? 0
        const srcChapterId = chapterRecords[srcChapterIdx]?.id ?? null

        // Determine specific entry node (used when there's only one target)
        const targetKeys = group.defs.map(d => d.to)
        const isSingleTarget = targetKeys.length === 1
        const chapterEntryNodeId = isSingleTarget ? (keyToId.get(targetKeys[0]) ?? null) : null

        const [chEnd] = await db
          .insert(nodes)
          .values({
            adventureId: adventure.id,
            chapterId: srcChapterId,
            nextChapterId: targetChapterId,
            chapterEntryNodeId,
            title: 'End of Chapter',
            content: 'This chapter draws to a close.',
            nodeType: 'chapter_end',
            positionX: srcPos.x,
            positionY: srcPos.y + 200,
          })
          .returning()

        // source → chapter_end (one choice, first original label)
        choiceInserts.push({
          adventureId: adventure.id,
          sourceNodeId: keyToId.get(group.fromKey)!,
          targetNodeId: chEnd.id,
          label: group.defs[0].label,
          orderIndex: 0,
        })

        // When multiple targets: chapter_end → each target (branching chapter end)
        if (!isSingleTarget) {
          group.defs.forEach((d, i) => {
            choiceInserts.push({
              adventureId: adventure.id,
              sourceNodeId: chEnd.id,
              targetNodeId: keyToId.get(d.to)!,
              label: d.label,
              orderIndex: i,
            })
          })
        }
      }
    } else {
      // No chapters: insert all choices directly
      for (const c of tpl.choices) {
        if (!keyToId.has(c.from) || !keyToId.has(c.to)) continue
        choiceInserts.push({
          adventureId: adventure.id,
          sourceNodeId: keyToId.get(c.from)!,
          targetNodeId: keyToId.get(c.to)!,
          label: c.label,
          orderIndex: c.order,
        })
      }
    }

    if (choiceInserts.length > 0) {
      await db.insert(choices).values(choiceInserts)
    }

    return NextResponse.json(adventure, { status: 201 })
  } catch {
    return NextResponse.json({ error: 'Failed to create adventure' }, { status: 500 })
  }
}
