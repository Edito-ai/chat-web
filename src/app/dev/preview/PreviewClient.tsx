'use client'

import { useEffect, useState } from 'react'
import { useAuth } from '@/auth/authStore'
import { setAccountApi, type AccountApi } from '@/account/accountApi'
import { ApiError } from '@/lib/apiClient'
import type { FreeCreditStatus } from '@/account/types'
import { useAccount, type AccountDialog } from '@/account/accountStore'
import { accountFixtureApi, isAccountScenario } from './accountFixtures'
import { setChatApi } from '@/chat/chatApi'
import { stopPolling, useChat } from '@/chat/chatStore'
import { ChatScreen } from '@/chat/ChatScreen'
import { markFreshStartDone } from '@/chat/freshStart'
import { setHistoryApi } from '@/chat/history'
import type { ChatJobWire } from '@/chat/chatApi'
import type { ActivityEvent, ChatAssistantMessage, ChatMessage } from '@/chat/chatTypes'
import { useLocale, type Locale } from '@/i18n'
import { artifactFixture, ArtifactFixtureControls } from './artifactFixtures'

const MIN = 60_000
const iso = (msAgo: number) => new Date(Date.now() - msAgo).toISOString()

const jobs: ChatJobWire[] = [
  { id: 'p-run', state: 'rendering', title: 'Make a punchy 45-second reel with bold captions', createdAt: iso(4 * MIN), updatedAt: iso(5_000) },
  { id: 'p-done', state: 'complete', title: 'Cut the pauses and filler words', createdAt: iso(3 * 60 * MIN), updatedAt: iso(2 * 60 * MIN) },
  { id: 'p-fail', state: 'failed', title: 'Hinglish captions with highlighted keywords', createdAt: iso(26 * 60 * MIN), updatedAt: iso(25 * 60 * MIN) },
  { id: 'p-w1', state: 'complete', title: 'Best moments of the podcast as a 30 second highlight', createdAt: iso(3 * 24 * 60 * MIN), updatedAt: iso(3 * 24 * 60 * MIN) },
  { id: 'p-w2', state: 'complete', title: 'Travel vlog intro with a cinematic grade', createdAt: iso(5 * 24 * 60 * MIN), updatedAt: iso(5 * 24 * 60 * MIN) },
  { id: 'p-o1', state: 'complete', title: 'Product demo with zoom-ins', createdAt: iso(20 * 24 * 60 * MIN), updatedAt: iso(20 * 24 * 60 * MIN) },
]

const t0 = Date.now() - 6 * MIN - 12_000
const timings = [
  { state: 'analyzing', stage: 'understanding', at: t0 },
  { state: 'planning', stage: 'director', at: t0 + 2 * MIN + 41_000 },
  { state: 'assembling', stage: 'save', at: t0 + 4 * MIN + 5_000 },
  { state: 'rendering', stage: 'render', at: t0 + 4 * MIN + 20_000 },
]

const user = (id: string, text: string): ChatMessage => ({ id, role: 'user', text, attachments: id === 'u1' ? ['interview_cam_a.mp4'] : [] })
const asst = (over: Partial<ChatAssistantMessage>): ChatAssistantMessage => ({
  id: 'a1', role: 'assistant', jobId: 'p-run', turn: 1, status: 'running', stage: 'rendering', progress: 0.82,
  message: 'Rendering your video', reply: null, result: null, error: null, timings, startedAt: t0, ...over,
})
const sample = 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4'

const act = (id: string, kind: ActivityEvent['kind'], title: string, startSec: number, endSec: number | null, over: Partial<ActivityEvent> = {}): ActivityEvent => ({
  id, kind, title, detail: null, state: endSec === null ? 'running' : 'done', at: t0 + startSec * 1000, endedAt: endSec === null ? null : t0 + endSec * 1000, ...over,
})
const finishedActivity: ActivityEvent[] = [
  act('thought:review', 'thought', 'Reviewing your footage and your request', 0, 0),
  act('say:reading', 'say', 'I am reading your 2 videos first, then I will plan the edit from your request.', 1, 1),
  act('tool:understanding:1', 'tool', 'Reading your footage (1/2)', 1, 70),
  act('tool:understanding:2', 'tool', 'Reading your footage (2/2)', 70, 161),
  act('say:planning', 'say', 'I have read your 2 videos and I am planning the edit now.', 161, 161),
  act('thought:plan', 'thought', 'Planning the edit', 162, 162),
  act('tool:step:director', 'tool', 'Choosing the moments to keep', 162, 240),
  act('tool:step:captions', 'tool', 'Writing the captions', 240, 285),
  act('tool:step:look', 'tool', 'Grading the colour', 285, 300, { detail: 'Warm, lifted shadows' }),
  act('say:plan-ready', 'say', 'The plan came together in 6 steps. Next I will get your video ready.', 300, 300),
  act('tool:save', 'tool', 'Getting your video ready', 301, 312),
  act('tool:render', 'tool', 'Rendering your video', 313, 1050, { detail: '1080p' }),
  act('say:rendered', 'say', 'The video rendered in 737 s at 1080p. This draft does not include background music.', 1050, 1050),
]
const runningActivity: ActivityEvent[] = [
  act('thought:change', 'thought', 'Working out what to change', 0, 0),
  act('tool:followup', 'tool', 'Applying your change', 1, 9),
  act('say:followup', 'say', 'Applying your change. Made the captions bigger.', 9, 9),
  act('tool:save', 'tool', 'Getting your video ready', 10, 15),
  act('tool:render', 'tool', 'Rendering your video', 16, null, { detail: '1080p' }),
]

// backend2: a step line, then what the step found (narrate.py), with the before / after sheets of a real local job
const B2 = 'http://127.0.0.1:4100/files/1114-220217-4648/frames'
const b2Activity: ActivityEvent[] = [
  act('tool:step:ingest', 'tool', 'Reading the file', 0, 1),
  act('tool:step:transcribe', 'tool', 'Listening to the speaker', 1, 64),
  act('thought:transcribe', 'thought', 'I heard 9 spoken lines (hi). 2 of them sound like a retake, a count-in or filler: "Two three go." and more. In the frames I see 1 person; showing solar street light; with solar panel, inverter box around; text on screen: "GKM ENERGY".', 64, 64),
  act('tool:step:cut', 'tool', 'Cutting out pauses and retakes', 64, 89),
  act('thought:cut', 'thought', 'I cut 4.4 s of pauses and unwanted takes; the video now runs as 2 joined parts.', 89, 89),
  act('tool:step:measure', 'tool', 'Finding the face and colours', 89, 105),
  act('thought:measure', 'thought', 'The speaker is in a wide shot. I found solar street light in 15 of 15 sampled frames, so captions will stay off it.', 105, 105),
  act('tool:step:treat', 'tool', 'Deciding how much editing it needs', 105, 110),
  act('thought:treat', 'thought', 'Decision: a clean edit. Product demo with held objects and showroom background; clean edit fits. Only the cut and plain captions; no effects.', 110, 110),
  act('tool:step:beats', 'tool', 'Writing the caption screens', 110, 120),
  act('thought:beats', 'thought', 'I wrote 12 caption screens, starting with "Ye hai solar street light".', 120, 120),
  act('tool:step:layout', 'tool', 'Placing the text around the speaker', 120, 121),
  act('thought:layout', 'thought', 'I placed every caption around the face and the product, then rendered.', 121, 121),
  act('tool:step:final', 'tool', 'Rendering the final video', 121, 214),
  act('thought:final', 'thought', 'I checked the finished video: the captions sit in clear areas and do not cover the face or the product.', 214, 214),
]

function seed(s: string) {
  if (s === 'artifacts') return artifactFixture()
  const base = { projectId: 'proj', jobId: 'p-run', canFollowUp: false, videoIds: ['v'], attachments: [], busy: false, actionError: null, pollLostJobId: null }
  const prompt = 'Make a punchy 45-second reel with bold captions and fast cuts.'
  const done = asst({
    status: 'complete', stage: null, progress: 1, durationSec: 1056, finishedAt: t0 + 1_056_000,
    reply: 'Your video is ready. This draft does not include background music, sound effects and some graphics.',
    result: { videoUrl: sample, downloadUrl: sample, fileName: 'Punchy reel.mp4' },
  })
  if (s === 'edit' || s === 'edit-live') {
    const analysis = { seen: null, beforeSheet: `${B2}/before_sheet.jpg`, plannedSheet: `${B2}/plan_sheet.jpg`, afterSheet: `${B2}/after_sheet.jpg`, review: null }
    const reply = [
      'Kept it clean: pauses and retakes trimmed, plain captions on your real footage, since you are showing the solar street light in the showroom.',
      'Done: 12 scenes in the clean theme (talk), 25 s.',
    ].join('\n\n')
    if (s === 'edit') {
      return { ...base, messages: [user('u1', 'edit this video'), asst({ status: 'complete', stage: null, progress: 1, durationSec: 214, finishedAt: t0 + 214_000, reply, result: { videoUrl: sample, downloadUrl: sample, fileName: 'IMG_9486-edit.mp4' }, activity: b2Activity, analysis })] }
    }
    const now = Date.now()
    const live = b2Activity.slice(0, 9).map((e) => ({ ...e, at: now - 120_000 + (e.at - t0), endedAt: e.endedAt === null ? null : now - 120_000 + (e.endedAt - t0) }))
    live.push(act('tool:step:beats', 'tool', 'Writing the caption screens', 0, null, { at: now - 4_000 }))
    return { ...base, messages: [user('u1', 'edit this video'), asst({ stage: 'rendering', progress: 0.78, startedAt: now - 120_000, timings: undefined, activity: live, analysis: { ...analysis, afterSheet: null } })] }
  }
  if (s === 'transcript') {
    const now = Date.now()
    const follow = asst({
      id: 'a2', turn: 2, jobId: 'p-run', stage: 'rendering', startedAt: now - 30_000, timings: undefined, progress: 0.7,
      activity: runningActivity.map((e) => ({ ...e, at: now - 30_000 + (e.at - t0), endedAt: e.endedAt === null ? null : now - 30_000 + (e.endedAt - t0) })),
    })
    return { ...base, messages: [user('u1', prompt), { ...done, activity: finishedActivity }, user('u2', 'Make the captions bigger.'), follow] }
  }
  if (s === 'looks') {
    // Stills of a real run (backend2 must be running on :4100 and still have this job folder).
    const still = (id: string) => `http://127.0.0.1:4100/files/1113-211843-4eb8/look/${id}.jpg`
    return {
      ...base,
      messages: [user('u1', prompt), asst({
        stage: 'planning', progress: 0.34, message: 'Choosing a template', timings: timings.slice(0, 2),
        lookChoice: {
          open: true, secondsLeft: 47, seconds: 60, receivedAt: Date.now(),
          options: [
            { id: 'depth', label: 'Bold cut-out, yellow', desc: 'Speaker cut out on black, heavy yellow capitals, fast cuts.', best: true, imageUrl: still('depth') },
            { id: 'mix', label: 'Retro footage, yellow', desc: 'Retro desktop windows, yellow type with a script accent.', best: false, imageUrl: still('mix') },
            { id: 'bar', label: 'Clean footage, blue', desc: 'White cards, black type, calm pace.', best: false, imageUrl: still('bar') },
          ],
        },
      })],
    }
  }
  if (s === 'empty') return { ...base, messages: [], jobId: null, projectId: null }
  if (s === 'talk' || s === 'typing') {
    const ask = 'make a 30 second promo for my cafe'
    const reply = asst({
      id: 'a-talk', kind: 'chat', status: s === 'typing' ? 'running' : 'complete', stage: null, progress: null, timings: undefined,
      reply: s === 'typing' ? null : 'I can do that, but I need something to work with. You can upload your footage, pick a video you already uploaded, or I can build it for you from motion graphics and stock B-roll. Which do you prefer?',
      suggestions: s === 'typing' ? [] : [
        { id: 'upload', label: 'Upload footage', action: 'upload' },
        { id: 'library', label: 'Pick from library (3)', action: 'library' },
        { id: 'generate', label: 'Make it with motion graphics and B-roll', action: 'send', prompt: 'x' },
      ],
    })
    return { ...base, jobId: 'p-talk', canFollowUp: s !== 'typing', videoIds: [], messages: [user('u1', ask), reply] }
  }
  if (s === 'done') return { ...base, messages: [user('u1', prompt), done], canFollowUp: true }
  if (s === 'failed')
    return {
      ...base,
      messages: [user('u1', prompt), asst({ status: 'failed', stage: null, progress: 0.4, timings: timings.slice(0, 2), finishedAt: t0 + 3 * MIN, error: 'The render worker ran out of memory on the 4K clip. Try a shorter video.' })],
    }
  return { ...base, messages: [user('u1', prompt), asst({})] }
}

/** Free-credit banner scenarios; the claim call is faked per scenario (type +91 98765 43210, press Claim). */
const CREDIT_SCENARIOS = ['credit-unclaimed', 'credit-claiming', 'credit-error', 'credit-success', 'credit-402']
const offer: FreeCreditStatus = { enabled: true, claimed: false, tokens: 1_500_000, usd: 2, phoneMasked: null }

function creditApi(s: string): Partial<AccountApi> {
  return {
    entitlement: async () => null,
    freeCredit: async () => offer,
    claimFreeCredit: async () => {
      if (s === 'credit-claiming') return new Promise<FreeCreditStatus>(() => undefined)
      if (s === 'credit-error') throw new ApiError(409, '409 This phone number already received the free credit. Email hello@trybroll.com if this is a mistake.')
      return { ...offer, claimed: true, phoneMasked: '+91 98xxxxxx10' }
    },
  }
}

/** Seeds the chat store + fake APIs so the logged-in screens can be looked at. Dev only. */
export function PreviewClient({ scenario, open, locale = 'en' }: { scenario: string; open?: string; locale?: Locale }) {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let mounted = true
    const previousLocale = useLocale.getState().locale
    queueMicrotask(() => { if (mounted) useLocale.setState({ locale }) })
    stopPolling()
    setChatApi({
      createJob: async () => { throw new Error('preview') },
      followUp: async () => { throw new Error('preview') },
      getJob: () => new Promise(() => undefined),
      cancelJob: async () => { throw new Error('preview') },
    })
    // pin and delete are kept in memory here, so the menu can be tried without an account
    const preview = [...jobs]
    setHistoryApi({
      list: async () => [...preview].sort((a, b) => Number(b.pinned === true) - Number(a.pinned === true)),
      get: async () => { throw new Error('preview') },
      pin: async (id, pinned) => { const j = preview.find((x) => x.id === id); if (j) j.pinned = pinned },
      remove: async (id) => { const i = preview.findIndex((x) => x.id === id); if (i >= 0) preview.splice(i, 1) },
    })
    const acct = isAccountScenario(scenario)
    const credit = CREDIT_SCENARIOS.includes(scenario)
    setAccountApi(acct ? accountFixtureApi(scenario) : scenario === 'artifacts' ? accountFixtureApi('acct-free') : credit ? creditApi(scenario) : null)
    useAccount.getState().reset()
    markFreshStartDone() // the seeded chat is the point of the preview
    useAuth.setState({ status: 'authenticated', user: { id: 'preview', email: 'preview@example.com', name: 'Preview', isAdmin: acct } })
    useChat.setState({ ...seed(acct ? 'done' : credit ? 'empty' : scenario), userId: 'preview', history: [], historyState: 'idle' })
    if (scenario === 'credit-402') {
      useChat.setState({ actionError: new ApiError(402, '402 An active subscription or Weekly Pass is required to use AI features.', { reason: 'subscription_required' }) })
    }
    if (acct && ['usage', 'billing', 'help', 'legal'].includes(open ?? '')) useAccount.getState().openDialog(open as AccountDialog)
    setReady(true)
    const clean = () => {
      try {
        localStorage.removeItem('edito.chat-web.auth.v1')
        localStorage.removeItem('edito.chat-web.chat.v1')
        localStorage.removeItem('edito.chat-web.account.v1')
      } catch {
        // nothing to clean
      }
    }
    window.addEventListener('pagehide', clean)
    return () => {
      mounted = false
      useLocale.setState({ locale: previousLocale })
      window.removeEventListener('pagehide', clean)
      clean()
      stopPolling()
      setChatApi(null)
      setHistoryApi(null)
      setAccountApi(null)
      useAccount.getState().reset()
    }
  }, [scenario, open, locale])
  return ready ? <><ChatScreen />{scenario === 'artifacts' && <ArtifactFixtureControls />}</> : null
}
