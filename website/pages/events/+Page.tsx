import { useData } from 'vike-react/useData'
import type { EventsData } from './+data'
import { EventsListPage } from '@/pages/EventsPage'

export default function Page() {
  const { events } = useData<EventsData>()
  return <EventsListPage events={events} />
}
