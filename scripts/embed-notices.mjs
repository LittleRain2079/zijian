// 构建之后，把第三方许可声明附进单文件 HTML。
// React、pinyin-pro 等是 MIT 许可，分发时必须带上版权和许可声明；产物只有一个文件，所以直接写在文件里。
// 运行：npm run build（会自动调用）

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const target = resolve(root, 'dist', 'index.html')
const notices = readFileSync(resolve(root, 'THIRD_PARTY_NOTICES.md'), 'utf8').trim()

if (/<\/script/i.test(notices)) throw new Error('THIRD_PARTY_NOTICES.md 里不能出现 </script')

const html = readFileSync(target, 'utf8')
if (html.includes('id="third-party-notices"')) throw new Error('dist/index.html 里已经附过许可声明了')

// type="text/plain" 的 script 不会被执行，也不会显示，只是跟着文件一起走
const block = `<script type="text/plain" id="third-party-notices">\n${notices}\n</script>\n`
if (!html.includes('</body>')) throw new Error('dist/index.html 里找不到 </body>')
writeFileSync(target, html.replace('</body>', `${block}</body>`), 'utf8')
console.log('已把第三方许可声明附进 dist/index.html')
