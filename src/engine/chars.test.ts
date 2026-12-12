import { exactHomophones, lookAlike, nearHomophones, charLevel, syllableOf } from './chars'
import { describe, expect, it } from 'vitest'

describe('字表查询', () => {
  it('区分一级、二级和表外字', () => {
    expect(charLevel('一')).toBe(1)
    expect(charLevel('清')).toBe(1)
    expect(charLevel('蹿')).not.toBe(1)
    expect(charLevel('a')).toBe(0)
  })

  it('去声调时保留 ü 的区别', () => {
    expect(syllableOf('qīng')).toBe('qing')
    expect(syllableOf('lǜ')).toBe('lv')
    expect(syllableOf('nǚ')).toBe('nv')
  })

  it('找出同音字和音近字', () => {
    const same = exactHomophones('qīng')
    for (const c of ['清', '青', '轻']) expect(same).toContain(c)
    expect(same).not.toContain('请')
    const near = nearHomophones('qīng')
    for (const c of ['请', '情', '晴']) expect(near).toContain(c)
  })

  it('找出形近字族', () => {
    const of清 = lookAlike('清')
    for (const c of ['晴', '请', '情', '睛']) expect(of清).toContain(c)
    const of地 = lookAlike('地')
    for (const c of ['他', '她', '池']) expect(of地).toContain(c)
    expect(lookAlike('未')).toContain('末')
  })
})
