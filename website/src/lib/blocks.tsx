import type { ReactNode } from 'react'
import { getStrapiMediaUrl } from '@/lib/strapi'

// ─── Blocks renderer ────────────────────────────────────────────────────────

function renderInlineChildren(children: unknown[]): ReactNode[] {
  return (children ?? []).map((child: unknown, i: number) => {
    const c = child as Record<string, unknown>

    if (c['type'] === 'link') {
      const url = c['url'] as string
      const linkChildren = c['children'] as unknown[] ?? []
      return (
        <a
          key={i}
          href={url}
          target={url?.startsWith('http') ? '_blank' : undefined}
          rel="noopener noreferrer"
          className="text-primary hover:underline"
        >
          {renderInlineChildren(linkChildren)}
        </a>
      )
    }

    const text = c['text'] as string
    if (!text) return null

    let node: ReactNode = text
    if (c['code']) node = <code key={`c${i}`} className="bg-secondary px-1 rounded text-sm font-mono">{node}</code>
    if (c['bold']) node = <strong key={`b${i}`}>{node}</strong>
    if (c['italic']) node = <em key={`e${i}`}>{node}</em>
    if (c['underline']) node = <u key={`u${i}`}>{node}</u>
    if (c['strikethrough']) node = <s key={`s${i}`}>{node}</s>

    return <span key={i}>{node}</span>
  })
}

export function renderBlocks(content: unknown): ReactNode {
  if (!content || !Array.isArray(content)) return null

  return content.map((block: unknown, index: number) => {
    const b = block as Record<string, unknown>
    const children = b['children'] as unknown[] ?? []

    switch (b['type']) {
      case 'paragraph': {
        return <p key={index}>{renderInlineChildren(children)}</p>
      }
      case 'heading': {
        const level = (b['level'] as number) ?? 2
        const Tag = `h${level}` as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6'
        return <Tag key={index}>{renderInlineChildren(children)}</Tag>
      }
      case 'list': {
        const ListTag = b['format'] === 'ordered' ? 'ol' : 'ul'
        return (
          <ListTag key={index}>
            {children.map((item: unknown, i: number) => {
              const it = item as Record<string, unknown>
              const itemChildren = it['children'] as unknown[] ?? []
              return <li key={i}>{renderInlineChildren(itemChildren)}</li>
            })}
          </ListTag>
        )
      }
      case 'quote': {
        return (
          <blockquote key={index} className="border-l-4 border-primary pl-4 italic my-6">
            {renderInlineChildren(children)}
          </blockquote>
        )
      }
      case 'code': {
        const code = children.map((c: unknown) => ((c as Record<string, unknown>)['text'] ?? '')).join('')
        return (
          <pre key={index} className="bg-secondary rounded-lg p-4 overflow-x-auto my-6 text-sm font-mono">
            <code>{code}</code>
          </pre>
        )
      }
      case 'image': {
        const img = b['image'] as Record<string, unknown> | undefined
        const src = getStrapiMediaUrl(img?.['url'] as string | undefined)
        const alt = (img?.['alternativeText'] as string) ?? ''
        if (!src) return null
        return (
          <figure key={index} className="my-8">
            <img src={src} alt={alt} className="w-full rounded-xl" />
            {typeof img?.['caption'] === 'string' && img['caption'] && (
              <figcaption className="text-center text-sm text-muted-foreground mt-2">
                {img['caption']}
              </figcaption>
            )}
          </figure>
        )
      }
      default:
        return null
    }
  })
}
