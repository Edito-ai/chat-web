'use client'

import { useEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'
import pkg from '../../package.json'
import { useAuth } from '@/auth/authStore'
import { useChat } from '@/chat/chatStore'
import { API_BASE } from '@/lib/env'
import { cleanPath, logActivity, startActivityLog } from '@/lib/activity'
import { clearGAUser, identifyGAUser, trackPageView } from '@/lib/analytics'

/**
 * Starts the activity log for support and product decisions (pages, chats opened, clicks, errors; never typed field
 * values) and reports the page and chat changes. Chat messages themselves are already kept by the server.
 */
export function ActivityLog() {
  const path = usePathname()
  const page = useRef<string | null>(null)

  useEffect(() => {
    const stop = startActivityLog({
      apiBase: API_BASE,
      surface: 'chat-web',
      version: pkg.version,
      getAuth: () => {
        const a = useAuth.getState()
        return a.status === 'authenticated' && a.accessToken && a.user ? { userId: a.user.id, token: a.accessToken } : null
      },
      getContext: () => {
        const jobId = useChat.getState().jobId
        return { screen: cleanPath(window.location.pathname), ...(jobId ? { chatId: jobId } : {}) }
      },
    })
    const unsubscribe = useChat.subscribe((s, prev) => {
      if (s.jobId !== prev.jobId) logActivity(s.jobId ? 'nav.chat' : 'nav.new_chat', { chatId: s.jobId })
    })
    const syncAuth = () => {
      const a = useAuth.getState()
      if (a.status === 'authenticated' && a.user?.id) identifyGAUser(a.user.id)
      else if (a.status === 'unauthenticated') clearGAUser()
    }
    syncAuth()
    const unsubscribeAuth = useAuth.subscribe(syncAuth)
    return () => {
      unsubscribeAuth()
      unsubscribe()
      stop()
    }
  }, [])

  useEffect(() => {
    const next = cleanPath(path)
    if (page.current !== next) {
      logActivity('nav.screen', { from: page.current, to: next })
      trackPageView(next)
    }
    page.current = next
  }, [path])

  return null
}
