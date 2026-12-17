import assert from "node:assert/strict"
import test from "node:test"
import { painted } from "../src/core/frame.ts"

test("wide cells, grapheme clusters, stale text and invalid lengths", () => {
  const bytes = Buffer.from("·模 é")
  assert.ok(painted(Buffer.from("a·b"), 3, 1, Uint8Array.of(1, 2, 1), { screenX: 0, width: 3, plainText: "a·b" }, 1, 0))
  const cells = Uint8Array.of(2, 3, 0, 1, 3)
  const label = { screenX: 1, width: 4, plainText: "模 é" }
  for (const x of [1, 2, 3, 4]) assert.equal(painted(bytes, 5, 1, cells, label, x, 0), true)
  assert.equal(painted(bytes, 5, 1, cells, { ...label, plainText: "旧" }, 1, 0), false)
  assert.equal(painted(bytes, 5, 1, cells, { screenX: 0, width: 1, plainText: "·" }, 0, 0), false)
  assert.equal(painted(bytes, 5, 1, cells.slice(1), label, 1, 0), false)
  assert.equal(painted(bytes.slice(0, 4), 5, 1, cells, label, 1, 0), false)
})

test("only spaces inside the visible label count, including before an ellipsis", () => {
  const bytes = Buffer.from("  模  é …  ")
  const cells = Uint8Array.of(1, 1, 3, 0, 1, 1, 3, 1, 3, 1, 1)
  const label = { screenX: 0, width: 11, plainText: "  模  é …" }
  for (let x = -1; x <= 11; x++) {
    assert.equal(painted(bytes, 11, 1, cells, label, x, 0), x >= 2 && x <= 8, String(x))
  }
})
