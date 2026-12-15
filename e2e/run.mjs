// 端到端检查：打开构建出来的单个 HTML，把主要流程走一遍并截图。
// 默认用本机的 Edge（找不到时用 Chromium）；ZIJIAN_BROWSER=firefox 或 webkit 可以换内核（见 lib.mjs）。
// 用法：npm run build && npm run e2e      截图和 PDF 输出到 e2e/out/
// 环境变量 ZIJIAN_URL 可以指定别的地址（默认打开 dist/index.html，也就是用户拿到手的样子）。
// 调试某一步时，ZIJIAN_STOP=<步骤名> 可以在跑完这一步之后停下，前面的步骤照常跑。

import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { devices } from 'playwright'
import { fakeSpeech, launch } from './lib.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const out = path.join(root, 'e2e', 'out')
const pkgVersion = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).version
const dist = path.join(root, 'dist', 'index.html')
const target = process.env.ZIJIAN_URL ?? pathToFileURL(dist).href
const stopAfter = process.env.ZIJIAN_STOP ?? ''

if (!process.env.ZIJIAN_URL && !existsSync(dist)) {
  console.log('找不到 dist/index.html，先运行 npm run build。')
  process.exit(1)
}
mkdirSync(out, { recursive: true })

let failed = 0
let passed = 0
const check = (name, ok, detail = '') => {
  if (ok) passed++
  else failed++
  console.log(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? `    (${detail})` : ''}`)
}

let stopped = false
async function step(name, fn) {
  if (stopped) return
  console.log(`\n■ ${name}`)
  try {
    await fn()
  } catch (error) {
    failed++
    const lines = String(error.message).split('\n').filter((l) => l.trim() && !/^-\s+\d+:/.test(l))
    console.log(`  ✗ 这一步没走完：${lines.slice(0, 14).join('\n      ')}`)
  }
  if (stopAfter && name.includes(stopAfter)) stopped = true
}

async function until(fn, label, timeout = 6000) {
  const start = Date.now()
  for (;;) {
    let value
    try {
      value = await fn()
    } catch {
      value = false
    }
    if (value) return value
    if (Date.now() - start > timeout) throw new Error(`等待超时：${label}`)
    await new Promise((resolve) => setTimeout(resolve, 60))
  }
}

const shot = (page, name) => page.screenshot({ path: path.join(out, `${name}.png`) })

// ---------- 从页面里取信息 ----------

/** 正文里的汉字（不含标点），和逐字注音一一对应 */
const hanAndPinyin = (page) =>
  page.evaluate(() => {
    const han = []
    const py = []
    for (const c of document.querySelectorAll('.paper .para .cell')) {
      const ch = c.querySelector('.gt')?.textContent ?? ''
      if (/\p{Script=Han}/u.test(ch)) {
        han.push(ch)
        py.push(c.querySelector('.py')?.textContent ?? '')
      }
    }
    return { han: han.join(''), py }
  })

const docText = (page) =>
  page.evaluate(() => [...document.querySelectorAll('.paper .para .gt')].map((n) => n.textContent).join('').replace(/\s/g, ''))

/** 第 n 个汉字的单元格下标 */
const hanCell = (page, n) =>
  page.evaluate((k) => {
    const han = [...document.querySelectorAll('.paper .para .cell')].filter((c) => /\p{Script=Han}/u.test(c.querySelector('.gt')?.textContent ?? ''))
    return Number(han[k].dataset.i)
  }, n)

const cellPy = (page, i) => page.locator(`.paper [data-i="${i}"] .py`).textContent()

const title = async (page) => (await page.locator('.doc-title').textContent())?.trim() ?? ''

const activeText = (page) =>
  page.evaluate(() => [...document.querySelectorAll('.paper .cell.active .gt')].map((n) => n.textContent).join(''))

const spoken = (page) => page.evaluate(() => window.__spoken)
const lastSpoken = async (page) => (await spoken(page)).at(-1)?.text ?? ''
const prints = (page) => page.evaluate(() => window.__prints ?? 0)
const toastText = async (page) => ((await page.locator('.toast').textContent()) ?? '')

const openTitle = async (page, name) => {
  await page.locator('.side .lib-item', { hasText: name }).click()
  await until(async () => (await title(page)) === name, `打开《${name}》`)
}

const rightTab = (page, name) => page.locator('.right').getByRole('tab', { name }).click()

/** 从 n 个里按顺序挑 k 个的全部排法 */
function* orders(n, k, prefix = []) {
  if (prefix.length === k) {
    yield prefix
    return
  }
  for (let i = 0; i < n; i++) {
    if (!prefix.includes(i)) yield* orders(n, k, [...prefix, i])
  }
}

/** 《春晓》的正文，和文本库里的一字不差 */
const CHUNXIAO = '春眠不觉晓，处处闻啼鸟。\n夜来风雨声，花落知多少。'
/** 和应用里同一个 FNV-1a 哈希：旧版本拿它当存储的键 */
const fnv = (s) => {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/** 当前档案 id：数据都按它隔离存在本机（g.active 是 JSON 编码的字符串，要解析） */
const activeProfileId = (page) =>
  page.evaluate(() => {
    const active = localStorage.getItem('zijian.v1.g.active')
    if (active) return JSON.parse(active)
    return JSON.parse(localStorage.getItem('zijian.v1.g.profiles') ?? '[]')[0]?.id
  })

// ---------- 浏览器 ----------

function watch(page, label, problems) {
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(`[${label}] 控制台：${m.text()}`)
  })
  page.on('pageerror', (e) => problems.push(`[${label}] 页面异常：${e.message}`))
}

const { browser, name: browserName, engine } = await launch()
console.log(`浏览器：${browserName}`)
console.log(`打开：${target}`)

const problems = []
const requests = []

// ============================================================
// 桌面端：主要流程
// ============================================================

{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN', reducedMotion: 'reduce' })
  await ctx.addInitScript(fakeSpeech())
  const page = await ctx.newPage()
  watch(page, '桌面', problems)
  page.on('request', (r) => requests.push(r.url()))
  await page.goto(target)
  await page.waitForSelector('.paper .cell')

  await step('第一次打开', async () => {
    check('页面标题带产品名', (await page.title()).includes('字间 ZiJian'))
    check('默认打开《小蜗牛的信》', (await title(page)) === '小蜗牛的信')
    const body = await docText(page)
    check('正文一个不漏地渲染出来', body.startsWith('小蜗牛住在菜园旁边的小树下。') && body.endsWith('慢一点儿也能到。'), `${body.length} 个字符`)
    const { han, py } = await hanAndPinyin(page)
    check('每个汉字都有注音', py.length === 151 && py.every(Boolean), `${py.length} 个字`)
    check('开头注音正确', py.slice(0, 13).join(' ') === 'xiǎo wō niú zhù zài cài yuán páng biān de xiǎo shù xià', py.slice(0, 13).join(' '))
    const at = (word) => han.indexOf(word)
    check('多音字“得”跟着词语走', py[at('爬得慢') + 1] === 'de' && py[at('就得出发') + 1] === 'děi' && py[at('来得正好') + 1] === 'de', [
      py[at('爬得慢') + 1],
      py[at('就得出发') + 1],
      py[at('来得正好') + 1],
    ].join(' / '))
    check('多音字“着、还”', py[at('拍着手') + 1] === 'zhe' && py[at('还在路上')] === 'hái', [py[at('拍着手') + 1], py[at('还在路上')]].join(' / '))
    check('画出词块', (await page.locator('.paper .w').count()) > 20)
    const metrics = await page.locator('.side .metric b').allTextContents()
    check('左侧统计的总字数和正文一致', Number(metrics[0]) === py.length, `统计 ${metrics[0]}`)
    check('朗读按钮可用', await page.locator('.play-btn').isEnabled())
    const a11y = await page.evaluate(() =>
      [...document.querySelectorAll('.paper .para')].map((p) => ({
        hidden: !!p.querySelector('[aria-hidden="true"]'),
        same: (p.querySelector('.sr-only')?.textContent ?? '').replace(/\s/g, '') === [...p.querySelectorAll('.gt')].map((n) => n.textContent).join('').replace(/\s/g, ''),
      })),
    )
    check('读屏软件读到的是整段文字，逐字格子对它隐藏', a11y.every((x) => x.hidden && x.same))
    const boxes = await page.evaluate(() => {
      const r = (sel) => document.querySelector(sel).getBoundingClientRect()
      return { toolbarBottom: r('.toolbar').bottom, bannerTop: r('.banner').top, bannerBottom: r('.banner').bottom, scrollTop: r('.scroll').top }
    })
    check('提示条在工具栏下面、阅读区上面，互不遮挡', boxes.bannerTop >= boxes.toolbarBottom - 1 && boxes.scrollTop >= boxes.bannerBottom - 1, JSON.stringify(boxes))
    await shot(page, '01-首页-桌面')
  })

  await step('阅读设置', async () => {
    const seg = page.getByRole('group', { name: '注音方式' })
    const shown = async () => (await hanAndPinyin(page)).py.filter(Boolean).length
    const all = (await hanAndPinyin(page)).py.length
    await seg.getByRole('button', { name: '关' }).click()
    check('注音「关」：一个都不显示', (await shown()) === 0)
    await seg.getByRole('button', { name: '难字' }).click()
    const hard = await shown()
    check('注音「难字」：只给生字和多音字', hard > 0 && hard < all, `${hard} / ${all}`)
    const wrong = await page.evaluate(() =>
      [...document.querySelectorAll('.paper .para .cell')]
        .filter((c) => /\p{Script=Han}/u.test(c.querySelector('.gt')?.textContent ?? ''))
        .filter((c) => Boolean(c.querySelector('.py')?.textContent) !== (c.classList.contains('rare') || c.classList.contains('poly'))).length,
    )
    check('该注的都注了，不该注的没注', wrong === 0, `${wrong} 个不对`)
    await seg.getByRole('button', { name: '全部' }).click()
    check('注音「全部」：全部显示', (await shown()) === all)

    const gap = () => page.locator('.paper .cls').first().evaluate((n) => getComputedStyle(n).marginRight)
    const withGap = await gap()
    await page.getByRole('button', { name: '词块' }).click()
    const withoutGap = await gap()
    check('关掉词块后词与词贴紧、底色消失', withoutGap === '0px' && !(await page.locator('.paper').evaluate((n) => n.classList.contains('chunky'))), `${withGap} → ${withoutGap}`)
    await page.getByRole('button', { name: '词块' }).click()

    const size = () => page.locator('.paper').evaluate((n) => n.style.getPropertyValue('--fs').trim())
    await page.getByRole('button', { name: '字大一点' }).click()
    const bigger = await size()
    await page.getByRole('button', { name: '字小一点' }).click()
    await page.getByRole('button', { name: '字小一点' }).click()
    check('字号能放大也能缩小', bigger === '30px' && (await size()) === '26px', `28px → ${bigger} → ${await size()}`)

    await page.getByRole('button', { name: '更多' }).click()
    const menu = page.getByRole('group', { name: '更多阅读设置' })
    await menu.getByRole('group', { name: '字体' }).getByRole('button', { name: '黑体' }).click()
    check('换字体', (await page.locator('.paper').getAttribute('data-font')) === 'hei')
    await menu.getByRole('button', { name: '米色' }).click()
    check('换纸色', (await page.locator('.paper').getAttribute('data-paper')) === 'cream')
    await shot(page, '02-更多设置')
    await menu.getByRole('button', { name: '恢复默认' }).click()
    check('恢复默认', (await size()) === '28px' && (await page.locator('.paper').getAttribute('data-font')) === 'kai')
    await page.locator('.doc-title').click()
  })

  await step('点字气泡与生字本', async () => {
    const wo = page.locator('.paper .gt', { hasText: /^蜗$/ }).first()
    await wo.click()
    const pop = page.locator('.char-pop')
    await pop.waitFor()
    check('点一个字弹出气泡', (await pop.locator('.char-pop-char').textContent()) === '蜗')
    const text = (await pop.innerText()).replace(/\s+/g, ' ')
    check('气泡里有这个字、所在词和词的读音', text.includes('蜗牛') && text.includes('wō niú'), text.slice(0, 40))
    await shot(page, '03-点字气泡')
    await pop.getByRole('button', { name: '读这个词' }).click()
    check('「读这个词」只读那个词', (await lastSpoken(page)) === '蜗牛')
    await pop.getByRole('button', { name: '加入生字本' }).click()
    check('提示已加入', (await toastText(page)).includes('「蜗」已加入生字本'))
    check('正文里的这个字换了颜色', await wo.evaluate((n) => n.closest('.cell').classList.contains('in-book')))
    check('气泡里的按钮跟着变', await pop.getByRole('button', { name: '已在生字本' }).isVisible())
    await rightTab(page, '生字本')
    const items = page.locator('.right .book-item')
    check('生字本里出现这个字和出处', (await items.count()) === 1 && ((await items.first().textContent()) ?? '').includes('小蜗牛的信'))
    await shot(page, '04-生字本')
    await page.keyboard.press('Escape')
    check('Esc 关闭气泡', (await page.locator('.char-pop').count()) === 0)
  })

  await step('朗读跟读', async () => {
    const btn = page.locator('.play-btn')
    const firstChunk = '小蜗牛住在菜园旁边的小树'
    await btn.click()
    await page.waitForSelector('.paper .cell.active')
    check('朗读时高亮正在读的那一块', (await activeText(page)) === firstChunk, await activeText(page))
    // 浏览器把语速存成单精度浮点，0.8 会变成 0.8000000119…，所以比近似值
    const said = (await spoken(page)).at(-1)
    check('交给语音引擎的文字、语言、语速', said.text === firstChunk && said.lang === 'zh-CN' && Math.abs(said.rate - 0.8) < 1e-5, JSON.stringify(said))
    check('播放按钮变成暂停', (await btn.getAttribute('aria-label')) === '暂停朗读')
    await until(async () => (await activeText(page)) !== firstChunk, '高亮移动')
    check('高亮跟着朗读往后走', (await activeText(page)) === '下。', await activeText(page))
    await shot(page, '05-朗读跟读')
    await btn.click()
    const paused = await activeText(page)
    check('暂停后保留高亮', (await btn.getAttribute('aria-label')) === '开始朗读' && paused !== '', paused)
    const count = (await spoken(page)).length
    await btn.click()
    await until(async () => (await spoken(page)).length > count, '继续朗读')
    check('继续时从刚才那一块接着读', (await lastSpoken(page)) === paused, paused)
    await page.getByRole('button', { name: '停止朗读' }).click()
    check('停止后清掉高亮', (await page.locator('.paper .cell.active').count()) === 0)
    await page.keyboard.press('Space')
    check('空格键开始朗读', (await btn.getAttribute('aria-label')) === '暂停朗读')
    await page.keyboard.press('Space')
    check('再按空格暂停', (await btn.getAttribute('aria-label')) === '开始朗读')
    await page.getByRole('button', { name: '停止朗读' }).click()
    await page.keyboard.press('Escape')
    await page.keyboard.press('ArrowRight')
    const picked = await page.locator('.paper .cell.selected .gt').first().textContent()
    check('→ 跳到下一句', picked === '一', `选中「${picked}」`)
    await page.keyboard.press('ArrowLeft')
    check('← 回到上一句', (await page.locator('.paper .cell.selected .gt').first().textContent()) === '小')
    await page.keyboard.press('Escape')
  })

  await step('专注行', async () => {
    const barTop = () => page.locator('.focus-bar').evaluate((n) => n.getBoundingClientRect().top)
    await page.getByRole('button', { name: '专注行' }).click()
    await page.waitForSelector('.focus-veil')
    const boxes = await page.evaluate(() => {
      const r = (sel) => {
        const b = document.querySelector(sel).getBoundingClientRect()
        return { top: b.top, bottom: b.bottom, left: b.left, right: b.right }
      }
      return { paper: r('.paper'), bar: r('.focus-bar'), veil: r('.focus-veil') }
    })
    check('专注行在纸内', boxes.bar.top >= boxes.paper.top && boxes.bar.bottom <= boxes.paper.bottom)
    check('遮罩不超出纸，不会盖到侧栏', boxes.veil.left >= boxes.paper.left && boxes.veil.right <= boxes.paper.right && boxes.veil.top >= boxes.paper.top)
    const top = await barTop()
    await page.keyboard.press('ArrowDown')
    const moved = await until(async () => ((await barTop()) > top + 5 ? (await barTop()) : false), '专注行下移')
    check('↓ 把专注行移到下一行', moved > top + 5, `${Math.round(top)} → ${Math.round(moved)}`)
    check('用键盘换行时不会弹出点字气泡', (await page.locator('.char-pop').count()) === 0)
    await page.keyboard.press('ArrowUp')
    await until(async () => Math.abs((await barTop()) - top) < 5, '专注行上移')
    check('↑ 移回上一行', true)
    await shot(page, '06-专注行')
    // 一直往下走（比一屏能放下的行数多）：专注行必须一直在视野里，页面要跟着滚
    let lost = ''
    let prev = { top: await barTop(), scrollTop: 0 }
    let followed = 0
    for (let n = 0; n < 14 && !lost; n++) {
      await page.keyboard.press('ArrowDown')
      await page.waitForTimeout(120)
      const r = await page.locator('.focus-bar').evaluate((bar) => {
        const b = bar.getBoundingClientRect()
        const s = document.querySelector('.scroll')
        const v = s.getBoundingClientRect()
        return { top: b.top, bottom: b.bottom, viewTop: v.top, viewBottom: v.bottom, scrollTop: s.scrollTop }
      })
      if (r.top < r.viewTop - 1 || r.bottom > r.viewBottom + 1) lost = JSON.stringify(r)
      if (r.scrollTop > prev.scrollTop + 1) followed++
      if (Math.abs(r.top - prev.top) < 1) break // 已经是最后一行
      prev = r
    }
    check('按 ↓ 走到一屏以下时，页面跟着滚，专注行始终看得见', !lost && followed > 0, lost || `跟着滚了 ${followed} 次`)
    await page.getByRole('button', { name: '专注行' }).click()
    check('关掉专注行后遮罩消失', (await page.locator('.focus-veil').count()) === 0)
  })

  await step('文本库与古诗', async () => {
    await openTitle(page, '春晓')
    check('从文本库换一篇', ((await page.locator('.side .lib-item[aria-current="true"]').textContent()) ?? '').includes('春晓'))
    check('古诗正文完整', (await docText(page)) === '春眠不觉晓，处处闻啼鸟。夜来风雨声，花落知多少。')
    const py = (await hanAndPinyin(page)).py
    check('《春晓》注音', py.join(' ') === 'chūn mián bù jué xiǎo chù chù wén tí niǎo yè lái fēng yǔ shēng huā luò zhī duō shǎo', py.join(' '))
    await shot(page, '07-古诗')
    await page.locator('.paper .gt', { hasText: /^觉$/ }).first().click()
    const pop = page.locator('.char-pop')
    const chips = pop.locator('.chip')
    check('多音字的气泡列出各个读音', (await chips.allTextContents()).join('/') === 'jué/jiào', (await chips.allTextContents()).join(' / '))
    await shot(page, '08-多音字')
    await pop.locator('.chip', { hasText: 'jiào' }).click()
    const jue = await hanCell(page, 3)
    check('点一下换成另一个读音', (await cellPy(page, jue)) === 'jiào' && (await toastText(page)).includes('读音已改为 jiào'))
    await page.reload()
    await page.waitForSelector('.paper .cell')
    check('刷新后改过的读音还在', (await cellPy(page, jue)) === 'jiào')
  })

  await step('读音纠错词表', async () => {
    // 接着上一步：《春晓》里的「觉」已经改成 jiào
    const jue = await hanCell(page, 3)
    const link = page.locator('.side .fix-link')
    check('左侧「这篇文字」里写着这一篇纠正了几处', ((await link.textContent()) ?? '').includes('1 处'))
    await link.click()
    const dlg = page.getByRole('dialog', { name: '读音纠错词表' })
    await dlg.waitFor()
    const body = async () => (await dlg.innerText()).replace(/\s+/g, ' ')
    const listed = await body()
    check('词表里列出这一篇的纠正：字、读音、所在的句子、自动注音', listed.includes('这一篇《春晓》里的纠正 · 1 处') && listed.includes('自动注音是 jué') && listed.includes('春眠不觉晓'), listed.slice(0, 90))
    await shot(page, '08b-读音纠错词表')
    const [download] = await Promise.all([page.waitForEvent('download'), dlg.getByRole('button', { name: '存成文件' }).click()])
    const file = await download.path()
    const exported = readFileSync(file, 'utf8')
    check(
      '词表能存成文件，内容原样',
      download.suggestedFilename() === '字间-读音纠错词表.txt' && exported.startsWith('\uFEFF# 字间 ZiJian') && exported.includes('觉\tjiào\t春眠不觉晓，处处闻啼鸟。\t4'),
      `${download.suggestedFilename()}，${exported.length} 个字符`,
    )
    // 粘贴：制表符变成了空格，还夹着一行乱写的
    await dlg.getByLabel('粘贴词表').fill('觉 jiào 春眠不觉晓，处处闻啼鸟。 4\n觉 jiào 睡不着觉。 4\n这一行是乱写的')
    check('粘贴后先说明认出几条、几条用得上、几行看不懂', (await body()).includes('认出 2 条，有 1 行看不懂，已经跳过。其中 1 条用在《春晓》里。'))
    await dlg.getByRole('button', { name: '合并进来' }).click()
    check('合并后说明新增和改动了多少', (await body()).includes('已经合并 2 条：新增 1 条，改了 0 条。其中 1 条用在《春晓》里。'))
    await dlg.getByRole('button', { name: '撤销「觉」读 jiào' }).click()
    check('撤销后这一篇不再有纠正', (await body()).includes('里的纠正 · 0 处'))
    await dlg.getByRole('button', { name: '完成' }).click()
    check('撤销后回到自动注音，左侧的计数跟着变', (await cellPy(page, jue)) === 'jué' && ((await link.textContent()) ?? '').includes('0 处'))
    // 刚合并进来的另一条属于别的句子：那句话出现在自己的文字里时也用得上
    await page.getByRole('button', { name: '换一篇' }).click()
    const imp = page.getByRole('dialog', { name: '换一篇文字' })
    await imp.locator('input.field').fill('睡觉')
    await imp.locator('textarea.field').fill('他睡不着觉。')
    await imp.getByRole('button', { name: '用这篇文字' }).click()
    check('同一句话出现在别的文字里，也用上了这个读音', (await cellPy(page, await hanCell(page, 4))) === 'jiào')

    // 换一台设备（全新的浏览器数据）：把刚才存下来的文件导进去
    const other = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'zh-CN', reducedMotion: 'reduce' })
    await other.addInitScript(fakeSpeech())
    const p2 = await other.newPage()
    watch(p2, '另一台设备', problems)
    await p2.goto(target)
    await p2.waitForSelector('.paper .cell')
    await p2.locator('.side .lib-item', { hasText: '春晓' }).click()
    const jue2 = await hanCell(p2, 3)
    check('另一台设备上，导入之前还是自动注音', (await cellPy(p2, jue2)) === 'jué')
    await p2.locator('.side .fix-link').click()
    const dlg2 = p2.getByRole('dialog', { name: '读音纠错词表' })
    await dlg2.locator('input[type=file]').setInputFiles(file)
    await until(async () => ((await dlg2.innerText()) ?? '').includes('认出 1 条'), '读入词表文件')
    check('能从文件导入，导入前先说明用得上几条', ((await dlg2.innerText()).replace(/\s+/g, ' ')).includes('认出 1 条。其中 1 条用在《春晓》里。'))
    await dlg2.getByRole('button', { name: '合并进来' }).click()
    await dlg2.getByRole('button', { name: '完成' }).click()
    check('导入后读音跟着改', (await cellPy(p2, jue2)) === 'jiào')
    await p2.reload()
    await p2.waitForSelector('.paper .cell')
    check('导入的词表刷新后还在', (await cellPy(p2, jue2)) === 'jiào')
    await other.close()

    // 1.1 之前的数据：纠正按位置存在顶级键。升级到 1.2 要搬进默认档案，再迁成按句子记。
    const legacy = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'zh-CN', reducedMotion: 'reduce' })
    await legacy.addInitScript(fakeSpeech())
    const key = String(fnv(CHUNXIAO))
    // 在应用加载前把旧数据放好，模拟老用户第一次打开新版
    await legacy.addInitScript(
      ({ text, key }) => {
        localStorage.setItem('zijian.v1.doc', JSON.stringify({ title: '春晓', byline: '唐 · 孟浩然 · 一年级', text, hint: '' }))
        localStorage.setItem('zijian.v1.overrides', JSON.stringify({ [key]: { 3: 'jiào' } }))
      },
      { text: CHUNXIAO, key },
    )
    const p3 = await legacy.newPage()
    watch(p3, '旧数据', problems)
    await p3.goto(target)
    await p3.waitForSelector('.paper .cell')
    check('旧版本按位置存的纠正，升级后照样生效', (await cellPy(p3, await hanCell(p3, 3))) === 'jiào')
    // 数据搬进了默认档案：等迁移写进档案里的存储再读
    const readMigration = () =>
      p3.evaluate(() => {
        const active = localStorage.getItem('zijian.v1.g.active')
        const pid = (active && JSON.parse(active)) || JSON.parse(localStorage.getItem('zijian.v1.g.profiles') ?? '[]')[0]?.id
        return {
          rules: JSON.parse(localStorage.getItem(`zijian.v1.p.${pid}.corrections`) ?? '[]'),
          old: JSON.parse(localStorage.getItem(`zijian.v1.p.${pid}.overrides`) ?? '{}'),
        }
      })
    const migrated = await until(async () => {
      const m = await readMigration()
      return m.rules.length ? m : false
    }, '迁移旧记录').catch(() => readMigration())
    check('并且迁移成按句子记的词表', migrated.rules.length === 1 && migrated.rules[0].py === 'jiào' && migrated.old[key] === undefined, JSON.stringify(migrated))
    await legacy.close()
  })

  await step('练一练', async () => {
    await openTitle(page, '小蜗牛的信')
    await rightTab(page, '练一练')
    check('练一练有四种玩法', (await page.locator('.right .qtabs button').count()) === 4, (await page.locator('.right .qtabs button').allTextContents()).join(' '))
    check('生成 4 个选项的选字题', (await page.locator('.right .option').count()) === 4)
    check('每个选项都注了音', (await page.locator('.right .option small').allTextContents()).every((t) => /^[a-züāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]+$/.test(t)), (await page.locator('.right .option small').allTextContents()).join(' '))
    check('题数进度', ((await page.locator('.right .q-progress').textContent()) ?? '').includes('第 1 / 6 题'))
    await shot(page, '09-选字填空')
    await page.locator('.right .option').first().click()
    await page.waitForSelector('.right .q-feedback.ok, .right .q-feedback.miss')
    const right = (await page.locator('.right .q-feedback.ok').count()) === 1
    check('选了以后给出对错反馈', (await page.locator('.right .option.right').count()) === 1, right ? '答对了' : '答错了，正确选项被标出来')
    for (let i = 0; i < 12 && !(await page.locator('.right .summary').count()); i++) {
      const next = page.locator('.right').getByRole('button', { name: /下一题|跳过这题/ })
      if (await next.count()) await next.click()
      await page.waitForTimeout(120)
    }
    const summary = (await page.locator('.right .summary').textContent()) ?? ''
    check('做完一组出现小结和累计成绩', /\d+ \/ \d+/.test(summary) && summary.includes('累计成绩'), summary.replace(/\s+/g, ' ').slice(0, 44))
    await page.locator('.right').getByRole('tab', { name: '拼词' }).click()
    const tiles = page.locator('.right .tile')
    const n = await tiles.count()
    const k = await page.locator('.right .slot').count()
    check('拼词有字块和空格', n >= 2 && k >= 2 && n >= k, `${n} 个字块，${k} 个空格`)
    await shot(page, '10-拼词')
    let solved = false
    for (const order of orders(n, k)) {
      const retry = page.locator('.right').getByRole('button', { name: '清空重来' })
      if (await retry.count()) await retry.click()
      for (const i of order) await tiles.nth(i).click()
      if (await page.locator('.right .q-feedback.ok').count()) {
        solved = true
        break
      }
    }
    check('按正确顺序点字块能拼对', solved)
    // 听音选字：不给注音提示，听完从四个字里选
    await page.locator('.right').getByRole('tab', { name: '听音选字' }).click()
    await page.getByRole('button', { name: '再听一遍' }).waitFor()
    check('听音题只有字没有注音提示', (await page.locator('.right .option').count()) === 4 && (await page.locator('.right .option small').count()) === 0)
    await page.locator('.right .option').first().click()
    check('听完选了以后给出对错和这个词', await page.locator('.right .q-feedback.ok, .right .q-feedback.miss').first().waitFor().then(() => true))
    const pid = await activeProfileId(page)
    const practiceLog = await page.evaluate((pid) => JSON.parse(localStorage.getItem(`zijian.v1.p.${pid}.practice`) ?? '{}'), pid)
    check('听音成绩记进了练习记录', Object.values(practiceLog).some((r) => Array.isArray(r.listen) && r.listen[1] >= 1), JSON.stringify(practiceLog).slice(0, 80))
    await page.reload()
    await page.waitForSelector('.paper .cell')
    await rightTab(page, '练一练')
    check('刷新后回到第一题', ((await page.locator('.right .q-progress').textContent()) ?? '').includes('第 1 / '))
  })

  await step('一分钟读速', async () => {
    await rightTab(page, '读速')
    await page.getByRole('button', { name: '开始计时' }).click()
    await page.waitForSelector('.fluency-banner')
    check('计时开始，出现倒计时条', ((await page.locator('.fluency-banner').textContent()) ?? '').includes('读到哪儿'))
    const bannerTime = async () => ((await page.locator('.fluency-banner b').textContent()) ?? '').trim()
    const t0 = await bannerTime()
    const end = await hanCell(page, 29)
    const wrong = await hanCell(page, 10)
    await page.locator(`.paper [data-i="${end}"]`).click({ timeout: 5000 })
    check('点到的字做上记号', await page.locator(`.paper [data-i="${end}"]`).evaluate((n) => n.classList.contains('fluency-end')))
    await page.locator('.fluency-banner').getByRole('button', { name: '记错' }).click({ timeout: 5000 })
    await page.locator(`.paper [data-i="${wrong}"]`).click({ timeout: 5000 })
    check('读错的字标红', await page.locator(`.paper [data-i="${wrong}"]`).evaluate((n) => n.classList.contains('error')))
    await shot(page, '11-读速计时')
    await page.waitForTimeout(1100)
    const t1 = await bannerTime()
    check('倒计时真的在走', t0 === '1:00' && t1 < t0, `${t0} → ${t1}`)
    await page.locator('.fluency-banner').getByRole('button', { name: '结束' }).click({ timeout: 5000 })
    const panel = ((await page.locator('.right').textContent()) ?? '').replace(/\s+/g, ' ')
    check('结束计时后算出结果', panel.includes('上次在《小蜗牛的信》读了 30 个字，读错 1 个') && panel.includes('正确率 97%'), panel.match(/上次.*?个/)?.[0] ?? panel.slice(0, 60))
    check('只有一条记录', (await page.locator('.right .bar').count()) === 1)
    // 只读过一次时没有「从 … 到最近一次 …」可写
    check('只读过一次时，小结只写这一次的读速', panel.includes('已经练了 1 次：') && !panel.includes('到最近一次'), panel.match(/已经练了[^。]*。/)?.[0] ?? '')
    await page.reload()
    await page.waitForSelector('.paper .cell')
    await rightTab(page, '读速')
    check('刷新后读速记录还在', (await page.locator('.right .bar').count()) === 1)
    const saved = async () => {
      const pid = await activeProfileId(page)
      return page.evaluate((pid) => JSON.parse(localStorage.getItem(`zijian.v1.p.${pid}.attempts`)), pid)
    }
    let list = await saved()
    check('记下了当时正文的显示方式', JSON.stringify(list[0].setup) === '{"pinyin":"all","chunk":true,"focus":false}' && list[0].reader === undefined)
    check('记录列表里写明显示方式', ((await page.locator('.right .attempt').first().textContent()) ?? '').includes('注音全部 · 词块开 · 专注行关'))
    // 填上是谁在读，关掉词块，再读一次
    await page.locator('.reader-row input').fill('小明')
    await page.getByRole('button', { name: '词块' }).click()
    await page.getByRole('button', { name: '开始计时' }).click()
    await page.waitForSelector('.fluency-banner')
    await page.locator(`.paper [data-i="${await hanCell(page, 39)}"]`).click({ timeout: 5000 })
    await page.locator('.fluency-banner').getByRole('button', { name: '结束' }).click({ timeout: 5000 })
    list = await saved()
    check('第二条记下了读者和新的显示方式', list.length === 2 && list[1].reader === '小明' && list[1].setup.chunk === false && list[1].han === 40, JSON.stringify(list[1]))
    const row = ((await page.locator('.right .attempt').first().innerText()) ?? '').replace(/\s+/g, ' ')
    check('最近的记录排在最前面，带着读者和显示方式', row.includes('小明') && row.includes('词块关') && row.includes('《小蜗牛的信》'), row)
    const summary = ((await page.locator('.right .bars + p').textContent()) ?? '').replace(/\s+/g, ' ')
    check(
      '读过两次以上，小结写从第一次到最近一次的变化',
      /^已经练了 2 次，从 \d+ 字\/分到最近一次 \d+ 字\/分，最好是 \d+ 字\/分。$/.test(summary),
      summary,
    )
    await page.getByRole('button', { name: '词块' }).click()
    await shot(page, '12-读速结果')
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '导出记录' }).click()])
    // 文件开头有一个 BOM（让 Excel 认出 UTF-8），比较前先去掉
    const lines = readFileSync(await download.path(), 'utf8').replace(/^\uFEFF/, '').split('\r\n')
    check(
      '读速记录能导出成表格软件打开的 CSV，每行带着读者和显示方式',
      download.suggestedFilename() === '字间-读速记录.csv' &&
        lines[0] === '日期时间,读者,文字,读了多少字,读错几个,用时（秒）,字/分,正确率,注音,词块,专注行' &&
        lines[1].endsWith(',97%,注音全部,开,关') &&
        lines[2].includes(',小明,小蜗牛的信,40,0,') &&
        lines[2].endsWith(',100%,注音全部,关,关'),
      lines.slice(1, 3).join(' | '),
    )
  })

  await step('错字重练', async () => {
    await rightTab(page, '练一练')
    await page.locator('.right').getByRole('tab', { name: '错字重练' }).click()
    const prompt = ((await page.locator('.right .q-review-py').textContent()) ?? '').replace(/\s+/g, ' ')
    check('错过的字出成了看拼音选字题', (await page.locator('.right .option').count()) === 4 && /错过 \d+ 次/.test(prompt), prompt)
    const pid = await activeProfileId(page)
    const misses = await page.evaluate((pid) => JSON.parse(localStorage.getItem(`zijian.v1.p.${pid}.misses`) ?? '{}'), pid)
    check('读速记错的字收进了错字本', Object.keys(misses).length >= 1, JSON.stringify(misses))
    await page.locator('.right .option').first().click()
    check('答完给出对错反馈', await page.locator('.right .q-feedback.ok, .right .q-feedback.miss').first().waitFor().then(() => true))
    await shot(page, '12a-错字重练')
  })

  await step('每日打卡', async () => {
    await rightTab(page, '打卡')
    await page.getByLabel('每天阅读目标字数').fill('60')
    const text = async () => ((await page.locator('.right').textContent()) ?? '').replace(/\s+/g, ' ')
    check('两次读速读的字数记到了今天', (await text()).includes('今天已读 70 字'))
    check('读够目标自动打卡', (await text()).includes('目标完成，打卡'))
    check('标题上写着连续打卡天数', (await text()).includes('已连续 1 天'))
    check('日历上今天这一格已打卡', await page.locator('.cal-cell.today').evaluate((n) => n.classList.contains('met')))
    check('日历七个表头、格子是七的倍数', (await page.locator('.cal-head').count()) === 7 && (await page.locator('.cal-cell').count()) % 7 === 0)
    await shot(page, '12b-每日打卡')
    const pid = await activeProfileId(page)
    const saved = await page.evaluate((pid) => JSON.parse(localStorage.getItem(`zijian.v1.p.${pid}.checkins`)), pid)
    check('打卡记录存进本机', Object.keys(saved).length === 1 && Object.values(saved)[0] === 70, JSON.stringify(saved))
    const goal = await page.evaluate((pid) => JSON.parse(localStorage.getItem(`zijian.v1.p.${pid}.goal`)), pid)
    check('目标也存进本机', goal === 60)
  })

  await step('成长统计与周报', async () => {
    await rightTab(page, '成长')
    check('趋势图画出两次读速的点', (await page.locator('.trend-chart circle').count()) === 2)
    const text = ((await page.locator('.right').textContent()) ?? '').replace(/\s+/g, ' ')
    check('周报里有本周读速次数', text.includes('读速 2 次'), text.match(/读速[^·]*·?[平均]?\s*\d*\s*字\/分/)?.[0] ?? text.slice(0, 100))
    check('周报里有打卡天数', text.includes('打卡 1 / 7 天'))
    check('生字本新收的字也记进周报', /新收 [1-9]\d* 个字/.test(text), text.match(/新收 \d+ 个字/)?.[0] ?? '')
    await shot(page, '12c-成长周报')
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '导出周报' }).click()])
    const csv = readFileSync(await download.path(), 'utf8').replace(/^﻿/, '')
    check(
      '周报能导出成 CSV，带着读速次数和打卡天数',
      download.suggestedFilename() === '字间-周报.csv' && csv.split('\r\n')[0].includes('读速次数') && csv.split('\r\n')[1].includes(',2,') && csv.split('\r\n')[1].endsWith(',1,60'),
      csv.split('\r\n').join(' | '),
    )
  })

  await step('读自己的文字', async () => {
    await page.getByRole('button', { name: '换一篇' }).click()
    const dlg = page.getByRole('dialog', { name: '换一篇文字' })
    await dlg.waitFor()
    check('对话框里能选内置文本', (await dlg.locator('.lib-item').count()) === 20)
    check('文库按年级段分组', (await dlg.locator('.lib-band').count()) === 4)
    await dlg.locator('input[type=file]').setInputFiles({
      name: 'gbk.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from([0xc4, 0xe3, 0xba, 0xc3, 0xa3, 0xac, 0xb0, 0xd7, 0xb0, 0xd7]),
    })
    await until(async () => (await dlg.locator('textarea.field').inputValue()) === '你好，白白', '读入 GBK 文件')
    check('能读 Windows 记事本存的 GBK 文本文件', true)
    check('自动用文件名当标题', (await dlg.locator('input.field').inputValue()) === 'gbk')
    await dlg.locator('input.field').fill('我的测试课文')
    await dlg.locator('textarea.field').fill('小白兔白又白，\n两只耳朵竖起来。')
    await shot(page, '13-换一篇')
    await dlg.getByRole('button', { name: '用这篇文字' }).click()
    check('换成自己的文字', (await title(page)) === '我的测试课文' && (await docText(page)) === '小白兔白又白，两只耳朵竖起来。')
    check('注音跟着换', (await hanAndPinyin(page)).py.join(' ') === 'xiǎo bái tù bái yòu bái liǎng zhī ěr duo shù qǐ lái', (await hanAndPinyin(page)).py.join(' '))
    await page.reload()
    await page.waitForSelector('.paper .cell')
    check('刷新后还是自己的文字', (await title(page)) === '我的测试课文')
  })

  await step('使用说明', async () => {
    await page.getByRole('button', { name: '使用说明' }).click()
    await page.waitForSelector('.dialog .prose')
    const text = (await page.locator('.dialog .prose').textContent()) ?? ''
    check('写明不是诊断工具', text.includes('不是诊断工具'))
    check('写了隐私说明', text.includes('不会上传'))
    // 版本号是构建时从 package.json 写进去的：打开的如果不是当前这一版，这里会先发现
    check('写明版本号，和 package.json 里的一致', text.includes(`字间 ZiJian ${pkgVersion}`), pkgVersion)
    await shot(page, '14-使用说明')
    await page.keyboard.press('Escape')
    check('Esc 关闭对话框', (await page.locator('.overlay').count()) === 0)
  })

  await step('打印', async () => {
    const open = async (item) => {
      await page.getByRole('button', { name: '打印', exact: true }).click()
      await page.getByRole('menuitem', { name: item }).click()
      await page.locator('.print-root.open').waitFor()
    }
    const sendToPrint = async () => {
      const before = await prints(page)
      await page.getByRole('button', { name: '打印或存成 PDF' }).click()
      await until(async () => (await prints(page)) > before, '调用打印')
    }
    const style = (sel, prop) => page.locator(sel).first().evaluate((n, p) => parseFloat(getComputedStyle(n)[p]), prop)
    /** 纸上有没有东西伸到右边的页边距之外（打印时会裁掉） */
    const fits = () =>
      page.evaluate(() => {
        const paper = document.querySelector('.print-page')
        const right = paper.getBoundingClientRect().right - parseFloat(getComputedStyle(paper).paddingRight)
        const wide = [...document.querySelectorAll('.print-page .cls, .print-page .trace-row, .print-page .sheet-q')].filter((el) => el.getBoundingClientRect().right > right + 0.5)
        return wide.length === 0 && paper.scrollWidth <= paper.clientWidth
      })
    const columns = () => page.locator('.trace-grid').evaluate((n) => getComputedStyle(n).gridTemplateColumns.split(' ').length)
    /**
     * 走一遍“打印对话框关掉”之后的收尾。Chromium 顺便导出一份 PDF（导出会触发浏览器的 afterprint，
     * 应用借机关掉打印视图）；别的内核导出不了 PDF，就手动派发同一个事件。
     */
    const closeAfterPrint = async (name) => {
      if (engine === 'chromium') await page.pdf({ path: path.join(out, `print-${name}.pdf`), format: 'A4', printBackground: true })
      else await page.evaluate(() => window.dispatchEvent(new Event('afterprint')))
      await page.emulateMedia({ media: null })
      await until(async () => (await page.locator('.print-root').count()) === 0, '打印完自动关闭打印视图')
    }
    const finish = async (name, verify) => {
      await sendToPrint()
      await page.emulateMedia({ media: 'print' })
      await page.waitForTimeout(100)
      await shot(page, `print-${name}`)
      if (verify) await verify()
      await closeAfterPrint(name)
      check('打印或导出之后自动回到阅读界面', await page.locator('.app').isVisible())
    }
    await open('注音阅读纸')
    check(
      '点「打印」后先看到预览：一张 A4 宽的纸和一条设置栏，还没有调用打印',
      Math.abs((await style('.print-page', 'width')) - 793.7) < 0.5 && (await page.locator('.print-bar').isVisible()) && (await prints(page)) === 0,
    )
    check('标准档就是 1.0 的样子：正文 16 磅、行距 2.5 倍', Math.abs((await style('.print-sheet .para', 'fontSize')) - 21.33) < 0.1 && Math.abs((await style('.print-sheet .para', 'lineHeight')) - 53.33) < 0.2)
    await finish('阅读纸', async () => {
      check('注音阅读纸：屏幕上只剩注音纸，正文完整', (await page.locator('.print-root .print-sheet').isVisible()) && (await page.locator('.app').isHidden()) && (await page.locator('.print-root .print-sheet .cell > span:last-child').allTextContents()).join('').replace(/\s/g, '') === '小白兔白又白，两只耳朵竖起来。')
    })
    await open('练习纸（含答案）')
    await finish('练习纸', async () => {
      check('练习纸：题目和参考答案', (await page.locator('.print-root .sheet-q').count()) >= 2 && ((await page.locator('.print-root').innerText()) ?? '').includes('参考答案'))
    })
    await open('描红纸（生字本）')
    check('描红纸：标准档的格子 12 毫米见方，一页排两列', (await columns()) === 2 && Math.abs((await style('.tian', 'width')) - 45.35) < 0.3)
    await page.getByRole('group', { name: '格子' }).getByRole('button', { name: '大' }).click()
    check('格子调「大」：16 毫米，一列，不出界', (await columns()) === 1 && Math.abs((await style('.tian', 'width')) - 60.47) < 0.3 && (await fits()))
    await page.getByRole('group', { name: '格子' }).getByRole('button', { name: '小' }).click()
    check('格子调「小」：10 毫米，两列，不出界', (await columns()) === 2 && Math.abs((await style('.tian', 'width')) - 37.8) < 0.3 && (await fits()))
    await shot(page, 'print-描红纸-预览')
    await finish('描红纸', async () => {
      check('描红纸：生字本里的字有田字格', (await page.locator('.print-root .trace-block').count()) === 1 && (await page.locator('.print-root .tian').count()) === 6)
    })

    // 调到最大一档：用最长的一篇内置文字检查，任何一行都不能伸出纸面
    await openTitle(page, '小蜗牛的信')
    await open('注音阅读纸')
    await page.getByRole('group', { name: '字号' }).getByRole('button', { name: '特大' }).click()
    await page.getByRole('group', { name: '行距' }).getByRole('button', { name: '宽松' }).click()
    check(
      '字号「特大」、行距「宽松」：正文 24 磅、行距 3 倍，整篇不出界',
      Math.abs((await style('.print-sheet .para', 'fontSize')) - 32) < 0.1 && Math.abs((await style('.print-sheet .para', 'lineHeight')) - 96) < 0.3 && (await fits()),
    )
    await shot(page, 'print-阅读纸-特大')
    await sendToPrint()
    await page.emulateMedia({ media: 'print' })
    await closeAfterPrint('阅读纸-特大')
    await open('练习纸（含答案）')
    check('练习纸跟着字号走：题目 18 磅，不出界', Math.abs((await style('.sheet-q', 'fontSize')) - 24) < 0.1 && (await fits()))
    const printed = await prints(page)
    await page.getByRole('button', { name: '返回' }).click()
    check('「返回」不打印，直接回到阅读界面', (await prints(page)) === printed && (await page.locator('.app').isVisible()) && (await page.locator('.print-root').count()) === 0)
    await page.reload()
    await page.waitForSelector('.paper .cell')
    await open('注音阅读纸')
    check('打印设置会记住', (await page.getByRole('group', { name: '字号' }).getByRole('button', { name: '特大' }).getAttribute('aria-pressed')) === 'true')
    await page.keyboard.press('Escape')
    check('Esc 关闭打印预览', (await page.locator('.print-root').count()) === 0)
  })

  await step('档案：多档案与切换', async () => {
    check('默认档案是「我 · 学生」', (await page.locator('.profile-chip-name').textContent()) === '我' && (await page.locator('.role-badge').textContent()) === '学生')

    // 打开档案菜单 → 管理档案
    await page.getByRole('button', { name: '档案' }).click()
    check('档案菜单里能看见当前档案', (await page.locator('.profile-menu .item', { hasText: '我' }).count()) === 1)
    await page.locator('.profile-menu .item', { hasText: '管理档案' }).click()

    // 建一个老师档案、一个学生档案
    const dlg = page.getByRole('dialog', { name: '管理档案' })
    await dlg.getByPlaceholder('名字').fill('王老师')
    await dlg.locator('select[aria-label="新档案角色"]').selectOption('teacher')
    await dlg.getByRole('button', { name: '添加' }).click()
    await dlg.getByPlaceholder('名字').fill('小明')
    await dlg.locator('select[aria-label="新档案角色"]').selectOption('student')
    await dlg.getByRole('button', { name: '添加' }).click()
    check('档案列表现在有三个人', (await dlg.locator('.class-item').count()) === 3)

    // 切到王老师
    await dlg.getByRole('button', { name: '使用「王老师」' }).click()
    await until(async () => (await page.locator('.profile-chip-name').textContent()) === '王老师', '切到王老师')
    check('老师档案出现「班级」入口', (await page.getByRole('button', { name: '班级', exact: true }).count()) === 1)
  })

  let backupJson = ''

  await step('班级：建班、加学生、看进度', async () => {
    await page.getByRole('button', { name: '班级', exact: true }).click()
    const dlg = page.getByRole('dialog', { name: '班级' })
    check('还没有班级时给提示', await dlg.getByText('还没有班级').isVisible())

    await dlg.getByPlaceholder('新班级名字').fill('一年级一班')
    await dlg.getByRole('button', { name: '建班' }).click()
    check('班级出现在列表里', await dlg.locator('.class-row', { hasText: '一年级一班' }).isVisible())
    check('新班级显示 0 名学生', ((await dlg.locator('.class-row', { hasText: '一年级一班' }).textContent()) ?? '').includes('0 名学生'))

    // 新建学生 小红，一步进班
    await dlg.getByPlaceholder('新学生名字').fill('小红')
    await dlg.getByRole('button', { name: '新建学生' }).click()
    check('小红进了班级', await dlg.locator('.member-row', { hasText: '小红' }).isVisible())

    // 把已有的学生 小明 也加进来
    await dlg.locator('.chip', { hasText: '小明' }).click()
    check('小明也进了班级', await dlg.locator('.member-row', { hasText: '小明' }).isVisible())

    check('汇总里有两名学生', (await dlg.locator('.summary-row').count()) === 2)
    check('新学生读速记录是 0 条', ((await dlg.locator('.summary-row', { hasText: '小红' }).textContent()) ?? '').includes('读速记录 0 条'))

    // 导出 CSV，核对内容
    const dl1 = page.waitForEvent('download')
    await dlg.getByRole('button', { name: '导出班级报告 CSV' }).click()
    const file1 = await dl1
    check('CSV 文件名带班级名', file1.suggestedFilename().includes('一年级一班'))
    const csv = readFileSync(await file1.path(), 'utf8').replace(/^\uFEFF/, '')
    check('CSV 有表头和两名学生', csv.includes('姓名') && csv.includes('小红') && csv.includes('小明'), csv.split('\r\n')[0])

    // 导出 JSON 备份，留给下一步导入
    const dl2 = page.waitForEvent('download')
    await dlg.getByRole('button', { name: '导出完整备份 JSON' }).click()
    const file2 = await dl2
    backupJson = readFileSync(await file2.path(), 'utf8')
    check('JSON 备份以 .json 结尾', file2.suggestedFilename().endsWith('.json'))

    await dlg.getByRole('button', { name: '完成' }).click()
    check('关掉班级看板', (await page.getByRole('dialog', { name: '班级' }).count()) === 0)
  })

  await step('备份导入去重', async () => {
    await page.getByRole('button', { name: '班级', exact: true }).click()
    const dlg = page.getByRole('dialog', { name: '班级' })
    await dlg.locator('input[type=file]').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(backupJson) })
    // 导入后刷新页面，等提示条出来
    const t = await until(async () => {
      const text = await toastText(page)
      return text.includes('已导入') ? text : false
    }, '导入提示')
    check('导入同一份备份全部去重（+0）', t.includes('档案 +0') && t.includes('班级 +0') && t.includes('读速 +0'), t)
  })

  await step('以学生身份使用', async () => {
    await page.getByRole('button', { name: '班级', exact: true }).click()
    const dlg = page.getByRole('dialog', { name: '班级' })
    await dlg.locator('.member-row', { hasText: '小明' }).getByRole('button', { name: '以学生身份使用' }).click()
    await until(async () => (await page.locator('.profile-chip-name').textContent()) === '小明', '切到小明')
    check('切成学生后看不到「班级」入口', (await page.getByRole('button', { name: '班级', exact: true }).count()) === 0)
    check('页头标记为「学生」', (await page.locator('.role-badge').textContent()) === '学生')
  })

  await step('离线与稳定', async () => {
    const remote = requests.filter((u) => !u.startsWith('file://'))
    check('全程只加载这一个文件，不联网', remote.length === 0, remote.slice(0, 3).join(' , ') || `${requests.length} 个请求`)
    check('没有控制台报错和页面异常', problems.length === 0, problems.slice(0, 3).join(' | ') || '干净')
  })

  await ctx.close()
}

// ============================================================
// 时间到自动结束（把时钟拨快，不用真的等 60 秒）
// ============================================================

await step('读速计时：60 秒到了自动结束', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'zh-CN', reducedMotion: 'reduce' })
  await ctx.addInitScript(fakeSpeech())
  const page = await ctx.newPage()
  watch(page, '计时', problems)
  await page.clock.install({ time: new Date('2026-12-12T10:00:00') })
  await page.goto(target)
  await page.waitForSelector('.paper .cell')
  await rightTab(page, '读速')
  await page.getByRole('button', { name: '开始计时' }).click()
  await page.waitForSelector('.fluency-banner')
  await page.clock.fastForward(30_000)
  const end = await hanCell(page, 59)
  await page.locator(`.paper [data-i="${end}"]`).click()
  await page.clock.fastForward(31_000)
  await until(async () => (await page.locator('.fluency-banner').count()) === 0, '自动结束')
  // 界面先更新，记录随后才写进本机存储：等它写完再读
  const saved = await until(async () => {
    const pid = await activeProfileId(page)
    const list = await page.evaluate((pid) => JSON.parse(localStorage.getItem(`zijian.v1.p.${pid}.attempts`)), pid)
    return list.length === 1 ? list : false
  }, '记录写进本机存储')
  check('60 秒后自己停下', saved.length === 1 && saved[0].han === 60 && saved[0].seconds <= 60, `${saved[0].han} 字 / ${saved[0].seconds.toFixed(1)} 秒 / ${saved[0].cpm} 字每分`)
  check('时间到的提示', ((await page.locator('.right').textContent()) ?? '').includes('上次在《小蜗牛的信》读了 60 个字'))
  await ctx.close()
})

// ============================================================
// 手机。安卓用 Chromium 内核，iPhone 用 WebKit 内核（和 Safari 是同一个内核）。
// 它们只是换了视口、触摸方式和屏幕像素比的桌面浏览器，不能代替真机测试。
// ============================================================

const PHONES = [
  {
    name: '手机宽度（390 × 844）',
    tag: '手机',
    files: '2',
    // Firefox 不支持 isMobile，只换视口
    options: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: engine !== 'gecko', hasTouch: true },
  },
  ...(engine === 'chromium' ? [{ name: '安卓手机模拟（Pixel 7）', tag: '安卓', files: '4', options: { ...devices['Pixel 7'] } }] : []),
  ...(engine === 'webkit' ? [{ name: 'iPhone 模拟（WebKit 内核，iPhone 13）', tag: 'iPhone', files: '5', options: { ...devices['iPhone 13'] } }] : []),
]

for (const phone of PHONES) {
  await step(phone.name, async () => {
    const ctx = await browser.newContext({ ...phone.options, locale: 'zh-CN', reducedMotion: 'reduce' })
    await ctx.addInitScript(fakeSpeech())
    const page = await ctx.newPage()
    watch(page, phone.tag, problems)
    const width = phone.options.viewport.width
    const shotPhone = (n) => shot(page, `${phone.files}${n}`)
    const overflow = () =>
      page.evaluate(() => ({
        doc: document.documentElement.scrollWidth - window.innerWidth,
        // 纸里有没有哪个字被挤到屏幕外面
        cells: [...document.querySelectorAll('.paper .cell')].filter((c) => {
          const r = c.getBoundingClientRect()
          return r.left < 0 || r.right > window.innerWidth + 1
        }).length,
      }))
    await page.goto(target)
    await page.waitForSelector('.paper .cell')
    check('按手机的宽度排版，没有被缩成桌面版', Math.abs((await page.evaluate(() => window.innerWidth)) - width) <= 1, `${await page.evaluate(() => window.innerWidth)}px`)
    const tabs = page.locator('.mobile-tabs button')
    check('顶部有 7 个切换入口', (await tabs.count()) === 7, (await tabs.allTextContents()).join(' '))
    const o1 = await overflow()
    check('阅读页没有横向滚动', o1.doc <= 0 && o1.cells === 0, `多出 ${o1.doc}px，${o1.cells} 个字出界`)
    const banner = await page.locator('.banner').evaluate((n) => {
      const r = n.getBoundingClientRect()
      return { h: r.height, sh: n.scrollHeight, bottom: r.bottom, scrollTop: document.querySelector('.scroll').getBoundingClientRect().top }
    })
    check('提示条完整显示，不被裁切', banner.h >= banner.sh - 1 && banner.scrollTop >= banner.bottom - 1, `高 ${banner.h}，内容 ${banner.sh}`)
    await shotPhone('0-手机-阅读')
    await page.locator('.paper .gt', { hasText: /^蜗$/ }).first().tap()
    await page.waitForSelector('.char-pop')
    const pop = await page.locator('.char-pop').boundingBox()
    check('手指点一个字弹出气泡，气泡不出屏', pop.x >= 0 && pop.x + pop.width <= width, `左边 ${Math.round(pop.x)}，宽 ${Math.round(pop.width)}`)
    await shotPhone('1-手机-点字气泡')
    await page.keyboard.press('Escape')
    for (const [label, n] of [['文本库', '2'], ['练一练', '3'], ['生字本', '4'], ['读速', '5'], ['成长', '6'], ['打卡', '7']]) {
      await page.locator('.mobile-tabs button', { hasText: label }).tap()
      await page.waitForTimeout(60)
      const visible = label === '文本库' ? await page.locator('.side .lib-item').first().isVisible() : await page.locator('.right .card').first().isVisible()
      const o = await overflow()
      check(`「${label}」页`, visible && o.doc <= 0 && o.cells === 0, `多出 ${o.doc}px`)
      await shotPhone(`${n}-手机-${label === '文本库' ? '文本库' : label}`)
    }
    // 新面板的小屏细节
    await page.locator('.mobile-tabs button', { hasText: '练一练' }).tap()
    const qtabsOk = await page.locator('.right .qtabs').evaluate((n) => {
      const btns = [...n.querySelectorAll('button')]
      return n.scrollWidth <= n.clientWidth + 1 && new Set(btns.map((b) => b.offsetTop)).size === 1
    })
    check('练一练的四种玩法在手机上一行放下、不挤出', qtabsOk)
    await page.locator('.mobile-tabs button', { hasText: '打卡' }).tap()
    await page.getByLabel('每天阅读目标字数').fill('50')
    const calOk = await page.locator('.calendar').evaluate((n) => {
      const r = n.getBoundingClientRect()
      const cells = [...n.querySelectorAll('.cal-cell')].every((c) => {
        const cr = c.getBoundingClientRect()
        return cr.left >= 0 && cr.right <= window.innerWidth + 1 && cr.width >= 28
      })
      return r.width <= window.innerWidth && cells
    })
    check('打卡日历在手机上不挤、格子够点', calOk)
    await shotPhone('8-手机-打卡日历')
    await page.locator('.mobile-tabs button', { hasText: '文本库' }).tap()
    await page.locator('.side .lib-item', { hasText: '静夜思' }).tap()
    await until(async () => (await title(page)) === '静夜思', '打开《静夜思》')
    check('在手机上换一篇后直接进阅读页', (await page.locator('.paper').isVisible()) && (await page.locator('.mobile-tabs button').first().getAttribute('aria-selected')) === 'true')
    const o2 = await overflow()
    check('换文后仍无横向滚动', o2.doc <= 0 && o2.cells === 0)
    await page.getByRole('button', { name: '换一篇' }).tap()
    check('手机上也能打开“换一篇”', await page.getByRole('dialog', { name: '换一篇文字' }).isVisible())
    await shotPhone('6-手机-换一篇')
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: '打印', exact: true }).tap()
    await page.getByRole('menuitem', { name: '注音阅读纸' }).tap()
    await page.locator('.print-root.open').waitFor()
    const preview = await page.evaluate(() => {
      const bar = document.querySelector('.print-bar').getBoundingClientRect()
      return { barW: bar.width, vw: window.innerWidth, zoom: document.querySelector('.print-page').getBoundingClientRect().width, doc: document.documentElement.scrollWidth - window.innerWidth }
    })
    check('打印预览整张缩小到能看全，设置栏不出屏', preview.doc <= 0 && preview.zoom <= preview.vw && preview.barW <= preview.vw + 1, JSON.stringify(preview))
    await shotPhone('7-手机-打印预览')
    await ctx.close()
  })
}

await step('小笔记本（1100 × 700）', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 700 }, locale: 'zh-CN', reducedMotion: 'reduce' })
  await ctx.addInitScript(fakeSpeech())
  const page = await ctx.newPage()
  watch(page, '笔记本', problems)
  await page.goto(target)
  await page.waitForSelector('.paper .cell')
  const o = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  check('没有横向滚动', o <= 0, `多出 ${o}px`)
  check('播放按钮没被挤掉', await page.locator('.play-btn').isVisible())
  await shot(page, '30-笔记本')
  await ctx.close()
})

// ============================================================
// 真实语音（只看有没有，不参与成败判断）
// ============================================================

await step('本机的真实语音', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'zh-CN' })
  const page = await ctx.newPage()
  watch(page, '真实语音', problems)
  await page.goto(target)
  await page.waitForSelector('.paper .cell')
  await page.waitForTimeout(800)
  const voices = await page.evaluate(() => window.speechSynthesis?.getVoices().map((v) => `${v.name}［${v.lang}］${v.localService ? '' : '（联网）'}`) ?? [])
  const zh = voices.filter((v) => /［zh/.test(v))
  console.log(`  本机中文语音 ${zh.length} 个：${zh.slice(0, 3).join('、')}${zh.length > 3 ? ' …' : ''}`)
  const ready = await page.locator('.play-btn').isEnabled()
  console.log(`  朗读按钮：${ready ? '可用' : '不可用'}`)
  if (ready) {
    await page.locator('.play-btn').click()
    const first = await until(async () => (await activeText(page)) !== '' && (await activeText(page)) !== '小蜗牛住在菜园旁边的小树', '真实语音推进', 12000).then(() => true, () => false)
    console.log(`  真的读出了声并推进高亮：${first ? '是' : '没有（无头模式下可能不出声）'}`)
    await page.getByRole('button', { name: '停止朗读' }).click()
  }
  await ctx.close()
})

await browser.close()

console.log(`\n截图和 PDF 在 e2e${path.sep}out${path.sep}`)
console.log(`通过 ${passed} 项，没通过 ${failed} 项。`)
if (failed) process.exit(1)
console.log('全部通过。')
