import { useEffect, useRef, useState } from 'react'
import type { BuildQuestion, PickQuestion, QuestionSet } from '../engine/exercise'
import { defaultReading, textOf, type Doc } from '../engine/text'
import type { PracticeRecord } from '../state'
import { Icon } from './icons'

type Kind = 'pick' | 'build'

interface Props {
  doc: Doc
  questions: QuestionSet
  record: PracticeRecord | undefined
  canSpeak: boolean
  onAnswer: (kind: Kind, right: boolean) => void
  onReshuffle: () => void
  onSpeak: (text: string) => void
}

const fmt = (s?: [number, number]) => (s && s[1] > 0 ? `${s[0]} / ${s[1]}` : '—')

/** 句子上下文：把目标字挖空，上面标读音 */
function Context({ doc, q, reveal, answer }: { doc: Doc; q: PickQuestion | BuildQuestion; reveal: boolean; answer: string }) {
  const sentence = doc.sentences[q.sent]
  const blankStart = 'targetOffset' in q ? q.wordStart + q.targetOffset : q.wordStart
  const blankEnd = 'targetOffset' in q ? blankStart + 1 : blankStart + q.word.length
  return (
    <div className="q-context">
      {textOf(doc, sentence.start, blankStart)}
      <span className="q-target">
        <em>{'targetPy' in q ? q.targetPy : q.wordPy}</em>
        <span>{reveal ? answer : ''}</span>
      </span>
      {textOf(doc, blankEnd, sentence.end)}
    </div>
  )
}

interface CardProps<T> {
  doc: Doc
  q: T
  canSpeak: boolean
  onNext: () => void
  onAnswer: (right: boolean) => void
  onSpeak: (text: string) => void
}

function PickCard({ doc, q, canSpeak, onNext, onAnswer, onSpeak }: CardProps<PickQuestion>) {
  const [choice, setChoice] = useState<number | null>(null)
  const answered = choice != null
  const right = answered && q.options[choice as number] === q.answer

  useEffect(() => {
    if (!right) return
    const timer = setTimeout(onNext, 900)
    return () => clearTimeout(timer)
  }, [right, onNext])

  return (
    <div className="q-card">
      <Context doc={doc} q={q} reveal={answered} answer={q.answer} />
      <div className="q-prompt">读一读音，选出正确的字</div>
      <div className="options" role="group" aria-label="选项">
        {q.options.map((o, i) => (
          <button
            key={o}
            className={`option ${answered && o === q.answer ? 'right' : ''} ${choice === i && !right ? 'wrong' : ''}`}
            disabled={answered}
            onClick={() => {
              setChoice(i)
              onAnswer(q.options[i] === q.answer)
            }}
          >
            <b>{o}</b>
            <small>{doc.cells.find((c) => c.ch === o)?.py || defaultReading(o)}</small>
          </button>
        ))}
      </div>
      <div className={`q-feedback ${answered ? (right ? 'ok' : 'miss') : ''}`} aria-live="polite">
        {answered && (
          <>
            <Icon name={right ? 'check' : 'close'} />
            {right ? `对了，是「${q.word}」` : `再记一下：是「${q.word}」`}
            {canSpeak && (
              <button className="btn btn-sm btn-ghost" onClick={() => onSpeak(q.word)}>
                <Icon name="volume" />
                读一遍
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}

function BuildCard({ doc, q, onNext, onAnswer }: CardProps<BuildQuestion>) {
  const [slots, setSlots] = useState<number[]>([])
  const [state, setState] = useState<'filling' | 'ok' | 'miss'>('filling')
  // 一道题只记一次分：第一次拼错就记下，之后重试不再重复记
  const reported = useRef(false)
  const report = (value: boolean) => {
    if (reported.current) return
    reported.current = true
    onAnswer(value)
  }

  const put = (tile: number) => {
    const next = [...slots, tile]
    setSlots(next)
    if (next.length < q.word.length) return
    const right = next.map((i) => q.tiles[i]).join('') === q.word
    setState(right ? 'ok' : 'miss')
    report(right)
  }

  useEffect(() => {
    if (state !== 'ok') return
    const timer = setTimeout(onNext, 900)
    return () => clearTimeout(timer)
  }, [state, onNext])

  return (
    <div className="q-card">
      <Context doc={doc} q={q} reveal={state === 'ok'} answer={q.word} />
      <div className="q-prompt">按读音把字块依次点进空格</div>
      <div className="slots" aria-label="已经填入的字">
        {q.word.split('').map((_, i) => (
          <span key={i} className={`slot ${slots[i] != null ? 'filled' : ''} ${state === 'ok' ? 'ok' : ''} ${state === 'miss' && slots[i] != null ? 'miss' : ''}`}>
            {slots[i] != null ? q.tiles[slots[i]] : ''}
          </span>
        ))}
      </div>
      <div className="tiles" role="group" aria-label="字块">
        {q.tiles.map((tile, i) => (
          <button key={i} className="tile" disabled={state === 'ok' || slots.includes(i)} onClick={() => state === 'filling' && put(i)}>
            {tile}
          </button>
        ))}
      </div>
      <div className={`q-feedback ${state === 'ok' ? 'ok' : state === 'miss' ? 'miss' : ''}`} aria-live="polite">
        {state === 'ok' && (
          <>
            <Icon name="check" />
            拼对了
          </>
        )}
        {state === 'miss' && (
          <>
            <Icon name="close" />
            顺序不对，再试一次
            <button className="btn btn-sm" onClick={() => { setState('filling'); setSlots([]) }}>
              清空重来
            </button>
          </>
        )}
        {state === 'filling' && slots.length > 0 && (
          <button className="btn btn-sm btn-ghost" onClick={() => setSlots(slots.slice(0, -1))} aria-label="退格">
            <Icon name="backspace" />
            退一格
          </button>
        )}
      </div>
    </div>
  )
}

function Summary({ results, record, onReshuffle }: { results: boolean[]; record: PracticeRecord | undefined; onReshuffle: () => void }) {
  const right = results.filter(Boolean).length
  const word = right === results.length ? '全对！' : right >= results.length / 2 ? '不错，再练一组会更熟。' : '没关系，多读几遍再来。'
  return (
    <div className="q-card summary">
      <b>
        {right} / {results.length}
      </b>
      <p className="muted">{word}</p>
      <p className="small muted" style={{ marginTop: 8 }}>
        这篇文字的累计成绩：选字 {fmt(record?.pick)} · 拼词 {fmt(record?.build)}
      </p>
      <button className="btn btn-primary" style={{ marginTop: 14 }} onClick={onReshuffle}>
        <Icon name="refresh" />
        再来一组
      </button>
    </div>
  )
}

export function PracticePanel({ doc, questions, record, canSpeak, onAnswer, onReshuffle, onSpeak }: Props) {
  const [kind, setKind] = useState<Kind>('pick')
  const [index, setIndex] = useState(0)
  const [results, setResults] = useState<Record<Kind, boolean[]>>({ pick: [], build: [] })
  const [attempt, setAttempt] = useState(0)
  const list = kind === 'pick' ? questions.pick : questions.build
  const total = list.length
  const finished = total > 0 && index >= total
  const answered = results[kind][index] !== undefined

  const next = () => setIndex((i) => i + 1)

  const answer = (right: boolean) => {
    setResults((r) => ({ ...r, [kind]: [...r[kind], right] }))
    onAnswer(kind, right)
  }

  const restart = () => {
    setResults({ pick: [], build: [] })
    setIndex(0)
    setAttempt((a) => a + 1)
    onReshuffle()
  }

  return (
    <section className="card" aria-label="练一练">
      <h2 className="card-title">练一练</h2>
      <div className="tabs" role="tablist">
        {(['pick', 'build'] as Kind[]).map((k) => (
          <button
            key={k}
            role="tab"
            aria-selected={kind === k}
            onClick={() => {
              setKind(k)
              setIndex(0)
            }}
          >
            {k === 'pick' ? '选字填空' : '拼词'}
          </button>
        ))}
      </div>

      <div style={{ marginTop: 12 }} role="tabpanel">
        {total === 0 ? (
          <p className="muted">这篇文字太短，暂时出不了这种题。换一篇长一点的文字试试。</p>
        ) : finished ? (
          <Summary results={results[kind]} record={record} onReshuffle={restart} />
        ) : (
          <>
            <div className="q-progress">
              第 {index + 1} / {total} 题
              <span className="q-dots" aria-hidden="true">
                {list.map((_, i) => (
                  <i key={i} className={i === index ? 'now' : results[kind][i] ? 'ok' : results[kind][i] === false ? 'miss' : ''} />
                ))}
              </span>
            </div>
            {kind === 'pick' ? (
              <PickCard key={`${attempt}-${index}`} doc={doc} q={questions.pick[index]} canSpeak={canSpeak} onNext={next} onAnswer={answer} onSpeak={onSpeak} />
            ) : (
              <BuildCard key={`${attempt}-${index}`} doc={doc} q={questions.build[index]} canSpeak={canSpeak} onNext={next} onAnswer={answer} onSpeak={onSpeak} />
            )}
            {!(answered && results[kind][index]) && (
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
                <button className="btn btn-sm" onClick={next}>
                  {answered ? '下一题' : '跳过这题'}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  )
}
