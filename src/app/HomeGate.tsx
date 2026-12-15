'use client'

import { ChatSkeleton } from '@/components/ChatSkeleton'
import { useSession } from '@/auth/useSession'
import { useAuth } from '@/auth/authStore'
import { Onboarding } from '@/auth/Onboarding'
import { ChatScreen } from '@/chat/ChatScreen'

/**
 * `/`: the chat for everyone. A visitor can look around; adding a video or sending needs an account.
 */
export function HomeGate() {
  const status = useSession()
  const signedIn = status === 'authenticated'
  // An account that never did the onboarding (or has no phone yet) does it once, before anything else.
  const needsOnboarding = useAuth((s) => s.user?.needsOnboarding === true)
  const celebrating = useAuth((s) => s.celebration !== null)
  if (status === 'restoring') return <ChatSkeleton />
  if (signedIn && (needsOnboarding || celebrating)) return <Onboarding />
  return <ChatScreen />
}
