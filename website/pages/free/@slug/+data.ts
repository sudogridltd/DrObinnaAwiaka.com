import { render } from 'vike/abort'
import type { PageContextServer } from 'vike/types'
import { getLeadMagnet } from '@/lib/commerce'
import type { StrapiLeadMagnet } from '@/types/strapi'

export type FreeResourceData = { magnet: StrapiLeadMagnet }

export async function data(pageContext: PageContextServer): Promise<FreeResourceData> {
  const magnet = await getLeadMagnet(pageContext.routeParams.slug).catch(() => null)
  if (!magnet) throw render(404, 'Resource not found')
  return { magnet }
}
