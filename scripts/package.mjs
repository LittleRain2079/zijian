// 把构建产物 dist/index.html 和使用说明打成 release/zijian-<version>-html.zip。
// 发布包必须和 dist 里那一个文件保持一致，所以每次构建完都跑一遍：
//   npm run build && npm run package
// 打包后会自己解开 zip 逐个核对字节和 SHA-256，不一致就报错退出。
// 不依赖第三方库：deflate 用 node:zlib，zip 结构按规范手写（文件名用 UTF-8 标记）。

import { readFileSync, writeFileSync, mkdirSync, statSync, existsSync } from 'node:fs'
import { deflateRawSync, inflateRawSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const distFile = join(root, 'dist', 'index.html')
const guideFile = join(root, 'release', '使用说明.txt')
const zipFile = join(root, 'release', `zijian-${pkg.version}-html.zip`)

// zip 里的文件名 → 源文件；zijian.html 就是构建产物改个名字
const entries = [
  { name: 'zijian.html', file: distFile },
  { name: '使用说明.txt', file: guideFile },
]

const crcTable = new Uint32Array(256)
for (let n = 0; n < 256; n++) {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  crcTable[n] = c >>> 0
}

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

// zip 里存的是 DOS 的日期时间（秒只有 2 秒精度），用源文件的修改时间
function dosDateTime(date) {
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1)
  const day = date.getDate()
  const month = date.getMonth() + 1
  const year = Math.max(1980, date.getFullYear()) - 1980
  return { time, date: (year << 9) | (month << 5) | day }
}

function makeZip(files) {
  const local = []
  const central = []
  let offset = 0

  for (const { name, data, mtime } of files) {
    const nameBuf = Buffer.from(name, 'utf8')
    const deflated = deflateRawSync(data, { level: 9 })
    const crc = crc32(data)
    const { time, date } = dosDateTime(mtime)

    const header = Buffer.alloc(30)
    header.writeUInt32LE(0x04034b50, 0) // 本地文件头签名
    header.writeUInt16LE(20, 4) // 解压所需版本 2.0
    header.writeUInt16LE(0x0800, 6) // 文件名按 UTF-8 解释
    header.writeUInt16LE(8, 8) // deflate
    header.writeUInt16LE(time, 10)
    header.writeUInt16LE(date, 12)
    header.writeUInt32LE(crc, 14)
    header.writeUInt32LE(deflated.length, 18)
    header.writeUInt32LE(data.length, 22)
    header.writeUInt16LE(nameBuf.length, 26)
    header.writeUInt16LE(0, 28)
    local.push(header, nameBuf, deflated)

    const cd = Buffer.alloc(46)
    cd.writeUInt32LE(0x02014b50, 0) // 中央目录项签名
    cd.writeUInt16LE(20, 4)
    cd.writeUInt16LE(20, 6)
    cd.writeUInt16LE(0x0800, 8)
    cd.writeUInt16LE(8, 10)
    cd.writeUInt16LE(time, 12)
    cd.writeUInt16LE(date, 14)
    cd.writeUInt32LE(crc, 16)
    cd.writeUInt32LE(deflated.length, 20)
    cd.writeUInt32LE(data.length, 24)
    cd.writeUInt16LE(nameBuf.length, 28)
    cd.writeUInt32LE(offset, 42)
    central.push(cd, nameBuf)

    offset += header.length + nameBuf.length + deflated.length
  }

  const centralBuf = Buffer.concat(central)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0) // 中央目录结尾
  end.writeUInt16LE(files.length, 8)
  end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(centralBuf.length, 12)
  end.writeUInt32LE(offset, 16)

  return Buffer.concat([...local, centralBuf, end])
}

// 把生成的 zip 再读回来，确保写进去的字节和源文件一致
function readZip(buffer) {
  let eocd = -1
  for (let i = buffer.length - 22; i >= 0; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new Error('生成的 zip 里找不到中央目录结尾')

  const count = buffer.readUInt16LE(eocd + 10)
  let p = buffer.readUInt32LE(eocd + 16)
  const out = new Map()
  for (let i = 0; i < count; i++) {
    if (buffer.readUInt32LE(p) !== 0x02014b50) throw new Error('生成的 zip 中央目录损坏')
    const method = buffer.readUInt16LE(p + 10)
    const csize = buffer.readUInt32LE(p + 20)
    const nameLen = buffer.readUInt16LE(p + 28)
    const extraLen = buffer.readUInt16LE(p + 30)
    const commentLen = buffer.readUInt16LE(p + 32)
    const name = buffer.toString('utf8', p + 46, p + 46 + nameLen)
    const localOffset = buffer.readUInt32LE(p + 42)
    if (buffer.readUInt32LE(localOffset) !== 0x04034b50) throw new Error(`生成的 zip 里 ${name} 的本地文件头损坏`)
    const dataStart =
      localOffset + 30 + buffer.readUInt16LE(localOffset + 26) + buffer.readUInt16LE(localOffset + 28)
    const raw = buffer.subarray(dataStart, dataStart + csize)
    out.set(name, method === 8 ? inflateRawSync(raw) : Buffer.from(raw))
    p += 46 + nameLen + extraLen + commentLen
  }
  return out
}

const sha = (buf) => createHash('sha256').update(buf).digest('hex')

if (!existsSync(distFile)) throw new Error('找不到 dist/index.html，请先运行 npm run build')
if (!existsSync(guideFile)) throw new Error(`找不到 ${guideFile}`)

const files = entries.map(({ name, file }) => ({
  name,
  file,
  data: readFileSync(file),
  mtime: statSync(file).mtime,
}))
for (const f of files) {
  if (f.data.length === 0) throw new Error(`${f.file} 是空文件`)
}

mkdirSync(dirname(zipFile), { recursive: true })
writeFileSync(zipFile, makeZip(files))

// 核对：解开 zip，逐个条目和源文件比长度与 SHA-256
const archived = readZip(readFileSync(zipFile))
let failed = false
for (const { name, file, data } of files) {
  const got = archived.get(name)
  if (!got) {
    console.error(`✗ zip 里缺少 ${name}`)
    failed = true
    continue
  }
  const same = got.equals(data) && sha(got) === sha(data)
  if (!same) failed = true
  console.log(
    `${same ? '✓' : '✗'} ${name.padEnd(12)} ${String(got.length).padStart(7)} B  sha256 ${sha(got)}` +
      (same ? '' : `\n  ≠ ${file}`),
  )
}
if (failed) throw new Error('zip 内容和源文件不一致')

console.log(`已生成 ${zipFile}`)
