import { useData } from 'vike-react/useData'
import type { OfferData } from './+data'

export default function Head() {
  const { offer } = useData<OfferData>()
  return (
    <>
      <title>{`${offer.title} — Dr Obinna Awiaka`}</title>
      <meta name="robots" content="noindex" />
    </>
  )
}
