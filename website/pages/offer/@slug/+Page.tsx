import { useData } from 'vike-react/useData'
import type { OfferData } from './+data'
import OfferPage from '@/pages/OfferPage'

export default function Page() {
  const { offer } = useData<OfferData>()
  return <OfferPage offer={offer} />
}
