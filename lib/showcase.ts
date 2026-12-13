import { isUnsplashUrl } from '@/lib/imageCredit'
import { unstable_cache } from 'next/cache'
import { and, eq, inArray } from 'drizzle-orm'
import { db } from '@/lib/db'
import { adventures, nodes } from '@/lib/schema'

/**
 * Hand-picked scene art from public community stories, used as marketing imagery.
 * Picked by node id so nothing new reaches a marketing page without review.
 * A scene drops out on its own if its story is made private or suspended.
 */
export const SHOWCASE = {
  dragon:     '1385b53c-53b6-472c-b04f-8ec70e73e048', // The Lost Kingdom: The Sleeping Dragon
  owl:        '4a9a3eef-8b1a-4751-99ee-94511e5019ba', // The Lost Kingdom: The Whispering Forest
  map:        '29a634ee-ce44-4d72-80c4-fb64e4cb8231', // The Lost Kingdom: The Long Way Home
  castle:     '3b769f72-bcde-4ac6-82ed-eddc131face5', // The Lost Kingdom: The Crown Restored
  sage:       'c7903f37-9ec8-44a0-8b9d-c88c25659042', // The Lost Kingdom: Orindal the Cartographer
  hall:       'cdeeb5d9-e1ae-469c-abc8-f0fa5c19e671', // The Lost Kingdom: The Great Hall
  archway:    'cc685eb4-76cc-41aa-9bcb-c3f39fd9f3fc', // The Lost Kingdom: The Gates of Aelthar
  ritual:     '34113471-c1e3-42ef-90fb-76ef2c6f2355', // The Sunstone of Karath-Dur: The Ritual Chamber
  stair:      '10276fb1-0f43-40a4-b73e-bcdd13657e23', // The Sunstone of Karath-Dur: The Descending Stair
  garden:     '93cfea24-1c09-45bc-a6a3-8f0e99345982', // The Sunstone of Karath-Dur: The Crypt Garden
  sunrise:    '04848a52-c356-46cc-b0f9-baed789e9eff', // The Sunstone of Karath-Dur: The Sunstone Recovered
  vault:      '2e957d5e-5440-4e1c-a8be-a2c86d34b6be', // The Sunstone of Karath-Dur: The Treasure Vault
} as const

export type ShowcaseKey = keyof typeof SHOWCASE

export interface ShowcaseImage {
  key: ShowcaseKey
  scene: string
  imageUrl: string
  story: string
  href: string
}

const loadAll = unstable_cache(
  async () => {
    const rows = await db
      .select({
        nodeId: nodes.id,
        scene: nodes.title,
        imageUrl: nodes.imageUrl,
        storyId: adventures.id,
        story: adventures.title,
        storySlug: adventures.storySlug,
      })
      .from(nodes)
      .innerJoin(adventures, eq(adventures.id, nodes.adventureId))
      .where(and(
        inArray(nodes.id, Object.values(SHOWCASE)),
        eq(adventures.isPublic, true),
        eq(adventures.status, 'active'),
      ))
    return rows
  },
  ['marketing-showcase-v1'],
  { revalidate: 3600 },
)

/** The requested scenes, in the order asked for, skipping any that are no longer public. */
export async function getShowcase(keys: ShowcaseKey[]): Promise<ShowcaseImage[]> {
  const rows = await loadAll().catch(() => [])
  return keys.flatMap(key => {
    const r = rows.find(row => row.nodeId === SHOWCASE[key])
    if (!r?.imageUrl || isUnsplashUrl(r.imageUrl)) return [] // this shows off AI art, and has no photo credits
    return [{
      key,
      scene: r.scene,
      imageUrl: r.imageUrl,
      story: r.story,
      href: r.storySlug ? `/story/${r.storySlug}` : `/play/${r.storyId}`,
    }]
  })
}
