import type { PageContextServer } from 'vike/types'
import { getProgrammes } from '@/lib/commerce'
import type { StrapiProgramme } from '@/types/strapi'

export type XhaleData = { programmes: StrapiProgramme[] }

export async function data(_pageContext: PageContextServer): Promise<XhaleData> {
  return { programmes: await getProgrammes().catch(() => []) }
}
