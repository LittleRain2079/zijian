// 端到端脚本共用的部分：启动浏览器、测试用的语音引擎。

import { chromium, firefox, webkit } from 'playwright'

/**
 * 测试用的语音引擎：不做真的发音，只按顺序回调，
 * 这样在没有声卡的机器上也能验证“读到哪儿亮到哪儿”，而且每次节奏都一样。
 * @param {{ start?: number, end?: number }} timing 开始朗读和读完一块各隔多少毫秒
 */
export function fakeSpeech({ start = 30, end = 260 } = {}) {
  return `(() => {
  // Windows 上的 WebKit 没有 SpeechSynthesisUtterance（它本来就不带朗读功能）。
  // 这里连这个类也一起补上，才能在它上面验证“读到哪儿亮到哪儿”。
  if (typeof window.SpeechSynthesisUtterance === 'undefined') {
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      configurable: true,
      writable: true,
      value: class {
        constructor(text) { this.text = text; this.lang = ''; this.rate = 1 }
      },
    })
  }
  const spoken = []
  let current = null
  const synth = {
    speak(u) {
      spoken.push({ text: u.text, lang: u.lang, rate: u.rate })
      current = u
      setTimeout(() => u.onstart && u.onstart(), ${start})
      setTimeout(() => u.onend && u.onend(), ${end})
    },
    cancel() {
      if (current) { current.onstart = null; current.onend = null; current.onerror = null }
      current = null
    },
    getVoices() {
      return [{ name: '测试语音', lang: 'zh-CN', localService: true, default: true, voiceURI: 'test' }]
    },
    addEventListener() {},
    removeEventListener() {},
  }
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true })
  window.print = () => { window.__prints = (window.__prints || 0) + 1 }
  window.__spoken = spoken
})()`
}

/**
 * 用哪个浏览器，由环境变量 ZIJIAN_BROWSER 指定：
 *   不填（默认）  本机的 Edge，找不到时依次用 Chrome、Playwright 自带的 Chromium
 *   firefox      Playwright 自带的 Firefox（Gecko 内核）
 *   webkit       Playwright 自带的 WebKit（和 Safari 同一个内核，但不是 Safari 本身）
 * Firefox 和 WebKit 要先装：npx playwright install firefox webkit
 * @returns {{ browser: import('playwright').Browser, name: string, engine: 'chromium' | 'gecko' | 'webkit' }}
 */
export async function launch() {
  const want = (process.env.ZIJIAN_BROWSER ?? '').trim()
  const args = ['--mute-audio']
  const open = async (name) => {
    if (name === 'firefox') return { browser: await firefox.launch({ headless: true }), name, engine: 'gecko' }
    if (name === 'webkit') return { browser: await webkit.launch({ headless: true }), name, engine: 'webkit' }
    if (name === 'chromium') return { browser: await chromium.launch({ headless: true, args }), name, engine: 'chromium' }
    return { browser: await chromium.launch({ channel: name, headless: true, args }), name, engine: 'chromium' }
  }
  // 指定了就只用那一个，启动不了直接报错，不要悄悄换成别的
  for (const name of want ? [want] : ['msedge', 'chrome', 'chromium']) {
    try {
      return await open(name)
    } catch {
      /* 这个浏览器没装，换下一个 */
    }
  }
  if (want) throw new Error(`启动不了 ${want}。Firefox 和 WebKit 需要先安装：npx playwright install firefox webkit`)
  return open('chromium')
}
