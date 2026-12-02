import { afterEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { FeedbackBar } from '../FeedbackBar'
import { rebuildMessages } from '../history'
import { apiClient } from '@/lib/apiClient'
import { sendFeedback } from '../chatApi'
import { useChat } from '../chatStore'
import type { ChatAssistantMessage } from '../chatTypes'

const msg = (feedback?: ChatAssistantMessage['feedback']) =>
  ({ id: 'j:1:a', role: 'assistant', jobId: 'j', turn: 1, status: 'complete', feedback } as unknown as ChatAssistantMessage)

describe('FeedbackBar', () => {
  afterEach(() => vi.restoreAllMocks())

  it('offers both thumbs, none pressed, no reason box yet', () => {
    const out = renderToStaticMarkup(createElement(FeedbackBar, { msg: msg() }))
    expect(out).toContain('data-testid="chat-fb-up"')
    expect(out).toContain('data-testid="chat-fb-down"')
    expect(out).not.toContain('aria-pressed="true"')
    expect(out).not.toContain('chat-fb-why')
  })

  it('shows a rating the backend kept', () => {
    const out = renderToStaticMarkup(createElement(FeedbackBar, { msg: msg({ rating: 'up' }) }))
    expect(out).toMatch(/data-testid="chat-fb-up"[^>]*>|aria-pressed="true"[^>]*data-testid="chat-fb-up"/)
    expect(out).toContain('aria-pressed="true"')
  })

  it('a rebuilt chat carries each turn\'s feedback', () => {
    const w = { id: 'j', state: 'complete', turn: 1, turns: [{ turn: 1, prompt: 'cut', state: 'complete', feedback: { rating: 'down', reason: 'long' } }] } as never
    const a = rebuildMessages(w).find((m) => m.role === 'assistant') as ChatAssistantMessage
    expect(a.feedback).toEqual({ rating: 'down', reason: 'long' })
  })

  it('sends the rating to the feedback route', async () => {
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue({})
    await sendFeedback('j', 2, 'down', 'no captions', ['captions'])
    expect(post).toHaveBeenCalledWith('/chat/jobs/j/feedback', { turn: 2, rating: 'down', reason: 'no captions', tags: ['captions'] })
  })

  it('the rating is written into the stored message, so a reload (messages are persisted) still shows it', () => {
    useChat.setState({ messages: [msg()] } as never)
    useChat.getState().setFeedback('j:1:a', { rating: 'up' })
    expect((useChat.getState().messages[0] as ChatAssistantMessage).feedback?.rating).toBe('up')
    useChat.getState().setFeedback('j:1:a', null)
    expect((useChat.getState().messages[0] as ChatAssistantMessage).feedback).toBeNull()
  })
})
