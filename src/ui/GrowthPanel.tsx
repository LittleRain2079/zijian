import type { Attempt } from '../engine/fluency'
import { trendPoints, weekOf, weeklyCsv, weeklyText, type WeekInput } from '../engine/stats'
import { saveTextFile } from '../platform/share'
import { Icon } from './icons'

// 成长：读速趋势图 + 最近一周的小结。周报可以导出 CSV，也可以复制成一段话发出去。

interface Props extends WeekInput {
  onToast: (msg: string) => void
}

const W = 300
const H = 100
const PAD = 10

function TrendChart({ attempts }: { attempts: readonly Attempt[] }) {
  const pts = trendPoints(attempts)
  if (pts.length < 2) return <p className="small muted">再练一两次「一分钟读速」，这里就能画出趋势了。</p>
  const cpms = pts.map((p) => p.cpm)
  const min = Math.min(...cpms)
  const max = Math.max(...cpms)
  const span = Math.max(1, max - min)
  const x = (i: number) => PAD + (i * (W - 2 * PAD)) / (pts.length - 1)
  const y = (v: number) => H - PAD - ((v - min) / span) * (H - 2 * PAD)
  return (
    <>
      <svg
        className="trend-chart"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`最近 ${pts.length} 次读速趋势，最低 ${min} 字每分，最高 ${max} 字每分`}
      >
        <polyline points={pts.map((p, i) => `${x(i)},${y(p.cpm)}`).join(' ')} fill="none" stroke="var(--accent)" strokeWidth="2" />
        {pts.map((p, i) => (
          <circle key={p.at} cx={x(i)} cy={y(p.cpm)} r="3.5" className="trend-dot">
            <title>{`${p.cpm} 字/分`}</title>
          </circle>
        ))}
      </svg>
      <p className="small muted" style={{ marginTop: 4 }}>
        最近 {pts.length} 次：最低 {min} 字/分，最高 {max} 字/分。
      </p>
    </>
  )
}

export function GrowthPanel({ attempts, words, practice, checkins, goal, onToast }: Props) {
  const week = weekOf({ attempts, words, practice, checkins, goal }, Date.now())
  const acc = week.practiceTotal > 0 ? Math.round((week.practiceRight / week.practiceTotal) * 100) : null

  const exportCsv = () => {
    saveTextFile('字间-周报.csv', weeklyCsv(week), 'text/csv;charset=utf-8')
    onToast('周报已导出')
  }

  const copyText = async () => {
    if (!navigator.clipboard) {
      onToast('这台设备不支持复制，可以导出 CSV')
      return
    }
    try {
      await navigator.clipboard.writeText(weeklyText(week))
      onToast('周报已复制，去粘贴吧')
    } catch {
      onToast('复制没成功，可以导出 CSV')
    }
  }

  return (
    <section className="card" aria-label="成长统计">
      <h2 className="card-title">成长</h2>

      <h3 className="small muted attempt-title">读速趋势</h3>
      <TrendChart attempts={attempts} />

      <h3 className="small muted attempt-title">
        这一周（{week.from} ~ {week.to}）
      </h3>
      <ul className="week-list">
        <li>
          {week.attempts > 0
            ? `读速 ${week.attempts} 次 · 平均 ${week.avgCpm} 字/分 · 最好 ${week.bestCpm} 字/分`
            : '读速：这周还没有练过'}
        </li>
        {acc != null && <li>练习累计答对 {week.practiceRight} / {week.practiceTotal} 题（{acc}%）</li>}
        <li>生字本新收 {week.newWords} 个字</li>
        <li>{week.goal > 0 ? `打卡 ${week.checkinDays} / 7 天（每天 ${week.goal} 字）` : '打卡：还没设每天的目标'}</li>
      </ul>

      <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
        <button className="btn" onClick={exportCsv} title="存成 CSV 文件，用 Excel 或 WPS 打开">
          <Icon name="download" />
          导出周报
        </button>
        <button className="btn" onClick={copyText} title="复制成一段话，方便发给家人或老师">
          <Icon name="copy" />
          复制周报
        </button>
      </div>
    </section>
  )
}
