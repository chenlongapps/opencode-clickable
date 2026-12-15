import assert from "node:assert/strict"
import test from "node:test"
import { painted, type Frame } from "../src/core/frame.ts"

test("wide glyphs occupy two clickable cells, spaces and separators are inert", () => {
  const frame: Frame = {
    withResolvedChars(_, read) {
      return read(new TextEncoder().encode("·模 "), { width: 4, height: 1 }, Uint8Array.of(2, 3, 0, 1))
    },
  }
  const label = { screenX: 1, width: 3, plainText: "模" }
  assert.equal(painted(frame, label, 1, 0), true)
  assert.equal(painted(frame, label, 2, 0), true)
  assert.equal(painted(frame, label, 3, 0), false)
  assert.equal(painted(frame, { ...label, plainText: "旧" }, 1, 0), false)
  assert.equal(painted(frame, { screenX: 0, width: 1, plainText: "·" }, 0, 0), false)
})
