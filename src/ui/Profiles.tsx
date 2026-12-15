import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import {
  classSummaryCsv,
  exportBackup,
  mergeBackup,
  parseBackup,
  readStudentData,
  summarizeStudent,
  type StudentSummary,
} from '../profiles'
import { saveTextFile } from '../platform/share'
import { newClassGroup, newProfile, type ClassGroup, type Profile, type Role } from '../state'
import { Icon } from './icons'

const ROLE_LABEL: Record<Role, string> = { teacher: '老师', student: '学生', parent: '家长' }

// ---- 档案切换菜单（放在页头） ----

interface ProfileMenuProps {
  profile: Profile
  profiles: Profile[]
  onSwitch: (id: string) => void
  onManage: () => void
}

export function ProfileMenu({ profile, profiles, onSwitch, onManage }: ProfileMenuProps) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [open])

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button className="btn" aria-label="档案" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="user" />
        <span className="profile-chip-name">{profile.name}</span>
        <span className={`role-badge ${profile.role}`}>{ROLE_LABEL[profile.role]}</span>
      </button>
      {open && (
        <div className="profile-menu" role="menu" aria-label="切换档案">
          {profiles.map((p) => (
            <button
              key={p.id}
              className="item"
              role="menuitem"
              aria-current={p.id === profile.id}
              onClick={() => {
                setOpen(false)
                if (p.id !== profile.id) onSwitch(p.id)
              }}
            >
              <Icon name="user" />
              <span style={{ flex: 1, minWidth: 0 }}>
                <b>{p.name}</b>
                <small>{ROLE_LABEL[p.role]}</small>
              </span>
              {p.id === profile.id && <span className="muted small">当前</span>}
            </button>
          ))}
          <div className="profile-menu-sep" />
          <button
            className="item"
            role="menuitem"
            onClick={() => {
              setOpen(false)
              onManage()
            }}
          >
            <Icon name="list" />
            <span>
              <b>管理档案</b>
              <small>新建、改名、改角色、删除</small>
            </span>
          </button>
        </div>
      )}
    </div>
  )
}

// ---- 档案管理对话框 ----

interface ProfilesDialogProps {
  profiles: Profile[]
  activeId: string
  onClose: () => void
  onAdd: (name: string, role: Role) => void
  onUpdate: (id: string, patch: Partial<Pick<Profile, 'name' | 'role'>>) => void
  onDelete: (id: string) => void
  onSwitch: (id: string) => void
}

export function ProfilesDialog({ profiles, activeId, onClose, onAdd, onUpdate, onDelete, onSwitch }: ProfilesDialogProps) {
  const [name, setName] = useState('')
  const [role, setRole] = useState<Role>('student')

  const submit = () => {
    const trimmed = name.trim()
    if (!trimmed) return
    onAdd(trimmed, role)
    setName('')
  }

  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label="管理档案">
        <div className="dialog-head">
          <h2>档案</h2>
          <button className="btn btn-ghost btn-icon" onClick={onClose} aria-label="关闭">
            ×
          </button>
        </div>
        <div className="dialog-body">
          <p className="small muted" style={{ marginTop: 0 }}>
            一台设备可以有好几个使用人。每个档案里的读速、生字本、纠错、设置都各归各的，互不串。
          </p>
          <div className="class-list">
            {profiles.map((p) => (
              <div className="class-item" key={p.id}>
                <Icon name="user" />
                <input
                  className="field profile-name-input"
                  value={p.name}
                  maxLength={20}
                  aria-label="姓名"
                  onChange={(e) => onUpdate(p.id, { name: e.target.value })}
                />
                <select className="rate-select" value={p.role} aria-label="角色" onChange={(e) => onUpdate(p.id, { role: e.target.value as Role })}>
                  <option value="teacher">老师</option>
                  <option value="student">学生</option>
                  <option value="parent">家长</option>
                </select>
                {p.id === activeId ? (
                  <span className="muted small">当前</span>
                ) : (
                  <button className="btn btn-sm" aria-label={`使用「${p.name}」`} onClick={() => onSwitch(p.id)}>
                    使用
                  </button>
                )}
                <button className="btn btn-ghost btn-icon btn-sm" aria-label={`删除「${p.name}」`} onClick={() => onDelete(p.id)}>
                  <Icon name="trash" />
                </button>
              </div>
            ))}
          </div>

          <h3>新建档案</h3>
          <div style={{ display: 'flex', gap: 8 }}>
            <input className="field" placeholder="名字" value={name} maxLength={20} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} />
            <select className="rate-select" value={role} aria-label="新档案角色" onChange={(e) => setRole(e.target.value as Role)}>
              <option value="student">学生</option>
              <option value="teacher">老师</option>
              <option value="parent">家长</option>
            </select>
            <button className="btn btn-primary" disabled={!name.trim()} onClick={submit}>
              <Icon name="plus" />
              添加
            </button>
          </div>
        </div>
        <div className="dialog-foot">
          <span className="muted small">删除档案会连它的记录一起删掉，请先导出备份。</span>
          <button className="btn" onClick={onClose}>
            完成
          </button>
        </div>
      </div>
    </div>
  )
}

// ---- 班级看板（老师） ----

interface ClassroomDialogProps {
  owner: Profile
  profiles: Profile[]
  setProfiles: Dispatch<SetStateAction<Profile[]>>
  classes: ClassGroup[]
  setClasses: Dispatch<SetStateAction<ClassGroup[]>>
  onSwitch: (id: string) => void
  onClose: () => void
}

export function ClassroomDialog({ owner, profiles, setProfiles, setClasses, classes, onSwitch, onClose }: ClassroomDialogProps) {
  const owned = useMemo(() => classes.filter((c) => c.ownerId === owner.id), [classes, owner.id])
  const [selectedId, setSelectedId] = useState<string | null>(owned[0]?.id ?? null)
  const selected = owned.find((c) => c.id === selectedId) ?? owned[0] ?? null
  const [newClassName, setNewClassName] = useState('')
  const [newStudentName, setNewStudentName] = useState('')
  const [notice, setNotice] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const members = useMemo(() => {
    if (!selected) return []
    return selected.studentIds.map((id) => profiles.find((p) => p.id === id)).filter((p): p is Profile => p != null)
  }, [selected, profiles])

  const summaries = useMemo<StudentSummary[]>(
    () => members.map((p) => summarizeStudent(p, readStudentData(p.id))),
    [members],
  )

  const availableStudents = useMemo(
    () => profiles.filter((p) => p.role === 'student' && !(selected?.studentIds ?? []).includes(p.id)),
    [profiles, selected],
  )

  const createClass = () => {
    const name = newClassName.trim()
    if (!name) return
    const c = newClassGroup(name, owner.id)
    setClasses((list) => [...list, c])
    setSelectedId(c.id)
    setNewClassName('')
  }

  const addExistingStudent = (id: string) => {
    if (!selected) return
    setClasses((list) => list.map((c) => (c.id === selected.id ? { ...c, studentIds: [...c.studentIds, id] } : c)))
  }

  const addNewStudent = () => {
    const name = newStudentName.trim()
    if (!name || !selected) return
    const p = newProfile(name, 'student')
    setProfiles((list) => [...list, p])
    setClasses((list) => list.map((c) => (c.id === selected.id ? { ...c, studentIds: [...c.studentIds, p.id] } : c)))
    setNewStudentName('')
  }

  const removeStudent = (id: string) => {
    if (!selected) return
    setClasses((list) => list.map((c) => (c.id === selected.id ? { ...c, studentIds: c.studentIds.filter((sid) => sid !== id) } : c)))
  }

  const deleteClass = () => {
    if (!selected) return
    setClasses((list) => list.filter((c) => c.id !== selected.id))
    setSelectedId(null)
  }

  const exportCsv = () => {
    if (!selected) return
    saveTextFile(`字间-班级报告-${selected.name}.csv`, classSummaryCsv(summaries), 'text/csv;charset=utf-8')
    setNotice(`已导出 ${summaries.length} 名学生的汇总`)
  }

  const exportJson = () => {
    saveTextFile(`字间-备份-${new Date().toISOString().slice(0, 10)}.json`, exportBackup(profiles, classes), 'application/json;charset=utf-8')
    setNotice(`已导出 ${profiles.length} 个档案、${classes.length} 个班级`)
  }

  const importJson = async (file: File) => {
    const text = await file.text()
    const parsed = parseBackup(text)
    if ('error' in parsed) {
      setNotice(parsed.error)
      return
    }
    const result = mergeBackup(profiles, classes, parsed.data)
    const { added } = result
    const msg = `已导入：档案 +${added.profiles}，班级 +${added.classes}，读速 +${added.attempts}，生字 +${added.words}，纠错 +${added.corrections}`
    // 直接写回了本机存储，刷新一下让界面和存储一致
    sessionStorage.setItem('zijian.importNotice', msg)
    window.location.reload()
  }

  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog classroom" role="dialog" aria-modal="true" aria-label="班级">
        <div className="dialog-head">
          <h2>
            <Icon name="group" />
            班级 · 教学看板
          </h2>
          <button className="btn btn-ghost btn-icon" onClick={onClose} aria-label="关闭">
            ×
          </button>
        </div>
        <div className="dialog-body">
          <div className="section">
            <h3 className="section-title">我的班级</h3>
            {owned.length === 0 ? (
              <p className="small muted">还没有班级。起个名字建一个，再把学生加进来。</p>
            ) : (
              <div className="class-list">
                {owned.map((c) => (
                  <button
                    key={c.id}
                    className={`lib-item class-row ${c.id === selected?.id ? 'on' : ''}`}
                    aria-current={c.id === selected?.id}
                    onClick={() => setSelectedId(c.id)}
                  >
                    <b>{c.name}</b>
                    <small>{c.studentIds.length} 名学生</small>
                  </button>
                ))}
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <input
                className="field"
                placeholder="新班级名字"
                value={newClassName}
                maxLength={20}
                onChange={(e) => setNewClassName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && createClass()}
              />
              <button className="btn" disabled={!newClassName.trim()} onClick={createClass}>
                <Icon name="plus" />
                建班
              </button>
            </div>
          </div>

          {selected && (
            <>
              <div className="section">
                <div className="section-head">
                  <h3 className="section-title">学生（{members.length}）</h3>
                  <button className="btn btn-ghost btn-sm" onClick={deleteClass}>
                    <Icon name="trash" />
                    删班
                  </button>
                </div>
                {members.length === 0 ? (
                  <p className="small muted">还没有学生。在下面新建，或把已有学生档案加进来。</p>
                ) : (
                  <div>
                    {members.map((p) => (
                      <div className="student-row member-row" key={p.id}>
                        <Icon name="user" />
                        <span className="who">
                          <b>{p.name}</b>
                        </span>
                        <button className="btn btn-sm" onClick={() => { onSwitch(p.id); onClose() }}>
                          以学生身份使用
                        </button>
                        <button className="btn btn-ghost btn-icon btn-sm" aria-label={`把「${p.name}」移出班级`} onClick={() => removeStudent(p.id)}>
                          <Icon name="close" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                  <input
                    className="field"
                    placeholder="新学生名字"
                    value={newStudentName}
                    maxLength={20}
                    onChange={(e) => setNewStudentName(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && addNewStudent()}
                  />
                  <button className="btn" disabled={!newStudentName.trim()} onClick={addNewStudent}>
                    <Icon name="plus" />
                    新建学生
                  </button>
                </div>
                {availableStudents.length > 0 && (
                  <div className="chips" style={{ marginTop: 8 }}>
                    {availableStudents.map((p) => (
                      <button key={p.id} className="chip" onClick={() => addExistingStudent(p.id)}>
                        + {p.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="section">
                <h3 className="section-title">进度汇总</h3>
                {summaries.length === 0 ? (
                  <p className="small muted">加上学生后，这里会显示每个人的读速、生字本和练习情况。</p>
                ) : (
                  <div>
                    {summaries.map((s) => (
                      <div className="student-row summary-row" key={s.id}>
                        <span className="who">
                          <b>{s.name}</b>
                          <small>读速记录 {s.attempts} 条 · 生字本 {s.words} 字 · 纠错 {s.corrections} 条</small>
                        </span>
                        <div className="student-stats">
                          <span className="stat">
                            <b>{s.latestCpm ?? '—'}</b>
                            <span>最近字/分</span>
                          </span>
                          <span className="stat">
                            <b>{s.bestCpm ?? '—'}</b>
                            <span>最好字/分</span>
                          </span>
                          <span className="stat">
                            <b>
                              {s.practiceTotal ? `${s.practiceRight}/${s.practiceTotal}` : '—'}
                            </b>
                            <span>练习对/总</span>
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          <div className="section">
            <h3 className="section-title">导出 / 导入</h3>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn" disabled={!selected || summaries.length === 0} onClick={exportCsv}>
                <Icon name="download" />
                导出班级报告 CSV
              </button>
              <button className="btn" onClick={exportJson}>
                <Icon name="download" />
                导出完整备份 JSON
              </button>
              <button className="btn" onClick={() => fileRef.current?.click()}>
                <Icon name="upload" />
                导入备份 JSON
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".json,application/json"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) importJson(file)
                }}
              />
            </div>
            <p className="small muted" style={{ marginTop: 8 }}>
              导出备份可以把整个班的档案和记录搬到另一台设备；导入会去重合并，不会重复计数。
            </p>
            {notice && <p className="small" style={{ color: 'var(--teal)', marginTop: 6 }}>{notice}</p>}
          </div>
        </div>
        <div className="dialog-foot">
          <span className="muted small">数据仍只保存在本机，导出和导入都不经过网络。</span>
          <button className="btn btn-primary" onClick={onClose}>
            完成
          </button>
        </div>
      </div>
    </div>
  )
}
