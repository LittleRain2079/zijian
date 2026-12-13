import { forwardRef, memo, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { Cell, Doc, Range } from '../engine/text'
import type { Settings } from '../state'
import { CharPopover } from './CharPopover'

export interface ReaderHandle {
  /** 把专注行移到上一行或下一行 */
  moveLine(dir: 1 | -1): void
  scrollToCell(i: number): void
}

export interface FluencyView {
  endCell: number | null
  errors: ReadonlySet<number>
  markErrors: boolean
}

export interface ReaderProps {
  doc: Doc
  title: string
  byline: string
  settings: Settings
  overrides: Readonly<Record<number, string>>
  bookChars: ReadonlySet<string>
  /** 正在朗读的小块 */
  speaking: Range | null
  selected: number | null
  /** 专注行停在这个字上 */
  anchor: number | null
  fluency: FluencyView | null
  canSpeak: boolean
  onCell: (i: number) => void
  /** 用 ↑ ↓ 移动专注行：只挪位置，不弹出气泡 */
  onMoveFocus: (i: number) => void
  onSpeak: (text: string) => void
  onPlayFrom: (i: number) => void
  onOverride: (i: number, py: string) => void
  onToggleBook: (i: number) => void
  /** 这一篇里改过读音的地方有多少处 */
  fixCount: number
  /** 打开读音纠错词表 */
  onCorrections: () => void
  onClose: () => void
}

const reduceMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

interface ParaProps {
  doc: Doc
  clusterIds: number[]
  pinyin: Settings['pinyin']
  speaking: Range | null
  selected: number | null
  fluency: FluencyView | null
  overrides: Readonly<Record<number, string>>
  bookChars: ReadonlySet<string>
  poem: boolean
  onCell: (i: number) => void
}

/** 一段文字。只在和这一段有关的状态变化时才重新渲染。 */
const ParagraphView = memo(function ParagraphView(p: ParaProps) {
  const { doc, clusterIds, pinyin, speaking, selected, fluency, overrides, bookChars, onCell } = p

  const showPy = (cell: Cell) => pinyin === 'all' || (pinyin === 'hard' && (cell.lvl !== 1 || cell.poly))

  const cellEl = (i: number) => {
    const cell = doc.cells[i]
    const py = cell.han ? (overrides[i] ?? cell.py) : ''
    const show = cell.han && showPy(cell)
    // 正在朗读的字连成一条带子：只在两头画圆角
    const active = speaking != null && i >= speaking.start && i < speaking.end
    const activeBefore = speaking != null && i - 1 >= speaking.start && i - 1 < speaking.end
    const activeAfter = speaking != null && i + 1 >= speaking.start && i + 1 < speaking.end
    const cls = [
      'cell',
      cell.han && 'han',
      !show && 'no-py',
      cell.ch === ' ' && 'space',
      cell.han && cell.lvl !== 1 && 'rare',
      cell.poly && 'poly',
      overrides[i] != null && 'overridden',
      active && 'active',
      active && !activeBefore && 'a-first',
      active && !activeAfter && 'a-last',
      selected === i && 'selected',
      fluency?.errors.has(i) && 'error',
      fluency?.endCell === i && 'fluency-end',
      cell.han && bookChars.has(cell.ch) && 'in-book',
    ]
      .filter(Boolean)
      .join(' ')
    return (
      <span key={i} className={cls} data-i={i} title={cell.poly ? '多音字，点一下可以换读音' : undefined} onClick={() => onCell(i)}>
        {cell.ch !== ' ' && <span className={py.length >= 6 ? 'py long' : 'py'}>{show ? py : ''}</span>}
        <span className="gt">{cell.ch}</span>
      </span>
    )
  }

  // 读屏软件读这一整段文字；逐字的格子和注音对读屏软件隐藏
  let plain = ''
  const from = doc.clusters[clusterIds[0]]?.start ?? 0
  const to = doc.clusters[clusterIds[clusterIds.length - 1]]?.end ?? 0
  for (let i = from; i < to; i++) plain += doc.cells[i].ch

  return (
    <p className={p.poem ? 'para poem' : 'para'}>
      <span className="sr-only">{plain}</span>
      <span aria-hidden="true">
        {clusterIds.map((ci, order) => {
          const range = doc.clusters[ci]
          // 换行单元 = 前导标点 + 词 + 收尾标点
          let ws = range.start
          while (ws < range.end && doc.cells[ws].word < 0) ws++
          let we = ws
          while (we < range.end && doc.cells[we].word >= 0) we++
          const cells: ReactNode[] = []
          for (let i = range.start; i < ws; i++) cells.push(cellEl(i))
          if (we > ws) {
            const word = doc.cells[ws].word
            const inside = []
            for (let i = ws; i < we; i++) inside.push(cellEl(i))
            cells.push(
              <span className="w" key={`w${word}`}>
                {inside}
              </span>,
            )
          }
          for (let i = we; i < range.end; i++) cells.push(cellEl(i))
          return (
            <span className={order % 2 ? 'cls odd' : 'cls'} key={ci}>
              {cells}
            </span>
          )
        })}
      </span>
    </p>
  )
})

export const Reader = forwardRef<ReaderHandle, ReaderProps>(function Reader(props, ref) {
  const { doc, title, byline, settings, speaking, selected, anchor, fluency } = props
  const paperRef = useRef<HTMLDivElement>(null)
  const [bar, setBar] = useState<{ top: number; height: number; below: number } | null>(null)
  const [tick, setTick] = useState(0)

  // 每一段包含哪些换行单元
  const paraClusters = useMemo(() => {
    const out: number[][] = doc.paragraphs.map(() => [])
    doc.clusters.forEach((c, ci) => {
      const para = doc.cells[c.start]?.para
      if (para != null && out[para]) out[para].push(ci)
    })
    return out
  }, [doc])

  const scrollToCell = (i: number) => {
    const el = paperRef.current?.querySelector<HTMLElement>(`[data-i="${i}"]`)
    el?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: reduceMotion() ? 'auto' : 'smooth' })
  }

  const moveLine = (dir: 1 | -1) => {
    const paper = paperRef.current
    if (!paper || anchor == null) return
    const cur = paper.querySelector<HTMLElement>(`[data-i="${anchor}"]`)
    if (!cur) return
    const c = cur.getBoundingClientRect()
    const centerX = c.left + c.width / 2
    let best: { el: HTMLElement; gap: number; dx: number } | null = null
    for (const el of paper.querySelectorAll<HTMLElement>('.cell[data-i]')) {
      const r = el.getBoundingClientRect()
      const gap = dir === 1 ? r.top - c.top : c.top - r.top
      if (gap < 8) continue
      const dx = Math.abs(r.left + r.width / 2 - centerX)
      if (!best || gap < best.gap - 4 || (Math.abs(gap - best.gap) < 4 && dx < best.dx)) best = { el, gap, dx }
    }
    if (best) {
      props.onMoveFocus(Number(best.el.dataset.i))
      // 专注行走出视野时，页面跟着滚到刚好能看见它；已经在视野里就不动
      best.el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reduceMotion() ? 'auto' : 'smooth' })
    }
  }

  useImperativeHandle(ref, () => ({ moveLine, scrollToCell }))

  // 专注行的位置：跟着锚点字走
  useLayoutEffect(() => {
    const paper = paperRef.current
    if (!settings.focus || anchor == null || !paper) {
      setBar(null)
      return
    }
    const el = paper.querySelector<HTMLElement>(`[data-i="${anchor}"]`)
    if (!el) {
      setBar(null)
      return
    }
    const r = el.getBoundingClientRect()
    const p = paper.getBoundingClientRect()
    const top = r.top - p.top - 5
    const height = r.height + 10
    setBar({ top, height, below: Math.max(0, p.height - top - height) })
  }, [settings.focus, anchor, doc, settings.fontSize, settings.lineHeight, settings.font, settings.pinyin, tick])

  // 窗口大小、字号变化后重新量
  useEffect(() => {
    const paper = paperRef.current
    if (!paper || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => setTick((t) => t + 1))
    observer.observe(paper)
    return () => observer.disconnect()
  }, [])

  // 朗读时让正在读的那一块留在视野里
  useEffect(() => {
    if (speaking && anchor != null) scrollToCell(anchor)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speaking?.start])

  const selectedCell = selected != null ? doc.cells[selected] : undefined
  const poem = doc.paragraphs.length > 1 && doc.cells.length <= 120

  return (
    <div className="paper-wrap">
      <div
        className={['paper', settings.chunk && 'chunky', settings.pinyin === 'off' && 'no-pinyin', poem && 'is-poem', fluency && 'fluency-on'].filter(Boolean).join(' ')}
        data-font={settings.font}
        data-paper={settings.paper}
        style={{ '--fs': `${settings.fontSize}px`, '--lh': settings.lineHeight } as CSSProperties}
        ref={paperRef}
        onClick={(e) => {
          const t = e.target as HTMLElement
          if (!t.closest('.cell') && !t.closest('.char-pop')) props.onClose()
        }}
      >
        {bar && (
          <>
            <div className="focus-bar" style={{ top: bar.top, height: bar.height }} />
            <div
              className="focus-veil"
              style={{ '--bar-top': `${bar.top}px`, '--bar-below': `${bar.below}px` } as CSSProperties}
            />
          </>
        )}
        <h1 className="doc-title">{title}</h1>
        {byline && <p className="doc-byline">{byline}</p>}
        {doc.paragraphs.map((para, index) => (
          <ParagraphView
            key={para.start}
            doc={doc}
            clusterIds={paraClusters[index]}
            pinyin={settings.pinyin}
            speaking={speaking && speaking.start < para.end && speaking.end > para.start ? speaking : null}
            selected={selected != null && selected >= para.start && selected < para.end ? selected : null}
            fluency={fluency}
            overrides={props.overrides}
            bookChars={props.bookChars}
            poem={poem}
            onCell={props.onCell}
          />
        ))}
        {doc.cells.length === 0 && <p className="empty-note">这里还没有文字，点「换一篇」粘贴或选择一段文字。</p>}
        {selectedCell?.han && (
          <CharPopover
            key={selected}
            index={selected as number}
            doc={doc}
            overrides={props.overrides}
            inBook={props.bookChars.has(selectedCell.ch)}
            canSpeak={props.canSpeak}
            relayout={tick}
            onOverride={props.onOverride}
            onToggleBook={props.onToggleBook}
            fixCount={props.fixCount}
            onCorrections={props.onCorrections}
            onSpeak={props.onSpeak}
            onPlay={props.onPlayFrom}
            onClose={props.onClose}
          />
        )}
      </div>
    </div>
  )
})
