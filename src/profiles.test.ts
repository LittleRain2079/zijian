import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  classSummaryCsv,
  exportBackup,
  mergeBackup,
  migrateLegacy,
  parseBackup,
  profileKey,
  readStudentData,
  summarizeStudent,
  writeStudentData,
} from './profiles'
import type { Attempt } from './engine/fluency'
import type { ClassGroup, Profile } from './state'

function mockArea() {
  const map = new Map<string, string>()
  const area = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  }
  Object.defineProperty(globalThis, 'localStorage', { value: area, configurable: true, writable: true })
  return { map }
}

const attempt = (at: number, cpm: number, han = 100): Attempt => ({ at, title: '春晓', han, errors: 0, seconds: 60, cpm, acc: 1 })

const student = (id: string, name = id): Profile => ({ id, name, role: 'student', at: 1 })
const klass = (id: string, ownerId: string, studentIds: string[]): ClassGroup => ({ id, name: id, ownerId, studentIds, at: 1 })

describe('档案键', () => {
  it('按档案 id 隔离', () => {
    expect(profileKey('abc', 'settings')).toBe('p.abc.settings')
  })
})

describe('汇总', () => {
  it('算出生字本、练习、纠错和读速趋势', () => {
    const summary = summarizeStudent(student('s1', '小明'), {
      attempts: [attempt(1, 80), attempt(2, 120)],
      wordbook: [{ ch: '春', py: 'chun1', word: '春晓', wordPy: 'chun xiao', title: '春晓', at: 1 }],
      practice: { t1: { pick: [3, 5], build: [2, 2] } },
      corrections: [],
    })
    expect(summary.name).toBe('小明')
    expect(summary.attempts).toBe(2)
    expect(summary.latestCpm).toBe(120)
    expect(summary.bestCpm).toBe(120)
    expect(summary.words).toBe(1)
    expect(summary.practiceRight).toBe(5)
    expect(summary.practiceTotal).toBe(7)
  })
})

describe('班级汇总 CSV', () => {
  it('带表头，一行一名学生', () => {
    const csv = classSummaryCsv([
      { id: 's1', name: '小明', role: 'student', attempts: 2, latestCpm: 120, bestCpm: 120, words: 1, practiceRight: 5, practiceTotal: 7, corrections: 0 },
    ])
    expect(csv.split('\r\n')[0]).toContain('姓名')
    expect(csv).toContain('小明')
    expect(csv).toContain('学生')
  })
})

describe('备份导出与解析', () => {
  beforeEach(mockArea)
  afterEach(() => Reflect.deleteProperty(globalThis, 'localStorage'))

  it('导出后能原样解析回来', () => {
    const profiles = [student('s1', '小明')]
    writeStudentData('s1', { attempts: [attempt(1, 80)], wordbook: [], practice: {}, corrections: [] })
    const text = exportBackup(profiles, [klass('c1', 't1', ['s1'])])
    const parsed = parseBackup(text)
    expect('data' in parsed).toBe(true)
    if ('data' in parsed) {
      expect(parsed.data.profiles[0].name).toBe('小明')
      expect(parsed.data.students.s1.attempts.length).toBe(1)
    }
  })

  it('读不懂的内容返回错误', () => {
    expect('error' in parseBackup('不是 JSON')).toBe(true)
    expect('error' in parseBackup(JSON.stringify({ version: 2 }))).toBe(true)
  })

  it('带 BOM 的备份也能解析', () => {
    writeStudentData('s1', { attempts: [], wordbook: [], practice: {}, corrections: [] })
    const text = exportBackup([student('s1', '小明')], [])
    expect('data' in parseBackup('\uFEFF' + text)).toBe(true)
  })
})

describe('合并备份', () => {
  beforeEach(mockArea)
  afterEach(() => Reflect.deleteProperty(globalThis, 'localStorage'))

  it('新增档案和班级，读速按去重合并', () => {
    writeStudentData('s1', { attempts: [attempt(1, 80)], wordbook: [], practice: {}, corrections: [] })
    const result = mergeBackup(
      [student('s1', '小明')],
      [],
      {
        version: 1,
        exportedAt: 0,
        profiles: [student('s1', '小明'), student('s2', '小红')],
        classes: [klass('c1', 't1', ['s1', 's2'])],
        students: {
          s1: { attempts: [attempt(1, 80), attempt(2, 120)], wordbook: [], practice: {}, corrections: [] },
          s2: { attempts: [attempt(3, 90)], wordbook: [], practice: {}, corrections: [] },
        },
      },
    )
    expect(result.added.profiles).toBe(1)
    expect(result.added.classes).toBe(1)
    expect(result.added.attempts).toBe(2)
    expect(readStudentData('s1').attempts.length).toBe(2)
  })
})

describe('旧数据迁移', () => {
  beforeEach(mockArea)
  afterEach(() => Reflect.deleteProperty(globalThis, 'localStorage'))

  it('把顶级旧键搬进默认档案', () => {
    const { map } = mockArea()
    map.set('zijian.v1.settings', JSON.stringify({ fontSize: 28 }))
    const id = migrateLegacy()
    expect(id).toBeTruthy()
    // 旧键搬走
    expect(map.get('zijian.v1.settings')).toBeUndefined()
    expect(map.get(`zijian.v1.p.${id}.settings`)).toBe(JSON.stringify({ fontSize: 28 }))
    // 建好档案和当前档案
    const profiles = JSON.parse(map.get('zijian.v1.g.profiles') ?? '[]')
    expect(profiles).toHaveLength(1)
    expect(profiles[0].role).toBe('student')
    expect(JSON.parse(map.get('zijian.v1.g.active') ?? '""')).toBe(id)
  })

  it('已经建过档案就不再动', () => {
    const { map } = mockArea()
    map.set('zijian.v1.g.profiles', JSON.stringify([student('s1')]))
    map.set('zijian.v1.settings', JSON.stringify({ fontSize: 28 }))
    expect(migrateLegacy()).toBeNull()
    expect(map.get('zijian.v1.settings')).toBe(JSON.stringify({ fontSize: 28 }))
  })
})
