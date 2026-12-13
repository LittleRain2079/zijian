import { useEffect, useRef } from 'react'
import type { QuestionSet } from '../engine/exercise'
import { textOf, type Doc } from '../engine/text'
import type { PrintSettings, WordEntry } from '../state'
import { Icon } from './icons'

// 打印视图，三种：注音阅读纸、描红纸、练习纸。
// 打开后，屏幕上是一张按 A4 实际大小显示的纸，顶上一条设置栏：字号、行距（描红纸是格子大小）可以调，
// 调好了再点「打印或存成 PDF」。真正打印时只剩纸上的内容。

export type PrintMode = 'read' | 'trace' | 'sheet'

interface Props {
  mode: PrintMode
  doc: Doc
  title: string
  byline: string
  questions: QuestionSet
  wordbook: WordEntry[]
  settings: PrintSettings
  onSettings: (next: PrintSettings) => void
  onClose: () => void
}

// 各档的具体数值。「标准」就是 1.0 的样子。
export const PRINT_SIZES = [
  { label: '小', body: 14, quiz: 10 },
  { label: '标准', body: 16, quiz: 12 },
  { label: '大', body: 20, quiz: 15 },
  { label: '特大', body: 24, quiz: 18 },
]
export const PRINT_LEADS = [
  { label: '紧凑', body: 2.1, quiz: 1.7 },
  { label: '标准', body: 2.5, quiz: 2 },
  { label: '宽松', body: 3, quiz: 2.4 },
]
export const PRINT_CELLS = [
  { label: '小', mm: 10 },
  { label: '标准', mm: 12 },
  { label: '大', mm: 16 },
]

/** 打印设置换成样式变量。练习纸的题目跟着字号、行距一起变，但比正文小一号。 */
export function printVars(settings: PrintSettings): Record<string, string> {
  const size = PRINT_SIZES[settings.size] ?? PRINT_SIZES[1]
  const lead = PRINT_LEADS[settings.leading] ?? PRINT_LEADS[1]
  const cell = PRINT_CELLS[settings.cell] ?? PRINT_CELLS[1]
  return {
    '--print-fs': `${size.body}pt`,
    '--print-lh': String(lead.body),
    '--print-q': `${size.quiz}pt`,
    '--print-qlh': String(lead.quiz),
    '--tian': `${cell.mm}mm`,
  }
}

/** A4 宽 210mm，换成屏幕上的像素 */
const A4_PX = 794

function Seg({ label, options, value, hint, onPick }: { label: string; options: { label: string }[]; value: number; hint?: (k: number) => string; onPick: (k: number) => void }) {
  return (
    <div className="print-bar-item">
      <span>{label}</span>
      <div className="seg" role="group" aria-label={label}>
        {options.map((o, k) => (
          <button key={o.label} aria-pressed={value === k} title={hint?.(k)} onClick={() => onPick(k)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

function PrintText({ doc }: { doc: Doc }) {
  return (
    <div className="print-sheet">
      {doc.paragraphs.map((para, index) => {
        const ids: number[] = []
        for (let ci = 0; ci < doc.clusters.length; ci++) if (doc.cells[doc.clusters[ci].start].para === index) ids.push(ci)
        return (
          <p className="para" key={para.start}>
            {ids.map((ci) => {
              const c = doc.clusters[ci]
              return (
                <span className="cls" key={ci}>
                  {doc.cells.slice(c.start, c.end).map((cell) => (
                    <span className={cell.han ? 'cell han' : 'cell'} key={cell.i}>
                      <span className="py">{cell.han ? cell.py : ''}</span>
                      <span>{cell.ch === ' ' ? '\u00a0' : cell.ch}</span>
                    </span>
                  ))}
                </span>
              )
            })}
          </p>
        )
      })}
    </div>
  )
}

function TraceSheet({ entries }: { entries: WordEntry[] }) {
  return (
    <div className="trace-grid">
      {entries.slice(0, 24).map((e) => (
        <div className="trace-block" key={`${e.ch}-${e.at}`}>
          <div className="trace-py">
            {e.py}
            <span className="trace-word">组词：{e.word}</span>
          </div>
          <div className="trace-row">
            {[1, 2, 3, 4].map((n) => (
              <span className={`tian g${n}`} key={n}>
                {e.ch}
              </span>
            ))}
            <span className="tian" />
            <span className="tian" />
          </div>
        </div>
      ))}
    </div>
  )
}

function PracticeSheet({ doc, questions }: { doc: Doc; questions: QuestionSet }) {
  return (
    <>
      <h3 className="sheet-h first">一、选字填空：读一读音，把正确的字写在括号里</h3>
      {questions.pick.map((q, i) => {
        const sentence = doc.sentences[q.sent]
        const at = q.wordStart + q.targetOffset
        return (
          <div className="sheet-q" key={i}>
            {i + 1}. {textOf(doc, sentence.start, at)}
            <span className="blank">　</span>
            {textOf(doc, at + 1, sentence.end)}
            <div className="sheet-line">
              读音：{q.targetPy}　　可选：{q.options.join('　')}
            </div>
          </div>
        )
      })}
      <h3 className="sheet-h">二、拼词：照读音把字块排成词语，再填回句子里</h3>
      {questions.build.map((q, i) => {
        const sentence = doc.sentences[q.sent]
        return (
          // 原句里把这个词挖空：留个语境，又不直接把答案印出来
          <div className="sheet-q" key={i}>
            {i + 1}. 读音：{q.wordPy}　　词语：＿＿＿＿
            <div className="sheet-line">字块：{q.tiles.join('　')}</div>
            <div className="sheet-line sheet-note">
              原句：{textOf(doc, sentence.start, q.wordStart)}＿＿{textOf(doc, q.wordStart + q.word.length, sentence.end)}
            </div>
          </div>
        )
      })}
      <h3 className="sheet-h answers">参考答案</h3>
      <p className="sheet-answers">
        一、{questions.pick.map((q, i) => `${i + 1}.${q.answer}（${q.word}）`).join('　')}
        <br />
        二、{questions.build.map((q, i) => `${i + 1}.${q.word}`).join('　')}
      </p>
    </>
  )
}

export function PrintView({ mode, doc, title, byline, questions, wordbook, settings, onSettings, onClose }: Props) {
  const pageRef = useRef<HTMLDivElement>(null)

  // 打印对话框关掉（打印、取消或存成 PDF）之后回到阅读界面
  useEffect(() => {
    const after = () => onClose()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('afterprint', after)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('afterprint', after)
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  // 窗口比 A4 窄（手机）时，把预览整张缩小到能看全
  useEffect(() => {
    const fit = () => pageRef.current?.style.setProperty('--preview-zoom', String(Math.min(1, (window.innerWidth - 24) / A4_PX)))
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [])

  const foot = <p className="print-hint">字间 ZiJian · 字和字之间，留一点空</p>

  return (
    <div className="print-root open" style={printVars(settings)}>
      <div className="print-bar" role="toolbar" aria-label="打印设置">
        {mode === 'trace' ? (
          <Seg
            label="格子"
            options={PRINT_CELLS}
            value={settings.cell}
            hint={(k) => `${PRINT_CELLS[k].mm} 见方`}
            onPick={(k) => onSettings({ ...settings, cell: k })}
          />
        ) : (
          <>
            <Seg
              label="字号"
              options={PRINT_SIZES}
              value={settings.size}
              hint={(k) => `正文约 ${PRINT_SIZES[k].body} 磅`}
              onPick={(k) => onSettings({ ...settings, size: k })}
            />
            <Seg label="行距" options={PRINT_LEADS} value={settings.leading} onPick={(k) => onSettings({ ...settings, leading: k })} />
          </>
        )}
        <div className="print-bar-actions">
          <button className="btn btn-primary" onClick={() => window.print()}>
            <Icon name="print" />
            打印或存成 PDF
          </button>
          <button className="btn" onClick={onClose}>
            返回
          </button>
        </div>
      </div>
      <div className="print-page" ref={pageRef}>
        {mode === 'trace' ? (
          <>
            <h1 className="print-title">描红纸</h1>
            <p className="print-sub">第一格是示范，后三格描红，最后两格自己写。</p>
            {wordbook.length ? <TraceSheet entries={wordbook} /> : <p>生字本还是空的。读的时候点一个字，再点「加入生字本」。</p>}
            {foot}
          </>
        ) : mode === 'sheet' ? (
          <>
            <h1 className="print-title">练习纸</h1>
            <p className="print-sub">
              《{title}》　姓名：＿＿＿＿　日期：＿＿＿＿
            </p>
            <PracticeSheet doc={doc} questions={questions} />
            {foot}
          </>
        ) : (
          <>
            <h1 className="print-title">{title}</h1>
            <p className="print-sub">{byline}</p>
            <PrintText doc={doc} />
            {foot}
          </>
        )}
      </div>
    </div>
  )
}
