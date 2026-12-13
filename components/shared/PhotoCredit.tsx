import { parseImageCredit, UNSPLASH_HOME } from '@/lib/imageCredit'

/** "Photo by … on Unsplash" for images that came from Unsplash; renders nothing for any other image. */
export default function PhotoCredit({ credit, className = '' }: { credit: string | null | undefined; className?: string }) {
  const c = parseImageCredit(credit)
  if (!c) return null
  return (
    <p className={className}>
      Photo by{' '}
      <a href={c.authorUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">{c.authorName}</a>
      {' '}on{' '}
      <a href={UNSPLASH_HOME} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">Unsplash</a>
    </p>
  )
}

/** For credits laid over a picture. Position it with absolute classes; don't nest it inside another link. */
export const CREDIT_ON_IMAGE = 'absolute z-10 max-w-[calc(100%-1rem)] truncate rounded bg-black/60 px-1.5 py-0.5 text-[10px] leading-4 text-white'
