import { describe, expect, it } from 'vitest'
import { TEXT_LIMIT, charCount, clampText } from './Dialogs'

// 用户导入自己的 .txt 时的截断：既要提示，也要按字（码点，不计空白）截，
// 并且右下角的字数统计和两万字上限必须用同一把尺子。

const loneSurrogate = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/

describe('clampText', () => {
  it('两万五千字截到两万字，留下开头、丢掉结尾，并标记截断', () => {
    const text = '开' + '字'.repeat(24998) + '尾'
    expect(charCount(text)).toBe(25000)

    const clamped = clampText(text)
    expect(clamped.truncated).toBe(true)
    expect(charCount(clamped.text)).toBe(TEXT_LIMIT)
    expect(clamped.text.startsWith('开')).toBe(true)
    expect(clamped.text.endsWith('尾')).toBe(false)
  })

  it('正好两万字不截断，多一个字才截断', () => {
    const exact = clampText('字'.repeat(TEXT_LIMIT))
    expect(exact.truncated).toBe(false)
    expect(exact.text).toHaveLength(TEXT_LIMIT)

    const over = clampText('字'.repeat(TEXT_LIMIT + 1))
    expect(over.truncated).toBe(true)
    expect(charCount(over.text)).toBe(TEXT_LIMIT)
  })

  it('空白不占额度：Windows 记事本的换行不会把正文挤掉', () => {
    // 20000 个汉字、每行 40 字加一个 CRLF：码点两万一千，但字还是两万
    const text = ('字'.repeat(40) + '\r\n').repeat(500)
    expect(text.length).toBe(21000)

    const clamped = clampText(text)
    expect(clamped.truncated).toBe(false)
    expect(clamped.text).toBe(text)
    expect(charCount(text)).toBe(TEXT_LIMIT)
  })

  it('截断只按字算，保留切点之前的换行和缩进', () => {
    const text = ('甲乙丙丁\n').repeat(5000)
    const clamped = clampText(text, 10)

    expect(clamped.truncated).toBe(true)
    expect(charCount(clamped.text)).toBe(10)
    expect(clamped.text).toBe('甲乙丙丁\n甲乙丙丁\n甲乙')
  })

  it('按码点截断，不把 emoji 这类代理对切成半个', () => {
    const text = '😀'.repeat(TEXT_LIMIT + 1)
    const clamped = clampText(text)

    expect(clamped.truncated).toBe(true)
    expect(charCount(clamped.text)).toBe(TEXT_LIMIT)
    expect(clamped.text).toBe('😀'.repeat(TEXT_LIMIT))
    expect(loneSurrogate.test(clamped.text)).toBe(false)
  })
})

describe('charCount', () => {
  it('和两万字上限用同一把尺子：空白不算，emoji 只算一个字', () => {
    expect(charCount('一 二\n三')).toBe(3)
    expect(charCount('　全角空格也跳过\t')).toBe(7)
    expect(charCount('😀😀')).toBe(2)
    expect(charCount(clampText('字'.repeat(TEXT_LIMIT + 100)).text)).toBe(TEXT_LIMIT)
  })
})
