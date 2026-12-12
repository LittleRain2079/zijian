// 生成 src/data/chars.ts：常用字分级、同音字索引、形近字族。
// 运行：npm run gen:chars（需要 devDependencies 里的 hanzi 与 pinyin-pro）
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { pinyin } from 'pinyin-pro'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)

// 《通用规范汉字表》（2013）：1-3500 为一级字表，3501-6500 为二级字表。
const std = readFileSync(resolve(root, 'node_modules/hanzi/lib/data/tongyong-guifan-2013.txt'), 'utf8')
const byNo = new Map()
for (const line of std.split('\n')) {
  if (!line || line.startsWith('#')) continue
  const [ch, no] = line.split('\t')
  byNo.set(Number(no), ch)
}
const take = (from, to) => {
  let s = ''
  for (let i = from; i <= to; i++) {
    const c = byNo.get(i)
    if (!c) throw new Error(`字表缺少第 ${i} 号`)
    s += c
  }
  return s
}
const LEVEL1 = take(1, 3500)
const LEVEL2 = take(3501, 6500)
const order = new Map([...LEVEL1].map((c, i) => [c, i]))

// 声旁表：键形如「青qing1」，按声旁归并成「形近字族」，只保留一级常用字。
const sets = new Map()
for (const file of ['phonetic_sets_regularity_one.js', 'phonetic_sets_regularity_two.js']) {
  const mod = require(`hanzi/lib/data/${file}`)
  for (const obj of Object.values(mod)) {
    for (const [key, members] of Object.entries(obj)) {
      const m = key.match(/^(.+?)([a-z:]+[1-5])$/)
      if (!m) continue
      const set = sets.get(m[1]) ?? new Set()
      for (const c of members) set.add(c)
      sets.set(m[1], set)
    }
  }
}

// 声旁表覆盖不到的经典易混字（共享部件但读音不随声旁，或本身没有声旁），人工整理。
const CURATED = [
  '他她地池驰弛', '请清情晴睛精静', '抱饱泡跑炮', '妈码骂蚂吗', '铃领零岭龄', '未末', '木本术',
  '汗杆竿肝赶', '江红空功攻虹', '河何荷', '百柏伯拍', '苗猫描瞄', '纷粉份盆', '房放芳访防仿',
  '星胜牲', '彩菜踩', '课棵颗', '客路格', '哈盒答拿', '什计针汁', '住注柱往', '全玉主汪',
  '海悔梅', '想箱湘', '样洋鲜祥', '渔鲁鲜', '切召初', '从队闪', '太天夫', '灭灰伙秋',
  '思念忘急', '们闪问间闻', '这信话识', '现觉观规视', '波破坡被疲', '把爸吧爬', '跟路跳捉',
  '雪雷零雾霜需', '运动会层', '明朋朗', '姐组祖县', '种钟冲忠', '张胀', '树村', '边动办劝',
  '奶仍扔', '近听新断折', '优扰犹', '诗等特持', '喝渴歇', '模摸漠幕', '饭返板版', '句狗',
  '盯钉顶叮灯', '铜桐筒洞', '通痛桶涌', '草章', '鸭押', '吓虾', '芽鸦呀穿', '瓜狐', '笼聋庞宠',
  '笔尾毯耗', '件告', '知医矮', '岩砖碰', '位拉粒泣', '护启房', '空突窝', '迷眯', '期棋旗欺',
  '难推堆准谁', '凉惊景', '抢苍创', '论轮', '抬治', '慢漫', '湖糊蝴', '苦姑故估', '结洁',
  '招绍', '沙抄吵炒妙秒', '免兔晚', '理鲤埋', '多梦岁外', '帆烦', '迹变', '级极吸急', '玩完',
  '围伟违', '遍篇偏', '辅捕', '嫌谦廉', '己已巳', '乌鸟', '日目曰', '田由甲申', '人入八',
  '干千于', '午牛', '刀刃', '处外', '找我', '石右', '万方', '刀刁', '拨拔', '侯候', '拆',
  '治冶', '环坏', '狠狼', '睡唾', '狐独', '稿搞', '暖缓', '借惜', '恼脑', '密蜜', '篮蓝',
  '峰锋蜂', '烧浇', '渴喝', '该刻孩', '历厉励', '即既', '象像', '迷谜', '佳桂', '评坪苹',
  '钓钩', '孔孙', '尘尖', '从众', '令今', '式试', '栽裁载',
]
for (const group of CURATED) {
  const set = sets.get(group[0]) ?? new Set()
  for (const c of group) set.add(c)
  sets.set(group[0], set)
}

const FAMILIES = []
for (const members of sets.values()) {
  const l1 = [...members].filter((c) => order.has(c)).sort((a, b) => order.get(a) - order.get(b))
  if (l1.length >= 2) FAMILIES.push(l1.join(''))
}
FAMILIES.sort()

// 同音字索引：读音（带声调）→ 一级常用字，按字表顺序。
const homo = new Map()
for (const c of LEVEL1) {
  const readings = pinyin(c, { type: 'array', multiple: true, toneType: 'symbol' })
  for (const r of new Set(readings)) {
    const list = homo.get(r) ?? ''
    if (!list.includes(c)) homo.set(r, list + c)
  }
}
const HOMOPHONES = Object.fromEntries([...homo].sort(([a], [b]) => (a < b ? -1 : 1)))

const out = `// 由 scripts/gen-chars.mjs 自动生成，请勿手改。数据来源见 THIRD_PARTY_NOTICES.md。

/** 《通用规范汉字表》一级字表（3500 字），按字表顺序。 */
export const LEVEL1 = ${JSON.stringify(LEVEL1)}

/** 《通用规范汉字表》二级字表（3000 字），按字表顺序。 */
export const LEVEL2 = ${JSON.stringify(LEVEL2)}

/** 读音（带声调）→ 同音的一级常用字。 */
export const HOMOPHONES: Readonly<Record<string, string>> = ${JSON.stringify(HOMOPHONES)}

/** 形近字族：共享声旁或常被混淆的一组一级常用字。 */
export const FAMILIES: readonly string[] = ${JSON.stringify(FAMILIES)}
`

const target = resolve(root, 'src/data/chars.ts')
mkdirSync(dirname(target), { recursive: true })
writeFileSync(target, out, 'utf8')
console.log(
  `已生成 ${target}\n  一级 ${LEVEL1.length} 字，二级 ${LEVEL2.length} 字，` +
    `读音 ${Object.keys(HOMOPHONES).length} 个，形近字族 ${FAMILIES.length} 组，共 ${(out.length / 1024).toFixed(1)}KB`,
)
