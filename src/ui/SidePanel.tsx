import type { Analysis } from '../engine/analyze'
import type { Doc } from '../engine/text'
import { SAMPLES, type Sample } from '../data/samples'
import { Icon } from './icons'

interface Props {
  doc: Doc
  analysis: Analysis
  docTitle: string
  docHint?: string
  /** 这一篇里改过读音的地方有多少处 */
  fixCount: number
  onCorrections: () => void
  onPick: (s: Sample) => void
  onImport: () => void
  onLocate: (cell: number) => void
}

export function SidePanel({ analysis, docTitle, docHint, fixCount, onCorrections, onPick, onImport, onLocate }: Props) {
  const current = SAMPLES.find((s) => s.title === docTitle)
  return (
    <aside className="side" aria-label="文本信息和文本库">
      <section className="card">
        <h2 className="card-title">这篇文字</h2>
        <div className="level-row" title="难度只是根据生字密度和句子长度做的粗略估计">
          <span className="level-dots" aria-hidden="true">
            {[1, 2, 3, 4, 5].map((n) => (
              <i key={n} className={n <= analysis.level ? 'on' : ''} />
            ))}
          </span>
          <span className="level-label">{analysis.levelLabel}</span>
          <span className="small muted">难度参考</span>
        </div>
        <div className="metrics">
          <div className="metric">
            <b>{analysis.hanCount}</b>
            <span>总字数</span>
          </div>
          <div className="metric">
            <b>{analysis.uniqueHan}</b>
            <span>不同字</span>
          </div>
          <div className="metric">
            <b>{analysis.rareTokens}</b>
            <span>生字</span>
          </div>
          <div className="metric">
            <b>{analysis.polyChars.length}</b>
            <span>多音字</span>
          </div>
          <div className="metric">
            <b>{analysis.avgSentence.toFixed(1)}</b>
            <span>平均句长</span>
          </div>
          <div className="metric">
            <b>{analysis.sentenceCount}</b>
            <span>句数</span>
          </div>
        </div>
        <button className="fix-link" onClick={onCorrections} aria-label={`读音纠错词表，这一篇改了 ${fixCount} 处`}>
          <span>
            读音纠正
            <small>改过的读音可以导出、分享</small>
          </span>
          <b>{fixCount} 处</b>
          <Icon name="chevron" className="icon fix-chevron" />
        </button>
        <p className="small muted" style={{ marginTop: 10 }}>
          「生字」指不在《通用规范汉字表》一级字表（3500 个常用字）里的字，在正文中带点状下划线。
        </p>
        {analysis.rareChars.length > 0 && (
          <>
            <h3 className="small muted" style={{ margin: '12px 0 6px', fontWeight: 500 }}>
              这篇里的生字（点击定位）
            </h3>
            <div className="rare-chips">
              {analysis.rareChars.map((c) => (
                <button key={c.ch} className="rare-chip" onClick={() => onLocate(c.first)} title={`在文中找到「${c.ch}」`}>
                  <b>{c.ch}</b>
                  <span>
                    {c.py} ×{c.n}
                  </span>
                </button>
              ))}
            </div>
          </>
        )}
        {docHint && <p className="small" style={{ marginTop: 12, color: 'var(--ink-2)' }}>{docHint}</p>}
      </section>

      <section className="card">
        <h2 className="card-title">
          文本库
          <span className="count">{SAMPLES.length} 篇</span>
        </h2>
        <div className="lib" role="list">
          {SAMPLES.map((s) => (
            <button key={s.id} role="listitem" className="lib-item" aria-current={current?.id === s.id} onClick={() => onPick(s)}>
              <b>{s.title}</b>
              <small>{s.grade}</small>
              <small>
                {s.kind} · {s.byline}
              </small>
            </button>
          ))}
        </div>
        <button className="btn" style={{ width: '100%', marginTop: 10 }} onClick={onImport}>
          <Icon name="upload" />
          读我自己的文字
        </button>
      </section>
    </aside>
  )
}
