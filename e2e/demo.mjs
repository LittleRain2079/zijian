// 录一段带字幕的静音演示视频，输出到 docs/demo.webm。
// 这是脚本自动走的流程，没有解说；想录带解说的版本，可以照着这个顺序自己录一遍。
// 用法：npm run build && npm run demo      （需要本机装有 Edge 或 Chrome）
// 注意：只能得到 WebM。要上传到视频网站的话，可能需要先转成 MP4。

import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { fakeSpeech, launch } from './lib.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dist = path.join(root, 'dist', 'index.html')
const target = pathToFileURL(dist).href
const out = path.join(root, 'docs', 'demo.webm')
const staging = path.join(root, 'e2e', 'out', 'video')

if (!existsSync(dist)) {
  console.log('找不到 dist/index.html，先运行 npm run build。')
  process.exit(1)
}
mkdirSync(staging, { recursive: true })

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const CAPTION_BAR = 76

const { browser, name: browserName } = await launch()
console.log(`浏览器：${browserName}`)

const size = { width: 1280, height: 800 }
const ctx = await browser.newContext({
  viewport: size,
  locale: 'zh-CN',
  recordVideo: { dir: staging, size },
  // 朗读按大约一块一秒半的节奏往前走
})
await ctx.addInitScript(fakeSpeech({ start: 120, end: 1500 }))
const page = await ctx.newPage()
const problems = []
page.on('pageerror', (e) => problems.push(e.message))

/** 画面下方的字幕条；另有一张可以盖住整个画面的卡片 */
const caption = (text) =>
  page.evaluate((t) => {
    let bar = document.querySelector('.demo-caption')
    if (!bar) {
      bar = document.createElement('div')
      bar.className = 'demo-caption'
      document.body.appendChild(bar)
    }
    bar.textContent = t
  }, text)
const card = async (title, sub) => {
  await page.evaluate(
    ({ t, s }) => {
      let el = document.querySelector('.demo-card')
      if (!el) {
        el = document.createElement('div')
        el.className = 'demo-card'
        document.body.appendChild(el)
      }
      el.innerHTML = `<div class="demo-card-title"></div><div class="demo-card-sub"></div>`
      el.querySelector('.demo-card-title').textContent = t
      el.querySelector('.demo-card-sub').textContent = s
      el.style.display = 'flex'
    },
    { t: title, s: sub },
  )
}
const hideCard = () => page.evaluate(() => (document.querySelector('.demo-card').style.display = 'none'))

const title = async () => ((await page.locator('.doc-title').textContent()) ?? '').trim()
const openTitle = async (name) => {
  await page.locator('.side .lib-item', { hasText: name }).click()
  await page.waitForFunction((n) => document.querySelector('.doc-title')?.textContent.trim() === n, name)
}
/** 第 n 个汉字的单元格下标 */
const hanCell = (n) =>
  page.evaluate((k) => {
    const han = [...document.querySelectorAll('.paper .para .cell')].filter((c) => /\p{Script=Han}/u.test(c.querySelector('.gt')?.textContent ?? ''))
    return Number(han[k].dataset.i)
  }, n)
/** 把一个字滚到屏幕中间并点开 */
const tapCell = async (i) => {
  await page.locator(`.paper [data-i="${i}"]`).evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await page.waitForTimeout(600)
  await page.locator(`.paper [data-i="${i}"]`).click()
  await page.waitForSelector('.char-pop')
}
/** 点开某个字第 nth 次出现的位置 */
const tapChar = async (ch, nth = 0) =>
  tapCell(
    await page.evaluate(
      ({ c, k }) => Number([...document.querySelectorAll('.paper .cell')].filter((x) => x.querySelector('.gt')?.textContent === c)[k].dataset.i),
      { c: ch, k: nth },
    ),
  )
const rightTab = (name) => page.locator('.right').getByRole('tab', { name }).click()

await page.goto(target)
await page.waitForSelector('.paper .cell')
await page.addStyleTag({
  content: `
  /* 整个界面让出字幕条的位置，对话框和提示也只在字幕条以上出现 */
  .app { height: calc(100dvh - ${CAPTION_BAR}px) !important; }
  .overlay { bottom: ${CAPTION_BAR}px !important; }
  .toast { bottom: ${CAPTION_BAR + 20}px !important; }
  .demo-caption {
    position: fixed; left: 0; right: 0; bottom: 0; height: ${CAPTION_BAR}px; z-index: 9999;
    pointer-events: none;
    display: flex; align-items: center; justify-content: center; padding: 0 32px;
    background: #12161c; color: #fff; font: 500 22px/1.4 system-ui, 'Microsoft YaHei', 'PingFang SC', sans-serif;
    text-align: center;
  }
  .demo-card {
    position: fixed; inset: 0; z-index: 10000; display: flex; flex-direction: column;
    align-items: center; justify-content: center; gap: 18px; background: #f4f1ea; color: #1d232b;
  }
  .demo-card-title { font: 700 56px/1.2 system-ui, 'Microsoft YaHei', 'PingFang SC', sans-serif; letter-spacing: 0.08em; }
  .demo-card-sub { font: 400 22px/1.5 system-ui, 'Microsoft YaHei', 'PingFang SC', sans-serif; color: #6b7280; }
  `,
})
await page.evaluate(() => document.fonts.ready)
await caption('')

// ---------- 片头 ----------
await card('字间 ZiJian', '字和字之间，留一点空')
await wait(3200)
await hideCard()

// ---------- 阅读 ----------
await caption('把任何一段文字，变成注好音、分好词的版式')
await wait(4200)
await caption('注音有三种：全部、只给难字、关闭')
await page.getByRole('group', { name: '注音方式' }).getByRole('button', { name: '难字' }).click()
await wait(2200)
await page.getByRole('group', { name: '注音方式' }).getByRole('button', { name: '全部' }).click()
await wait(800)

// ---------- 点字 ----------
await caption('点任意一个字：看读音；多音字可以点一下换成别的读音')
// “爬得慢”的“得”读轻声 de，这里换成 dé 给观众看怎么改
await tapChar('得', 0)
await wait(2600)
await caption('读错了？改一下，字间会记住')
await page.locator('.char-pop .chip', { hasText: 'dé' }).click()
await wait(2600)
await caption('改过的读音可以导出成词表，分享给别人：同一句话出现在哪篇文字里，都用得上')
await page.locator('.char-pop-foot .btn').click()
await page.locator('.dialog[aria-label="读音纠错词表"]').waitFor()
await wait(3800)
await page.keyboard.press('Escape')
await wait(400)

// ---------- 朗读 ----------
await caption('逐句朗读，读到哪儿亮到哪儿。空格键播放和暂停')
await page.locator('.play-btn').click()
await wait(11000)
await page.locator('.play-btn').click()
await wait(700)
await page.getByRole('button', { name: '停止朗读' }).click()

// ---------- 专注行 ----------
await caption('开「专注行」，只照亮正在读的一行；↑ ↓ 换行')
await page.getByRole('button', { name: '专注行' }).click()
await wait(1800)
await page.keyboard.press('ArrowDown')
await wait(1400)
await page.keyboard.press('ArrowDown')
await wait(2200)
await page.keyboard.press('Escape')
await page.getByRole('button', { name: '专注行' }).click()

// ---------- 换一篇 ----------
await caption('换成自己的文字：粘贴，或者打开 .txt 文件。文字不会离开这台设备')
await page.getByRole('button', { name: '换一篇' }).click()
await page.getByRole('dialog', { name: '换一篇文字' }).waitFor()
await wait(2000)
await page.locator('.dialog input.field').fill('悯农')
await page.locator('.dialog textarea.field').fill('锄禾日当午，汗滴禾下土。\n谁知盘中餐，粒粒皆辛苦。')
await wait(2200)
await page.getByRole('button', { name: '用这篇文字' }).click()
await wait(3000)

// ---------- 练一练 ----------
await caption('文本库里还有古诗、童话、科普和通知')
await openTitle('小蜗牛的信')
await wait(2200)
await caption('「练一练」用刚读过的词自动出题：选字填空')
await rightTab('练一练')
await page.locator('.paper').evaluate((el) => el.scrollIntoView({ block: 'start' }))
await wait(2600)
await page.locator('.right .option').first().click()
await wait(2400)
await caption('还有拼词：照读音把字块排成词语')
await page.locator('.right').getByRole('tab', { name: '拼词' }).click()
await wait(2200)
await page.locator('.right .tile').first().click()
await wait(2200)

// ---------- 生字本 ----------
await caption('读到的生字，点一下收进生字本')
for (const ch of ['蜗', '蚁', '蛋']) {
  await tapChar(ch, 0)
  await page.locator('.char-pop').getByRole('button', { name: '加入生字本' }).click()
  await wait(1300)
  await page.keyboard.press('Escape')
}
await rightTab('生字本')
await wait(2600)
await caption('生字本可以打印成描红纸。打印前能调格子大小，按 A4 的实际大小预览')
await page.getByRole('button', { name: '打印', exact: true }).click()
await page.getByRole('menuitem', { name: '描红纸（生字本）' }).click()
await page.locator('.print-root.open').waitFor()
await wait(2800)
await page.getByRole('group', { name: '格子' }).getByRole('button', { name: '大' }).click()
await wait(3000)
await page.getByRole('button', { name: '返回' }).click()
await wait(600)

// ---------- 读速 ----------
await rightTab('读速')
await wait(1400)
await page.locator('.reader-row input').fill('小明')
await wait(900)
await caption('一分钟读速：读 60 秒，读到哪儿点哪儿。每条记录都记着是谁在读、当时怎么显示')
// 把时钟拨快，模拟读了半分钟左右（不然不足 10 秒的读速只能按 10 秒折算，数字会很大）
await page.clock.install({ time: new Date('2026-12-12T19:30:00') })
await page.getByRole('button', { name: '开始计时' }).click()
await wait(1500)
await page.clock.fastForward(33_000)
await page.locator(`.paper [data-i="${await hanCell(38)}"]`).click()
await wait(2200)
await page.locator('.fluency-banner').getByRole('button', { name: '结束' }).click()
await page.clock.fastForward(3000)
await wait(3400)

// ---------- 片尾 ----------
await card('一个 HTML 文件，双击就能用', '不联网 · 不登录 · 文字和记录只留在本机')
await wait(4000)

const video = page.video()
await ctx.close()
const file = await video.path()
renameSync(file, out)
rmSync(staging, { recursive: true, force: true })
await browser.close()

console.log(`演示视频已输出到 docs${path.sep}demo.webm`)
if (problems.length) {
  console.log('录制过程中有报错：')
  for (const p of problems.slice(0, 5)) console.log(`  ${p}`)
  process.exit(1)
}
