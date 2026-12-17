import { and, desc, eq, inArray } from 'drizzle-orm'
import { db } from '@/lib/db'
import { adventures, choices, nodes } from '@/lib/schema'
import { TEMPLATE_PLACEHOLDERS } from '@/lib/storyTemplates'

// Enough to be a real scene rather than a line jotted to try the editor
const OPENING_WORDS = 30
const ENDING_WORDS = 10

export type FirstStoryStepKey = 'opening' | 'choice' | 'ending' | 'prompts' | 'publish'

export interface FirstStoryStep {
  key: FirstStoryStepKey
  done: boolean
}

export interface FirstStoryProgress {
  story: { id: string; title: string; status: string }
  steps: FirstStoryStep[]
  /** Scenes still holding a template's prompt, so the step can say how many are left */
  promptsLeft: number
}

/** Words the writer wrote themselves: a template's untouched prompt counts as none. */
export function ownWords(content: string): number {
  const text = content.trim()
  if (!text || TEMPLATE_PLACEHOLDERS.has(text)) return 0
  return text.split(/\s+/).length
}

/**
 * The checklist for a writer who hasn't published anything yet, built from their most recently
 * edited story. Null once any story is public (the checklist's job is done) or before the first story.
 */
export async function getFirstStoryProgress(email: string): Promise<FirstStoryProgress | null> {
  const stories = await db
    .select({ id: adventures.id, title: adventures.title, status: adventures.status, isPublic: adventures.isPublic, createdFrom: adventures.createdFrom })
    .from(adventures)
    .where(eq(adventures.userEmail, email))
    .orderBy(desc(adventures.updatedAt))
  if (stories.length === 0 || stories.some(s => s.isPublic)) return null
  const story = stories[0]

  const [storyNodes, [choice]] = await Promise.all([
    db.select({ nodeType: nodes.nodeType, content: nodes.content })
      .from(nodes)
      .where(and(eq(nodes.adventureId, story.id), inArray(nodes.nodeType, ['start', 'scene', 'ending']))),
    db.select({ id: choices.id }).from(choices).where(eq(choices.adventureId, story.id)).limit(1),
  ])

  const opening = storyNodes.filter(n => n.nodeType === 'start').reduce((w, n) => w + ownWords(n.content), 0)
  const endingDone = storyNodes.some(n => n.nodeType === 'ending' && ownWords(n.content) >= ENDING_WORDS)
  const promptsLeft = storyNodes.filter(n => TEMPLATE_PLACEHOLDERS.has(n.content.trim())).length

  const steps: FirstStoryStep[] = [
    { key: 'opening', done: opening >= OPENING_WORDS },
    { key: 'choice', done: !!choice },
    { key: 'ending', done: endingDone },
    // Only templates leave prompts behind; a blank story has nothing to replace
    ...(story.createdFrom === 'template' || promptsLeft > 0 ? [{ key: 'prompts' as const, done: promptsLeft === 0 }] : []),
    { key: 'publish', done: false },
  ]
  return { story: { id: story.id, title: story.title, status: story.status ?? 'draft' }, steps, promptsLeft }
}
