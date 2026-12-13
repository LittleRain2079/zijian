// 端到端检查：用本机的 Edge（找不到时用 Chromium）打开构建出来的单个 HTML，把主要流程走一遍并截图。
// 用法：npm run build && npm run e2e      截图和 PDF 输出到 e2e/out/
// 环境变量 ZIJIAN_URL 可以指定别的地址（默认打开 dist/index.html，也就是用户拿到手的样子）。

import { existsSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { fakeSpeech, launch } from './lib.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const out = path.join(root, 'e2e', 'out')
const dist = path.join(root, 'dist', 'index.html')
const target = process.env.ZIJIAN_URL ?? pathToFileURL(dist).href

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

async function step(name, fn) {
  console.log(`\n■ ${name}`)
  try {
    await fn()
  } catch (error) {
    failed++
    const lines = String(error.message).split('\n').filter((l) => l.trim() && !/^-\s+\d+:/.test(l))
    console.log(`  ✗ 这一步没走完：${lines.slice(0, 14).join('\n      ')}`)
  }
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

// ---------- 浏览器 ----------

function watch(page, label, problems) {
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(`[${label}] 控制台：${m.text()}`)
  })
  page.on('pageerror', (e) => problems.push(`[${label}] 页面异常：${e.message}`))
}

const { browser, name: browserName } = await launch()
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

  await step('练一练', async () => {
    await openTitle(page, '小蜗牛的信')
    await rightTab(page, '练一练')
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
    await page.reload()
    await page.waitForSelector('.paper .cell')
    await rightTab(page, '读速')
    check('刷新后读速记录还在', (await page.locator('.right .bar').count()) === 1)
    await shot(page, '12-读速结果')
  })

  await step('读自己的文字', async () => {
    await page.getByRole('button', { name: '换一篇' }).click()
    const dlg = page.getByRole('dialog', { name: '换一篇文字' })
    await dlg.waitFor()
    check('对话框里能选内置文本', (await dlg.locator('.lib-item').count()) === 9)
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
    await shot(page, '14-使用说明')
    await page.keyboard.press('Escape')
    check('Esc 关闭对话框', (await page.locator('.overlay').count()) === 0)
  })

  await step('打印', async () => {
    const open = async (item) => {
      const before = await prints(page)
      await page.getByRole('button', { name: '打印', exact: true }).click()
      await page.getByRole('menuitem', { name: item }).click()
      await page.waitForSelector('.print-root', { state: 'attached' })
      await until(async () => (await prints(page)) > before, '调用打印')
    }
    const finish = async (name, verify) => {
      await page.emulateMedia({ media: 'print' })
      await page.waitForTimeout(100)
      await shot(page, `print-${name}`)
      if (verify) await verify()
      // 导出 PDF 会触发浏览器的 afterprint，应用会借机关掉打印视图
      await page.pdf({ path: path.join(out, `print-${name}.pdf`), format: 'A4', printBackground: true })
      await page.emulateMedia({ media: null })
      await until(async () => (await page.locator('.print-root').count()) === 0, '打印完自动关闭打印视图')
      check('打印或导出之后自动回到阅读界面', await page.locator('.app').isVisible())
    }
    await open('注音阅读纸')
    await finish('阅读纸', async () => {
      check('注音阅读纸：屏幕上只剩注音纸，正文完整', (await page.locator('.print-root .print-sheet').isVisible()) && (await page.locator('.app').isHidden()) && (await page.locator('.print-root .print-sheet .cell > span:last-child').allTextContents()).join('').replace(/\s/g, '') === '小白兔白又白，两只耳朵竖起来。')
    })
    await open('练习纸（含答案）')
    await finish('练习纸', async () => {
      check('练习纸：题目和参考答案', (await page.locator('.print-root .sheet-q').count()) >= 2 && ((await page.locator('.print-root').innerText()) ?? '').includes('参考答案'))
    })
    await open('描红纸（生字本）')
    await finish('描红纸', async () => {
      check('描红纸：生字本里的字有田字格', (await page.locator('.print-root .trace-block').count()) === 1 && (await page.locator('.print-root .tian').count()) === 6)
    })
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
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('zijian.v1.attempts')))
  check('60 秒后自己停下', saved.length === 1 && saved[0].han === 60 && saved[0].seconds <= 60, `${saved[0].han} 字 / ${saved[0].seconds.toFixed(1)} 秒 / ${saved[0].cpm} 字每分`)
  check('时间到的提示', ((await page.locator('.right').textContent()) ?? '').includes('上次在《小蜗牛的信》读了 60 个字'))
  await ctx.close()
})

// ============================================================
// 手机宽度
// ============================================================

await step('手机宽度（390 × 844）', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'zh-CN', reducedMotion: 'reduce' })
  await ctx.addInitScript(fakeSpeech())
  const page = await ctx.newPage()
  watch(page, '手机', problems)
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
  const tabs = page.locator('.mobile-tabs button')
  check('顶部有 5 个切换入口', (await tabs.count()) === 5, (await tabs.allTextContents()).join(' '))
  const o1 = await overflow()
  check('阅读页没有横向滚动', o1.doc <= 0 && o1.cells === 0, `多出 ${o1.doc}px，${o1.cells} 个字出界`)
  const banner = await page.locator('.banner').evaluate((n) => {
    const r = n.getBoundingClientRect()
    return { h: r.height, sh: n.scrollHeight, bottom: r.bottom, scrollTop: document.querySelector('.scroll').getBoundingClientRect().top }
  })
  check('提示条完整显示，不被裁切', banner.h >= banner.sh - 1 && banner.scrollTop >= banner.bottom - 1, `高 ${banner.h}，内容 ${banner.sh}`)
  await shot(page, '20-手机-阅读')
  await page.locator('.paper .gt', { hasText: /^蜗$/ }).first().click()
  await page.waitForSelector('.char-pop')
  const pop = await page.locator('.char-pop').boundingBox()
  check('气泡不出屏', pop.x >= 0 && pop.x + pop.width <= 390, `左边 ${Math.round(pop.x)}，宽 ${Math.round(pop.width)}`)
  await shot(page, '21-手机-点字气泡')
  await page.keyboard.press('Escape')
  for (const [label, name] of [['文本库', '22-手机-文本库'], ['练一练', '23-手机-练一练'], ['生字本', '24-手机-生字本'], ['读速', '25-手机-读速']]) {
    await page.locator('.mobile-tabs button', { hasText: label }).click()
    await page.waitForTimeout(60)
    const visible = label === '文本库' ? await page.locator('.side .lib-item').first().isVisible() : await page.locator('.right .card').first().isVisible()
    const o = await overflow()
    check(`「${label}」页`, visible && o.doc <= 0 && o.cells === 0, `多出 ${o.doc}px`)
    await shot(page, name)
  }
  await page.locator('.mobile-tabs button', { hasText: '文本库' }).click()
  await openTitle(page, '静夜思')
  check('在手机上换一篇后直接进阅读页', await page.locator('.paper').isVisible() && (await title(page)) === '静夜思')
  const o2 = await overflow()
  check('换文后仍无横向滚动', o2.doc <= 0 && o2.cells === 0)
  await page.getByRole('button', { name: '换一篇' }).click()
  check('手机上也能打开“换一篇”', await page.getByRole('dialog', { name: '换一篇文字' }).isVisible())
  await shot(page, '26-手机-换一篇')
  await ctx.close()
})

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
