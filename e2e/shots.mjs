// 生成 README 和参赛帖用的产品截图，输出到 docs/screenshots/。
// 用法：npm run build && npm run shots
// 朗读高亮用的是测试用的语音引擎（见 lib.mjs），所以不需要声卡，每次截出来的都一样。

import { existsSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { fakeSpeech, launch } from './lib.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const out = path.join(root, 'docs', 'screenshots')
const dist = path.join(root, 'dist', 'index.html')
const target = process.env.ZIJIAN_URL ?? pathToFileURL(dist).href

if (!process.env.ZIJIAN_URL && !existsSync(dist)) {
  console.log('找不到 dist/index.html，先运行 npm run build。')
  process.exit(1)
}
mkdirSync(out, { recursive: true })

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function until(fn, label, timeout = 8000) {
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
    await wait(60)
  }
}

const { browser, name: browserName } = await launch()
console.log(`浏览器：${browserName}`)

// ============================================================
// 桌面端
// ============================================================

const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: 'zh-CN' })
await desktop.addInitScript(fakeSpeech())
const page = await desktop.newPage()
const problems = []
page.on('pageerror', (e) => problems.push(e.message))
page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
const shot = (name) => page.screenshot({ path: path.join(out, `${name}.png`) })
const toastGone = async () => {
  await wait(150)
  await page.locator('.toast').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {})
}
const title = async () => ((await page.locator('.doc-title').textContent()) ?? '').trim()
const openTitle = async (name) => {
  await page.locator('.side .lib-item', { hasText: name }).click()
  await until(async () => (await title()) === name, `打开《${name}》`)
  await toastGone()
}
const activeText = () => page.evaluate(() => [...document.querySelectorAll('.paper .cell.active .gt')].map((n) => n.textContent).join(''))
/** 第 n 个汉字：滚到屏幕中间并点开 */
const tapHan = async (n) => {
  const i = await page.evaluate((k) => {
    const han = [...document.querySelectorAll('.paper .para .cell')].filter((c) => /\p{Script=Han}/u.test(c.querySelector('.gt')?.textContent ?? ''))
    return Number(han[k].dataset.i)
  }, n)
  await page.locator(`.paper [data-i="${i}"]`).evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await page.locator(`.paper [data-i="${i}"]`).click()
  await page.waitForSelector('.char-pop')
  return i
}

await page.goto(target)
await page.waitForSelector('.paper .cell')
await page.evaluate(() => document.fonts.ready)
await wait(300)

// 1. 第一次打开
await shot('01-home')

// 2. 点字气泡：一个多音字
const de = (await hanText(page)).indexOf('爬得慢') + 1
await tapHan(de)
await wait(200)
await shot('02-popover')
await page.keyboard.press('Escape')

// 3. 朗读跟读
await page.locator('.play-btn').click()
await until(async () => (await activeText()).includes('石头'), '读到第三段')
await wait(900)
await shot('03-read-aloud')
await page.getByRole('button', { name: '停止朗读' }).click()

// 4. 专注行
await page.getByRole('button', { name: '专注行' }).click()
for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown')
await page.keyboard.press('Escape')
await wait(400)
await shot('04-focus-line')
await page.getByRole('button', { name: '专注行' }).click()
await page.keyboard.press('Escape')

// 5. 古诗
await openTitle('春晓')
await shot('05-poem')

// 6. 练一练
await openTitle('小蜗牛的信')
await page.locator('.right').getByRole('tab', { name: '练一练' }).click()
await shot('06-pick')
await page.locator('.right .option').nth(1).click()
await wait(250)
await shot('07-pick-feedback')
await page.locator('.right').getByRole('tab', { name: '拼词' }).click()
await page.locator('.right .tile').first().click()
await shot('08-build')

// 7. 生字本
const han = await hanText(page)
for (const ch of ['蚁', '蛋', '菜']) {
  await tapHan(han.indexOf(ch))
  await page.locator('.char-pop').getByRole('button', { name: '加入生字本' }).click()
  await page.keyboard.press('Escape')
}
await page.locator('.right').getByRole('tab', { name: '生字本' }).click()
await toastGone()
await shot('09-wordbook')

// 8. 一分钟读速：把时钟拨快，做出几次像真的记录
await page.locator('.right').getByRole('tab', { name: '读速' }).click()
await page.clock.install({ time: new Date('2026-12-12T19:00:00') })
for (const [seconds, n] of [[22, 24], [38, 41], [47, 62]]) {
  await page.getByRole('button', { name: '开始计时' }).click()
  await page.waitForSelector('.fluency-banner')
  await page.clock.fastForward(seconds * 1000)
  const end = await hanCell(page, n)
  await page.locator(`.paper [data-i="${end}"]`).click()
  await page.locator('.fluency-banner').getByRole('button', { name: '结束' }).click()
  await wait(150)
}
await page.clock.fastForward(3000)
await wait(200)
await shot('10-fluency')

// 9. 对话框
await page.getByRole('button', { name: '换一篇' }).click()
await page.getByRole('dialog', { name: '换一篇文字' }).waitFor()
await shot('11-import')
await page.keyboard.press('Escape')
await page.getByRole('button', { name: '使用说明' }).click()
await page.getByRole('dialog', { name: '使用说明' }).waitFor()
await shot('12-help')
await page.keyboard.press('Escape')

// 10. 打印预览：一张 A4 宽的纸，顶上一条设置栏
await page.getByRole('button', { name: '打印', exact: true }).click()
await page.getByRole('menuitem', { name: '注音阅读纸' }).click()
await page.locator('.print-root.open').waitFor()
await wait(250)
await shot('19-print-preview')
await page.keyboard.press('Escape')
await wait(200)

// 11. 读音纠错词表：先改一个多音字，再从左侧打开
await tapHan((await hanText(page)).indexOf('爬得慢') + 1)
await page.locator('.char-pop .chip', { hasText: 'dé' }).click()
await page.keyboard.press('Escape')
await page.locator('.side .fix-link').click()
await page.getByRole('dialog', { name: '读音纠错词表' }).waitFor()
await toastGone()
await shot('18-corrections')
await page.keyboard.press('Escape')

// 给人检查排版用的局部放大图（不进 README）
const review = path.join(root, 'e2e', 'out')
mkdirSync(review, { recursive: true })
await page.locator('.paper').evaluate((el) => el.scrollIntoView({ block: 'start' }))
await page.locator('.para').first().screenshot({ path: path.join(review, 'zoom-正文.png') })
await page.locator('.right .card').first().screenshot({ path: path.join(review, 'zoom-练习卡.png') })

await desktop.close()

// ============================================================
// 手机
// ============================================================

const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: 'zh-CN' })
await mobile.addInitScript(fakeSpeech())
const phone = await mobile.newPage()
phone.on('pageerror', (e) => problems.push(e.message))
await phone.goto(target)
await phone.waitForSelector('.paper .cell')
await phone.evaluate(() => document.fonts.ready)
await wait(300)
await phone.screenshot({ path: path.join(out, '13-mobile-read.png') })
await phone.locator('.paper .gt', { hasText: /^蜗$/ }).first().click()
await phone.waitForSelector('.char-pop')
await wait(200)
await phone.screenshot({ path: path.join(out, '14-mobile-popover.png') })
await mobile.close()

// ============================================================
// 打印出来的样子（A4 宽度）
// ============================================================

const paper = await browser.newContext({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 2, locale: 'zh-CN' })
await paper.addInitScript(fakeSpeech())
const sheet = await paper.newPage()
sheet.on('pageerror', (e) => problems.push(e.message))
await sheet.goto(target)
await sheet.waitForSelector('.paper .cell')
await sheet.evaluate(() => document.fonts.ready)
// 练习纸、描红纸需要先有几道题和几个生字
for (const ch of ['蜗', '蚁', '蛋', '菜', '封', '爬']) {
  const i = await sheet.evaluate((c) => {
    const hit = [...document.querySelectorAll('.paper .cell')].find((el) => el.querySelector('.gt')?.textContent === c)
    return Number(hit.dataset.i)
  }, ch)
  await sheet.locator(`.paper [data-i="${i}"]`).evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await sheet.locator(`.paper [data-i="${i}"]`).click()
  await sheet.locator('.char-pop').getByRole('button', { name: '加入生字本' }).click()
  await sheet.keyboard.press('Escape')
}
for (const [item, name] of [['注音阅读纸', '15-print-reading'], ['练习纸（含答案）', '16-print-practice'], ['描红纸（生字本）', '17-print-trace']]) {
  await sheet.getByRole('button', { name: '打印', exact: true }).click()
  await sheet.getByRole('menuitem', { name: item }).click()
  await sheet.waitForSelector('.print-root', { state: 'attached' })
  // 真正打印时纸边有 @page 边距，屏幕截图里没有，这里补上同样的留白
  await sheet.addStyleTag({ content: '@media print { @page { margin: 0 } html { padding: 16mm 15mm } }' })
  await sheet.emulateMedia({ media: 'print' })
  await wait(200)
  await sheet.screenshot({ path: path.join(out, `${name}.png`), fullPage: true })
  await sheet.emulateMedia({ media: null })
  await sheet.evaluate(() => document.querySelectorAll('style').forEach((el) => el.textContent.includes('@page { margin: 0 } html') && el.remove()))
  await sheet.keyboard.press('Escape')
  await wait(150)
}
await paper.close()
await browser.close()

console.log(`截图已输出到 docs${path.sep}screenshots${path.sep}`)
if (problems.length) {
  console.log('截图过程中有报错：')
  for (const p of problems.slice(0, 5)) console.log(`  ${p}`)
  process.exit(1)
}

// ---------- 取数 ----------
async function hanText(p) {
  return p.evaluate(() => [...document.querySelectorAll('.paper .para .cell .gt')].map((n) => n.textContent).filter((c) => /\p{Script=Han}/u.test(c)).join(''))
}
async function hanCell(p, n) {
  return p.evaluate((k) => {
    const list = [...document.querySelectorAll('.paper .para .cell')].filter((c) => /\p{Script=Han}/u.test(c.querySelector('.gt')?.textContent ?? ''))
    return Number(list[k].dataset.i)
  }, n)
}
