import { describe, expect, it } from 'vitest'
import { lookup, splitHan } from './segment'

describe('确定性分词', () => {
  it('常用词不被拆开', () => {
    expect(splitHan('太阳升起来了')).toEqual(['太阳', '升', '起来', '了'])
    expect(splitHan('居委会')).toEqual(['居委会'])
    expect(splitHan('身份证')).toEqual(['身份证'])
    expect(splitHan('一封信')).toEqual(['一', '封信'])
    expect(splitHan('天空看起来是蓝色的')).toEqual(['天空', '看起来', '是', '蓝色', '的'])
  })

  it('动词后的“着手”会优先并成词，由上层按词性拆回', () => {
    expect(splitHan('我们着手准备')).toEqual(['我们', '着手', '准备'])
  })

  it('同一个词在任何环境下结果一致', () => {
    expect(splitHan('小蜗牛住在菜园旁边的小树下')).toEqual(splitHan('小蜗牛住在菜园旁边的小树下'))
    expect(splitHan('小蜗牛住在菜园旁边的小树下')).toEqual(['小', '蜗牛', '住', '在', '菜园', '旁边', '的', '小树', '下'])
  })

  it('词性可查', () => {
    expect(lookup('得')?.pos).toBe('ud')
    expect(lookup('着')?.pos).toBe('uz')
    expect(lookup('天空')?.pos).toBe('n')
    expect(lookup('不存在的词')).toBeNull()
  })
})
