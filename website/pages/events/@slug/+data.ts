import { render } from 'vike/abort'
import type { PageContextServer } from 'vike/types'
import { getEvent } from '@/lib/commerce'
import type { StrapiEvent } from '@/types/strapi'

export type EventData = { event: StrapiEvent }

export async function data(pageContext: PageContextServer): Promise<EventData> {
  const event = await getEvent(pageContext.routeParams.slug).catch(() => null)
  if (!event) throw render(404, 'Event not found')
  return { event }
}
