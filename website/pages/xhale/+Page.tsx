import { useData } from 'vike-react/useData'
import type { XhaleData } from './+data'
import { XhaleListPage } from '@/pages/XhalePage'

export default function Page() {
  const { programmes } = useData<XhaleData>()
  return <XhaleListPage programmes={programmes} />
}
