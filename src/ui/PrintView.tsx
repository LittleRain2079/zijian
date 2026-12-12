import { useEffect } from 'react'
import type { QuestionSet } from '../engine/exercise'
import { textOf, type Doc } from '../engine/text'
import type { WordEntry } from '../state'

// 打印视图：平时隐藏，打印时替换掉整个界面。三种：注音阅读纸、描红纸、练习纸。

export type PrintMode = 'read' | 'trace' | 'sheet'

interface Props {
  mode: PrintMode
  doc: Doc
  title: string
  byline: string
  questions: QuestionSet
  wordbook: WordEntry[]
  onClose: () => void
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
            <span style={{ fontSize: '9pt', color: '#666', marginLeft: '4mm' }}>组词：{e.word}</span>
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
      <h3 style={{ fontSize: '12pt', margin: '0 0 4mm' }}>一、选字填空：读一读音，把正确的字写在括号里</h3>
      {questions.pick.map((q, i) => {
        const sentence = doc.sentences[q.sent]
        const at = q.wordStart + q.targetOffset
        return (
          <div className="sheet-q" key={i}>
            {i + 1}. {textOf(doc, sentence.start, at)}
            <span className="blank">　</span>
            {textOf(doc, at + 1, sentence.end)}
            <div style={{ marginLeft: '2em' }}>
              读音：{q.targetPy}　　可选：{q.options.join('　')}
            </div>
          </div>
        )
      })}
      <h3 style={{ fontSize: '12pt', margin: '6mm 0 4mm' }}>二、拼词：照读音把字块排成词语，再填回句子里</h3>
      {questions.build.map((q, i) => {
        const sentence = doc.sentences[q.sent]
        return (
          // 原句里把这个词挖空：留个语境，又不直接把答案印出来
          <div className="sheet-q" key={i}>
            {i + 1}. 读音：{q.wordPy}　　词语：＿＿＿＿
            <div style={{ marginLeft: '2em' }}>字块：{q.tiles.join('　')}</div>
            <div style={{ marginLeft: '2em', color: '#444' }}>
              原句：{textOf(doc, sentence.start, q.wordStart)}＿＿{textOf(doc, q.wordStart + q.word.length, sentence.end)}
            </div>
          </div>
        )
      })}
      <h3 style={{ fontSize: '12pt', margin: '8mm 0 2mm', breakBefore: 'page' }}>参考答案</h3>
      <p style={{ fontSize: '11pt', lineHeight: 2.2 }}>
        一、{questions.pick.map((q, i) => `${i + 1}.${q.answer}（${q.word}）`).join('　')}
        <br />
        二、{questions.build.map((q, i) => `${i + 1}.${q.word}`).join('　')}
      </p>
    </>
  )
}

export function PrintView({ mode, doc, title, byline, questions, wordbook, onClose }: Props) {
  useEffect(() => {
    const timer = setTimeout(() => window.print(), 120)
    const after = () => onClose()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('afterprint', after)
    window.addEventListener('keydown', onKey)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('afterprint', after)
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  const foot = <p className="print-hint">字间 ZiJian · 字和字之间，留一点空</p>

  return (
    <div className="print-root">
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
  )
}
