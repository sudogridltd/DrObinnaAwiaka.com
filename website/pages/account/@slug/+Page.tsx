import { usePageContext } from 'vike-react/usePageContext'
import LibraryItemPage from '@/pages/LibraryItemPage'

export default function Page() {
  const { routeParams } = usePageContext()
  return <LibraryItemPage slug={routeParams.slug} />
}
