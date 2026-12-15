import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import {
  G_ACTIVE,
  G_CLASSES,
  G_PROFILES,
  profileKey,
} from './profiles'
import { SAMPLES, type Sample } from './data/samples'
import { analyze } from './engine/analyze'
import { isCommon } from './engine/chars'
import { addChars, dayKey } from './engine/checkin'
import {
  correctionOf,
  correctionsFromMap,
  isCorrections,
  locateCorrections,
  mergeCorrections,
  withoutCorrection,
  type Correction,
} from './engine/corrections'
import { FLUENCY_SECONDS, attemptsCsv, attemptOf, type Attempt, type ReadingSetup } from './engine/fluency'
import { makeQuestions } from './engine/exercise'
import { hashString } from './engine/random'
import { applyOverrides, buildBase, chunksOfSentence, hanCount, type Range } from './engine/text'
import { SpeechReader, defaultSynth, type ChunkPos, type SpeechStatus } from './platform/speech'
import { isNumber, isString } from './platform/storage'
import { saveTextFile } from './platform/share'
import {
  DEFAULT_PRINT,
  DEFAULT_SETTINGS,
  isAttempts,
  isCheckins,
  isClassGroups,
  isMisses,
  isDocInfo,
  isOverrides,
  isPracticeLog,
  isPrintSettings,
  isProfiles,
  isSettings,
  isWordbook,
  newProfile,
  sanitizeSettings,
  usePersistentState,
  type ClassGroup,
  type DocInfo,
  type OverrideMap,
  type PracticeRecord,
  type Profile,
  type WordEntry,
} from './state'
import { HelpDialog, ImportDialog } from './ui/Dialogs'
import { CheckinPanel } from './ui/CheckinPanel'
import { CorrectionsDialog } from './ui/CorrectionsDialog'
import { GrowthPanel } from './ui/GrowthPanel'
import { Icon } from './ui/icons'
import { PrintView, type PrintMode } from './ui/PrintView'
import { PracticePanel, type PracticeKind } from './ui/PracticePanel'
import { Reader, type ReaderHandle } from './ui/Reader'
import { SidePanel } from './ui/SidePanel'
import { FluencyPanel, WordbookPanel } from './ui/StudyPanels'
import { Toolbar } from './ui/Toolbar'
import { ClassroomDialog, ProfileMenu, ProfilesDialog } from './ui/Profiles'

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
  /** 开始读的时候正文是怎么显示的 */
  setup: ReadingSetup
  /** 开始读的时候填的读者 */
  reader: string
}

type View = 'read' | 'side' | 'panel'
type PanelTab = 'practice' | 'wordbook' | 'fluency' | 'growth' | 'checkin'
type Dialog = 'import' | 'help' | 'corrections' | 'profiles' | 'classroom' | null

interface WorkspaceProps {
  profile: Profile
  profiles: Profile[]
  setProfiles: Dispatch<SetStateAction<Profile[]>>
  classes: ClassGroup[]
  setClasses: Dispatch<SetStateAction<ClassGroup[]>>
  onSwitchProfile: (id: string) => void
}

const PANELS: { id: PanelTab; label: string }[] = [
  { id: 'practice', label: '练一练' },
  { id: 'wordbook', label: '生字本' },
  { id: 'fluency', label: '读速' },
  { id: 'growth', label: '成长' },
  { id: 'checkin', label: '打卡' },
]

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, Math.floor(s % 60))).padStart(2, '0')}`

const docFromSample = (s: Sample): DocInfo => ({ title: s.title, byline: `${s.byline} · ${s.grade}`, text: s.text, hint: s.hint })

function Workspace({ profile, profiles, setProfiles, classes, setClasses, onSwitchProfile }: WorkspaceProps) {
  const pid = profile.id
  const [rawSettings, setSettings] = usePersistentState(profileKey(pid, 'settings'), DEFAULT_SETTINGS, isSettings)
  const settings = sanitizeSettings(rawSettings)
  const [docInfo, setDocInfo] = usePersistentState<DocInfo>(profileKey(pid, 'doc'), DEFAULT_DOC, isDocInfo)
  const [wordbook, setWordbook] = usePersistentState<WordEntry[]>(profileKey(pid, 'wordbook'), [], isWordbook)
  const [attempts, setAttempts] = usePersistentState<Attempt[]>(profileKey(pid, 'attempts'), [], isAttempts)
  // 改过的读音：按「哪个句子里的第几个字」记，所以能分享，文字别处改了也不丢
  const [corrections, setCorrections] = usePersistentState<Correction[]>(profileKey(pid, 'corrections'), [], isCorrections)
  // 1.1 之前改过的读音按位置存在这里；打开对应的文字时迁进 corrections
  const [oldOverrides, setOldOverrides] = usePersistentState<OverrideMap>(profileKey(pid, 'overrides'), {}, isOverrides)
  const [practiceLog, setPracticeLog] = usePersistentState<Record<string, PracticeRecord>>(profileKey(pid, 'practice'), {}, isPracticeLog)
  const [seenIntro, setSeenIntro] = usePersistentState<boolean>(profileKey(pid, 'intro'), false, (x): x is boolean => typeof x === 'boolean')
  const [printSettings, setPrintSettings] = usePersistentState(profileKey(pid, 'print'), DEFAULT_PRINT, isPrintSettings)
  const [readerName, setReaderName] = usePersistentState<string>(profileKey(pid, 'reader'), '', isString)
  // 每天读多少字的目标（0 = 还没设）和打卡记录
  const [goal, setGoal] = usePersistentState<number>(profileKey(pid, 'goal'), 0, (x): x is number => isNumber(x) && x >= 0)
  const [checkins, setCheckins] = usePersistentState(profileKey(pid, 'checkins'), {}, isCheckins)
  // 错字本：读速记错、练习答错的字，字 → 错过几次
  const [misses, setMisses] = usePersistentState(profileKey(pid, 'misses'), {}, isMisses)

  const base = useMemo(() => buildBase(docInfo.text), [docInfo.text])
  const textKey = String(hashString(docInfo.text))
  const overrides = useMemo(() => {
    // 还没迁移的旧记录照旧生效，并且优先于词表里的同一条
    return { ...locateCorrections(base, corrections), ...(oldOverrides[textKey] ?? NO_OVERRIDES) }
  }, [base, corrections, oldOverrides, textKey])
  const doc = useMemo(() => applyOverrides(base, overrides), [base, overrides])
  const fixCount = Object.keys(overrides).length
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

  // 旧版本把改过的读音按「这篇文字的第几个字」存：换成按句子记的纠正，这篇文字里的纠正才不会在改动文字后丢失
  useEffect(() => {
    if (!oldOverrides[textKey]) return
    setCorrections((list) => mergeCorrections(list, correctionsFromMap(base, oldOverrides[textKey])).list)
    setOldOverrides((prev) => {
      const next = { ...prev }
      delete next[textKey]
      return next
    })
    // 只在换了一篇文字的时候迁移；迁移一次就够了
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [textKey])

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

  // 导入备份后刷新了页面，这里把结果提示出来
  useEffect(() => {
    const notice = sessionStorage.getItem('zijian.importNotice')
    if (notice) {
      sessionStorage.removeItem('zijian.importNotice')
      setToast(notice)
    }
  }, [])

  const canSpeak = speechStatus === 'ready'

  const speakingRange = useMemo<Range | null>(() => {
    if (!speaking) return null
    const chunks = chunksOfSentence(doc, speaking.sent)
    return chunks[speaking.chunk] ?? null
  }, [doc, speaking])
  const anchor = speakingRange ? speakingRange.start : settings.focus ? (focusCell ?? 0) : null
  const errorSet = useMemo(() => new Set(fluency?.errors ?? []), [fluency])

  // 错字本：读速记错、练习答错的字收进来；重练答对一次就抵消一次
  const bumpMisses = useCallback(
    (chars: string[], delta: number) => {
      setMisses((m) => {
        const next = { ...m }
        for (const ch of chars) {
          if (!isCommon(ch)) continue
          const n = (next[ch] ?? 0) + delta
          if (n <= 0) delete next[ch]
          else next[ch] = n
        }
        return next
      })
    },
    [setMisses],
  )

  // ---- 读速计时 ----
  const [now, setNow] = useState(0)
  const stopRef = useRef<() => void>(() => {})

  const stopFluency = useCallback(() => {
    if (!fluency) return
    const end = fluency.endCell ?? fluency.startCell
    const han = hanCount(doc, fluency.startCell, end + 1)
    const errorCells = fluency.errors.filter((i) => i >= fluency.startCell && i <= end && doc.cells[i].han)
    const errors = errorCells.length
    // 读错的字收进错字本，攒起来重练
    bumpMisses(errorCells.map((i) => doc.cells[i].ch), 1)
    // 时间到的时刻可能比 60 秒多出零点几秒，按整 60 秒算
    const seconds = Math.min((Date.now() - fluency.startAt) / 1000, FLUENCY_SECONDS)
    const attempt = attemptOf(han, errors, seconds, docInfo.title, Date.now(), {
      setup: fluency.setup,
      reader: fluency.reader.trim(),
    })
    setFluency(null)
    setAttempts((list) => [...list, attempt].slice(-MAX_ATTEMPTS))
    setLastAttempt(attempt)
    // 读过的字数记到当天，读够目标就打卡
    const today = dayKey(Date.now())
    const before = checkins[today] ?? 0
    setCheckins((m) => addChars(m, today, han))
    if (goal > 0 && before < goal && before + han >= goal) notify('今天的阅读目标完成了，打卡！')
    setTab('fluency')
    setView('panel')
  }, [checkins, doc, docInfo.title, fluency, goal, setAttempts, setCheckins, notify, bumpMisses])
  stopRef.current = stopFluency

  const startFluency = () => {
    reader?.pause()
    const startCell = selected ?? 0
    setFluency({
      startCell,
      startAt: Date.now(),
      endCell: null,
      markErrors: false,
      errors: [],
      setup: { pinyin: settings.pinyin, chunk: settings.chunk, focus: settings.focus },
      reader: readerName,
    })
    setNow(Date.now())
    setView('read')
    notify('开始朗读。读到哪儿，就点一下那个字。')
  }

  const exportAttempts = () => {
    saveTextFile('字间-读速记录.csv', attemptsCsv(attempts), 'text/csv;charset=utf-8')
    notify(`已经导出 ${attempts.length} 条记录`)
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
    const rule = correctionOf(doc, i, py)
    if (rule) setCorrections((list) => mergeCorrections(list, [rule]).list)
    notify(`「${doc.cells[i].ch}」的读音已改为 ${py}`)
  }

  const removeCorrection = (c: Correction) => {
    setCorrections((list) => withoutCorrection(list, c))
    notify(`已经撤销「${c.ch}」的纠正，回到自动注音`)
  }

  const importCorrections = (list: Correction[]) => {
    const result = mergeCorrections(corrections, list)
    setCorrections(result.list)
    return { added: result.added, updated: result.updated }
  }

  const openCorrections = () => {
    setSelected(null)
    setDialog('corrections')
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
      setWordbook((list) => [...list, { ch: cell.ch, py: cell.py, word: word?.text ?? cell.ch, wordPy: word?.py ?? '', title: docInfo.title, at: Date.now() }])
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

  const recordAnswer = (kind: PracticeKind, right: boolean) => {
    setPracticeLog((prev) => {
      const record = prev[textKey] ?? { pick: [0, 0], build: [0, 0] }
      const score = record[kind] ?? [0, 0]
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
            {profile.role === 'teacher' && (
              <button className="btn" aria-label="班级" onClick={() => setDialog('classroom')}>
                <Icon name="group" />
                <span className="btn-label">班级</span>
              </button>
            )}
            <ProfileMenu profile={profile} profiles={profiles} onSwitch={onSwitchProfile} onManage={() => setDialog('profiles')} />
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
          {PANELS.map((p) => (
            <button
              key={p.id}
              aria-selected={view === 'panel' && tab === p.id}
              onClick={() => {
                setTab(p.id)
                setView('panel')
              }}
            >
              {p.label}
            </button>
          ))}
        </nav>

        <main className="main" data-view={view}>
          <SidePanel
            doc={doc}
            analysis={analysis}
            docTitle={docInfo.title}
            docHint={docInfo.hint}
            fixCount={fixCount}
            onCorrections={openCorrections}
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
                fixCount={fixCount}
                onCorrections={openCorrections}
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
                misses={misses}
                onAnswer={recordAnswer}
                onReshuffle={() => setSeed((s) => s + 1)}
                onSpeak={(text) => reader?.speakOnce(text)}
                onMiss={(chars) => bumpMisses(chars, 1)}
                onMaster={(ch) => bumpMisses([ch], -1)}
                onClearMisses={() => setMisses({})}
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
                reader={readerName}
                onReader={setReaderName}
                onStart={startFluency}
                onStop={stopFluency}
                onExport={exportAttempts}
              />
            )}
            {tab === 'growth' && (
              <GrowthPanel attempts={attempts} words={wordbook} practice={practiceLog} checkins={checkins} goal={goal} onToast={notify} />
            )}
            {tab === 'checkin' && <CheckinPanel goal={goal} checkins={checkins} onGoal={setGoal} />}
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
        {dialog === 'corrections' && (
          <CorrectionsDialog
            doc={doc}
            base={base}
            title={docInfo.title}
            corrections={corrections}
            onRemove={removeCorrection}
            onImport={importCorrections}
            onClose={() => setDialog(null)}
          />
        )}
        {dialog === 'profiles' && (
          <ProfilesDialog
            profiles={profiles}
            activeId={profile.id}
            onClose={() => setDialog(null)}
            onAdd={(name, role) => setProfiles((list) => [...list, newProfile(name, role)])}
            onUpdate={(id, patch) => setProfiles((list) => list.map((p) => (p.id === id ? { ...p, ...patch } : p)))}
            onDelete={(id) => {
              setProfiles((list) => list.filter((p) => p.id !== id))
              setClasses((list) => list.map((c) => ({ ...c, studentIds: c.studentIds.filter((sid) => sid !== id) })))
            }}
            onSwitch={onSwitchProfile}
          />
        )}
        {dialog === 'classroom' && profile.role === 'teacher' && (
          <ClassroomDialog
            owner={profile}
            profiles={profiles}
            setProfiles={setProfiles}
            classes={classes}
            setClasses={setClasses}
            onSwitch={onSwitchProfile}
            onClose={() => setDialog(null)}
          />
        )}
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
          settings={printSettings}
          onSettings={setPrintSettings}
          onClose={closePrint}
        />
      )}
    </>
  )
}

/** 外壳：管「有哪些档案、当前是谁、有哪些班级」这些全局状态，再交给 Workspace 按当前档案渲染。 */
export default function App() {
  const [profiles, setProfiles] = usePersistentState<Profile[]>(G_PROFILES, [], isProfiles)
  const [classes, setClasses] = usePersistentState<ClassGroup[]>(G_CLASSES, [], isClassGroups)
  const [activeId, setActiveId] = usePersistentState<string>(G_ACTIVE, '', isString)

  // 没有档案时建一个默认的；当前档案不见了就退回第一个
  useEffect(() => {
    if (profiles.length === 0) {
      const p = newProfile('我', 'student')
      setProfiles([p])
      setActiveId(p.id)
    } else if (!profiles.some((p) => p.id === activeId)) {
      setActiveId(profiles[0].id)
    }
  }, [profiles, activeId, setProfiles, setActiveId])

  const active = profiles.find((p) => p.id === activeId) ?? profiles[0]
  if (!active) return null

  return (
    <Workspace
      key={active.id}
      profile={active}
      profiles={profiles}
      setProfiles={setProfiles}
      classes={classes}
      setClasses={setClasses}
      onSwitchProfile={setActiveId}
    />
  )
}
