import sharp from 'sharp'

const crc32 = (bytes, from, to) => {
  let crc = 0xffffffff
  for (let i = from; i < to; i++) {
    crc ^= bytes[i]
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  }
  return (crc ^ 0xffffffff) >>> 0
}
const writeU32 = (bytes, offset, value) => {
  bytes[offset] = value >>> 24
  bytes[offset + 1] = value >>> 16
  bytes[offset + 2] = value >>> 8
  bytes[offset + 3] = value
}
const pngChunk = (name, payload) => {
  const bytes = new Uint8Array(12 + payload.length)
  writeU32(bytes, 0, payload.length)
  bytes.set(new TextEncoder().encode(name), 4)
  bytes.set(payload, 8)
  writeU32(bytes, 8 + payload.length, crc32(bytes, 4, 8 + payload.length))
  return bytes
}
const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, part) => n + part.length, 0))
  let offset = 0
  for (const part of parts) { out.set(part, offset); offset += part.length }
  return out
}

const exif = { IFD0: { ImageDescription: 'fixture private metadata' } }
const xmp = Buffer.from('<x:xmpmeta xmlns:x="adobe:ns:meta/">fixture private metadata</x:xmpmeta>')
const source = sharp({ create: { width: 3, height: 2, channels: 4, background: { r: 20, g: 120, b: 220, alpha: 1 } } })
const pngWithMetadata = new Uint8Array(await source.clone().png().withMetadata({ exif, xmp }).toBuffer())
let idatOffset = 8
while (String.fromCharCode(...pngWithMetadata.subarray(idatOffset + 4, idatOffset + 8)) !== 'IDAT') {
  idatOffset += 12 + ((pngWithMetadata[idatOffset] * 0x1000000) + (pngWithMetadata[idatOffset + 1] << 16) + (pngWithMetadata[idatOffset + 2] << 8) + pngWithMetadata[idatOffset + 3])
}
const text = new TextEncoder().encode('Comment\\0fixture private metadata')
export const PNG = concat(pngWithMetadata.slice(0, idatOffset), pngChunk('tEXt', text), pngWithMetadata.slice(idatOffset))
export const JPG = new Uint8Array(await source.clone().jpeg().withMetadata({ exif, xmp }).toBuffer())
export const WEBP = new Uint8Array(await source.clone().webp().withMetadata({ exif, xmp }).toBuffer())

export const TRUNCATED_PNG = PNG.slice(0, -5)
export const TRAILING_PNG = concat(PNG, new Uint8Array([0]))

// Keep PNG chunk CRCs valid while damaging compressed image data, so the decoder must reject it.
export const CORRUPT_PNG = PNG.slice()
for (let i = 8; i + 12 < CORRUPT_PNG.length;) {
  const length = ((CORRUPT_PNG[i] * 0x1000000) + (CORRUPT_PNG[i + 1] << 16) + (CORRUPT_PNG[i + 2] << 8) + CORRUPT_PNG[i + 3]) >>> 0
  const name = String.fromCharCode(...CORRUPT_PNG.subarray(i + 4, i + 8))
  if (name === 'IDAT' && length > 4) {
    CORRUPT_PNG[i + 8 + Math.floor(length / 2)] ^= 0xff
    writeU32(CORRUPT_PNG, i + 8 + length, crc32(CORRUPT_PNG, i + 4, i + 8 + length))
    break
  }
  i += 12 + length
}

// Add valid APNG control chunks around the first frame; the service rejects animation before decoding.
const ihdrEnd = 8 + 12 + 13
const actl = new Uint8Array(8)
writeU32(actl, 0, 2)
writeU32(actl, 4, 0)
const fctl = new Uint8Array(26)
writeU32(fctl, 0, 0)
writeU32(fctl, 4, 3)
writeU32(fctl, 8, 2)
export const ANIMATED_PNG = concat(PNG.slice(0, ihdrEnd), pngChunk('acTL', actl), pngChunk('fcTL', fctl), PNG.slice(ihdrEnd))

const overEdge = await sharp({ create: { width: 4097, height: 1, channels: 3, background: 'white' } }).png().toBuffer()
export const OVER_EDGE_PNG = new Uint8Array(overEdge)
const overPixels = await sharp({ create: { width: 4096, height: 4096, channels: 3, background: 'white' } }).png().toBuffer()
export const OVER_PIXELS_PNG = new Uint8Array(overPixels)

// Insert an MPF APP2 segment (Multi-Picture Format) into an otherwise valid JPEG.
const mpfData = new Uint8Array([0x4d, 0x50, 0x46, 0, 0, 0, 0, 0])
const mpf = new Uint8Array(4 + mpfData.length)
mpf[0] = 0xff; mpf[1] = 0xe2; mpf[2] = 0; mpf[3] = mpfData.length + 2
mpf.set(mpfData, 4)
export const MULTI_PICTURE_JPG = concat(JPG.slice(0, 2), mpf, JPG.slice(2))
