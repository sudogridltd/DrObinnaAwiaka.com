import { usePageContext } from 'vike-react/usePageContext'

export default function Head() {
  const { is404 } = usePageContext()
  return (
    <>
      <title>{is404 ? 'Page not found — Dr Obinna Awiaka' : 'Something went wrong — Dr Obinna Awiaka'}</title>
      <meta name="robots" content="noindex" />
    </>
  )
}
