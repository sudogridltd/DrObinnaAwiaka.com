import { render } from 'vike/abort'
import type { PageContextServer } from 'vike/types'
import { getProgramme } from '@/lib/commerce'
import type { StrapiProgramme } from '@/types/strapi'

export type ProgrammeData = { programme: StrapiProgramme }

export async function data(pageContext: PageContextServer): Promise<ProgrammeData> {
  const programme = await getProgramme(pageContext.routeParams.slug).catch(() => null)
  if (!programme) throw render(404, 'Programme not found')
  return { programme }
}
