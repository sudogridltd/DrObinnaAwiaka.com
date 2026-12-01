import { useData } from 'vike-react/useData'
import type { EventData } from './+data'

export default function Head() {
  const { event } = useData<EventData>()
  const title = `${event.seo?.metaTitle || event.title} — Dr Obinna Awiaka`
  const description = event.seo?.metaDescription || event.summary || ''
  return (
    <>
      <title>{title}</title>
      <meta name="description" content={description} />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      <meta property="og:url" content={`https://drobinnaawiaka.com/events/${event.slug}`} />
    </>
  )
}
