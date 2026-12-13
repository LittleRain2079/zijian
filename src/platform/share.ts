// 把文字交给使用者自己带走：存成文件、复制到剪贴板。都不经过网络。

/** 文件开头带上 BOM（字节顺序标记），Windows 记事本和 Excel 才认得出是 UTF-8。 */
export function saveTextFile(name: string, text: string, mime = 'text/plain;charset=utf-8'): void {
  const url = URL.createObjectURL(new Blob(['\uFEFF', text], { type: mime }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.appendChild(link)
  link.click()
  link.remove()
  // 马上回收的话，有的浏览器还没来得及开始下载
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** 复制到剪贴板。浏览器不允许时返回 false，由界面提示改用「存成文件」。 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* 本地打开的文件不一定允许，换老办法再试一次 */
  }
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    return ok
  } catch {
    return false
  }
}

/** 表格软件（Excel、WPS）能直接打开的一格：带逗号、引号或换行的内容用引号包起来 */
export function csvCell(value: string | number): string {
  const s = String(value)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
