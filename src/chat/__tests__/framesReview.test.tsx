import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { toFramesReview, toSnapshot } from '../chatApi'
import { applySnapshot, newAssistant } from '../chatState'
import { ArtifactChip } from '../ArtifactChip'
import { listArtifacts } from '../artifacts'
import { FramesReview } from '../FramesReview'
import type { ChatAssistantMessage, ChatMessage } from '../chatTypes'

const frames = [
  { n: 1, t: 1.5, template: 'talk', imageUrl: 'http://x/files/j/review/01.jpg' },
  { n: 2, t: 65, template: 'broll', imageUrl: 'http://x/files/j/review/02.jpg' },
]
const open = { open: true, secondsLeft: 540, seconds: 600, round: 1, frames }

describe('toFramesReview', () => {
  it('reads the frames, the round and the countdown', () => {
    const fr = toFramesReview(open, 1000)
    expect(fr).toMatchObject({ open: true, secondsLeft: 540, seconds: 600, round: 1, receivedAt: 1000 })
    expect(fr?.frames.map((f) => f.n)).toEqual([1, 2])
    expect(fr?.rendering).toBe(false)
  })

  it('is null when closed, absent, or without a drawable frame', () => {
    expect(toFramesReview(null)).toBeNull()
    expect(toFramesReview({ ...open, open: false })).toBeNull()
    expect(toFramesReview({ ...open, frames: [{ n: 1 }] })).toBeNull()
  })

  it('only comes through for a running job, and leaves the message when the job finishes', () => {
    expect(toSnapshot({ id: 'j', state: 'planning', framesReview: open }).framesReview?.frames).toHaveLength(2)
    expect(toSnapshot({ id: 'j', state: 'complete', framesReview: open }).framesReview).toBeNull()
    let msgs = applySnapshot([newAssistant('a', 'j', 1)], toSnapshot({ id: 'j', state: 'planning', framesReview: open }))
    expect((msgs[0] as ChatAssistantMessage).framesReview?.round).toBe(1)
    msgs = applySnapshot(msgs, toSnapshot({ id: 'j', state: 'rendering' }))
    expect((msgs[0] as ChatAssistantMessage).framesReview).toBeNull()
  })
})

describe('FramesReview', () => {
  it('shows numbered frames with their time and a render button', () => {
    const msg = { ...newAssistant('a', 'j', 1), framesReview: toFramesReview(open, Date.now()) } as ChatAssistantMessage
    const html = renderToStaticMarkup(createElement(FramesReview, { msg }))
    expect(html).toContain('data-testid="chat-frame-1"')
    expect(html).toContain('data-testid="chat-frame-2"')
    expect(html).toContain('1:05')
    expect(html).toContain('data-testid="chat-frames-render"')
  })

  it('shows the countdown when the server waits for an answer (early render off)', () => {
    const msg = { ...newAssistant('a', 'j', 1), framesReview: toFramesReview(open, Date.now()) } as ChatAssistantMessage
    const html = renderToStaticMarkup(createElement(FramesReview, { msg }))
    expect(html).toContain('data-testid="chat-frames-timer"')
    expect(html).not.toContain('data-testid="chat-frames-making"')
  })

  const NEW_HEADING = 'Your video is rendering'
  const NEW_HINT = 'Want to change something? Type it below. We’ll update the video automatically.'
  const show = (msg: ChatAssistantMessage) => renderToStaticMarkup(createElement(FramesReview, { msg }))
  const expectRenderingUi = (html: string) => {
    expect(html).toContain(NEW_HEADING)
    expect(html).toContain(NEW_HINT)
    expect(html).not.toContain('data-testid="chat-frames-timer"')
    expect(html).not.toContain('data-testid="chat-frames-render"')
    expect(html).not.toContain('check before I render')
    expect(html).not.toContain('Updated frames: check again')
    expect(html).not.toContain('If it is fine, render it')
  }
  const expectReviewUi = (html: string, heading = 'Final frames: check before I render') => {
    expect(html).toContain(`>${heading}</p>`)
    expect(html).toContain('If it is fine, render it')
    expect(html).toContain('data-testid="chat-frames-timer"')
    expect(html).toContain('Looks good, render')
    expect(html).not.toContain(NEW_HEADING)
    expect(html).not.toContain(NEW_HINT)
  }
  const receive = (msgs: ChatMessage[], framesReview: Parameters<typeof toFramesReview>[0]) =>
    applySnapshot(msgs, toSnapshot({ id: 'j', state: 'planning', framesReview }))

  it('while rendering: new heading and instructions, no render button, no countdown, frames still shown', () => {
    const msg = { ...newAssistant('a', 'j', 1), framesReview: toFramesReview({ ...open, rendering: true }) } as ChatAssistantMessage
    const html = show(msg)
    expectRenderingUi(html)
    expect(html).toContain('data-testid="chat-frame-1"')
  })

  it.each([['false', false], ['missing', undefined]])('rendering %s: the review UI', (_name, rendering) => {
    const framesReview = { ...toFramesReview(open)!, rendering }
    expectReviewUi(show({ ...newAssistant('a', 'j', 1), framesReview } as ChatAssistantMessage))
  })

  it('updated frames follow the current rendering flag', () => {
    let msgs = receive([newAssistant('a', 'j', 1)], { ...open, rendering: true })
    const updated = { ...open, round: 2, frames: [{ n: 7, t: 3, template: 'talk', imageUrl: 'http://x/new.jpg' }] }
    msgs = receive(msgs, { ...updated, rendering: true })
    const html = show(msgs[0] as ChatAssistantMessage)
    expect(html).toContain('data-testid="chat-frame-7"')
    expectRenderingUi(html)
    msgs = receive(msgs, updated)
    expectReviewUi(show(msgs[0] as ChatAssistantMessage), 'Updated frames: check again')
  })

  it.each([[true, false], [false, true], [undefined, true]])('the chat button with rendering %s: "Waiting for you" shown = %s', (rendering, shown) => {
    const msg = { ...newAssistant('a', 'j', 1), framesReview: { ...toFramesReview(open)!, rendering } } as ChatAssistantMessage
    const html = renderToStaticMarkup(createElement(ArtifactChip, { artifact: listArtifacts([msg])[0]! }))
    expect(html).toContain('Review the frames')
    expect(html.includes('Waiting for you')).toBe(shown)
  })

  it('the look chooser still says "Waiting for you"', () => {
    const lookChoice = { open: true, secondsLeft: 9, seconds: 9, receivedAt: 0, options: [] }
    const msg = { ...newAssistant('a', 'j', 1), lookChoice } as ChatAssistantMessage
    expect(renderToStaticMarkup(createElement(ArtifactChip, { artifact: listArtifacts([msg])[0]! }))).toContain('Waiting for you')
  })

  it('renders nothing without frames', () => {
    expect(renderToStaticMarkup(createElement(FramesReview, { msg: newAssistant('a', 'j', 1) }))).toBe('')
  })
})
