import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SAMPLES, type Sample } from './data/samples'
import { analyze } from './engine/analyze'
import { FLUENCY_SECONDS, attemptOf, type Attempt } from './engine/fluency'
import { makeQuestions } from './engine/exercise'
import { hashString } from './engine/random'
import { buildDoc, chunksOfSentence, hanCount, type Range } from './engine/text'
import { SpeechReader, defaultSynth, type ChunkPos, type SpeechStatus } from './platform/speech'
import {
  DEFAULT_SETTINGS,
  isAttempts,
  isDocInfo,
  isOverrides,
  isPracticeLog,
  isSettings,
  isWordbook,
  sanitizeSettings,
  usePersistentState,
  type DocInfo,
  type OverrideMap,
  type PracticeRecord,
  type WordEntry,
} from './state'
import { HelpDialog, ImportDialog } from './ui/Dialogs'
import { Icon } from './ui/icons'
import { PrintView, type PrintMode } from './ui/PrintView'
import { PracticePanel } from './ui/PracticePanel'
import { Reader, type ReaderHandle } from './ui/Reader'
import { SidePanel } from './ui/SidePanel'
import { FluencyPanel, WordbookPanel } from './ui/StudyPanels'
import { Toolbar } from './ui/Toolbar'

const FIRST = SAMPLES.find((s) => s.id === 'woniu') ?? SAMPLES[0]
const DEFAULT_DOC: DocInfo = { title: FIRST.title, byline: `${FIRST.byline} · ${FIRST.grade}`, text: FIRST.text, hint: FIRST.hint }
const NO_OVERRIDES: Record<number, string> = {}
const MAX_ATTEMPTS = 300

interface FluencyState {
  startCell: number
  startAt: number
  endCell: number | null
  markErrors: boolean
  errors: number[]
}

type View = 'read' | 'side' | 'panel'
type PanelTab = 'practice' | 'wordbook' | 'fluency'
type Dialog = 'import' | 'help' | null

const PANELS: { id: PanelTab; label: string }[] = [
  { id: 'practice', label: '练一练' },
  { id: 'wordbook', label: '生字本' },
  { id: 'fluency', label: '读速' },
]

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, Math.floor(s % 60))).padStart(2, '0')}`

const docFromSample = (s: Sample): DocInfo => ({ title: s.title, byline: `${s.byline} · ${s.grade}`, text: s.text, hint: s.hint })

export default function App() {
  const [rawSettings, setSettings] = usePersistentState('settings', DEFAULT_SETTINGS, isSettings)
  const settings = sanitizeSettings(rawSettings)
  const [docInfo, setDocInfo] = usePersistentState<DocInfo>('doc', DEFAULT_DOC, isDocInfo)
  const [wordbook, setWordbook] = usePersistentState<WordEntry[]>('wordbook', [], isWordbook)
  const [attempts, setAttempts] = usePersistentState<Attempt[]>('attempts', [], isAttempts)
  const [allOverrides, setAllOverrides] = usePersistentState<OverrideMap>('overrides', {}, isOverrides)
  const [practiceLog, setPracticeLog] = usePersistentState<Record<string, PracticeRecord>>('practice', {}, isPracticeLog)
  const [seenIntro, setSeenIntro] = usePersistentState<boolean>('intro', false, (x): x is boolean => typeof x === 'boolean')

  const textKey = String(hashString(docInfo.text))
  const overrides = allOverrides[textKey] ?? NO_OVERRIDES
  const doc = useMemo(() => buildDoc(docInfo.text, overrides), [docInfo.text, overrides])
  const analysis = useMemo(() => analyze(doc), [doc])
  const [seed, setSeed] = useState(0)
  const questions = useMemo(() => makeQuestions(doc, { seed: seed || undefined }), [doc, seed])
  const bookChars = useMemo(() => new Set(wordbook.map((e) => e.ch)), [wordbook])

  const [selected, setSelected] = useState<number | null>(null)
  const [focusCell, setFocusCell] = useState<number | null>(null)
  const [speaking, setSpeaking] = useState<ChunkPos | null>(null)
  const [playing, setPlaying] = useState(false)
  const [speechStatus, setSpeechStatus] = useState<SpeechStatus>('unsupported')
  const [fluency, setFluency] = useState<FluencyState | null>(null)
  const [lastAttempt, setLastAttempt] = useState<Attempt | null>(null)
  const [view, setView] = useState<View>('read')
  const [tab, setTab] = useState<PanelTab>('practice')
  const [dialog, setDialog] = useState<Dialog>(null)
  const [printMode, setPrintMode] = useState<PrintMode | null>(null)
  const [printMenu, setPrintMenu] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  const readerView = useRef<ReaderHandle>(null)
  const docRef = useRef(doc)
  docRef.current = doc
  const [reader, setReader] = useState<SpeechReader | null>(null)

  useEffect(() => {
    document.title = `${docInfo.title} · 字间 ZiJian`
  }, [docInfo.title])

  // 朗读控制器只创建一次
  useEffect(() => {
    const r = new SpeechReader(
      defaultSynth(),
      () => docRef.current,
      { onChunk: setSpeaking, onState: setPlaying, onStatus: setSpeechStatus },
      settings.rate,
    )
    setReader(r)
    return () => {
      r.dispose()
      setReader(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    reader?.setRate(settings.rate)
  }, [reader, settings.rate])

  // 换了一篇文字：回到开头，清掉选中状态
  useEffect(() => {
    setSelected(null)
    setFocusCell(null)
    setSeed(0)
    setFluency(null)
    reader?.stop()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docInfo.text])

  // 提示条自动消失
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 2200)
    return () => clearTimeout(timer)
  }, [toast])

  const notify = useCallback((message: string) => setToast(message), [])

  const canSpeak = speechStatus === 'ready'

  const speakingRange = useMemo<Range | null>(() => {
    if (!speaking) return null
    const chunks = chunksOfSentence(doc, speaking.sent)
    return chunks[speaking.chunk] ?? null
  }, [doc, speaking])
  const anchor = speakingRange ? speakingRange.start : settings.focus ? (focusCell ?? 0) : null
  const errorSet = useMemo(() => new Set(fluency?.errors ?? []), [fluency])

  // ---- 读速计时 ----
  const [now, setNow] = useState(0)
  const stopRef = useRef<() => void>(() => {})

  const stopFluency = useCallback(() => {
    if (!fluency) return
    const end = fluency.endCell ?? fluency.startCell
    const han = hanCount(doc, fluency.startCell, end + 1)
    const errors = fluency.errors.filter((i) => i >= fluency.startCell && i <= end && doc.cells[i].han).length
    // 时间到的时刻可能比 60 秒多出零点几秒，按整 60 秒算
    const seconds = Math.min((Date.now() - fluency.startAt) / 1000, FLUENCY_SECONDS)
    const attempt = attemptOf(han, errors, seconds, docInfo.title)
    setFluency(null)
    setAttempts((list) => [...list, attempt].slice(-MAX_ATTEMPTS))
    setLastAttempt(attempt)
    setTab('fluency')
    setView('panel')
  }, [doc, docInfo.title, fluency, setAttempts])
  stopRef.current = stopFluency

  const startFluency = () => {
    reader?.pause()
    const startCell = selected ?? 0
    setFluency({ startCell, startAt: Date.now(), endCell: null, markErrors: false, errors: [] })
    setNow(Date.now())
    setView('read')
    notify('开始朗读。读到哪儿，就点一下那个字。')
  }

  useEffect(() => {
    if (!fluency) return
    const timer = setInterval(() => {
      const elapsed = (Date.now() - fluency.startAt) / 1000
      setNow(Date.now())
      if (elapsed >= FLUENCY_SECONDS) stopRef.current()
    }, 250)
    return () => clearInterval(timer)
  }, [fluency])

  // ---- 阅读器上的操作 ----
  const onCell = (i: number) => {
    const cell = doc.cells[i]
    if (!cell) return
    if (fluency) {
      if (fluency.markErrors) {
        setFluency({ ...fluency, errors: fluency.errors.includes(i) ? fluency.errors.filter((x) => x !== i) : [...fluency.errors, i] })
      } else {
        setFluency({ ...fluency, endCell: i })
      }
      return
    }
    setSelected(cell.han ? i : null)
    setFocusCell(i)
  }

  const moveFocus = (i: number) => {
    setSelected(null)
    setFocusCell(i)
  }

  const setReading = (i: number, py: string) => {
    setAllOverrides((prev) => ({ ...prev, [textKey]: { ...(prev[textKey] ?? {}), [i]: py } }))
    notify(`「${doc.cells[i].ch}」的读音已改为 ${py}`)
  }

  const toggleBook = (i: number) => {
    const cell = doc.cells[i]
    const word = cell.word >= 0 ? doc.words[cell.word] : null
    if (wordbook.some((e) => e.ch === cell.ch)) {
      setWordbook((list) => list.filter((e) => e.ch !== cell.ch))
      notify(`「${cell.ch}」已移出生字本`)
    } else {
      if (wordbook.length >= 60) {
        notify('生字本最多放 60 个字，先删掉几个吧')
        return
      }
      setWordbook((list) => [...list, { ch: cell.ch, py: overrides[i] ?? cell.py, word: word?.text ?? cell.ch, wordPy: word?.py ?? '', title: docInfo.title, at: Date.now() }])
      notify(`「${cell.ch}」已加入生字本`)
    }
  }

  const jumpSentence = (dir: 1 | -1) => {
    if (!reader || !doc.sentences.length) return
    const from = speakingRange?.start ?? selected ?? 0
    const sent = doc.cells[Math.min(from, doc.cells.length - 1)]?.sent ?? 0
    const target = sent + dir
    if (target < 0 || target >= doc.sentences.length) return
    const start = doc.sentences[target].start
    reader.seek(target, 0)
    if (!playing) setSelected(doc.cells[start]?.han ? start : null)
    setFocusCell(start)
    requestAnimationFrame(() => readerView.current?.scrollToCell(start))
  }

  const togglePlay = () => {
    if (!reader || fluency) return
    if (playing) {
      reader.pause()
      return
    }
    if (reader.position == null) reader.seek(0)
    reader.play()
  }

  // ---- 键盘 ----
  const latest = useRef({ togglePlay, jumpSentence, focus: settings.focus, blocked: dialog != null || printMode != null || fluency != null })
  latest.current = { togglePlay, jumpSentence, focus: settings.focus, blocked: dialog != null || printMode != null || fluency != null }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (target.closest('input, textarea, select') || target.isContentEditable) return
      const { togglePlay: play, jumpSentence: jump, focus, blocked } = latest.current
      if (e.key === 'Escape') {
        setSelected(null)
        setPrintMenu(false)
        setDialog(null)
        return
      }
      if (blocked) return
      if (e.code === 'Space') {
        e.preventDefault()
        play()
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault()
        jump(e.key === 'ArrowRight' ? 1 : -1)
      } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && focus) {
        e.preventDefault()
        readerView.current?.moveLine(e.key === 'ArrowDown' ? 1 : -1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // ---- 换文字 ----
  const openDoc = (info: DocInfo, message: string) => {
    setDocInfo(info)
    setDialog(null)
    setView('read')
    notify(message)
  }

  const recordAnswer = (kind: 'pick' | 'build', right: boolean) => {
    setPracticeLog((prev) => {
      const record = prev[textKey] ?? { pick: [0, 0], build: [0, 0] }
      const score = record[kind]
      return { ...prev, [textKey]: { ...record, [kind]: [score[0] + (right ? 1 : 0), score[1] + 1] } }
    })
  }

  const closePrint = useCallback(() => setPrintMode(null), [])
  const fluencyElapsed = fluency ? Math.max(0, (now - fluency.startAt) / 1000) : 0

  return (
    <>
      <div className="app">
        <header className="header">
          <div className="brand">
            <span className="brand-mark">
              字<i aria-hidden="true" />
              间
            </span>
            <span className="brand-sub">字和字之间，留一点空</span>
          </div>
          <div className="header-actions">
            <button className="btn" aria-label="换一篇" onClick={() => setDialog('import')}>
              <Icon name="book" />
              <span className="btn-label">换一篇</span>
            </button>
            <div style={{ position: 'relative' }}>
              <button className="btn" aria-label="打印" aria-haspopup="menu" aria-expanded={printMenu} onClick={() => setPrintMenu(!printMenu)}>
                <Icon name="print" />
                <span className="btn-label">打印</span>
              </button>
              {printMenu && (
                <>
                  <div style={{ position: 'fixed', inset: 0, zIndex: 25 }} onClick={() => setPrintMenu(false)} />
                  <div className="popover-menu" role="menu" aria-label="打印" style={{ right: 0, top: 'calc(100% + 6px)', display: 'grid', gap: 6 }}>
                    <button className="btn" role="menuitem" onClick={() => { setPrintMode('read'); setPrintMenu(false) }}>
                      注音阅读纸
                    </button>
                    <button className="btn" role="menuitem" disabled={!wordbook.length} onClick={() => { setPrintMode('trace'); setPrintMenu(false) }}>
                      描红纸（生字本）
                    </button>
                    <button className="btn" role="menuitem" onClick={() => { setPrintMode('sheet'); setPrintMenu(false) }}>
                      练习纸（含答案）
                    </button>
                  </div>
                </>
              )}
            </div>
            <button className="btn btn-icon btn-ghost" aria-label="使用说明" title="使用说明" onClick={() => setDialog('help')}>
              <Icon name="help" />
            </button>
          </div>
        </header>

        <nav className="mobile-tabs" aria-label="页面切换">
          <button aria-selected={view === 'read'} onClick={() => setView('read')}>
            阅读
          </button>
          <button aria-selected={view === 'side'} onClick={() => setView('side')}>
            文本库
          </button>
          {(['practice', 'wordbook', 'fluency'] as PanelTab[]).map((t) => (
            <button
              key={t}
              aria-selected={view === 'panel' && tab === t}
              onClick={() => {
                setTab(t)
                setView('panel')
              }}
            >
              {t === 'practice' ? '练一练' : t === 'wordbook' ? '生字本' : '读速'}
            </button>
          ))}
        </nav>

        <main className="main" data-view={view}>
          <SidePanel
            doc={doc}
            analysis={analysis}
            docTitle={docInfo.title}
            docHint={docInfo.hint}
            onPick={(s) => openDoc(docFromSample(s), `已打开《${s.title}》`)}
            onImport={() => setDialog('import')}
            onLocate={(cell) => {
              setSelected(cell)
              setFocusCell(cell)
              setView('read')
              requestAnimationFrame(() => readerView.current?.scrollToCell(cell))
            }}
          />

          <section className="center" aria-label="阅读区">
            <Toolbar
              settings={settings}
              onSettings={(patch) => setSettings({ ...settings, ...patch })}
              playing={playing}
              speechStatus={speechStatus}
              voiceName={reader?.voiceName ?? ''}
              onTogglePlay={togglePlay}
              onStop={() => reader?.stop()}
            />
            {fluency && (
              <div className="fluency-banner" role="status">
                <b>{mmss(FLUENCY_SECONDS - fluencyElapsed)}</b>
                <span>{fluency.markErrors ? '点击读错的字，再点一次取消' : '读到哪儿，就点一下那个字'}</span>
                <div className="btns">
                  <button className="btn btn-sm" aria-pressed={fluency.markErrors} onClick={() => setFluency({ ...fluency, markErrors: !fluency.markErrors })}>
                    {fluency.markErrors ? '记错中' : '记错'}
                  </button>
                  <button className="btn btn-sm btn-primary" onClick={stopFluency}>
                    结束
                  </button>
                </div>
              </div>
            )}
            {!seenIntro && !fluency && (
              <div className="banner">
                <span>第一次来？点 ▶ 听一听，点一个字可以换读音、加进生字本。</span>
                <button className="btn btn-sm" onClick={() => setSeenIntro(true)}>
                  知道了
                </button>
              </div>
            )}
            <div className="scroll">
              <Reader
                ref={readerView}
                doc={doc}
                title={docInfo.title}
                byline={docInfo.byline}
                settings={settings}
                overrides={overrides}
                bookChars={bookChars}
                speaking={speakingRange}
                selected={selected}
                anchor={anchor}
                fluency={fluency ? { endCell: fluency.endCell, errors: errorSet, markErrors: fluency.markErrors } : null}
                canSpeak={canSpeak}
                onCell={onCell}
                onMoveFocus={moveFocus}
                onSpeak={(text) => reader?.speakOnce(text)}
                onPlayFrom={(i) => {
                  reader?.seekToCell(i)
                  reader?.play()
                }}
                onOverride={setReading}
                onToggleBook={toggleBook}
                onClose={() => setSelected(null)}
              />
            </div>
          </section>

          <aside className="right" aria-label="练习与记录">
            <div className="tabs" role="tablist" aria-label="功能">
              {PANELS.map((p) => (
                <button key={p.id} role="tab" aria-selected={tab === p.id} onClick={() => setTab(p.id)}>
                  {p.label}
                </button>
              ))}
            </div>
            {tab === 'practice' && (
              <PracticePanel
                key={`${textKey}-${seed}`}
                doc={doc}
                questions={questions}
                record={practiceLog[textKey]}
                canSpeak={canSpeak}
                onAnswer={recordAnswer}
                onReshuffle={() => setSeed((s) => s + 1)}
                onSpeak={(text) => reader?.speakOnce(text)}
              />
            )}
            {tab === 'wordbook' && (
              <WordbookPanel
                entries={wordbook}
                canSpeak={canSpeak}
                onRemove={(entry) => setWordbook((list) => list.filter((e) => e !== entry))}
                onClear={() => setWordbook([])}
                onSpeak={(text) => reader?.speakOnce(text)}
                onPrintTrace={() => setPrintMode('trace')}
                onPrintSheet={() => setPrintMode('sheet')}
              />
            )}
            {tab === 'fluency' && (
              <FluencyPanel
                running={fluency != null}
                elapsed={fluencyElapsed}
                limit={FLUENCY_SECONDS}
                attempts={attempts}
                last={lastAttempt}
                title={docInfo.title}
                onStart={startFluency}
                onStop={stopFluency}
              />
            )}
          </aside>
        </main>

        {dialog === 'import' && (
          <ImportDialog
            currentTitle={docInfo.title}
            onPick={(s) => openDoc(docFromSample(s), `已打开《${s.title}》`)}
            onCustom={(title, text) => openDoc({ title: title.trim() || '我的文字', byline: '我的文字', text }, '已换成你的文字')}
            onClose={() => setDialog(null)}
          />
        )}
        {dialog === 'help' && <HelpDialog onClose={() => setDialog(null)} />}
        {toast && (
          <div className="toast" role="status">
            {toast}
          </div>
        )}
      </div>
      {/* 打印视图放在 .app 外面：打印时要隐藏整个界面，只留它 */}
      {printMode && (
        <PrintView
          mode={printMode}
          doc={doc}
          title={docInfo.title}
          byline={docInfo.byline}
          questions={questions}
          wordbook={wordbook}
          onClose={closePrint}
        />
      )}
    </>
  )
}
