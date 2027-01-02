// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useAccount } from '@/account/accountStore'
import { useAuth } from '@/auth/authStore'
import { setChatApi, toSnapshot } from '../chatApi'
import { ChatScreen } from '../ChatScreen'
import { stopPolling, useChat } from '../chatStore'
import { newAssistant } from '../chatState'
import type { ChatApi } from '../chatTypes'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/chat' }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const realRefresh = useAccount.getState().refresh
const realLoadHistory = useChat.getState().loadHistory
const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)
const snapshot = (round: number, rendering?: boolean) =>
  toSnapshot({
    id: 'j', state: 'planning', turn: 1,
    framesReview: { open: true, secondsLeft: 540, seconds: 600, round, rendering, frames: [{ n: round, t: 1, imageUrl: 'http://x/1.jpg' }] },
  })
const rendering = (round: number) => snapshot(round, true)
/** On a phone the panel covers the screen (z-30): the input is usable only when its dock is lifted above it. */
const dockLifted = () => byId('chat-composer-dock')!.className.includes('max-md:z-[31]')
let root: Root
let host: HTMLDivElement

beforeEach(async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })))
  window.matchMedia ??= (() => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined })) as never
  useAuth.setState({ status: 'authenticated', user: { id: 'u1', name: 'A', email: 'a@example.com' } } as never)
  useAccount.setState({ status: 'loaded', refresh: async () => undefined, tokenUsage: null, dialog: null })
  useChat.setState({ loadHistory: async () => undefined })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => root.render(<ChatScreen />))
})
afterEach(async () => {
  stopPolling()
  await act(async () => root.unmount())
  host.remove()
  useChat.getState().reset()
  useChat.setState({ loadHistory: realLoadHistory })
  useAccount.getState().reset()
  useAccount.setState({ refresh: realRefresh })
  setChatApi(null)
  vi.unstubAllGlobals()
})

it('a change typed while the video renders is sent at once, and the updated frames keep the rendering UI', async () => {
  let round = 1
  const followUp = vi.fn(async () => rendering((round = 2)))
  setChatApi({ createJob: vi.fn(), cancelJob: vi.fn(), getJob: vi.fn(async () => rendering(round)), followUp } as unknown as ChatApi)
  await act(async () => {
    useChat.setState({ messages: [newAssistant('a', 'j', 1)], jobId: 'j', userId: 'u1' })
    useChat.getState().resume()
  })
  await vi.waitFor(() => expect(byId('chat-frames-review')).not.toBeNull())
  expect(byId('chat-frames-review')!.textContent).toContain('Your video is rendering')

  expect(dockLifted()).toBe(true)
  expect(document.body.textContent).not.toContain('Waiting for you')

  const input = byId('chat-input') as HTMLTextAreaElement
  expect(input.disabled).toBe(false)
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, 'captions yellow')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect((byId('chat-send') as HTMLButtonElement).disabled).toBe(false)
  await act(async () => byId('chat-send')!.click())
  expect(followUp).toHaveBeenCalledWith('j', 'captions yellow')

  await vi.waitFor(() => expect(byId('chat-frame-2')).not.toBeNull(), { timeout: 10_000 })
  expect(byId('chat-frames-review')!.textContent).toContain('Your video is rendering')
  expect(byId('chat-frames-render')).toBeNull()
  expect(byId('chat-frames-timer')).toBeNull()
})

it.each([false, undefined])('rendering %s: the review panel keeps its layout and its "Waiting for you"', async (flag) => {
  setChatApi({ createJob: vi.fn(), cancelJob: vi.fn(), followUp: vi.fn(), getJob: vi.fn(async () => snapshot(1, flag)) } as unknown as ChatApi)
  await act(async () => {
    useChat.setState({ messages: [newAssistant('a', 'j', 1)], jobId: 'j', userId: 'u1' })
    useChat.getState().resume()
  })
  await vi.waitFor(() => expect(byId('chat-frames-review')).not.toBeNull())
  expect(dockLifted()).toBe(false)
  expect(byId('chat-frames-render')).not.toBeNull()
  expect(document.body.textContent).toContain('Waiting for you')
})
