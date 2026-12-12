import { useLayoutEffect, useRef, useState } from 'react'
import { readingsOf, type Doc } from '../engine/text'
import { Icon } from './icons'

// 点开一个字后出现的小气泡：看读音、换多音字读音、朗读、加入生字本。

interface Props {
  index: number
  doc: Doc
  overrides: Readonly<Record<number, string>>
  inBook: boolean
  canSpeak: boolean
  /** 纸张重新排版的次数：变了就重新量位置 */
  relayout: number
  onOverride: (i: number, py: string) => void
  onToggleBook: (i: number) => void
  onSpeak: (text: string) => void
  onPlay: (i: number) => void
  onClose: () => void
}

export function CharPopover({ index, doc, overrides, inBook, canSpeak, relayout, onOverride, onToggleBook, onSpeak, onPlay, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const cell = doc.cells[index]
  const word = cell.word >= 0 ? doc.words[cell.word] : null
  const py = overrides[index] ?? cell.py
  const readings = [...new Set([py, ...readingsOf(cell.ch)])]

  useLayoutEffect(() => {
    const pop = ref.current
    const paper = pop?.parentElement
    const el = paper?.querySelector<HTMLElement>(`[data-i="${index}"]`)
    if (!pop || !paper || !el) return
    const r = el.getBoundingClientRect()
    const p = paper.getBoundingClientRect()
    const pr = pop.getBoundingClientRect()
    let top = r.top - p.top - pr.height - 12
    let left = r.left + r.width / 2 - p.left - pr.width / 2
    if (top < 0) top = r.bottom - p.top + 12
    left = Math.max(8, Math.min(left, p.width - pr.width - 8))
    setPos({ left, top })
  }, [index, relayout])

  return (
    <div
      className="char-pop"
      ref={ref}
      role="dialog"
      aria-label={`“${cell.ch}”的读音和操作`}
      style={pos ? { left: pos.left, top: pos.top } : { visibility: 'hidden', left: 0, top: 0 }}
    >
      <div className="char-pop-head">
        <span className="char-pop-char">{cell.ch}</span>
        {/* 单独成词的字不必把字再写一遍 */}
        <div className="char-pop-word">
          {word && word.text.length > 1 && word.text}
          <b>{py}</b>
          {word && word.text.length > 1 && <span className="small">{word.py}</span>}
        </div>
        <button className="btn btn-ghost btn-icon btn-sm" style={{ marginLeft: 'auto' }} onClick={onClose} aria-label="关闭">
          <Icon name="close" />
        </button>
      </div>

      {readings.length > 1 && (
        <div className="char-pop-section">
          <div className="char-pop-label">多音字 · 点一下换成这个读音</div>
          <div className="chips">
            {readings.map((r) => (
              <button key={r} className="chip" aria-pressed={r === py} onClick={() => onOverride(index, r)}>
                {r}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="char-pop-actions">
        <button className="btn" disabled={!canSpeak || !word} onClick={() => word && onSpeak(word.text)}>
          <Icon name="volume" />
          读这个词
        </button>
        <button className="btn" disabled={!canSpeak} onClick={() => onPlay(index)}>
          <Icon name="play" />
          从这里读
        </button>
        <button className="btn wide" onClick={() => onToggleBook(index)} aria-pressed={inBook}>
          <Icon name={inBook ? 'check' : 'star'} />
          {inBook ? '已在生字本' : '加入生字本'}
        </button>
      </div>
    </div>
  )
}
