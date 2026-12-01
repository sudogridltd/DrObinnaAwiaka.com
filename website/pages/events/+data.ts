import type { PageContextServer } from 'vike/types'
import { getUpcomingEvents } from '@/lib/commerce'
import type { StrapiEvent } from '@/types/strapi'

export type EventsData = { events: StrapiEvent[] }

export async function data(_pageContext: PageContextServer): Promise<EventsData> {
  return { events: await getUpcomingEvents().catch(() => []) }
}
