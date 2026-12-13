import { HfInference } from '@huggingface/inference'
import { uploadImageBuffer } from './blobStorage'
import { getImageStyle } from './imageStyles'

const hf = new HfInference(process.env.HUGGING_FACE_API_KEY!)

// `look` is audience styling for the standard look only; a chosen art style replaces it
const audienceConfig: Record<string, { suffix: string; look?: string; negativePrompt: string }> = {
  all: {
    suffix: ', family-friendly, wholesome, safe for children',
    look: ', colorful storybook style',
    negativePrompt: 'violence, gore, nudity, sexual content, adult themes',
  },
  teens: {
    suffix: ', appropriate for teenagers, no explicit content',
    negativePrompt: 'nudity, sexual content, graphic violence, gore',
  },
  adults: {
    suffix: ', adults only, mature themes, all characters are adults',
    negativePrompt: 'children, child, kids, kid, boy, girl, baby, infant, toddler, minor, underage, young, juvenile, teen, adolescent, youth',
  },
}

/** Prompt and negative prompt: the art style leads when one is chosen, else the standard look is used. */
export function buildPrompt(subject: { standard: string; styled: string }, audience: string, styleId?: string | null) {
  const config = audienceConfig[audience] ?? audienceConfig.all
  const style = getImageStyle(styleId)
  if (!style) return { prompt: `${subject.standard}${config.suffix}${config.look ?? ''}`, negativePrompt: config.negativePrompt }
  return {
    prompt: `${style.look}: ${subject.styled}${config.suffix}`,
    negativePrompt: style.avoid ? `${config.negativePrompt}, ${style.avoid}` : config.negativePrompt,
  }
}

export async function generateCharacterAvatar(
  name: string,
  description: string | null,
  characterType: 'hero' | 'foe',
  audience: string = 'all',
  styleId?: string | null
): Promise<string> {
  const desc = description?.trim().slice(0, 120) || ''
  const { prompt, negativePrompt } = buildPrompt(characterType === 'foe'
    ? {
        standard: `villain portrait, ${name}, ${desc}, menacing fantasy antagonist, dramatic lighting, detailed face and upper body, dark atmosphere, professional fantasy character art`,
        styled: `villain portrait, ${name}, ${desc}, menacing antagonist, face and upper body`,
      }
    : {
        standard: `character portrait, ${name}, ${desc}, RPG hero, fantasy adventure, soft dramatic lighting, detailed face and upper body, professional character illustration`,
        styled: `character portrait, ${name}, ${desc}, adventure hero, face and upper body`,
      }, audience, styleId)

  const result = await hf.textToImage({
    model: 'stabilityai/stable-diffusion-xl-base-1.0',
    inputs: prompt,
    parameters: { width: 1024, height: 1024, negative_prompt: negativePrompt },
  })

  const arrayBuf = await (result as unknown as Blob).arrayBuffer()
  const buffer = Buffer.from(arrayBuf)
  return uploadImageBuffer(buffer, 'image/jpeg', 'avatars')
}

export async function generateSceneImage(
  title: string,
  content: string,
  audience: string = 'all',
  dimensions: { width: number; height: number } = { width: 1024, height: 576 },
  styleId?: string | null
): Promise<string> {
  const text = `${title} ${content}`.trim().slice(0, 200)
  const { prompt, negativePrompt } = buildPrompt({
    standard: `cinematic illustration, vivid colors, highly detailed: ${text}`,
    styled: text,
  }, audience, styleId)

  const result = await hf.textToImage({
    model: 'stabilityai/stable-diffusion-xl-base-1.0',
    inputs: prompt,
    parameters: { ...dimensions, negative_prompt: negativePrompt },
  })

  const arrayBuf = await (result as unknown as Blob).arrayBuffer()
  const buffer = Buffer.from(arrayBuf)
  return uploadImageBuffer(buffer, 'image/jpeg', 'scenes')
}

// Storybook page illustrations: square, so they read well in either the
// left or right half of a page spread.
export async function generateStorybookPageImage(
  title: string,
  content: string,
  audience: string = 'all',
  styleId?: string | null
): Promise<string> {
  return generateSceneImage(title, content, audience, { width: 1024, height: 1024 }, styleId)
}

// Storybook cover art: portrait, book-cover proportions.
export async function generateStorybookCoverImage(
  title: string,
  description: string,
  audience: string = 'all',
  styleId?: string | null
): Promise<string> {
  const text = `${title} ${description}`.trim().slice(0, 200)
  const { prompt, negativePrompt } = buildPrompt({
    standard: `book cover art, ${text}, elegant illustrated cover, title composition, painterly, professional book cover design`,
    styled: `book cover art, ${text}, title composition`,
  }, audience, styleId)

  const result = await hf.textToImage({
    model: 'stabilityai/stable-diffusion-xl-base-1.0',
    inputs: prompt,
    parameters: { width: 768, height: 1024, negative_prompt: negativePrompt },
  })

  const arrayBuf = await (result as unknown as Blob).arrayBuffer()
  const buffer = Buffer.from(arrayBuf)
  return uploadImageBuffer(buffer, 'image/jpeg', 'covers')
}

/**
 * True when the image provider refused the prompt on content grounds (e.g. fal.ai's
 * `content_policy_violation`). The HF SDK surfaces this as a ProviderOutputError whose
 * message embeds the provider's JSON, so match on the message text.
 */
export function isContentPolicyError(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e)
  return /content_policy_violation|flagged by a content checker|nsfw content detected/i.test(msg)
}

export const CONTENT_POLICY_MESSAGE =
  "The image service won't illustrate this text because it was flagged as explicit. Try rewording the scene, or upload or draw your own image instead."
