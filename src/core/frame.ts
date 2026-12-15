export interface Label {
  screenX: number
  width: number
  plainText?: string
}

// Read byte lengths while the native buffer lease is alive. Continuation cells
// have zero bytes. Decode only the intersected node, never search the screen.
export interface Frame {
  withResolvedChars(
    options: { addLineBreaks: false; cellLengths: true },
    read: (bytes: Uint8Array, size: { width: number; height: number }, lengths: Uint8Array) => boolean,
  ): boolean
}

export function painted(frame: Frame, n: Label, x: number, y: number) {
  return frame.withResolvedChars(
    { addLineBreaks: false, cellLengths: true },
    (bytes, { width, height }, lengths) => {
      if (lengths.length !== width * height || y < 0 || y >= height || n.screenX < 0 || n.screenX + n.width > width) return false
      const start = y * width + n.screenX
      let offset = 0
      for (let i = 0; i < start; i++) offset += lengths[i]
      const decode = new TextDecoder()
      let text = "",
        glyph = "",
        hit = ""
      for (let i = 0; i < n.width; i++) {
        const len = lengths[start + i]
        if (len) {
          glyph = decode.decode(bytes.subarray(offset, offset + len))
          offset += len
          text += glyph
        }
        if (n.screenX + i === x) hit = glyph
      }
      return text.trimEnd() === n.plainText?.trimEnd() && !!hit.trim() && hit !== "·"
    },
  )
}
