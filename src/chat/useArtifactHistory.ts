'use client'

import { createContext, createElement, useCallback, useContext, useLayoutEffect, useRef, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/auth/authStore'
import { useChat } from './chatStore'
import { useArtifactPanel } from './artifactStore'
import { listArtifacts } from './artifacts'
import { createArtifactHistory } from './artifactHistory'

const ChatPresence = createContext<(() => () => void) | null>(null)

/** Root lifetime lets the sheet listener run before Next's popstate handler,
 * including after returning to the chat. Only owned artifact entries are consumed.
 */
export function ArtifactHistoryBoundary({ children }: { children: ReactNode }) {
  const router = useRouter()
  const active = useRef(false)
  const controllerRef = useRef<ReturnType<typeof createArtifactHistory> | null>(null)
  const register = useCallback(() => {
    active.current = true
    controllerRef.current?.resume()
    return () => { active.current = false } // never traverse from chat unmount
  }, [])

  useLayoutEffect(() => {
    let cancelled = false
    let off: (() => void)[] = []
    const controller = createArtifactHistory(window, () => {
      const chat = useChat.getState()
      return { active: active.current, userId: useAuth.getState().user?.id ?? null, chatId: chat.jobId,
          artifactIds: listArtifacts(chat.messages).map((a) => a.id), openId: useArtifactPanel.getState().openId }
    }, (id) => id === null ? useArtifactPanel.getState().close() : useArtifactPanel.getState().open(id),
    (url) => router.replace(url, { scroll: false }))
    controllerRef.current = controller
    controller.listen()
    // StrictMode's discarded setup never writes history. Next installs its
    // wrappers in a parent passive effect; capture those afterwards.
    queueMicrotask(() => {
      if (cancelled) return
      off = [useArtifactPanel.subscribe(controller.sync), useChat.subscribe(controller.sync), useAuth.subscribe(controller.sync)]
      controller.attach()
    })
    return () => {
      cancelled = true
      off.forEach((unsubscribe) => unsubscribe())
      controller.detach()
      controllerRef.current = null
    }
  }, [router])

  return createElement(ChatPresence.Provider, { value: register }, children)
}

/** The persistent listener only adopts artifacts while a chat is mounted. */
export function useArtifactHistory() {
  const register = useContext(ChatPresence)
  useLayoutEffect(() => register?.(), [register])
}
