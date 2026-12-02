import { usePageContext } from 'vike-react/usePageContext'

export default function Head() {
  // Pages with their own preview image (Xhale programme share cards) set og:image themselves
  const { urlPathname } = usePageContext()
  const ownImage = /^\/xhale\/[^/]+/.test(urlPathname ?? '')

  return (
    <>
      <meta charSet="UTF-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      <meta name="author" content="Dr Obinna Awiaka" />
      <meta
        name="keywords"
        content="life coaching, personal development, transformation, mindset coaching, executive coaching, Dr Obinna Awiaka, life coach, online courses, self-improvement, workshops"
      />
      {/* .ico for browsers and tools that ask for /favicon.ico, PNG for those without SVG icons */}
      <link rel="icon" href="/favicon.ico" sizes="48x48" />
      <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
      <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png" />
      <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
      <link rel="manifest" href="/site.webmanifest" />
      <meta name="theme-color" content="#0d9488" />

      {/* Default OG / Twitter */}
      <meta property="og:type" content="website" />
      <meta property="og:site_name" content="Dr Obinna Awiaka" />
      {!ownImage && <meta property="og:image" content="/og-image.jpg" />}
      <meta name="twitter:card" content="summary_large_image" />
      {!ownImage && <meta name="twitter:image" content="/og-image.jpg" />}

      {/* Fonts */}
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link
        rel="preconnect"
        href="https://fonts.gstatic.com"
        crossOrigin="anonymous"
      />
      <link
        href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Playfair+Display:wght@400;500;600;700&display=swap"
        rel="stylesheet"
      />

      {/* Prevent theme flash */}
      <script
        dangerouslySetInnerHTML={{
          __html: `(function(){var t=localStorage.getItem('drobinna-theme')||'dark';document.documentElement.classList.add(t)})()`,
        }}
      />
    </>
  );
}
