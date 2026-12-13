import { notFound } from 'next/navigation'
import { PreviewClient } from './PreviewClient'

/** Dev-only fixtures for looking at logged-in views without an account. 404 in production builds. */
export default async function PreviewPage({ searchParams }: { searchParams: Promise<{ s?: string; open?: string; lang?: string }> }) {
  if (process.env.NODE_ENV === 'production') notFound()
  const { s, open, lang } = await searchParams
  if (s === 'navigation') return <main data-testid="fixture-navigation">Synthetic navigation target (development only)</main>
  return <PreviewClient scenario={s ?? 'history'} open={open} locale={lang === 'hi' ? 'hi' : 'en'} />
}
