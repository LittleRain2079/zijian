// 本地存储：所有数据都留在使用者自己的设备上，不上传。
const PREFIX = 'zijian.v1.'

function area(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export const isString = (x: unknown): x is string => typeof x === 'string'
export const isNumber = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
export const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null
export const isBool = (x: unknown): x is boolean => typeof x === 'boolean'

/** 读出并校验；数据损坏或格式不对时返回默认值。 */
export function load<T>(key: string, fallback: T, guard: (x: unknown) => x is T): T {
  try {
    const raw = area()?.getItem(PREFIX + key)
    if (raw == null) return fallback
    const value: unknown = JSON.parse(raw)
    return guard(value) ? value : fallback
  } catch {
    return fallback
  }
}

/** 写入；存储不可用、空间不够或被禁用时返回 false，不影响使用。 */
export function save(key: string, value: unknown): boolean {
  const store = area()
  if (!store) return false
  try {
    store.setItem(PREFIX + key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

export function remove(key: string): void {
  try {
    area()?.removeItem(PREFIX + key)
  } catch {
    /* 忽略 */
  }
}

/** 读取某个键的原始字符串（不解析 JSON），用于迁移旧数据。 */
export function peek(key: string): string | null {
  try {
    return area()?.getItem(PREFIX + key) ?? null
  } catch {
    return null
  }
}

/** 把一个键的原始字符串原样搬到另一个键（不解析 JSON），用于迁移旧数据。 */
export function move(keyFrom: string, keyTo: string): boolean {
  const store = area()
  if (!store) return false
  try {
    const raw = store.getItem(PREFIX + keyFrom)
    if (raw == null) return false
    store.setItem(PREFIX + keyTo, raw)
    store.removeItem(PREFIX + keyFrom)
    return true
  } catch {
    return false
  }
}
