import { useMemo, useRef, useState } from 'react'
import { correctionsIn, parseCorrections, serializeCorrections, type Correction } from '../engine/corrections'
import type { Doc } from '../engine/text'
import { copyText, saveTextFile } from '../platform/share'
import { readTextFile } from './Dialogs'
import { Icon } from './icons'

// 读音纠错词表：看这一篇改过哪些读音，撤销、导出，或者把别人分享的词表合并进来。

interface Props {
  /** 应用了纠正之后的正文 */
  doc: Doc
  /** 没有应用纠正的正文，用来看「自动注音本来念什么」 */
  base: Doc
  title: string
  corrections: readonly Correction[]
  onRemove: (c: Correction) => void
  /** 合并进本机的词表，返回新增和改动了多少条 */
  onImport: (list: Correction[]) => { added: number; updated: number }
  onClose: () => void
}

/** 句子太长时只显示这个字前后各几个字 */
const showAround = (total: number, at: number, span = 9) => ({ from: Math.max(0, at - span), to: Math.min(total, at + 1 + span) })

export function CorrectionsDialog({ doc, base, title, corrections, onRemove, onImport, onClose }: Props) {
  const [text, setText] = useState('')
  const [notice, setNotice] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  // 这一篇里的纠正按在正文中出现的先后排列；其余的导出时排在后面
  const here = useMemo(() => correctionsIn(doc, corrections), [doc, corrections])
  const hereSet = useMemo(() => new Set(here.map((h) => h.c)), [here])
  const all = useMemo(() => [...here.map((h) => h.c), ...corrections.filter((c) => !hereSet.has(c))], [here, hereSet, corrections])

  const parsed = text.trim() ? parseCorrections(text) : null
  const applies = parsed?.list.length ? correctionsIn(base, parsed.list).length : 0

  const copy = async () => {
    const ok = await copyText(serializeCorrections(all))
    setNotice(ok ? `已经复制 ${all.length} 条，粘贴给需要的人就行。` : '这个浏览器不让自动复制，请用「存成文件」。')
  }
  const doImport = () => {
    if (!parsed?.list.length) return
    const { added, updated } = onImport(parsed.list)
    setNotice(`已经合并 ${parsed.list.length} 条：新增 ${added} 条，改了 ${updated} 条。其中 ${applies} 条用在《${title}》里。`)
    setText('')
  }

  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label="读音纠错词表">
        <div className="dialog-head">
          <h2>读音纠错词表</h2>
          <button className="btn btn-ghost btn-icon" onClick={onClose} aria-label="关闭">
            ×
          </button>
        </div>
        <div className="dialog-body fix-body">
          <p className="small muted">
            读到注音不对的字，点一下就能改。改过的地方记在这里，可以导出后分享：词表按「哪个句子里的第几个字」记，同一句话出现在哪篇文字里，都会用上这个读音。
          </p>

          <h3>这一篇《{title}》里的纠正 · {here.length} 处</h3>
          {here.length === 0 ? (
            <p className="muted small">这一篇还没有纠正过读音。</p>
          ) : (
            <ul className="fix-list">
              {here.map(({ at, c }) => {
                const chars = Array.from(c.sent)
                const { from, to } = showAround(chars.length, c.at - 1)
                const auto = base.cells[at]?.py
                return (
                  <li className="fix-item" key={`${c.at}:${c.sent}`}>
                    <span className="fix-char">
                      <b>{c.ch}</b>
                      <small>{c.py}</small>
                    </span>
                    <span className="fix-ctx">
                      <span>
                        {from > 0 && '…'}
                        {chars.slice(from, c.at - 1).map((x, k) => (
                          <span key={from + k}>{x}</span>
                        ))}
                        <mark>{c.ch}</mark>
                        {chars.slice(c.at, to).map((x, k) => (
                          <span key={c.at + k}>{x}</span>
                        ))}
                        {to < chars.length && '…'}
                      </span>
                      <small>
                        自动注音是 {auto || '（无）'}
                        {auto === c.py && '，和改后一样'}
                      </small>
                    </span>
                    <button className="btn btn-ghost btn-icon btn-sm" aria-label={`撤销「${c.ch}」读 ${c.py}`} title="撤销这处纠正，回到自动注音" onClick={() => onRemove(c)}>
                      <Icon name="trash" />
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          {all.length > here.length && <p className="small muted">别的文字里还有 {all.length - here.length} 条，导出时会一起带上。</p>}

          <div className="fix-actions">
            <button className="btn" disabled={!all.length} onClick={copy}>
              <Icon name="copy" />
              复制词表
            </button>
            <button className="btn" disabled={!all.length} onClick={() => saveTextFile('字间-读音纠错词表.txt', serializeCorrections(all))}>
              <Icon name="download" />
              存成文件
            </button>
          </div>

          <h3>导入别人分享的词表</h3>
          <textarea
            className="field fix-input"
            aria-label="粘贴词表"
            placeholder="把词表整个粘贴到这里，每行一条……&#10;也可以选择 .txt 文件。合并之后随时可以在这里撤销。"
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setNotice('')
            }}
          />
          <div className="small muted fix-import-row">
            <button className="btn btn-sm" onClick={() => fileRef.current?.click()}>
              选择 .txt 文件
            </button>
            <span className={parsed && !parsed.list.length ? 'fix-warn' : undefined}>
              {!parsed
                ? '还没有粘贴内容'
                : parsed.list.length
                  ? `认出 ${parsed.list.length} 条${parsed.skipped ? `，有 ${parsed.skipped} 行看不懂，已经跳过` : ''}。其中 ${applies} 条用在《${title}》里。`
                  : '没有认出任何一条。请粘贴完整的词表，每行一条。'}
            </span>
            <input
              ref={fileRef}
              type="file"
              accept=".txt,text/plain"
              hidden
              onChange={async (e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (!file) return
                if (file.size > 400_000) {
                  setNotice('文件有点大，请只选词表文件。')
                  return
                }
                setText(await readTextFile(file))
              }}
            />
          </div>
          <div className="fix-import-actions">
            <button className="btn btn-primary" disabled={!parsed?.list.length} onClick={doImport}>
              合并进来
            </button>
          </div>
          {notice && (
            <p className="small fix-notice" role="status">
              {notice}
            </p>
          )}
        </div>
        <div className="dialog-foot">
          <span className="muted small">词表里只有改过的字、读音和它所在的句子。</span>
          <button className="btn" onClick={onClose}>
            完成
          </button>
        </div>
      </div>
    </div>
  )
}
