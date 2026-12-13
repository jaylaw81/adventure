// Art styles for AI image generation. Shared by server and client code, so no imports here.
// `look` leads the prompt; `avoid` joins the negative prompt to stop the model drifting to another style.
// Looks describe a medium or era, never a living artist or a studio. There is deliberately no photo
// style: story text can name real people, and a realistic fake photo of one is a harm we don't want.

export interface ImageStyle {
  id: string
  label: string
  description: string
  look: string
  avoid?: string
}

export const IMAGE_STYLES: ImageStyle[] = [
  { id: 'watercolor', label: 'Watercolor', description: 'Soft washes and visible paper', look: 'loose watercolor painting, soft washes, wet edges, visible paper texture', avoid: 'photo, 3d render' },
  { id: 'storybook', label: 'Classic storybook', description: 'Warm, vintage picture-book art', look: 'vintage children\'s picture book illustration, gouache and colored pencil, warm gentle palette', avoid: 'photo, 3d render' },
  { id: 'comic', label: 'Comic book', description: 'Bold ink lines and halftone dots', look: 'comic book art, bold black ink outlines, halftone dots, flat dramatic colors', avoid: 'photo, 3d render, speech bubbles, text' },
  { id: 'anime', label: 'Anime', description: 'Clean lines and bright cel shading', look: 'anime style, clean line art, cel shading, detailed painted background', avoid: 'photo, 3d render' },
  { id: 'oil', label: 'Oil painting', description: 'Rich color and thick brushwork', look: 'classical oil painting, thick visible brushstrokes, rich color, chiaroscuro lighting', avoid: 'photo, 3d render, picture frame' },
  { id: 'pixel', label: 'Pixel art', description: 'Retro 16-bit game scenes', look: 'pixel art, 16-bit retro video game scene, limited palette, crisp blocky pixels', avoid: 'photo, smooth shading, blurry' },
  { id: 'ink', label: 'Pen and ink', description: 'Black-and-white crosshatching', look: 'black and white pen and ink drawing, fine crosshatching, engraving style, monochrome', avoid: 'color, photo, 3d render' },
  { id: 'clay', label: 'Claymation', description: 'Handmade stop-motion models', look: 'claymation stop-motion scene, handmade plasticine models, miniature set, soft studio lighting', avoid: 'drawing, painting, flat' },
  { id: 'papercut', label: 'Paper cutout', description: 'Layered paper with soft shadows', look: 'layered paper cutout diorama, cut paper shapes, soft shadows between layers', avoid: 'photo of people, line drawing' },
  { id: '3d', label: '3D animation', description: 'Rounded, animated-film look', look: '3D animated film still, rounded expressive characters, soft global illumination, detailed render', avoid: 'photo, drawing, flat, sketch' },
]

export function getImageStyle(id: unknown): ImageStyle | undefined {
  return IMAGE_STYLES.find(s => s.id === id)
}

/**
 * The style to generate with: the one sent with the request (null means the standard look), else the
 * story's saved one. Unknown values fall back to the standard look.
 */
export function imageStyleFor(requested: unknown, saved: string | null): string | null {
  return getImageStyle(requested === undefined ? saved : requested)?.id ?? null
}
