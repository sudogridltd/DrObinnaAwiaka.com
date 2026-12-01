import { useData } from 'vike-react/useData'
import type { ProgrammeData } from './+data'
import { ProgrammePage } from '@/pages/XhalePage'

export default function Page() {
  const { programme, others } = useData<ProgrammeData>()
  return <ProgrammePage programme={programme} others={others} />
}
