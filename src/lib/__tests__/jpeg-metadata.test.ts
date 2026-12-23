import { stripJpegMetadata } from '../jpeg-metadata'

// Builds a JPEG-shaped byte array: SOI, the given segments, a scan with image data, then EOI.
function segment(marker: number, payload: number[]): number[] {
  const length = payload.length + 2
  return [0xff, marker, length >> 8, length & 0xff, ...payload]
}

const SCAN_DATA = [0x12, 0xff, 0x00, 0x34, 0x56]

function buildJpeg(parts: number[][]): Uint8Array {
  const scan = [0xff, 0xda, 0x00, 0x04, 0x01, 0x01, 0x00, 0x00, ...SCAN_DATA]

  return new Uint8Array([0xff, 0xd8, ...parts.flat(), ...scan, 0xff, 0xd9])
}

const JFIF = segment(0xe0, [0x4a, 0x46, 0x49, 0x46, 0x00])
const EXIF = segment(
  0xe1,
  [0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x47, 0x50, 0x53],
)
const XMP = segment(0xe1, [0x68, 0x74, 0x74, 0x70, 0x3a, 0x2f, 0x2f])
const ICC = segment(0xe2, [0x49, 0x43, 0x43])
const COMMENT = segment(0xfe, [0x68, 0x69])
const QUANT = segment(0xdb, [0x00, 0x01, 0x02])

describe('stripJpegMetadata', () => {
  it('removes EXIF, XMP, ICC, and comment segments', () => {
    const input = buildJpeg([JFIF, EXIF, XMP, ICC, COMMENT, QUANT])

    const out = stripJpegMetadata(input)

    expect(Array.from(out)).toEqual(Array.from(buildJpeg([JFIF, QUANT])))
  })

  it('keeps the JFIF header and quantization tables', () => {
    const out = stripJpegMetadata(buildJpeg([JFIF, EXIF, QUANT]))

    expect(out[0]).toBe(0xff)
    expect(out[1]).toBe(0xd8)
    expect(Array.from(out.subarray(2, 2 + JFIF.length))).toEqual(JFIF)
  })

  it('copies the scan data and end marker byte for byte', () => {
    const input = buildJpeg([EXIF, QUANT])

    const out = stripJpegMetadata(input)

    const tail = Array.from(
      out.subarray(out.length - (8 + SCAN_DATA.length + 2)),
    )
    expect(tail).toEqual([
      0xff,
      0xda,
      0x00,
      0x04,
      0x01,
      0x01,
      0x00,
      0x00,
      ...SCAN_DATA,
      0xff,
      0xd9,
    ])
  })

  it('returns the same bytes when there is no metadata', () => {
    const input = buildJpeg([JFIF, QUANT])

    expect(Array.from(stripJpegMetadata(input))).toEqual(Array.from(input))
  })

  it('rejects data that is not a JPEG', () => {
    expect(() =>
      stripJpegMetadata(new Uint8Array([0x89, 0x50, 0x4e, 0x47])),
    ).toThrow('Not a JPEG')
  })

  it('rejects a segment whose length runs past the end', () => {
    const truncated = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x00, 0xff, 0x01])

    expect(() => stripJpegMetadata(truncated)).toThrow('bad segment length')
  })
})
