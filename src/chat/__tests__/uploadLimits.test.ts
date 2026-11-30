import { describe, expect, it } from 'vitest'
import { friendlyError } from '@/lib/friendlyError'
import { isWindowsComputer } from '../software'
import { MAX_JOIN_VIDEOS, SoftwareNeededError, tooBigText, uploadLimitProblem } from '../uploadLimits'

const MB = 1024 ** 2
const times = (n: number, size = MB) => Array<number>(n).fill(size)

describe('upload limits', () => {
  it('sends anything over 500 MB to the software, one file or many', () => {
    expect(uploadLimitProblem([], [500 * MB])).toBeNull()
    expect(uploadLimitProblem([], [501 * MB])).toBeInstanceOf(SoftwareNeededError)
    expect(uploadLimitProblem([{ size: 300 * MB }], [250 * MB])).toBeInstanceOf(SoftwareNeededError)
  })

  it('does not refuse a library pick for its size (it is already uploaded)', () => {
    expect(uploadLimitProblem([{ size: 900 * MB }], [0])).toBeNull()
  })

  it('allows up to the count and refuses more, saying how many fit', () => {
    expect(uploadLimitProblem([], times(MAX_JOIN_VIDEOS))).toBeNull()
    expect(uploadLimitProblem([], times(17))!.message).toBe('One edit can take up to 10 videos. Choose 10 or fewer.')
    expect(uploadLimitProblem(Array(8).fill({ size: MB }), times(5))!.message).toContain('You can add 2 more.')
    expect(uploadLimitProblem(Array(10).fill({}), times(1))!.message).toContain('Remove one')
  })

  it('offers the download only to a Windows computer', () => {
    expect(isWindowsComputer('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe(true)
    expect(isWindowsComputer('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')).toBe(false)
    expect(isWindowsComputer('Mozilla/5.0 (Linux; Android 14)')).toBe(false)
    expect(tooBigText(true)).toContain('Download it')
    expect(tooBigText(false)).toContain('for Windows')
  })

  it('reaches the screen as written', () => {
    for (const windows of [true, false]) {
      expect(friendlyError(new Error(tooBigText(windows))).message).toBe(tooBigText(windows))
    }
  })
})
