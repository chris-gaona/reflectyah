// Removes metadata segments from a JPEG without touching the image data. Drops APP1 to APP15 (EXIF,
// XMP, ICC profiles, and vendor data) and COM comments. Keeps the JFIF header, quantization and
// Huffman tables, and everything from the start of the scan onwards, byte for byte.
export function stripJpegMetadata(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    throw new Error('Not a JPEG')
  }

  const kept: Uint8Array[] = [bytes.subarray(0, 2)]
  let pos = 2

  while (pos < bytes.length) {
    if (bytes[pos] !== 0xff) {
      throw new Error('Malformed JPEG: expected a marker')
    }

    // A marker can be preceded by fill bytes (0xFF). Skip them one at a time.
    if (bytes[pos + 1] === 0xff) {
      pos += 1
      continue
    }

    const marker = bytes[pos + 1]

    // End of image. Anything after it is not part of the picture.
    if (marker === 0xd9) {
      kept.push(bytes.subarray(pos, pos + 2))
      break
    }

    // Start of scan. The entropy-coded image data runs to the end of the file, so copy it all.
    if (marker === 0xda) {
      kept.push(bytes.subarray(pos))
      break
    }

    // Standalone markers have no length: restart markers and the temporary marker.
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      kept.push(bytes.subarray(pos, pos + 2))
      pos += 2
      continue
    }

    if (pos + 4 > bytes.length) {
      throw new Error('Malformed JPEG: truncated segment')
    }

    // The length counts itself (two bytes) but not the marker.
    const length = (bytes[pos + 2] << 8) | bytes[pos + 3]
    const end = pos + 2 + length

    if (length < 2 || end > bytes.length) {
      throw new Error('Malformed JPEG: bad segment length')
    }

    const isMetadata = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe

    if (!isMetadata) {
      kept.push(bytes.subarray(pos, end))
    }

    pos = end
  }

  const total = kept.reduce((sum, part) => sum + part.length, 0)
  const out = new Uint8Array(total)
  let offset = 0

  for (const part of kept) {
    out.set(part, offset)
    offset += part.length
  }

  return out
}
