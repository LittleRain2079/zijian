import { chunksOfSentence, textOf, type Doc } from '../engine/text'

// 朗读控制器：按“句 → 小块”依次交给浏览器语音，读到哪一块就通知到哪一块。
// 语音引擎可以注入，方便在没有声卡的测试环境里验证排队逻辑。

export interface ChunkPos {
  sent: number
  chunk: number
}

interface QueueItem extends ChunkPos {
  text: string
}

export type SpeechStatus = 'unsupported' | 'no-voice' | 'ready'

export interface SpeechSynth {
  speak(utterance: SpeechSynthesisUtterance): void
  cancel(): void
  getVoices(): SpeechSynthesisVoice[]
  addEventListener(type: 'voiceschanged', listener: () => void): void
  removeEventListener(type: 'voiceschanged', listener: () => void): void
}

/** 中文语音的偏好顺序：优先本机自带的，音色更适合朗读的 */
const PREFERRED = ['xiaoxiao', 'xiaoyi', 'yunxi', 'yunyang', 'kangkang', 'huihui', 'yaoyao', 'google', 'tingting', 'meijia', 'sinji', 'lili']

export function pickVoice(voices: readonly SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const zh = voices.filter((v) => /^zh\b|^zh[-_]/i.test(v.lang))
  if (!zh.length) return null
  const rank = (v: SpeechSynthesisVoice) => {
    const name = v.name.toLowerCase()
    const idx = PREFERRED.findIndex((p) => name.includes(p))
    return (idx < 0 ? PREFERRED.length : idx) + (v.localService ? 0 : 0.5)
  }
  return [...zh].sort((a, b) => rank(a) - rank(b))[0]
}

/** 指定中文，并尽量用选好的音色。个别浏览器在音色失效时会抛错，那就退回系统默认的中文语音。 */
function applyVoice(utter: SpeechSynthesisUtterance, voice: SpeechSynthesisVoice | null) {
  utter.lang = 'zh-CN'
  if (!voice) return
  try {
    utter.voice = voice
  } catch {
    /* 用默认的中文语音 */
  }
}

export class SpeechReader {
  private index = 0
  private utter: SpeechSynthesisUtterance | null = null
  private watchdog: ReturnType<typeof setTimeout> | null = null
  private voices: SpeechSynthesisVoice[] = []
  private voice: SpeechSynthesisVoice | null = null
  private cancelled = 0
  status: SpeechStatus = 'unsupported'
  playing = false

  constructor(
    private synth: SpeechSynth | null,
    private doc: () => Doc | null,
    private handlers: {
      onChunk: (pos: ChunkPos | null) => void
      onState: (playing: boolean) => void
      onStatus: (status: SpeechStatus) => void
    },
    public rate = 0.8,
  ) {
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') {
      this.status = 'unsupported'
      return
    }
    this.refreshVoices()
    this.onVoices = () => this.refreshVoices()
    synth.addEventListener('voiceschanged', this.onVoices)
  }

  private onVoices: (() => void) | null = null

  /** 不再使用时移除监听 */
  dispose() {
    this.stop()
    if (this.synth && this.onVoices) this.synth.removeEventListener('voiceschanged', this.onVoices)
    this.onVoices = null
  }

  /** 单独朗读一个词或一句话，不影响当前朗读进度 */
  speakOnce(text: string) {
    if (this.status === 'unsupported' || !this.synth) return
    this.pause()
    this.cancel()
    const utter = new SpeechSynthesisUtterance(text)
    utter.rate = this.rate
    applyVoice(utter, this.voice)
    try {
      this.synth.speak(utter)
    } catch {
      /* 读不出声就算了，不打断阅读 */
    }
  }

  private refreshVoices() {
    if (!this.synth) return
    let voices: SpeechSynthesisVoice[] = []
    try {
      voices = (this.synth.getVoices() ?? []).filter((v): v is SpeechSynthesisVoice => v != null)
    } catch {
      /* 语音列表取不出来的浏览器按「没有语音」处理，别的功能照常 */
    }
    this.voices = voices
    this.voice = pickVoice(this.voices)
    const next: SpeechStatus = this.voices.length === 0 ? 'no-voice' : this.voice ? 'ready' : 'no-voice'
    if (next !== this.status) {
      this.status = next
      this.handlers.onStatus(next)
    }
  }

  /** 当前语音的名称，用于界面提示 */
  get voiceName(): string {
    return this.voice?.name ?? ''
  }

  /** 跳到第 sent 句第 chunk 块（不传 chunk 表示这句的开头） */
  seek(sent: number, chunk = 0) {
    const doc = this.doc()
    if (!doc) return
    this.cancel()
    const count = doc.sentences.slice(0, sent).reduce((n, _, i) => n + chunksOfSentence(doc, i).length, 0)
    this.index = count + Math.max(0, chunk)
  }

  /** 从某个字开始读 */
  seekToCell(cell: number) {
    const doc = this.doc()
    if (!doc) return
    const sent = doc.cells[cell]?.sent ?? 0
    const chunks = chunksOfSentence(doc, sent)
    const chunk = Math.max(0, chunks.findIndex((c) => cell >= c.start && cell < c.end))
    this.seek(sent, chunk)
  }

  get position(): ChunkPos | null {
    const item = this.queueItem(this.index)
    return item ? { sent: item.sent, chunk: item.chunk } : null
  }

  private queueItem(i: number): QueueItem | null {
    const doc = this.doc()
    if (!doc) return null
    let seen = 0
    for (let s = 0; s < doc.sentences.length; s++) {
      const chunks = chunksOfSentence(doc, s)
      if (i < seen + chunks.length) {
        const c = chunks[i - seen]
        return { sent: s, chunk: i - seen, text: textOf(doc, c.start, c.end) }
      }
      seen += chunks.length
    }
    return null
  }

  play() {
    if (this.status === 'unsupported' || !this.synth) return
    if (this.playing) return
    this.playing = true
    this.handlers.onState(true)
    this.speakNext()
  }

  pause() {
    if (!this.playing) return
    this.playing = false
    this.cancel()
    this.handlers.onState(false)
  }

  stop() {
    this.playing = false
    this.index = 0
    this.cancel()
    this.handlers.onState(false)
    this.handlers.onChunk(null)
  }

  setRate(rate: number) {
    this.rate = rate
    if (this.playing) {
      const at = this.position
      this.cancel()
      if (at) this.seek(at.sent, at.chunk)
      this.speakNext()
    }
  }

  private cancel() {
    this.cancelled++
    this.clearWatchdog()
    if (this.utter) {
      this.utter.onstart = null
      this.utter.onend = null
      this.utter.onerror = null
      this.utter = null
    }
    this.synth?.cancel()
  }

  private clearWatchdog() {
    if (this.watchdog) clearTimeout(this.watchdog)
    this.watchdog = null
  }

  private speakNext() {
    const item = this.queueItem(this.index)
    const ticket = this.cancelled
    if (!item) {
      // 读完了
      this.playing = false
      this.handlers.onState(false)
      this.handlers.onChunk(null)
      return
    }
    const text = item.text.trim()
    if (!text) {
      this.index++
      this.speakNext()
      return
    }
    const utter = new SpeechSynthesisUtterance(text)
    utter.rate = this.rate
    applyVoice(utter, this.voice)
    utter.onstart = () => {
      if (ticket !== this.cancelled) return
      this.handlers.onChunk({ sent: item.sent, chunk: item.chunk })
    }
    utter.onend = () => {
      if (ticket !== this.cancelled) return
      this.clearWatchdog()
      this.index++
      this.speakNext()
    }
    utter.onerror = () => {
      if (ticket !== this.cancelled) return
      this.clearWatchdog()
      this.index++
      this.speakNext()
    }
    this.utter = utter
    // 有些语音引擎偶尔不回调，设一个看门狗，超时就跳到下一块
    this.watchdog = setTimeout(() => {
      if (ticket !== this.cancelled) return
      this.cancel()
      this.index++
      this.speakNext()
    }, (text.length * 700) / this.rate + 5000)
    try {
      this.synth?.speak(utter)
    } catch {
      // 引擎不肯读这一块：跳过去，别让界面停在“朗读中”
      this.cancel()
      this.index++
      this.speakNext()
    }
  }
}

export function defaultSynth(): SpeechSynth | null {
  if (typeof window === 'undefined') return null
  const synth = (window as unknown as { speechSynthesis?: Partial<SpeechSynthesis> }).speechSynthesis
  // 个别浏览器有 speechSynthesis 这个对象却是残缺的（Windows 上的 WebKit 就没有 getVoices）：当成不支持
  if (typeof synth?.speak !== 'function' || typeof synth.getVoices !== 'function') return null
  return {
    speak: (u) => synth.speak?.(u),
    cancel: () => synth.cancel?.(),
    getVoices: () => synth.getVoices?.() ?? [],
    addEventListener: (type, listener) => synth.addEventListener?.(type as keyof SpeechSynthesisEventMap, listener as EventListener),
    removeEventListener: (type, listener) => synth.removeEventListener?.(type as keyof SpeechSynthesisEventMap, listener as EventListener),
  }
}
