export interface Label {
  screenX: number
  width: number
  plainText?: string
}

// Read byte lengths while the native buffer lease is alive. Continuation cells
// have zero bytes. Decode only the intersected node, never search the screen.
const decoder = new TextDecoder("utf-8", { fatal: true })

export function painted(bytes: Uint8Array, width: number, height: number, lengths: Uint8Array,
  n: Label, x: number, y: number) {
  if (lengths.length !== width * height || y < 0 || y >= height || n.screenX < 0 || n.screenX + n.width > width) return false
  const start = y * width + n.screenX
  let offset = 0
  for (let i = 0; i < start; i++) offset += lengths[i]
  const begin = offset
  let glyph = offset, hit = offset, end = offset
  if (!lengths[start]) return false
  for (let i = 0; i < n.width; i++) {
    const len = lengths[start + i]
    if (len) glyph = offset
    offset += len
    if (n.screenX + i === x) {
      hit = glyph
      end = offset
    }
  }
  if (offset > bytes.length) return false
  const text = decoder.decode(bytes.subarray(begin, offset))
  const cell = decoder.decode(bytes.subarray(hit, end))
  return text.trimEnd() === n.plainText?.trimEnd() && !!cell.trim() && cell !== "·"
}
