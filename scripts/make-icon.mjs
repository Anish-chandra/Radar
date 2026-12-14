// Generates the original Radar app icon (radar scope) as build/icon.png.
// Pure Node: draws RGBA pixels and encodes a PNG with zlib.
import zlib from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SIZE = 512
const px = Buffer.alloc(SIZE * SIZE * 4)

const CX = SIZE / 2
const CY = SIZE / 2

function blend(x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= SIZE || y >= SIZE || a <= 0) return
  const i = (y * SIZE + x) * 4
  const da = px[i + 3] / 255
  const sa = Math.min(1, a)
  const oa = sa + da * (1 - sa)
  if (oa === 0) return
  px[i] = Math.round((r * sa + px[i] * da * (1 - sa)) / oa)
  px[i + 1] = Math.round((g * sa + px[i + 1] * da * (1 - sa)) / oa)
  px[i + 2] = Math.round((b * sa + px[i + 2] * da * (1 - sa)) / oa)
  px[i + 3] = Math.round(oa * 255)
}

function disc(cx, cy, radius, r, g, b, alpha = 1, feather = 1.5) {
  for (let y = Math.floor(cy - radius - 2); y <= cy + radius + 2; y++) {
    for (let x = Math.floor(cx - radius - 2); x <= cx + radius + 2; x++) {
      const d = Math.hypot(x - cx, y - cy)
      if (d <= radius) blend(x, y, r, g, b, alpha)
      else if (d <= radius + feather) blend(x, y, r, g, b, alpha * (1 - (d - radius) / feather))
    }
  }
}

function ring(cx, cy, radius, width, r, g, b, alpha) {
  const outer = radius + width / 2
  for (let y = Math.floor(cy - outer - 2); y <= cy + outer + 2; y++) {
    for (let x = Math.floor(cx - outer - 2); x <= cx + outer + 2; x++) {
      const d = Math.hypot(x - cx, y - cy)
      const edge = Math.abs(d - radius)
      if (edge <= width / 2) blend(x, y, r, g, b, alpha)
      else if (edge <= width / 2 + 1.2) blend(x, y, r, g, b, alpha * (1 - (edge - width / 2) / 1.2))
    }
  }
}

function line(x1, y1, x2, y2, width, r, g, b, alpha) {
  const steps = Math.ceil(Math.hypot(x2 - x1, y2 - y1) * 2)
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    disc(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, width / 2, r, g, b, alpha, 1)
  }
}

// Base scope
disc(CX, CY, 238, 16, 21, 28, 1, 2)
disc(CX, CY, 220, 12, 16, 22, 0.9, 2)

// Rings
ring(CX, CY, 76, 3, 74, 168, 255, 0.9)
ring(CX, CY, 140, 2.5, 74, 168, 255, 0.55)
ring(CX, CY, 196, 2.5, 74, 168, 255, 0.32)

// Crosshair
line(CX - 200, CY, CX + 200, CY, 1.5, 42, 52, 65, 0.85)
line(CX, CY - 200, CX, CY + 200, 1.5, 42, 52, 65, 0.85)

// Sweep wedge + line
for (let a = -55; a <= -20; a += 1) {
  const rad = (a * Math.PI) / 180
  line(CX, CY, CX + Math.cos(rad) * 200, CY + Math.sin(rad) * 200, 2.5, 124, 92, 255, 0.05)
}
line(CX, CY, CX + Math.cos((-20 * Math.PI) / 180) * 205, CY + Math.sin((-20 * Math.PI) / 180) * 205, 3, 124, 92, 255, 0.9)

// Blips
const angle = (32 * Math.PI) / 180
const bx = CX + Math.cos(angle) * 150
const by = CY + Math.sin(angle) * 150
disc(bx, by, 12, 61, 220, 151, 0.18)
disc(bx, by, 5.5, 61, 220, 151, 1)
disc(CX + Math.cos((150 * Math.PI) / 180) * 96, CY + Math.sin((150 * Math.PI) / 180) * 96, 4, 74, 168, 255, 0.9)

// Center hub
disc(CX, CY, 7, 74, 168, 255, 1)

// --- PNG encoding ---
const crcTable = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(buf) {
  let c = 0xffffffff
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const t = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])))
  return Buffer.concat([len, t, data, crc])
}

const ihdr = Buffer.alloc(13)
ihdr.writeUInt32BE(SIZE, 0)
ihdr.writeUInt32BE(SIZE, 4)
ihdr[8] = 8 // bit depth
ihdr[9] = 6 // RGBA
const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE)
for (let y = 0; y < SIZE; y++) {
  raw[y * (SIZE * 4 + 1)] = 0
  px.copy(raw, y * (SIZE * 4 + 1) + 1, y * SIZE * 4, (y + 1) * SIZE * 4)
}
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', ihdr),
  chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0))
])
mkdirSync(join(ROOT, 'build'), { recursive: true })
writeFileSync(join(ROOT, 'build', 'icon.png'), png)
console.log(`wrote build/icon.png (${SIZE}x${SIZE}, ${png.length} bytes)`)
