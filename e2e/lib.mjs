// 端到端脚本共用的部分：启动浏览器、测试用的语音引擎。

import { chromium } from 'playwright'

/**
 * 测试用的语音引擎：不做真的发音，只按顺序回调，
 * 这样在没有声卡的机器上也能验证“读到哪儿亮到哪儿”，而且每次节奏都一样。
 * @param {{ start?: number, end?: number }} timing 开始朗读和读完一块各隔多少毫秒
 */
export function fakeSpeech({ start = 30, end = 260 } = {}) {
  return `(() => {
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

/** 优先用本机装的 Edge，其次 Chrome，都没有再用 Playwright 自带的 Chromium。 */
export async function launch() {
  const args = ['--mute-audio']
  const channels = [process.env.ZIJIAN_BROWSER, 'msedge', 'chrome'].filter(Boolean)
  for (const channel of channels) {
    try {
      const browser = await chromium.launch({ channel, headless: true, args })
      return { browser, name: channel }
    } catch {
      /* 这个浏览器没装，换下一个 */
    }
  }
  return { browser: await chromium.launch({ headless: true, args }), name: 'chromium' }
}
