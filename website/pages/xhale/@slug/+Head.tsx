import { useData } from 'vike-react/useData'
import type { ProgrammeData } from './+data'
import { strapiApiUrl } from '@/lib/strapi'

export default function Head() {
  const { programme } = useData<ProgrammeData>()
  const title = `${programme.seo?.metaTitle || programme.title}${programme.tagline ? ` — ${programme.tagline}` : ''}`
  const description = programme.seo?.metaDescription || programme.summary || ''
  // The QR share card doubles as the link preview image on WhatsApp/Facebook/X
  const image = strapiApiUrl(`/programmes/${programme.slug}/card.png`)
  return (
    <>
      <title>{title}</title>
      <meta name="description" content={description} />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      <meta property="og:image" content={image} />
      <meta property="og:url" content={`https://drobinnaawiaka.com/xhale/${programme.slug}`} />
      <meta name="twitter:image" content={image} />
    </>
  )
}
