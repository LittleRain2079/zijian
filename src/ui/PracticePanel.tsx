import { useEffect, useMemo, useRef, useState } from 'react'
import { makeReviewQuestions, type BuildQuestion, type PickQuestion, type QuestionSet, type ReviewQuestion } from '../engine/exercise'
import { defaultReading, textOf, type Doc } from '../engine/text'
import type { PracticeRecord } from '../state'
import { Icon } from './icons'

export type PracticeKind = 'pick' | 'build' | 'listen' | 'review'

const KIND_LABEL: Record<PracticeKind, string> = {
  pick: '选字填空',
  build: '拼词',
  listen: '听音选字',
  review: '错字重练',
}

interface Props {
  doc: Doc
  questions: QuestionSet
  record: PracticeRecord | undefined
  canSpeak: boolean
  /** 错字本：字 → 错过几次。错字重练的题从这里面出 */
  misses: Record<string, number>
  onAnswer: (kind: PracticeKind, right: boolean) => void
  onReshuffle: () => void
  onSpeak: (text: string) => void
  /** 答错 / 读错的字收进错字本 */
  onMiss: (chars: string[]) => void
  /** 错字重练答对了，抵消一次 */
  onMaster: (ch: string) => void
  onClearMisses: () => void
}

const fmt = (s?: [number, number]) => (s && s[1] > 0 ? `${s[0]} / ${s[1]}` : '—')

/** 选项按钮：字 + 注音，选对选错标出来 */
function Options({
  options,
  answer,
  doc,
  choice,
  onPick,
  showPy,
}: {
  options: string[]
  answer: string
  doc: Doc | null
  choice: number | null
  onPick: (i: number) => void
  showPy: boolean
}) {
  const answered = choice != null
  const right = answered && options[choice as number] === answer
  return (
    <div className="options" role="group" aria-label="选项">
      {options.map((o, i) => (
        <button
          key={o}
          className={`option ${answered && o === answer ? 'right' : ''} ${choice === i && !right ? 'wrong' : ''}`}
          disabled={answered}
          onClick={() => onPick(i)}
        >
          <b>{o}</b>
          {showPy && <small>{doc?.cells.find((c) => c.ch === o)?.py || defaultReading(o)}</small>}
        </button>
      ))}
    </div>
  )
}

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
  onMiss: (chars: string[]) => void
}

function PickCard({ doc, q, canSpeak, onNext, onAnswer, onSpeak, onMiss }: CardProps<PickQuestion>) {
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
      <Options
        options={q.options}
        answer={q.answer}
        doc={doc}
        choice={choice}
        showPy
        onPick={(i) => {
          setChoice(i)
          const ok = q.options[i] === q.answer
          if (!ok) onMiss([q.answer])
          onAnswer(ok)
        }}
      />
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

/** 听音选字：先读出这个词，从四个字里选出听到的那个。答完才给出上下文。 */
function ListenCard({ doc, q, canSpeak, onNext, onAnswer, onSpeak, onMiss }: CardProps<PickQuestion>) {
  const [choice, setChoice] = useState<number | null>(null)
  const answered = choice != null
  const right = answered && q.options[choice as number] === q.answer

  // 出一题读一遍
  useEffect(() => {
    if (canSpeak) onSpeak(q.word)
    // 只在题目出现时读一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!right) return
    const timer = setTimeout(onNext, 900)
    return () => clearTimeout(timer)
  }, [right, onNext])

  return (
    <div className="q-card">
      <div className="q-listen">
        <button className="btn btn-primary" disabled={!canSpeak} onClick={() => onSpeak(q.word)} aria-label={`再听一遍这个词`}>
          <Icon name="volume" />
          {answered ? `「${q.word}」` : '再听一遍'}
        </button>
      </div>
      <div className="q-prompt">听一听，选出你听到的字</div>
      <Options
        options={q.options}
        answer={q.answer}
        doc={doc}
        choice={choice}
        showPy={false}
        onPick={(i) => {
          setChoice(i)
          const ok = q.options[i] === q.answer
          if (!ok) onMiss([q.answer])
          onAnswer(ok)
        }}
      />
      <div className={`q-feedback ${answered ? (right ? 'ok' : 'miss') : ''}`} aria-live="polite">
        {answered && (
          <>
            <Icon name={right ? 'check' : 'close'} />
            {right ? `听对了，是「${q.word}」` : `再记一下：是「${q.word}」`}
          </>
        )}
      </div>
      {answered && <Context doc={doc} q={q} reveal answer={q.answer} />}
    </div>
  )
}

/** 错字重练：看拼音，从四个字里选出它。答对抵消一次，答错再加一次。 */
function ReviewCard({ q, canSpeak, onNext, onAnswer, onSpeak, onMiss, onMaster }: Omit<CardProps<ReviewQuestion>, 'doc'> & { onMaster: (ch: string) => void }) {
  const [choice, setChoice] = useState<number | null>(null)
  const answered = choice != null
  const right = answered && q.options[choice as number] === q.ch

  useEffect(() => {
    if (!right) return
    const timer = setTimeout(onNext, 900)
    return () => clearTimeout(timer)
  }, [right, onNext])

  return (
    <div className="q-card">
      <div className="q-prompt q-review-py">
        <em>{q.py}</em>
        <span className="small muted">错过 {q.times} 次 · 选出对应的字</span>
      </div>
      <Options
        options={q.options}
        answer={q.ch}
        doc={null}
        choice={choice}
        showPy={false}
        onPick={(i) => {
          setChoice(i)
          const ok = q.options[i] === q.ch
          if (ok) onMaster(q.ch)
          else onMiss([q.ch])
          onAnswer(ok)
        }}
      />
      <div className={`q-feedback ${answered ? (right ? 'ok' : 'miss') : ''}`} aria-live="polite">
        {answered && (
          <>
            <Icon name={right ? 'check' : 'close'} />
            {right ? `对了，「${q.ch}」记牢一点了` : `再记一下：是「${q.ch}」`}
            {canSpeak && (
              <button className="btn btn-sm btn-ghost" onClick={() => onSpeak(q.ch)}>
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

function BuildCard({ doc, q, onNext, onAnswer, onMiss }: CardProps<BuildQuestion>) {
  const [slots, setSlots] = useState<number[]>([])
  const [state, setState] = useState<'filling' | 'ok' | 'miss'>('filling')
  // 一道题只记一次分：第一次拼错就记下，之后重试不再重复记
  const reported = useRef(false)
  const report = (value: boolean) => {
    if (reported.current) return
    reported.current = true
    if (!value) onMiss([...q.word])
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

function Summary({ results, record, onReshuffle, kind, missCount, onClearMisses }: { results: boolean[]; record: PracticeRecord | undefined; onReshuffle: () => void; kind: PracticeKind; missCount: number; onClearMisses: () => void }) {
  const right = results.filter(Boolean).length
  const word = right === results.length ? '全对！' : right >= results.length / 2 ? '不错，再练一组会更熟。' : '没关系，多读几遍再来。'
  return (
    <div className="q-card summary">
      <b>
        {right} / {results.length}
      </b>
      <p className="muted">{word}</p>
      <p className="small muted" style={{ marginTop: 8 }}>
        这篇文字的累计成绩：选字 {fmt(record?.pick)} · 拼词 {fmt(record?.build)} · 听音 {fmt(record?.listen)} · 重练 {fmt(record?.review)}
      </p>
      <button className="btn btn-primary" style={{ marginTop: 14 }} onClick={onReshuffle}>
        <Icon name="refresh" />
        再来一组
      </button>
      {kind === 'review' && missCount > 0 && (
        <button className="btn btn-ghost" style={{ marginTop: 8 }} onClick={onClearMisses}>
          清空错字（{missCount} 个）
        </button>
      )}
    </div>
  )
}

export function PracticePanel({ doc, questions, record, canSpeak, misses, onAnswer, onReshuffle, onSpeak, onMiss, onMaster, onClearMisses }: Props) {
  const [kind, setKind] = useState<PracticeKind>('pick')
  const [index, setIndex] = useState(0)
  const [results, setResults] = useState<Record<PracticeKind, boolean[]>>({ pick: [], build: [], listen: [], review: [] })
  const [attempt, setAttempt] = useState(0)
  // 一轮错字重练用同一份题：中途答对答错改了错字本，也不把当前这组题换掉
  const reviewQuestions = useMemo(
    () => makeReviewQuestions(misses, { seed: attempt }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [attempt],
  )
  const list = kind === 'pick' ? questions.pick : kind === 'build' ? questions.build : kind === 'listen' ? questions.listen : reviewQuestions
  const total = list.length
  const finished = total > 0 && index >= total
  const answered = results[kind][index] !== undefined

  const next = () => setIndex((i) => i + 1)

  const answer = (right: boolean) => {
    setResults((r) => ({ ...r, [kind]: [...r[kind], right] }))
    onAnswer(kind, right)
  }

  const restart = () => {
    setResults({ pick: [], build: [], listen: [], review: [] })
    setIndex(0)
    setAttempt((a) => a + 1)
    onReshuffle()
  }

  return (
    <section className="card" aria-label="练一练">
      <h2 className="card-title">练一练</h2>
      <div className="qtabs" role="tablist">
        {(Object.keys(KIND_LABEL) as PracticeKind[]).map((k) => (
          <button
            key={k}
            role="tab"
            aria-selected={kind === k}
            onClick={() => {
              setKind(k)
              setIndex(0)
            }}
          >
            {KIND_LABEL[k]}
          </button>
        ))}
      </div>

      <div style={{ marginTop: 12 }} role="tabpanel">
        {total === 0 ? (
          kind === 'review' ? (
            <p className="muted">还没有收进来的错字。读速记错的、练习答错的字会自动收进错字本，再来这里集中练。</p>
          ) : kind === 'listen' && !canSpeak ? (
            <p className="muted">听音选字需要设备能朗读。这台设备暂不支持，先练别的玩法吧。</p>
          ) : (
            <p className="muted">这篇文字太短，暂时出不了这种题。换一篇长一点的文字试试。</p>
          )
        ) : finished ? (
          <Summary results={results[kind]} record={record} onReshuffle={restart} kind={kind} missCount={Object.keys(misses).length} onClearMisses={onClearMisses} />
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
            {kind === 'pick' && (
              <PickCard key={`${attempt}-${index}`} doc={doc} q={questions.pick[index]} canSpeak={canSpeak} onNext={next} onAnswer={answer} onSpeak={onSpeak} onMiss={onMiss} />
            )}
            {kind === 'build' && (
              <BuildCard key={`${attempt}-${index}`} doc={doc} q={questions.build[index]} canSpeak={canSpeak} onNext={next} onAnswer={answer} onSpeak={onSpeak} onMiss={onMiss} />
            )}
            {kind === 'listen' && (
              <ListenCard key={`${attempt}-${index}`} doc={doc} q={questions.listen[index]} canSpeak={canSpeak} onNext={next} onAnswer={answer} onSpeak={onSpeak} onMiss={onMiss} />
            )}
            {kind === 'review' && (
              <ReviewCard key={`${attempt}-${index}`} q={reviewQuestions[index]} canSpeak={canSpeak} onNext={next} onAnswer={answer} onSpeak={onSpeak} onMiss={onMiss} onMaster={onMaster} />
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
