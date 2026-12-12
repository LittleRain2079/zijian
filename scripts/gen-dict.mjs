// 生成 src/data/dict.ts：带词频与词性的常用词表，供确定性分词使用。
// 数据来自结巴分词（jieba）词典，MIT 许可；只在构建期使用，不打包原始词典。
// 运行：npm run gen:dict
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const VERSION = '3.5.8'
const TARBALL = `https://registry.npmjs.org/nodejieba/-/nodejieba-${VERSION}.tgz`
const MEMBER = 'package/submodules/cppjieba/dict/jieba.dict.utf8'

const cache = resolve(root, 'scripts/.cache')
const dictPath = resolve(cache, 'jieba.dict.utf8')
if (!existsSync(dictPath)) {
  mkdirSync(cache, { recursive: true })
  console.log(`下载词典 ${TARBALL}`)
  const tgz = resolve(cache, 'nodejieba.tgz')
  const res = await fetch(TARBALL)
  if (!res.ok) throw new Error(`下载失败：HTTP ${res.status}`)
  writeFileSync(tgz, Buffer.from(await res.arrayBuffer()))
  execFileSync('tar', ['-xzf', tgz, '-C', cache, MEMBER])
}

const MIN_FREQ = 100
const MAX_LEN = 8
const rows = []
let total = 0
for (const line of readFileSync(dictPath, 'utf8').split('\n')) {
  const [word, freq, pos] = line.split(' ')
  if (!/^\d+$/.test(freq ?? '') || !/^[\u4e00-\u9fff]+$/.test(word ?? '')) continue
  total += Number(freq)
  if (Number(freq) >= MIN_FREQ && word.length <= MAX_LEN) rows.push({ word, freq: Number(freq), pos })
}
// 词表按频率降序排列，单字另按常用字表顺序存放。
const isHanChar = (c) => /^[\u4e00-\u9fff]$/.test(c)
const charsSrc = readFileSync(resolve(root, 'src/data/chars.ts'), 'utf8')
const common = new Set(
  ['LEVEL1', 'LEVEL2'].flatMap((k) => [...JSON.parse(charsSrc.match(new RegExp(`export const ${k} = (.*)\\n`))[1])]),
)

const byLen = new Map()
for (const r of rows) {
  if (!isHanChar(r.word) || common.has(r.word)) {
    const g = byLen.get(r.word.length) ?? []
    g.push(r)
    byLen.set(r.word.length, g)
  }
}
const level = (f) => String.fromCharCode(64 + Math.round(Math.log(f) * 4))

const commonOrder = [...common]
const groups = {}
for (const [len, list] of byLen) {
  // 多字词保持频率顺序；单字按常用字表顺序，便于对齐
  const ordered = Number(len) === 1 ? commonOrder.map((c) => list.find((r) => r.word === c)).filter(Boolean) : list
  groups[len] = [
    ordered.map((r) => r.word).join(''),
    ordered.map((r) => level(r.freq)).join(''),
    ordered.map((r) => (Number(len) === 1 ? r.pos.slice(0, 2).padEnd(2) : r.pos[0])).join(''),
  ]
}

const out = `// 由 scripts/gen-dict.mjs 自动生成，请勿手改。数据来源见 THIRD_PARTY_NOTICES.md。

/** 词典总词频，分词时每个词扣除 ln(总词频) 的切分代价。 */
export const DICT_TOTAL = ${total}

/**
 * 按词长分组的词表。每组三项等长：[词语连写, 词频级别, 词性]。
 * 词频级别 = 字符码 − 64，约为 ln(词频) × 4；单字的词性占两位（完整标签），多字词占一位。
 */
export const WORD_GROUPS: Readonly<Record<number, readonly [string, string, string]>> = ${JSON.stringify(groups)}
`
const target = resolve(root, 'src/data/dict.ts')
writeFileSync(target, out, 'utf8')
console.log(
  `已生成 ${target}\n  词 ${rows.length} 条（词频≥${MIN_FREQ}），总词频 ${total}，` +
    Object.entries(groups)
      .map(([l, g]) => `${l}字 ${g[0].length / Number(l)}`)
      .join('，') +
    `，共 ${(out.length / 1024).toFixed(1)}KB`,
)
