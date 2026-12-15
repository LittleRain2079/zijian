import { calendarOf, charsOf, dayKey, streakOf, totalsOf, type CheckinMap } from '../engine/checkin'
import { Icon } from './icons'

// 每日打卡：设一个每天读多少字的小目标，读速计时读够了就自动打上卡。

const WEEK = ['一', '二', '三', '四', '五', '六', '日']
const PRESETS = [50, 100, 200, 500]

interface Props {
  /** 每天的目标字数，0 表示还没设 */
  goal: number
  checkins: CheckinMap
  onGoal: (n: number) => void
}

export function CheckinPanel({ goal, checkins, onGoal }: Props) {
  const today = dayKey(Date.now())
  const chars = charsOf(checkins, today)
  const streak = streakOf(checkins, goal, today)
  const weeks = calendarOf(checkins, goal, today)
  const totals = totalsOf(checkins, goal)
  const pct = goal > 0 ? Math.min(100, Math.round((chars / goal) * 100)) : 0
  const monthLabel = `${today.slice(0, 4)} 年 ${Number(today.slice(5, 7))} 月`

  const setGoal = (raw: string) => {
    const n = Math.floor(Number(raw))
    onGoal(Number.isFinite(n) && n > 0 ? Math.min(n, 100000) : 0)
  }

  return (
    <section className="card" aria-label="每日打卡">
      <h2 className="card-title">
        每日打卡
        {goal > 0 && streak > 0 && <span className="count">已连续 {streak} 天</span>}
      </h2>

      <div className="goal-row">
        <span>每天读</span>
        <input
          className="field"
          type="number"
          min={0}
          step={10}
          value={goal || ''}
          placeholder="—"
          aria-label="每天阅读目标字数"
          onChange={(e) => setGoal(e.target.value)}
        />
        <span>字</span>
      </div>
      <div className="goal-presets">
        {PRESETS.map((n) => (
          <button key={n} className="btn btn-sm" aria-pressed={goal === n} onClick={() => onGoal(n)}>
            {n} 字
          </button>
        ))}
        {goal > 0 && (
          <button className="btn btn-sm btn-ghost" onClick={() => onGoal(0)}>
            先不设
          </button>
        )}
      </div>

      {goal === 0 ? (
        <p className="small muted" style={{ marginTop: 12 }}>
          设一个每天读多少字的小目标。每次「一分钟读速」读完，字数会自动记到当天，读够了就打卡。
        </p>
      ) : (
        <>
          <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="今天的阅读进度">
            <i style={{ width: `${pct}%` }} />
          </div>
          <p className="small" style={{ marginTop: 6 }}>
            {chars >= goal ? (
              <b>
                <Icon name="check" /> 今天已读 {chars} 字，目标完成，打卡！
              </b>
            ) : (
              <span className="muted">今天已读 {chars} 字，再读 {goal - chars} 字就打卡</span>
            )}
          </p>

          <h3 className="small muted attempt-title">{monthLabel}</h3>
          <div className="calendar" role="grid" aria-label={`${monthLabel}打卡日历`}>
            {WEEK.map((w) => (
              <div key={w} className="cal-head" role="columnheader">
                {w}
              </div>
            ))}
            {weeks.flat().map((d) => (
              <div
                key={d.day}
                role="gridcell"
                className={`cal-cell${d.inMonth ? '' : ' out'}${d.met ? ' met' : ''}${d.today ? ' today' : ''}`}
                title={d.chars > 0 ? `${d.day}：读了 ${d.chars} 字${d.met ? '，已打卡' : ''}` : d.day}
              >
                {d.date}
              </div>
            ))}
          </div>

          {totals.days > 0 && (
            <p className="small muted" style={{ marginTop: 10 }}>
              一共打卡 {totals.days} 天，累计读了 {totals.chars} 字。
            </p>
          )}
        </>
      )}
    </section>
  )
}
