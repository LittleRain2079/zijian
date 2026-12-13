import { recentAttempts, setupLabel, trendOf, type Attempt } from '../engine/fluency'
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
  /** 是谁在读（可以不填），会记进接下来那条记录 */
  reader: string
  onReader: (name: string) => void
  onStart: () => void
  onStop: () => void
  onExport: () => void
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/** 「12-05 14:03」 */
const stamp = (at: number) => {
  const d = new Date(at)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function FluencyPanel({ running, elapsed, limit, attempts, last, title, reader, onReader, onStart, onStop, onExport }: FluencyProps) {
  const trend = trendOf(attempts)
  const bars = recentAttempts(attempts)
  const max = Math.max(1, ...bars.map((a) => a.cpm))
  // 最近几条，新的在前
  const recent = recentAttempts(attempts, 5).reverse()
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
      <label className="reader-row">
        <span>谁在读</span>
        <input
          className="field"
          placeholder="写上名字，可以不填"
          maxLength={20}
          value={reader}
          disabled={running}
          onChange={(e) => onReader(e.target.value)}
        />
      </label>

      {last && (
        <div className="metric" style={{ marginTop: 12 }}>
          <b>
            {last.cpm} 字/分 · 正确率 {Math.round(last.acc * 100)}%
          </b>
          <span>
            {last.reader ? `上次 ${last.reader} 在` : '上次在'}《{last.title}》读了 {last.han} 个字，读错 {last.errors} 个
            {last.seconds < 10 && '（不足 10 秒，按 10 秒折算，只能参考）'}
          </span>
        </div>
      )}

      {trend && (
        <>
          <div className="bars" aria-label="最近几次读速">
            {bars.map((a) => (
              <div className="bar" key={a.at} title={`${stamp(a.at)}${a.reader ? ` ${a.reader}` : ''}：${a.cpm} 字/分`}>
                <i style={{ height: `${Math.max(8, (a.cpm / max) * 100)}%` }} />
                {a.cpm}
              </div>
            ))}
          </div>
          <p className="small muted" style={{ marginTop: 8 }}>
            已经练了 {trend.count} 次
            {/* 只读过一次时没有「从 … 到 …」 */}
            {trend.count === 1 ? `：${trend.last} 字/分。` : `，从 ${trend.first} 字/分到最近一次 ${trend.last} 字/分，最好是 ${trend.best} 字/分。`}
          </p>
        </>
      )}

      {recent.length > 0 && (
        <>
          <h3 className="small muted attempt-title">最近的记录</h3>
          <ul className="attempt-list">
            {recent.map((a) => (
              <li className="attempt" key={a.at}>
                <div>
                  <b>{a.cpm} 字/分</b>
                  <span>正确率 {Math.round(a.acc * 100)}%</span>
                  <small>{stamp(a.at)}</small>
                </div>
                <div className="attempt-who">
                  {a.reader && <span className="attempt-reader">{a.reader}</span>}
                  《{a.title}》
                </div>
                <small className={a.setup ? undefined : 'muted'}>{setupLabel(a.setup)}</small>
              </li>
            ))}
          </ul>
          <button className="btn" style={{ width: '100%', marginTop: 12 }} onClick={onExport} title="存成 CSV 文件，用 Excel 或 WPS 打开">
            <Icon name="download" />
            导出记录
          </button>
        </>
      )}

      <details className="compare">
        <summary>怎么做一个简单的对照</summary>
        <p className="small">
          每条记录都记着当时的显示方式。想知道词块、专注行对某个孩子有没有帮助，可以挑两篇难度相近的文字，一篇开着读，一篇关掉读，再导出记录，用表格软件分开看。
        </p>
        <p className="small">要注意：同一篇文字读第二遍通常会快一些；读速也只是一分钟的粗略参考。样本很小的时候，差别很可能只是波动。</p>
      </details>
    </section>
  )
}
