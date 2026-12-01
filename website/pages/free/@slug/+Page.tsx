import { useData } from 'vike-react/useData'
import type { FreeResourceData } from './+data'
import FreeResourcePage from '@/pages/FreeResourcePage'

export default function Page() {
  const { magnet } = useData<FreeResourceData>()
  return <FreeResourcePage magnet={magnet} />
}
