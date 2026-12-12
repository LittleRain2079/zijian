import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { isNumber, isRecord, isString, load, remove, save } from './storage'

function mockArea() {
  const map = new Map<string, string>()
  const area = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  }
  Object.defineProperty(globalThis, 'localStorage', { value: area, configurable: true, writable: true })
  return { map, area }
}

describe('本地存储', () => {
  beforeEach(mockArea)
  afterEach(() => Reflect.deleteProperty(globalThis, 'localStorage'))

  it('写入后可以读回', () => {
    expect(save('settings', { fontSize: 28 })).toBe(true)
    expect(load('settings', { fontSize: 20 }, isRecord)).toEqual({ fontSize: 28 })
  })

  it('格式不对时回退到默认值', () => {
    save('x', '一段字符串')
    expect(load('x', { a: 1 }, isRecord)).toEqual({ a: 1 })
    expect(load('没有的键', 5, isNumber)).toBe(5)
  })

  it('数据损坏不影响使用', () => {
    const { map } = mockArea()
    map.set('zijian.v1.bad', '{不是合法的 JSON')
    expect(load('bad', '默认', isString)).toBe('默认')
  })

  it('存储被浏览器禁用（访问就抛异常）时也能工作', () => {
    Object.defineProperty(globalThis, 'localStorage', {
      get() {
        throw new Error('SecurityError')
      },
      configurable: true,
    })
    expect(save('x', 1)).toBe(false)
    expect(load('x', '默认', isString)).toBe('默认')
    expect(() => remove('x')).not.toThrow()
  })

  it('存储被禁用（抛异常）时返回 false', () => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: { getItem: () => null, setItem: () => { throw new Error('QuotaExceeded') }, removeItem: () => {} },
      configurable: true,
    })
    expect(save('x', 1)).toBe(false)
  })

  it('可以删除', () => {
    save('x', 1)
    remove('x')
    expect(load('x', '没了', isString)).toBe('没了')
  })
})
