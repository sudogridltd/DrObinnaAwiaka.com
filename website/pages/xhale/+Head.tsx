export default function Head() {
  const title = 'Xhale Retreats — Dr Obinna Awiaka'
  const description = 'Xhale is a coaching retreat programme for singles, married couples, boys, girls and executives. Register for the next batch.'
  return (
    <>
      <title>{title}</title>
      <meta name="description" content={description} />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      <meta property="og:url" content="https://drobinnaawiaka.com/xhale" />
    </>
  )
}
