import { deflateSync } from 'node:zlib'

/**
 * A PNG whose header claims `width` × `height` and carries almost no pixel data: only its size is real. It stands for the
 * "30,000 × 30,000" image of AC-V-03, which would take gigabytes to build for real (NFR-17: decoded with a pixel limit).
 */
export function headerOnlyPng(width: number, height: number): Buffer {
  const crc = (buf: Buffer) => {
    let c = ~0
    for (const byte of buf) {
      c ^= byte
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
    }
    const out = Buffer.alloc(4)
    out.writeUInt32BE(~c >>> 0)
    return out
  }
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4)
    len.writeUInt32BE(data.length)
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
    return Buffer.concat([len, body, crc(body)])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 2 // truecolour
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.alloc(1))), chunk('IEND', Buffer.alloc(0))])
}
