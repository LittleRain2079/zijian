import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildDoc, type Doc } from '../engine/text'
import { SpeechReader, defaultSynth, pickVoice, type ChunkPos, type SpeechStatus } from './speech'

// 用假的语音引擎验证排队逻辑：真实设备上没有声卡也能跑。
class FakeUtterance {
  lang = ''
  rate = 1
  private picked: unknown = null
  get voice(): unknown {
    return this.picked
  }
  set voice(value: unknown) {
    this.picked = value
  }
  onstart: (() => void) | null = null
  onend: (() => void) | null = null
  onerror: (() => void) | null = null
  constructor(public text: string) {}
}

function fakeSynth(voices: unknown[] = [{ name: 'Microsoft Xiaoxiao', lang: 'zh-CN', localService: true }]) {
  const spoken: FakeUtterance[] = []
  let cancelled = 0
  const listeners: (() => void)[] = []
  return {
    spoken,
    get cancelled() {
      return cancelled
    },
    listeners,
    speak: (u: FakeUtterance) => void spoken.push(u),
    cancel: () => void cancelled++,
    getVoices: () => voices,
    addEventListener: (_type: string, listener: () => void) => listeners.push(listener),
    removeEventListener: () => void listeners.pop(),
  }
}

let doc: Doc
const chunks: (ChunkPos | null)[] = []
const states: boolean[] = []
const statuses: SpeechStatus[] = []

function reader(synth: ReturnType<typeof fakeSynth> | null, rate = 1) {
  return new SpeechReader(
    synth as never,
    () => doc,
    { onChunk: (p) => chunks.push(p), onState: (s) => states.push(s), onStatus: (s) => statuses.push(s) },
    rate,
  )
}

beforeEach(() => {
  Object.defineProperty(globalThis, 'SpeechSynthesisUtterance', { value: FakeUtterance, configurable: true, writable: true })
  doc = buildDoc('床前明月光，疑是地上霜。\n举头望明月，低头思故乡。')
  chunks.length = 0
  states.length = 0
  statuses.length = 0
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  Reflect.deleteProperty(globalThis, 'SpeechSynthesisUtterance')
})

describe('语音选型', () => {
  const voice = (name: string, lang: string, localService = true) =>
    ({ name, lang, localService, default: false, voiceURI: name }) as SpeechSynthesisVoice

  it('优先选本机的中文语音', () => {
    expect(pickVoice([voice('English', 'en-US'), voice('Microsoft Huihui', 'zh-CN')])?.name).toBe('Microsoft Huihui')
  })

  it('偏好的音色排在前面', () => {
    expect(pickVoice([voice('Microsoft Huihui', 'zh-CN'), voice('Microsoft Xiaoxiao', 'zh-CN')])?.name).toBe('Microsoft Xiaoxiao')
  })

  it('没有中文语音时返回 null', () => {
    expect(pickVoice([voice('English', 'en-US')])).toBeNull()
    expect(pickVoice([])).toBeNull()
  })
})

describe('朗读控制器', () => {
  it('没有语音合成能力时标记为不支持，调用不出错', () => {
    const r = reader(null)
    expect(r.status).toBe('unsupported')
    expect(() => r.play()).not.toThrow()
    expect(states).toEqual([])
  })

  it('没有中文语音时标记为无语音', () => {
    const r = reader(fakeSynth([]))
    expect(r.status).toBe('no-voice')
  })

  it('语音列表取不出来的浏览器按「没有语音」处理，调用不出错', () => {
    // 「没有语音」时界面会禁用朗读按钮，这里只保证控制器自己不会因此报错
    const broken = { ...fakeSynth(), getVoices: () => { throw new Error('not implemented') } }
    const r = reader(broken as never)
    expect(r.status).toBe('no-voice')
    expect(() => {
      r.play()
      r.speakOnce('你好')
      r.pause()
      r.stop()
    }).not.toThrow()
    expect(statuses).toEqual(['no-voice'])
  })

  it('speechSynthesis 是残缺的对象时，当成不支持', () => {
    vi.stubGlobal('window', { speechSynthesis: { speak: () => {}, cancel: () => {} } })
    expect(defaultSynth()).toBeNull()
    vi.stubGlobal('window', { speechSynthesis: {} })
    expect(defaultSynth()).toBeNull()
    vi.stubGlobal('window', {})
    expect(defaultSynth()).toBeNull()
    // 完整的对象才接上
    const said: string[] = []
    vi.stubGlobal('window', { speechSynthesis: { speak: (u: FakeUtterance) => said.push(u.text), cancel: () => {}, getVoices: () => [] } })
    const synth = defaultSynth()
    synth?.speak(new FakeUtterance('你好') as never)
    expect(synth?.getVoices()).toEqual([])
    expect(() => synth?.addEventListener('voiceschanged', () => {})).not.toThrow()
    expect(said).toEqual(['你好'])
    vi.unstubAllGlobals()
  })

  it('按句、按小块依次朗读，读到最后通知结束', () => {
    const synth = fakeSynth()
    const r = reader(synth)
    r.play()
    expect(synth.spoken.map((u) => u.text)).toEqual(['床前明月光，'])
    expect(states).toEqual([true])
    synth.spoken[0].onstart?.()
    expect(chunks).toEqual([{ sent: 0, chunk: 0 }])
    synth.spoken[0].onend?.()
    expect(synth.spoken[1].text).toBe('疑是地上霜。')
    synth.spoken[1].onstart?.()
    synth.spoken[1].onend?.()
    expect(synth.spoken[2].text).toBe('举头望明月，')
    synth.spoken[2].onend?.()
    expect(synth.spoken[3].text).toBe('低头思故乡。')
    synth.spoken[3].onstart?.()
    synth.spoken[3].onend?.()
    expect(synth.spoken).toHaveLength(4)
    expect(states).toEqual([true, false])
    expect(chunks.filter(Boolean).at(-1)).toEqual({ sent: 1, chunk: 1 })
    // 读完后清掉高亮
    expect(chunks.at(-1)).toBeNull()
  })

  it('暂停时保留当前高亮，停止时清除', () => {
    const synth = fakeSynth()
    const r = reader(synth)
    r.play()
    synth.spoken[0].onstart?.()
    r.pause()
    expect(chunks.at(-1)).toEqual({ sent: 0, chunk: 0 })
    r.play()
    synth.spoken[1].onstart?.()
    r.stop()
    expect(chunks.at(-1)).toBeNull()
  })

  it('从某个字开始读', () => {
    const synth = fakeSynth()
    const r = reader(synth)
    r.seekToCell(doc.cells.findIndex((c) => c.ch === '霜'))
    r.play()
    expect(synth.spoken[0].text).toBe('疑是地上霜。')
  })

  it('暂停后从同一块继续', () => {
    const synth = fakeSynth()
    const r = reader(synth)
    r.play()
    synth.spoken[0].onstart?.()
    synth.spoken[0].onend?.()
    r.pause()
    expect(states.at(-1)).toBe(false)
    expect(r.position).toEqual({ sent: 0, chunk: 1 })
    r.play()
    expect(synth.spoken.at(-1)?.text).toBe('疑是地上霜。')
  })

  it('停止后回到开头', () => {
    const synth = fakeSynth()
    const r = reader(synth)
    r.play()
    synth.spoken[0].onstart?.()
    synth.spoken[0].onend?.()
    r.stop()
    expect(r.position).toEqual({ sent: 0, chunk: 0 })
    expect(chunks.at(-1)).toBeNull()
    r.play()
    expect(synth.spoken.at(-1)?.text).toBe('床前明月光，')
  })

  it('取消之后迟到的回调不会推进进度', () => {
    const synth = fakeSynth()
    const r = reader(synth)
    r.play()
    const stale = synth.spoken[0]
    r.stop()
    stale.onend?.()
    expect(synth.spoken).toHaveLength(1)
    expect(states).toEqual([true, false])
  })

  it('语音引擎出错时跳到下一块', () => {
    const synth = fakeSynth()
    const r = reader(synth)
    r.play()
    synth.spoken[0].onstart?.()
    synth.spoken[0].onerror?.()
    expect(synth.spoken[1].text).toBe('疑是地上霜。')
  })

  it('引擎不回调时，看门狗会跳到下一块', () => {
    const synth = fakeSynth()
    const r = reader(synth)
    r.play()
    // “床前明月光，” 6 个字，按每字 700ms 再加 5 秒
    vi.advanceTimersByTime(6 * 700 + 5000 + 1)
    expect(synth.spoken[1].text).toBe('疑是地上霜。')
    vi.advanceTimersByTime(60_000)
    expect(states.at(-1)).toBe(false)
  })

  it('朗读中调整语速，会从当前这一块重新读', () => {
    const synth = fakeSynth()
    const r = reader(synth)
    r.play()
    synth.spoken[0].onstart?.()
    r.setRate(0.5)
    expect(synth.spoken).toHaveLength(2)
    expect(synth.spoken[1].text).toBe('床前明月光，')
    expect(synth.spoken[1].rate).toBe(0.5)
  })

  it('设置音色出错时退回默认语音，照样能读', () => {
    class PickyUtterance extends FakeUtterance {
      get voice(): unknown {
        return null
      }
      set voice(_value: unknown) {
        throw new TypeError('不认得这个音色')
      }
    }
    Object.defineProperty(globalThis, 'SpeechSynthesisUtterance', { value: PickyUtterance, configurable: true, writable: true })
    const synth = fakeSynth()
    const r = reader(synth)
    r.play()
    expect(synth.spoken[0].text).toBe('床前明月光，')
    expect(synth.spoken[0].lang).toBe('zh-CN')
    r.dispose()
  })

  it('引擎不肯读时跳到下一块，不会停在“朗读中”', () => {
    const synth = fakeSynth()
    let calls = 0
    synth.speak = () => {
      calls++
      throw new Error('读不了')
    }
    const r = reader(synth)
    r.play()
    expect(r.playing).toBe(false)
    expect(states).toEqual([true, false])
    expect(calls).toBeGreaterThan(1)
    expect(() => r.speakOnce('你好')).not.toThrow()
  })
})
