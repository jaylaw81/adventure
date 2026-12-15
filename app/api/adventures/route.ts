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

const ORIGINAL_OWNER = 'jaylaw81@gmail.com'

// ── Template definitions ────────────────────────────────────────────────────

type NodeDef = {
  key: string
  title: string
  content: string
  nodeType: 'start' | 'scene' | 'ending'
  positionX: number
  positionY: number
  phase: number // used for chapter assignment
}

type ChoiceDef = {
  from: string
  to: string
  label: string
  order: number
}

type TemplateDef = { nodes: NodeDef[]; choices: ChoiceDef[]; maxPhase: number }

const TEMPLATES: Record<string, TemplateDef> = {
  small: {
    maxPhase: 2,
    nodes: [
      { key: 'start', title: 'The Beginning', content: 'Your story starts here. Set the scene and introduce the world your reader is about to step into.', nodeType: 'start', positionX: 350, positionY: 80, phase: 0 },
      { key: 'sceneA', title: 'A Fork in the Road', content: 'Describe what the reader encounters on this path. What challenges or discoveries await them?', nodeType: 'scene', positionX: 150, positionY: 280, phase: 1 },
      { key: 'sceneB', title: 'An Unexpected Turn', content: 'This path takes a different direction. Paint the atmosphere and what makes this route unique.', nodeType: 'scene', positionX: 550, positionY: 280, phase: 1 },
      { key: 'endA', title: 'A Bright Conclusion', content: 'Bring this storyline to a satisfying close. What did the reader earn or discover by coming this way?', nodeType: 'ending', positionX: 150, positionY: 480, phase: 2 },
      { key: 'endB', title: 'A Bittersweet End', content: 'Every path has consequences. Show the reader what their choices ultimately led to.', nodeType: 'ending', positionX: 550, positionY: 480, phase: 2 },
    ],
    choices: [
      { from: 'start', to: 'sceneA', label: 'Take the safer path', order: 0 },
      { from: 'start', to: 'sceneB', label: 'Risk the unknown', order: 1 },
      { from: 'sceneA', to: 'endA', label: 'Embrace what you\'ve found', order: 0 },
      { from: 'sceneB', to: 'endB', label: 'Accept what became of you', order: 0 },
    ],
  },

  medium: {
    maxPhase: 3,
    nodes: [
      { key: 'start', title: 'The Opening', content: 'Introduce the world and the central conflict. Give the reader a reason to care about what happens next.', nodeType: 'start', positionX: 550, positionY: 60, phase: 0 },
      { key: 's1', title: 'The First Crossroads', content: 'The reader faces an early decision. Describe the environment and what each direction promises or threatens.', nodeType: 'scene', positionX: 270, positionY: 240, phase: 1 },
      { key: 's2', title: 'A Deeper Mystery', content: 'Something unexpected complicates the journey. Raise the stakes and deepen the world.', nodeType: 'scene', positionX: 830, positionY: 240, phase: 1 },
      { key: 's3', title: 'Light at the End', content: 'A sign of hope or resolution begins to appear. The reader is close to one kind of outcome.', nodeType: 'scene', positionX: 150, positionY: 440, phase: 2 },
      { key: 'e1', title: 'The Shortcut\'s Price', content: 'Some paths end quickly — not always with what was hoped for. Describe what cutting corners cost.', nodeType: 'ending', positionX: 390, positionY: 440, phase: 2 },
      { key: 's4', title: 'Into the Unknown', content: 'The reader ventures deeper. The world becomes stranger, the tension higher.', nodeType: 'scene', positionX: 710, positionY: 440, phase: 2 },
      { key: 'e2', title: 'A Surprising Twist', content: 'What seemed like one thing turns out to be another. End with a revelation that reframes the journey.', nodeType: 'ending', positionX: 950, positionY: 440, phase: 2 },
      { key: 'e3', title: 'Hard-Earned Peace', content: 'The reader who stayed the course finds a resolution worth the struggle. Describe what they\'ve won.', nodeType: 'ending', positionX: 150, positionY: 640, phase: 3 },
      { key: 'e4', title: 'Unexpected Victory', content: 'The most daring path yields the most surprising reward. What does the reader discover at the end?', nodeType: 'ending', positionX: 710, positionY: 640, phase: 3 },
    ],
    choices: [
      { from: 'start', to: 's1', label: 'Follow the familiar road', order: 0 },
      { from: 'start', to: 's2', label: 'Explore the mystery', order: 1 },
      { from: 's1', to: 's3', label: 'Stay the course', order: 0 },
      { from: 's1', to: 'e1', label: 'Take a shortcut', order: 1 },
      { from: 's2', to: 's4', label: 'Venture further', order: 0 },
      { from: 's2', to: 'e2', label: 'Uncover the truth', order: 1 },
      { from: 's3', to: 'e3', label: 'Find your peace', order: 0 },
      { from: 's4', to: 'e4', label: 'Claim your victory', order: 0 },
    ],
  },

  large: {
    maxPhase: 3,
    nodes: [
      { key: 'start', title: 'The Call to Adventure', content: 'Something extraordinary pulls the reader into action. Establish the world, the stakes, and the three directions the story can go.', nodeType: 'start', positionX: 850, positionY: 60, phase: 0 },
      { key: 's1', title: 'The Road Less Traveled', content: 'A quieter, more cautious path. Describe what the reader finds when they choose patience over boldness.', nodeType: 'scene', positionX: 300, positionY: 260, phase: 1 },
      { key: 's2', title: 'Heart of the Storm', content: 'The most dangerous and direct route. High risk, high reward — paint the chaos and the opportunity within it.', nodeType: 'scene', positionX: 850, positionY: 260, phase: 1 },
      { key: 's3', title: 'The Final Gambit', content: 'A calculated but desperate move. The reader bets everything on one plan. Show the preparation and the doubt.', nodeType: 'scene', positionX: 1400, positionY: 260, phase: 1 },
      { key: 's4', title: 'Whispers in the Dark', content: 'Something hidden reveals itself to the careful observer. Describe the secrets that patience uncovers.', nodeType: 'scene', positionX: 100, positionY: 460, phase: 2 },
      { key: 's5', title: 'A Fleeting Hope', content: 'A moment of clarity or opportunity appears briefly. The reader must decide whether to seize it.', nodeType: 'scene', positionX: 500, positionY: 460, phase: 2 },
      { key: 's6', title: 'The Eye of the Storm', content: 'A sudden stillness in the chaos — a moment to breathe, reassess, and choose the final move.', nodeType: 'scene', positionX: 650, positionY: 460, phase: 2 },
      { key: 's7', title: 'Shadows and Lies', content: 'Not everything in the storm is what it seems. Betrayal or misdirection complicates the path forward.', nodeType: 'scene', positionX: 1050, positionY: 460, phase: 2 },
      { key: 's8', title: 'The Long Road Home', content: 'The gambit requires patience to pay off. Describe the waiting, the doubt, and the slow unraveling of the plan.', nodeType: 'scene', positionX: 1200, positionY: 460, phase: 2 },
      { key: 's9', title: 'One Last Stand', content: 'Everything comes down to this moment. The reader commits fully — describe the confrontation or climax.', nodeType: 'scene', positionX: 1600, positionY: 460, phase: 2 },
      { key: 'e1', title: 'Quiet Victory', content: 'The patient path leads to a subtle but lasting triumph. What did the reader preserve by choosing caution?', nodeType: 'ending', positionX: 100, positionY: 660, phase: 3 },
      { key: 'e2', title: 'A Pyrrhic Win', content: 'Success came, but at a price. Describe what was gained and what was permanently lost along the way.', nodeType: 'ending', positionX: 500, positionY: 660, phase: 3 },
      { key: 'e3', title: 'Stalemate', content: 'The storm could not be won — only survived. The reader emerges changed but without a clear victory.', nodeType: 'ending', positionX: 650, positionY: 660, phase: 3 },
      { key: 'e4', title: 'A New Beginning', content: 'The lies are exposed and the shadows lift. The reader has earned a fresh start in a changed world.', nodeType: 'ending', positionX: 1050, positionY: 660, phase: 3 },
      { key: 'e5', title: 'The Price of Truth', content: 'The plan worked, but the cost was steep. What did the reader sacrifice to see their gambit through?', nodeType: 'ending', positionX: 1200, positionY: 660, phase: 3 },
      { key: 'e6', title: 'Legend\'s End', content: 'The last stand becomes the stuff of legend. Describe the final moment and what it meant for the world.', nodeType: 'ending', positionX: 1600, positionY: 660, phase: 3 },
    ],
    choices: [
      { from: 'start', to: 's1', label: 'Take the road less traveled', order: 0 },
      { from: 'start', to: 's2', label: 'Walk into the storm', order: 1 },
      { from: 'start', to: 's3', label: 'Play the final gambit', order: 2 },
      { from: 's1', to: 's4', label: 'Listen to the whispers', order: 0 },
      { from: 's1', to: 's5', label: 'Hold on to hope', order: 1 },
      { from: 's2', to: 's6', label: 'Navigate the eye', order: 0 },
      { from: 's2', to: 's7', label: 'Chase the shadows', order: 1 },
      { from: 's3', to: 's8', label: 'Begin the long road home', order: 0 },
      { from: 's3', to: 's9', label: 'Make one last stand', order: 1 },
      { from: 's4', to: 'e1', label: 'Claim a quiet victory', order: 0 },
      { from: 's5', to: 'e2', label: 'Accept the cost', order: 0 },
      { from: 's6', to: 'e3', label: 'Reach a stalemate', order: 0 },
      { from: 's7', to: 'e4', label: 'Begin anew', order: 0 },
      { from: 's8', to: 'e5', label: 'Uncover the truth', order: 0 },
      { from: 's9', to: 'e6', label: 'Become a legend', order: 0 },
    ],
  },
}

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
