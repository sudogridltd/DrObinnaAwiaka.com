import { render } from 'vike/abort'
import type { PageContextServer } from 'vike/types'
import { getProgramme, getProgrammes } from '@/lib/commerce'
import type { StrapiProgramme } from '@/types/strapi'

export type ProgrammeData = { programme: StrapiProgramme; others: StrapiProgramme[] }

export async function data(pageContext: PageContextServer): Promise<ProgrammeData> {
  const slug = pageContext.routeParams.slug
  const [programme, all] = await Promise.all([
    getProgramme(slug).catch(() => null),
    getProgrammes().catch(() => [] as StrapiProgramme[]),
  ])
  if (!programme) throw render(404, 'Programme not found')
  return { programme, others: all.filter((p) => p.slug !== slug) }
}
