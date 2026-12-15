import { useEffect, useMemo, useRef, useState } from 'react'
import type { Sample } from '../data/samples'
import { APP_VERSION } from '../version'
import { LibraryList } from './LibraryList'

// 两个对话框：选文 / 粘贴文字，以及使用说明。

interface ImportProps {
  currentTitle: string
  onPick: (s: Sample) => void
  onCustom: (title: string, text: string) => void
  onClose: () => void
}

/** 读取本地文本文件：优先按 UTF-8，失败时按 GBK（Windows 记事本的常见编码） */
export async function readTextFile(file: File): Promise<string> {
  const buffer = await file.arrayBuffer()
  for (const encoding of ['utf-8', 'gbk']) {
    try {
      return new TextDecoder(encoding, { fatal: true }).decode(buffer)
    } catch {
      /* 换下一种编码 */
    }
  }
  return new TextDecoder().decode(buffer)
}

/** 自己的文字最多两万字：空白（空格、换行、制表符）不算字，emoji、生僻字算一个字。 */
export const TEXT_LIMIT = 20000

const BLANK = /\s/

/** 数一段文字有多少个字，和 TEXT_LIMIT 用同一把尺子，两处口径一致。 */
export function charCount(text: string): number {
  let n = 0
  for (const ch of text) if (!BLANK.test(ch)) n++
  return n
}

/** 超长时按字截断（不计空白）：整字截断，不会把 emoji 这类代理对切成半个。 */
export function clampText(text: string, limit = TEXT_LIMIT): { text: string; truncated: boolean } {
  let n = 0
  let at = 0
  for (const ch of text) {
    if (!BLANK.test(ch)) {
      if (n === limit) return { text: text.slice(0, at), truncated: true }
      n++
    }
    at += ch.length
  }
  return { text, truncated: false }
}

export function ImportDialog({ currentTitle, onPick, onCustom, onClose }: ImportProps) {
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [notice, setNotice] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const noticeRef = useRef<HTMLParagraphElement>(null)
  const ready = text.trim().length > 0
  const length = useMemo(() => charCount(text), [text])

  // 提示出现在对话框下部，窗口矮时会被滚动区挡住：出现时滚进视野，别让它白写。
  useEffect(() => {
    if (notice) noticeRef.current?.scrollIntoView({ block: 'nearest' })
  }, [notice])

  const submit = () => {
    if (ready) onCustom(title, text)
  }

  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label="换一篇文字">
        <div className="dialog-head">
          <h2>换一篇文字</h2>
          <button className="btn btn-ghost btn-icon" onClick={onClose} aria-label="关闭">
            ×
          </button>
        </div>
        <div className="dialog-body">
          <h3>内置文本</h3>
          <LibraryList currentTitle={currentTitle} onPick={onPick} />

          <h3>读我自己的文字</h3>
          <input className="field" placeholder="标题（可不填）" value={title} maxLength={40} onChange={(e) => setTitle(e.target.value)} />
          <textarea
            className="field"
            style={{ marginTop: 8 }}
            placeholder="把课文、故事、通知粘贴到这里……&#10;文字只保存在这台设备上，不会上传。"
            value={text}
            onChange={(e) => {
              const next = clampText(e.target.value)
              setText(next.text)
              setNotice(next.truncated ? '超过两万字，只保留了前两万字。' : '')
            }}
          />
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }} className="small muted">
            <span>{length ? `${length} 字` : '最多两万字'}</span>
            <button className="btn btn-sm" style={{ marginLeft: 'auto' }} onClick={() => fileRef.current?.click()}>
              选择 .txt 文件
            </button>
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
                  setNotice('文件有点大，请只粘贴需要的部分（最多两万字）。')
                  return
                }
                const content = await readTextFile(file)
                const next = clampText(content)
                setText(next.text)
                setNotice(next.truncated ? '文件超过两万字，只保留了前两万字。' : '')
                if (!title) setTitle(file.name.replace(/\.txt$/i, '').slice(0, 40))
              }}
            />
          </div>
          {notice && (
            <p ref={noticeRef} className="small" style={{ color: 'var(--bad)', marginTop: 6 }}>
              {notice}
            </p>
          )}
        </div>
        <div className="dialog-foot">
          <span className="muted small">古诗为公版原文，白话短文为本项目原创。</span>
          <button className="btn" onClick={onClose}>
            取消
          </button>
          <button className="btn btn-primary" disabled={!ready} onClick={submit}>
            用这篇文字
          </button>
        </div>
      </div>
    </div>
  )
}

export function HelpDialog({ onClose }: { onClose: () => void }) {
  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label="使用说明">
        <div className="dialog-head">
          <h2>字间 · 使用说明</h2>
          <button className="btn btn-ghost btn-icon" onClick={onClose} aria-label="关闭">
            ×
          </button>
        </div>
        <div className="dialog-body prose">
          <h3>这是什么</h3>
          <p>
            一个给读得慢一点的人用的阅读工作台：读困的孩子、刚识字的孩子、识字不多的长辈。把任何文字放进来，它会自动注音、把词和词分开，并能一句一句朗读。
          </p>

          <h3>三步上手</h3>
          <ol>
            <li>放文字：从文本库选一篇（20 篇，按年级分了组），或者粘贴自己的。</li>
            <li>读：点 ▶ 朗读，读到哪儿亮到哪儿。点任意一个字，可以看读音、换多音字读音、加进生字本。</li>
            <li>练：「练一练」有选字填空、拼词、听音选字、错字重练四种玩法；「读速」记录进步。</li>
          </ol>

          <h3>档案与班级</h3>
          <p>
            右上角的人名可以建多个档案：学生、老师、家长，各用各的——文字、生字本、读速记录互不干扰。点「以学生身份使用」，界面就换成那个学生的样子。
          </p>
          <p>
            老师档案可以建班级，把学生档案加进来看全班进度，汇总表能导出成表格（CSV）。「导出备份」把所有档案的数据存成一个文件；拿到别人的备份文件，「导入备份」会合并进来，重复的记录不会变双份。
          </p>

          <h3>每天进步一点点</h3>
          <p>
            「打卡」里设一个每天读多少字的小目标，每次读完一分钟读速，字数自动记到当天，读够了就打卡，月历上能看到连着读了多少天。
          </p>
          <p>
            「成长」里有读速趋势图和这一周的汇总：练了几次、平均和最好成绩、新收的生字、打卡天数。周报可以导出成表格（CSV），也可以复制成一段话发给家人或老师。
          </p>
          <p>读速记错的字、练习答错的字会自动收进错字本，「错字重练」把它们练回来：答对一次抵消一次，练完了可以清空。</p>

          <h3>快捷键</h3>
          <p>空格 播放 / 暂停 · ← → 上一句 / 下一句 · ↑ ↓ 移动专注行 · Esc 关闭</p>

          <h3>为什么这样设计</h3>
          <p>
            「词块」的依据是词边界研究：白学军等（2011，《心理学报》）用眼动仪记录了阅读障碍儿童阅读词间加空格的句子，发现他们和匹配组一样，会把首次注视落在词的中心或开头——看得清词的边界时，他们的眼睛知道往哪儿看。
            字间用淡色底块把词的边界画出来，就是给眼睛这条线索。注音提供读音提示，专注行帮助视线不跳行。
          </p>
          <p>这些只是阅读辅助，不是训练方法，效果因人而异，请按孩子的感受随时调整。</p>

          <div className="note">
            字间不是诊断工具，也不能替代专业评估。如果孩子长期阅读困难，建议寻求学校或专业机构的评估。
          </div>

          <h3>需要知道的</h3>
          <p>注音由算法生成，多音字和轻声偶尔会错，发现不对时点一下那个字就能改。难度等级只是根据生字和句长做的粗略估计。</p>
          <p>
            改过的读音可以带走：左侧「这篇文字」里的「读音纠正」能把它们导出成一张词表，别人导入后，同一句话里的这个字也会念成这个读音。
          </p>

          <h3>隐私</h3>
          <p>所有文字、生字本和记录都只保存在这台设备的浏览器里，不会上传到任何地方。朗读使用设备自带的语音。</p>

          <h3>开源许可</h3>
          <p className="small">
            React、pinyin-pro，以及字表（HanziJS）和词频词典（结巴分词）的数据，都是 MIT 许可。完整的版权与许可声明附在这个 HTML
            文件的末尾，也见仓库中的 THIRD_PARTY_NOTICES.md。
          </p>

          <p className="small muted">
            字间 ZiJian {APP_VERSION} · 源代码和更新记录：https://gitee.com/bytexg/trae-ai-entries
          </p>
        </div>
      </div>
    </div>
  )
}
