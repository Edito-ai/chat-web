// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAccount } from '@/account/accountStore'
import { useAuth } from '@/auth/authStore'
import { useLocale } from '@/i18n'
import { en } from '@/i18n/en'
import { hi } from '@/i18n/hi'
import { ChatScreen } from '../ChatScreen'
import { stopPolling, useChat } from '../chatStore'
import { setHistoryApi, toHistoryItem } from '../history'
import type { ChatJobWire } from '../chatApi'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/chat' }))
vi.mock('../chatUploads', async (real) => ({ ...(await real<object>()), createChatProject: vi.fn(async () => 'p1') }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const JOB: ChatJobWire = {
  id: 'job-1', state: 'complete', kind: 'edit', turn: 1, sample: true, title: 'Sample', projectId: 'p1', videoIds: ['sample-1'],
  createdAt: '2026-12-31T00:00:00Z', turns: [{ turn: 1, prompt: 'Make this punchy', state: 'complete', kind: 'edit' }],
}
let root: Root
let host: HTMLDivElement
let rows: ChatJobWire[]
let offer: () => Response
let start: () => Promise<Response>
let starts: { projectId?: string; language?: string }[]
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 20))))
const show = async () => {
  await act(async () => root.render(<ChatScreen />))
  await settle()
}

beforeEach(() => {
  rows = []
  starts = []
  offer = () => reply({ available: true })
  start = async () => {
    rows = [JOB]
    return reply(JOB)
  }
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (!String(url).endsWith('/chat/sample')) return reply({})
    if ((init?.method ?? 'GET') === 'GET') return offer()
    starts.push(JSON.parse(String(init!.body)))
    return start()
  }))
  window.matchMedia ??= (() => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined })) as never
  setHistoryApi({ list: async () => rows, get: async () => JOB, pin: async () => undefined, remove: async () => undefined } as never)
  useAuth.setState({ status: 'authenticated', user: { id: 'u1', name: 'A', email: 'a@example.com' } } as never)
  useAccount.setState({ status: 'loaded', refresh: async () => undefined, tokenUsage: null, dialog: null })
  useChat.getState().startFresh()
  useChat.setState({ history: [], historyState: 'idle' })
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(async () => {
  stopPolling()
  await act(async () => root.unmount())
  host.remove()
  setHistoryApi(null)
  useLocale.setState({ locale: 'en' })
  useChat.getState().startFresh()
  vi.unstubAllGlobals()
})

describe('try with a sample video', () => {
  it('a person with no chats can start it, once however often they press', async () => {
    let go!: () => void
    const done = start
    start = async () => {
      await new Promise<void>((r) => (go = r))
      return done()
    }
    await show()
    const button = byId('chat-sample-start')!
    expect(button.textContent).toBe(en['chat.sample.start'])
    await act(async () => {
      button.click()
      button.click()
    })
    await settle()
    expect((byId('chat-sample-start') as HTMLButtonElement).disabled).toBe(true)
    await act(async () => byId('chat-sample-start')!.click())
    go()
    await settle()
    expect(starts).toEqual([{ projectId: 'p1', language: 'en' }])
    expect(useChat.getState().jobId).toBe('job-1')
    expect(byId('chat-sample-start')).toBeNull()
    expect(document.body.textContent).toContain('Make this punchy')
    expect(byId('chat-sample-job-1')?.textContent).toBe(en['chat.sample.badge'])
  })

  it('is not shown, and not even asked for, when the person has chats', async () => {
    rows = [{ ...JOB, sample: undefined }]
    const asked = vi.fn(offer)
    offer = asked
    await show()
    expect(byId('chat-sample-start')).toBeNull()
    expect(asked).not.toHaveBeenCalled()
  })

  it('is not shown when the server does not offer it, or cannot say', async () => {
    offer = () => reply({ available: false })
    await show()
    expect(byId('chat-sample-start')).toBeNull()
    await act(async () => root.unmount())
    root = createRoot(host)
    offer = () => reply({ error: 'Not Found' }, 404)
    await show()
    expect(byId('chat-sample-start')).toBeNull()
  })

  it('is not shown to a visitor, or once a video is attached', async () => {
    useAuth.setState({ status: 'unauthenticated', user: null } as never)
    await show()
    expect(byId('chat-sample-start')).toBeNull()
    await act(async () => useAuth.setState({ status: 'authenticated', user: { id: 'u1', name: 'A', email: 'a@example.com' } } as never))
    await settle()
    expect(byId('chat-sample-start')).not.toBeNull()
    await act(async () => useChat.setState({ attachments: [{ id: 'a', name: 'mine.mp4', state: 'ready', progress: 1, videoId: 'v', error: null, fromLibrary: true }] }))
    expect(byId('chat-sample-start')).toBeNull()
  })

  it('pressed in another tab as well: the edit that press started opens', async () => {
    start = async () => reply({ error: 'once', code: 'sample_used', details: { jobId: 'job-1' } }, 409)
    await show()
    await act(async () => byId('chat-sample-start')!.click())
    await settle()
    expect(useChat.getState().jobId).toBe('job-1')
    expect(useChat.getState().actionError).toBeNull()
  })

  it('a refusal is said and the button can be pressed again', async () => {
    start = async () => reply({ error: 'The server is not ready.' }, 400)
    await show()
    await act(async () => byId('chat-sample-start')!.click())
    await settle()
    expect(useChat.getState().actionError).not.toBeNull()
    expect((byId('chat-sample-start') as HTMLButtonElement).disabled).toBe(false)
  })

  it('speaks Hindi and asks for the Hindi edit', async () => {
    await act(async () => useLocale.setState({ locale: 'hi' }))
    await show()
    expect(byId('chat-sample-start')!.textContent).toBe(hi['chat.sample.start'])
    await act(async () => byId('chat-sample-start')!.click())
    await settle()
    expect(starts[0]?.language).toBe('hi')
  })

  it('only a chat the server marks is a sample in the list', () => {
    expect(toHistoryItem(JOB).sample).toBe(true)
    expect(toHistoryItem({ ...JOB, sample: undefined }).sample).toBeUndefined()
  })
})
