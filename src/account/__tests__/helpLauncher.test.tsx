// @vitest-environment jsdom
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { HelpLauncher } from '../components/HelpLauncher'
import { useHelp } from '../helpStore'
import { StuckNudge } from '@/chat/StuckNudge'
import { newAssistant } from '@/chat/chatState'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let root: Root
let host: HTMLDivElement
function Harness() {
  const [nudge, setNudge] = useState(true)
  return <><textarea data-testid="chat-input" /><HelpLauncher />{nudge && <StuckNudge message={newAssistant('a', 'fixture-job', 1)} onDismiss={() => setNudge(false)} />}</>
}
beforeEach(async () => {
  useHelp.setState({ open: null, menu: null, flow: null })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => root.render(<Harness />))
})
afterEach(async () => { await act(async () => root.unmount()); host.remove(); useHelp.getState().hide() })

describe('shared Help dialog with the desktop-only launcher', () => {
  it('the real stuck nudge opens the shared bug dialog with its support context', async () => {
    const report = host.querySelector<HTMLButtonElement>('[data-testid="stuck-report"]')!
    report.focus()
    await act(async () => report.click())
    expect(useHelp.getState().open).toMatchObject({ tab: 'bug', prefill: { context: { stuck: true, jobId: 'fixture-job' } } })
    expect(document.querySelector('[data-testid="dialog-help"]')).not.toBeNull()
    expect(host.querySelector('[data-testid="stuck-nudge"]')).toBeNull()
    await act(async () => useHelp.getState().hide())
    expect(document.activeElement).toBe(host.querySelector('[data-testid="chat-input"]'))
  })

  it('still supports programmatic FAQ and prefilled feature opening', async () => {
    await act(async () => useHelp.getState().show('faq'))
    expect(document.querySelector('[data-testid="help-tab-faq"]')?.getAttribute('aria-selected')).toBe('true')
    await act(async () => useHelp.getState().show('feature', { subject: 'Fixture suggestion', message: 'No submission' }))
    expect(document.querySelector('[data-testid="help-tab-feature"]')?.getAttribute('aria-selected')).toBe('true')
    expect(document.querySelector('[data-testid="help-form"]')).not.toBeNull()
    expect(useHelp.getState().open?.prefill?.subject).toBe('Fixture suggestion')
  })

  it('returns focus to the launcher when it was the connected opener', async () => {
    const launcher = host.querySelector<HTMLButtonElement>('[data-testid="help-launcher"]')!
    launcher.focus()
    await act(async () => launcher.click())
    await act(async () => useHelp.getState().hide())
    expect(document.activeElement).toBe(launcher)
  })
})
