import { render } from 'vike/abort'
import type { PageContextServer } from 'vike/types'
import { getOffer } from '@/lib/commerce'
import type { StrapiOffer } from '@/types/strapi'

export type OfferData = { offer: StrapiOffer }

export async function data(pageContext: PageContextServer): Promise<OfferData> {
  const offer = await getOffer(pageContext.routeParams.slug).catch(() => null)
  if (!offer) throw render(404, 'This offer is no longer available')
  return { offer }
}
