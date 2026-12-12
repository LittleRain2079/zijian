import { recentAttempts, trendOf, type Attempt } from '../engine/fluency'
import type { WordEntry } from '../state'
import { Icon } from './icons'

// 生字本：读的时候遇到的字，可以打印成描红纸。

interface Props {
  entries: WordEntry[]
  canSpeak: boolean
  onRemove: (entry: WordEntry) => void
  onClear: () => void
  onSpeak: (text: string) => void
  onPrintTrace: () => void
  onPrintSheet: () => void
}

export function WordbookPanel({ entries, canSpeak, onRemove, onClear, onSpeak, onPrintTrace, onPrintSheet }: Props) {
  return (
    <section className="card" aria-label="生字本">
      <h2 className="card-title">
        生字本
        <span className="count">{entries.length} 个字</span>
      </h2>
      {entries.length === 0 ? (
        <p className="muted">读的时候点一下某个字，再点「加入生字本」，它就会出现在这里，可以打印成描红纸。</p>
      ) : (
        <>
          <div>
            {entries.map((e) => (
              <div className="book-item" key={`${e.ch}-${e.at}`}>
                <span className="book-char">
                  <b>{e.ch}</b>
                  <small>{e.py}</small>
                </span>
                <span className="ctx">
                  {e.word}
                  <small>
                    {e.wordPy} · 来自《{e.title}》
                  </small>
                </span>
                <button className="btn btn-ghost btn-icon btn-sm" disabled={!canSpeak} aria-label={`读「${e.word}」`} onClick={() => onSpeak(e.word)}>
                  <Icon name="volume" />
                </button>
                <button className="btn btn-ghost btn-icon btn-sm" aria-label={`移除「${e.ch}」`} onClick={() => onRemove(e)}>
                  <Icon name="trash" />
                </button>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
            <button className="btn btn-primary" onClick={onPrintTrace}>
              <Icon name="print" />
              打印描红纸
            </button>
            <button className="btn" onClick={onPrintSheet}>
              打印练习纸
            </button>
            <button className="btn btn-ghost" onClick={onClear}>
              清空
            </button>
          </div>
        </>
      )}
    </section>
  )
}

// ---- 一分钟读速 ----

interface FluencyProps {
  running: boolean
  elapsed: number
  limit: number
  attempts: Attempt[]
  last: Attempt | null
  title: string
  onStart: () => void
  onStop: () => void
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

export function FluencyPanel({ running, elapsed, limit, attempts, last, title, onStart, onStop }: FluencyProps) {
  const trend = trendOf(attempts)
  const bars = recentAttempts(attempts)
  const max = Math.max(1, ...bars.map((a) => a.cpm))
  return (
    <section className="card" aria-label="一分钟读速">
      <h2 className="card-title">
        一分钟读速
        <span className="count">《{title}》</span>
      </h2>
      <div className="timer" aria-live="off">
        <b>{running ? mmss(Math.max(0, limit - elapsed)) : mmss(limit)}</b>
        <span>{running ? '时间到会自动结束' : '读 60 秒，看看能读多少字'}</span>
      </div>
      {running ? (
        <button className="btn btn-primary" style={{ width: '100%' }} onClick={onStop}>
          <Icon name="stop" />
          读完了，结束计时
        </button>
      ) : (
        <button className="btn btn-primary" style={{ width: '100%' }} onClick={onStart}>
          <Icon name="timer" />
          开始计时
        </button>
      )}
      <p className="small muted" style={{ marginTop: 10 }}>
        开始后大声朗读正文。读到哪儿，就点一下那个字；点「记错」后再点读错的字，会标成红色。
      </p>

      {last && (
        <div className="metric" style={{ marginTop: 12 }}>
          <b>
            {last.cpm} 字/分 · 正确率 {Math.round(last.acc * 100)}%
          </b>
          <span>
            上次在《{last.title}》读了 {last.han} 个字，读错 {last.errors} 个
            {last.seconds < 10 && '（不足 10 秒，按 10 秒折算，只能参考）'}
          </span>
        </div>
      )}

      {trend && (
        <>
          <div className="bars" aria-label="最近几次读速">
            {bars.map((a) => (
              <div className="bar" key={a.at} title={`${new Date(a.at).toLocaleDateString()}：${a.cpm} 字/分`}>
                <i style={{ height: `${Math.max(8, (a.cpm / max) * 100)}%` }} />
                {a.cpm}
              </div>
            ))}
          </div>
          <p className="small muted" style={{ marginTop: 8 }}>
            已经练了 {trend.count} 次，从 {trend.first} 字/分到最近一次 {trend.last} 字/分，最好是 {trend.best} 字/分。
          </p>
        </>
      )}
    </section>
  )
}
