import { useEffect, useRef, useState } from 'react'
import type { SpeechStatus } from '../platform/speech'
import { DEFAULT_SETTINGS, type PaperColor, type PinyinMode, type ReaderFont, type Settings } from '../state'
import { Icon } from './icons'

interface Props {
  settings: Settings
  onSettings: (patch: Partial<Settings>) => void
  playing: boolean
  speechStatus: SpeechStatus
  voiceName: string
  onTogglePlay: () => void
  onStop: () => void
}

const PY_LABELS: Record<PinyinMode, string> = { all: '全部', hard: '难字', off: '关' }
const FONT_LABELS: Record<ReaderFont, string> = { kai: '楷体', hei: '黑体', song: '宋体' }
const PAPERS: { id: PaperColor; color: string; label: string }[] = [
  { id: 'white', color: '#ffffff', label: '白色' },
  { id: 'cream', color: '#fbf6ea', label: '米色' },
  { id: 'mint', color: '#eaf5ee', label: '浅绿' },
  { id: 'yellow', color: '#fff7d6', label: '鹅黄' },
]
const RATES = [0.6, 0.8, 1]

const SPEECH_HINT: Record<SpeechStatus, string> = {
  ready: '',
  unsupported: '这个浏览器不支持语音朗读',
  'no-voice': '没有找到中文语音，朗读不可用',
}

export function Toolbar({ settings, onSettings, playing, speechStatus, voiceName, onTogglePlay, onStop }: Props) {
  const [more, setMore] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  // 点到菜单外面就收起
  useEffect(() => {
    if (!more) return
    const onDown = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMore(false)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [more])

  const speechReady = speechStatus === 'ready'

  return (
    <div className="toolbar" role="toolbar" aria-label="阅读设置">
      <div className="toolbar-group">
        <span className="small muted">注音</span>
        <div className="seg" role="group" aria-label="注音方式">
          {(['all', 'hard', 'off'] as PinyinMode[]).map((m) => (
            <button key={m} aria-pressed={settings.pinyin === m} onClick={() => onSettings({ pinyin: m })}>
              {PY_LABELS[m]}
            </button>
          ))}
        </div>
      </div>

      <div className="toolbar-group">
        <button className="btn btn-ghost" aria-pressed={settings.chunk} title="把词和词分开，中间留一点空" onClick={() => onSettings({ chunk: !settings.chunk })}>
          词块
        </button>
        <button className="btn btn-ghost" aria-pressed={settings.focus} title="只照亮正在读的那一行（↑↓ 换行）" onClick={() => onSettings({ focus: !settings.focus })}>
          <Icon name="focus" />
          专注行
        </button>
      </div>

      <span className="toolbar-sep" />

      <div className="toolbar-group">
        <button
          className={`play-btn ${playing ? 'playing' : ''}`}
          onClick={onTogglePlay}
          disabled={!speechReady}
          aria-label={playing ? '暂停朗读' : '开始朗读'}
          title={speechReady ? `朗读全文（空格键），语音：${voiceName}` : SPEECH_HINT[speechStatus]}
        >
          <Icon name={playing ? 'pause' : 'play'} />
        </button>
        <button className="btn btn-ghost btn-icon btn-sm" onClick={onStop} disabled={!speechReady} aria-label="停止朗读" title="停止朗读">
          <Icon name="stop" />
        </button>
        <select
          className="rate-select"
          aria-label="朗读语速"
          value={settings.rate}
          onChange={(e) => onSettings({ rate: Number(e.target.value) })}
          disabled={!speechReady}
        >
          {RATES.map((r) => (
            <option key={r} value={r}>
              {r < 0.7 ? '慢' : r < 1 ? '较慢' : '正常'}
            </option>
          ))}
        </select>
      </div>

      {!speechReady && <span className="small muted">{SPEECH_HINT[speechStatus]}</span>}

      <span className="toolbar-spacer" />

      <div className="toolbar-group">
        <button className="btn btn-ghost btn-icon btn-sm" aria-label="字小一点" title="字小一点" disabled={settings.fontSize <= 22} onClick={() => onSettings({ fontSize: settings.fontSize - 2 })}>
          <Icon name="minus" />
        </button>
        <button className="btn btn-ghost btn-icon btn-sm" aria-label="字大一点" title="字大一点" disabled={settings.fontSize >= 40} onClick={() => onSettings({ fontSize: settings.fontSize + 2 })}>
          <Icon name="plus" />
        </button>
        <div ref={menuRef} style={{ position: 'relative' }}>
          <button className="btn" aria-expanded={more} onClick={() => setMore(!more)}>
            更多
            <Icon name="chevron" />
          </button>
          {more && (
            <div className="popover-menu" role="group" aria-label="更多阅读设置">
              <div className="row">
                <label>行距</label>
                <input
                  type="range"
                  min={1.7}
                  max={2.6}
                  step={0.1}
                  value={settings.lineHeight}
                  aria-label="行距"
                  onChange={(e) => onSettings({ lineHeight: Number(e.target.value) })}
                />
              </div>
              <div className="row">
                <label>字体</label>
                <div className="seg" role="group" aria-label="字体">
                  {(['kai', 'hei', 'song'] as ReaderFont[]).map((f) => (
                    <button key={f} aria-pressed={settings.font === f} onClick={() => onSettings({ font: f })}>
                      {FONT_LABELS[f]}
                    </button>
                  ))}
                </div>
              </div>
              <div className="row">
                <label>纸色</label>
                <div className="swatches" role="group" aria-label="纸色">
                  {PAPERS.map((p) => (
                    <button
                      key={p.id}
                      className="swatch"
                      style={{ background: p.color }}
                      aria-pressed={settings.paper === p.id}
                      aria-label={p.label}
                      title={p.label}
                      onClick={() => onSettings({ paper: p.id })}
                    />
                  ))}
                </div>
              </div>
              <div className="row">
                <button className="btn btn-sm" onClick={() => onSettings({ ...DEFAULT_SETTINGS, rate: settings.rate })}>
                  恢复默认
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
