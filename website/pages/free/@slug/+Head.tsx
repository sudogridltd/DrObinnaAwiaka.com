import { useData } from 'vike-react/useData'
import type { FreeResourceData } from './+data'

export default function Head() {
  const { magnet } = useData<FreeResourceData>()
  const title = `${magnet.seo?.metaTitle || magnet.title} — Free from Dr Obinna Awiaka`
  const description = magnet.seo?.metaDescription || magnet.description || ''
  return (
    <>
      <title>{title}</title>
      <meta name="description" content={description} />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      <meta property="og:url" content={`https://drobinnaawiaka.com/free/${magnet.slug}`} />
    </>
  )
}
