export default function Head() {
  const title = 'Workshops & Events — Dr Obinna Awiaka'
  const description = 'Live workshops, masterclasses and events with Dr Obinna Awiaka. Reserve your seat online.'
  return (
    <>
      <title>{title}</title>
      <meta name="description" content={description} />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      <meta property="og:url" content="https://drobinnaawiaka.com/events" />
    </>
  )
}
