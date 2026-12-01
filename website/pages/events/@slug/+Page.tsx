import { useData } from 'vike-react/useData'
import type { EventData } from './+data'
import { EventDetailPage } from '@/pages/EventsPage'

export default function Page() {
  const { event } = useData<EventData>()
  return <EventDetailPage event={event} />
}
