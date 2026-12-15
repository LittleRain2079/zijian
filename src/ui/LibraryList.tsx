import { samplesByBand, type Sample } from '../data/samples'

// 内置文库的列表：按年级段分组，侧栏和「换一篇」对话框共用。

interface Props {
  /** 当前在读的是哪一篇（按标题比对，自己的文字没有这一项） */
  currentTitle: string
  onPick: (s: Sample) => void
}

export function LibraryList({ currentTitle, onPick }: Props) {
  return (
    <div className="lib" role="list">
      {samplesByBand().map((g) => (
        <div key={g.id} className="lib-group" role="group" aria-label={g.label}>
          <h3 className="lib-band">{g.label}</h3>
          {g.items.map((s) => (
            <button key={s.id} role="listitem" className="lib-item" aria-current={s.title === currentTitle} onClick={() => onPick(s)}>
              <b>{s.title}</b>
              <small>{s.grade}</small>
              <small>
                {s.kind} · {s.byline}
              </small>
            </button>
          ))}
        </div>
      ))}
    </div>
  )
}
