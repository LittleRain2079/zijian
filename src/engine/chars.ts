import { FAMILIES, HOMOPHONES, LEVEL1, LEVEL2 } from '../data/chars'

// 运行时的字表查询层。数据在构建期生成，这里只做一次索引。

const L1 = new Set(Array.from(LEVEL1))
const L2 = new Set(Array.from(LEVEL2))

/** 《通用规范汉字表》级别：1 一级（3500 常用字），2 二级，0 表外。 */
export function charLevel(ch: string): 0 | 1 | 2 {
  if (L1.has(ch)) return 1
  if (L2.has(ch)) return 2
  return 0
}

export function isCommon(ch: string): boolean {
  return L1.has(ch)
}

/** 去掉声调，ü 记作 v：qīng → qing，lǜ → lv。 */
export function syllableOf(reading: string): string {
  // ü 的四个带声调形式是独立的预组合字符，要一并处理，否则 lǜ 会和 lù 混淆
  return reading
    .replace(/[üǖǘǚǜ]/g, 'v')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

const bySyllable = new Map<string, string[]>()
for (const [reading, chars] of Object.entries(HOMOPHONES)) {
  const syl = syllableOf(reading)
  bySyllable.set(syl, [...(bySyllable.get(syl) ?? []), ...Array.from(chars)])
}

const familiesOf = new Map<string, string[][]>()
for (const family of FAMILIES) {
  for (const ch of Array.from(family)) {
    const list = familiesOf.get(ch) ?? []
    list.push(Array.from(family))
    familiesOf.set(ch, list)
  }
}

/** 读音完全相同的一级常用字（不含声调差异），按字表顺序。 */
export function exactHomophones(reading: string): string[] {
  return Array.from(HOMOPHONES[reading] ?? '')
}

/** 声韵相同、声调不同的一级常用字。 */
export function nearHomophones(reading: string): string[] {
  const same = new Set(exactHomophones(reading))
  return (bySyllable.get(syllableOf(reading)) ?? []).filter((c) => !same.has(c))
}

/** 形近字族：与该字共享部件、常被混淆的一级常用字（含该字本身）。 */
export function lookAlike(ch: string): string[] {
  const out: string[] = []
  for (const family of familiesOf.get(ch) ?? []) {
    for (const c of family) if (!out.includes(c)) out.push(c)
  }
  return out
}

export { LEVEL1 }
