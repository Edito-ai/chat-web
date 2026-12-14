'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/auth/authStore'
import { useChat } from '@/chat/chatStore'
import { useArtifactPanel } from '@/chat/artifactStore'
import { listArtifacts } from '@/chat/artifacts'
import { ArtifactChip } from '@/chat/ArtifactChip'
import { StuckNudge } from '@/chat/StuckNudge'
import { newAssistant } from '@/chat/chatState'
import type { ChatAssistantMessage } from '@/chat/chatTypes'

// Synthetic data, local sample media, and real production components. This module
// is reachable only through the existing development-only /dev/preview page.
const still = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#203247"/><text x="20" y="95" fill="white" font-size="22">Synthetic fixture frame</text></svg>')
const message = (id: string, over: Partial<ChatAssistantMessage>): ChatAssistantMessage => ({
  ...newAssistant(id, 'fixture-chat', 1), status: 'complete', reply: 'Synthetic navigation fixture', ...over,
})

export function artifactFixture() {
  return {
    projectId: 'fixture-project', jobId: 'fixture-chat', canFollowUp: false, videoIds: [], attachments: [], busy: false,
    messages: [
      message('fixture-video-1', { result: { videoUrl: '/showcase/1.mp4', downloadUrl: '/showcase/1.mp4', fileName: 'Local sample (fixture).mp4' } }),
      message('fixture-video-2', { turn: 2, result: { videoUrl: '/showcase/2.mp4', downloadUrl: '/showcase/2.mp4', fileName: 'Local sample v2 (fixture).mp4' } }),
      message('fixture-clips', { kind: 'clips', source: { kind: 'upload', title: 'Synthetic source', durationSec: 30 }, clips: [{
        id: 'fixture-clip', start: 0, end: 5, durationSec: 5, title: 'Synthetic clip', reason: 'Navigation testing only', score: 90, text: '',
        state: 'ready', error: null, version: 0, videoUrl: '/showcase/1.mp4', thumbUrl: still, downloadUrl: '/showcase/1.mp4', downloadFilename: 'fixture.mp4', styled: null,
      }] }),
      message('fixture-look', { lookChoice: { open: true, secondsLeft: 600, seconds: 600, receivedAt: Date.now(), options: [{ id: 'fixture-look-option', label: 'Synthetic look', desc: 'Navigation fixture, not a real render', best: true, imageUrl: still }] } }),
      message('fixture-frames', { framesReview: { open: true, secondsLeft: 600, seconds: 600, receivedAt: Date.now(), round: 1, player: null, frames: [{ n: 1, t: 0, template: 'fixture', imageUrl: still }] } }),
      message('fixture-seen', { analysis: { seen: null, beforeSheet: still, plannedSheet: null, afterSheet: still, review: null } }),
    ],
  }
}

export function ArtifactFixtureControls() {
  const router = useRouter()
  const messages = useChat((s) => s.messages)
  const chatId = useChat((s) => s.jobId)
  const openId = useArtifactPanel((s) => s.openId)
  const [nudge, setNudge] = useState(false)
  const artifacts = listArtifacts(messages)
  const resetFixture = () => useChat.setState(artifactFixture())
  return (
    <>
      <details data-testid="fixture-controls" className="fixed bottom-24 left-2 z-[110] max-h-[55vh] w-64 overflow-auto rounded-lg border border-white/25 bg-surface-2 p-2 text-xs text-white">
        <summary>Synthetic navigation test controls</summary>
        <p data-testid="fixture-identity">Chat: {chatId ?? 'none'}; artifact: {openId ?? 'closed'}</p>
        <div className="flex flex-col gap-2 p-1">
          {artifacts.map((a) => <ArtifactChip key={a.id} artifact={a} />)}
          <button data-testid="fixture-chat-change" onClick={() => useChat.setState({ ...artifactFixture(), jobId: 'fixture-other-chat' })}>Switch synthetic chat</button>
          <button data-testid="fixture-new-chat" onClick={() => useChat.getState().startFresh()}>New chat</button>
          <button data-testid="fixture-delete-artifact" onClick={() => useChat.setState({ messages: messages.filter((m) => m.id !== openId) })}>Remove open artifact</button>
          <button data-testid="fixture-reset" onClick={resetFixture}>Reset fixture</button>
          <button data-testid="fixture-rapid" onClick={() => { useArtifactPanel.getState().close(); useArtifactPanel.getState().open('fixture-video-2') }}>Close and reopen v2 immediately</button>
          <button data-testid="fixture-logout" onClick={() => { useChat.getState().reset(); useAuth.getState().logout() }}>Sign out fixture</button>
          <button data-testid="fixture-push-route" onClick={() => router.push('/dev/preview?s=navigation')}>Push to dev navigation target</button>
          <button data-testid="fixture-replace-route" onClick={() => router.replace('/dev/preview?s=navigation')}>Replace with dev navigation target</button>
          <button data-testid="fixture-close-route" onClick={() => { useArtifactPanel.getState().close(); router.push('/dev/preview?s=navigation') }}>Close and navigate immediately</button>
          <button data-testid="fixture-stuck" onClick={() => setNudge(true)}>Show real stuck nudge</button>
        </div>
      </details>
      {nudge && <StuckNudge message={message('fixture-stuck', { status: 'running', stage: 'rendering' })} onDismiss={() => setNudge(false)} />}
    </>
  )
}
