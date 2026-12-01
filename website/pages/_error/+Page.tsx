import { usePageContext } from 'vike-react/usePageContext'
import { Button } from '@/components/ui/button'

/** Shown for unknown addresses (404) and for server errors (500). */
export default function Page() {
  const { is404, abortReason } = usePageContext()
  const reason = typeof abortReason === 'string' ? abortReason : null
  return (
    <section className="py-24 md:py-32">
      <div className="max-w-xl mx-auto px-6 text-center space-y-6">
        <p className="text-7xl font-bold text-primary">{is404 ? '404' : '500'}</p>
        <h1 className="text-3xl font-bold">{is404 ? "We couldn't find that page" : 'Something went wrong'}</h1>
        <p className="text-muted-foreground">
          {is404
            ? reason ?? 'The link may be old or mistyped. These might help:'
            : 'Please try again in a moment. If it keeps happening, contact us.'}
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Button asChild><a href="/">Home</a></Button>
          <Button asChild variant="outline"><a href="/booking">Book a session</a></Button>
          <Button asChild variant="outline"><a href="/shop">Shop</a></Button>
          <Button asChild variant="outline"><a href="/account">My library</a></Button>
        </div>
      </div>
    </section>
  )
}
