import assert from "node:assert/strict"
import test from "node:test"
import type { Plugin } from "@opencode/plugin/tui"
import { placement, segments } from "../src/ui/popover.ts"
import { identify } from "../src/ui/hit.ts"
import { breakdown, categories, contextWindow, currentRequest, sources } from "../src/core/context.ts"

const model = { id: "m", providerID: "p" }
const tokens = { input: 70, output: 15, reasoning: 4, cache: { read: 10, write: 2 } }
const user = { id: "a", type: "user", time: { created: 40 } }
const answer = { id: "b", type: "assistant", model, tokens, time: { created: 50, completed: 70 } }
const read = (messages: unknown[], boundary?: string) =>
  currentRequest(messages as Parameters<typeof currentRequest>[0], boundary)

test("native usage stops at completed compaction and excludes the reverted suffix", () => {
  const compact = { id: "c", type: "compaction", status: "completed", time: { created: 75 } }
  const latest = { ...answer, id: "d", tokens: { ...tokens, input: 5 } }
  for (const status of ["running", "failed"]) {
    assert.equal(read([answer, { ...compact, status }])?.used, 101)
  }
  const history = [user, answer, compact, latest]
  assert.equal(read(history)?.used, 36)
  assert.equal(read(history, "d"), undefined)
  assert.equal(read(history, "c")?.used, 101)
  assert.equal(read(history, "missing"), undefined)
  assert.equal(read([]), undefined)
})

test("in-flight messages without usage preserve the report, incomplete or zero reports hide it", () => {
  const stream = { ...answer, id: "c", tokens: undefined }
  assert.equal(read([answer, stream])?.used, 101)
  for (const invalid of [{ ...tokens, cache: {} }, { ...tokens, input: NaN },
    { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } }]) {
    assert.equal(read([answer, { ...stream, tokens: invalid }]), undefined)
  }
})

function host(limit?: number) {
  return {
    data: {
      session: { get: () => ({ location: "here" }), message: { list: () => [user, answer] } },
      location: { model: { list: () => [
        { ...model, id: "new", limit: { context: 8000 } },
        { ...model, name: "Reported", limit: { context: limit } },
      ] } },
    },
    ui: { model: { current: () => ({ modelID: "new", providerID: "p" }) } },
  } as unknown as Plugin.Context
}

test("the reporting model owns the limit even after selection changes, percentages can exceed 100", () => {
  const result = contextWindow(host(100), "session")
  assert.equal(result?.name, "Reported")
  assert.equal(result?.percent, 101)
  assert.equal(result?.remaining, 0)
  assert.equal(contextWindow(host(), "session"), undefined)
})

const estimate = { model: "p/m", capturedAt: 48, tokens: Object.fromEntries(categories.map((k, i) => [k, i])) }
test("only complete estimates inside the request interval use their own denominator", () => {
  const request = read([user, answer])!
  const rows = breakdown(estimate, request)!
  assert.deepEqual(rows.map(r => r.label), categories)
  assert.equal(rows[3].percent, 20)
  for (const bad of [{ capturedAt: 39 }, { capturedAt: 71 }, { model: "other/m" }, { tokens: {} },
    { tokens: { ...estimate.tokens, Other: -1 } }, { tokens: Object.fromEntries(categories.map(k => [k, 0])) }]) {
    assert.equal(breakdown({ ...estimate, ...bad }, request), undefined)
  }
  assert.equal(breakdown(estimate, read([answer])!), undefined)
})

test("optional RPC scopes reads to the session and ignores late replies after abort", async () => {
  const c = host(100)
  const request = contextWindow(c, "s")!
  const controller = new AbortController()
  assert.equal(await sources(c, "s", request, controller.signal), undefined)
  Object.assign(c, { client: { rpc: ({ id }: { id: string }) => ({
    latest: async (input: object, options: object) => {
      assert.equal(id, "opencode-token-usage.context")
      assert.deepEqual(input, { sessionID: "s" })
      assert.deepEqual(options, { location: "here", signal: controller.signal })
      return { estimate }
    },
  }) } })
  assert.equal((await sources(c, "s", request, controller.signal))?.length, 6)
  const pending = sources(c, "s", request, controller.signal)
  controller.abort()
  assert.equal(await pending, undefined)
})

function tree() {
  let id = 0
  type Node = {
    id: string; plainText: string; num: number; screenX: number; screenY: number
    width: number; height: number; visible: boolean; isDestroyed: boolean
    parent?: Node; children: Node[]; getChildren(): Node[]; add(...children: Node[]): void
  }
  function node(plainText = "", screenY = 0): Node {
    const result: Node = {
      id: "", plainText, screenX: 0, screenY, width: 32, height: 1, visible: true, isDestroyed: false,
      num: ++id,
      children: [],
      getChildren() { return this.children },
      add(...children) {
        this.children.push(...children)
        for (const child of children) child.parent = this
      },
    }
    return result
  }
  const root = node()
  const pane = node()
  pane.id = "session-pane"
  const wrapper = node()
  root.add(pane, wrapper)
  const panel = node()
  wrapper.add(panel)
  const scroll = Object.assign(node(), { scrollBy() {}, height: 4 })
  panel.add(node(), scroll, node())
  const list = node()
  scroll.add(list)
  const section = node()
  list.add(section)
  const label = node("15% used", 2)
  section.add(node("Context"), node("1,234 tokens", 1), label)
  const editor = node()
  const prompt = node()
  const body = node()
  const input = node()
  pane.add(prompt)
  body.add(input)
  input.add(editor)
  const footer = node("", 3)
  prompt.add(body, node(), footer)
  const group = node()
  footer.add(node(), group, node())
  const status = node(" · 1.2K (15%) · $1.23", 3)
  group.add(status)
  const renderer = {
    root, width: 32, height: 4, currentFocusedEditor: editor as typeof editor | undefined,
    hitTest: (_: number, y: number) => y === 2 ? label.num : status.num,
    currentRenderBuffer: {
      withResolvedChars(_: unknown, read: (bytes: Uint8Array, size: object, lengths: Uint8Array) => boolean) {
        const text = " ".repeat(64) + "15% used".padEnd(32) + status.plainText.padEnd(32)
        return read(Buffer.from(text), renderer, Uint8Array.from([...text], ch => Buffer.byteLength(ch)))
      },
    },
  }
  const c = {
    renderer, keymap: { mode: { current: () => "base" } },
    ui: { model: { current: () => model }, router: { current: () => ({ type: "session", sessionID: "s" }) },
      dialog: { show() {} } },
  } as unknown as Plugin.Context
  const hit = (n: typeof label, x: number) => identify(c, x, n.screenY, n as unknown as Plugin.Context["renderer"]["root"])
  return { renderer, section, list, label, status, hit, scroll, pane }
}

test("sidebar requires the visible native section and matching frame, independently of editor focus", () => {
  const { renderer, section, list, label, hit, scroll } = tree()
  renderer.currentFocusedEditor = undefined
  assert.equal(hit(label, 2)?.kind, "context")
  assert.equal(hit(label, 4), undefined)
  scroll.visible = false
  assert.equal(hit(label, 2), undefined)
  scroll.visible = true
  assert.equal(hit(label, 1)?.kind, "context")
  list.children.unshift(section.children[0])
  assert.equal(hit(label, 2), undefined)
  list.children.shift()
  label.plainText = "25% used"
  assert.equal(hit(label, 2), undefined)
  label.plainText = "15% used"
  renderer.hitTest = () => 900
  assert.equal(hit(label, 2), undefined)
})

test("only the footer percentage is actionable, excluding cost, tokens and lookalike message text", () => {
  const { hit, status, renderer, pane } = tree()
  for (let x = 0; x < status.plainText.length; x++)
    assert.equal(hit(status, x)?.kind, x >= 9 && x <= 11 ? "context" : undefined)
  status.parent!.parent!.parent = pane
  renderer.currentFocusedEditor = undefined
  assert.equal(hit(status, 10), undefined)
})

test("popover follows percentage cells and flips at terminal edges", () => {
  const footer = { x: 80, y: 25, width: 3, sidebar: false }
  assert.deepEqual(placement(100, 30, footer, 13, 28),
    { width: 28, height: 13, left: 55, top: 11, dx: 0, dy: 1 })
  const side = { ...footer, sidebar: true, y: 4 }
  assert.deepEqual(placement(100, 30, side, 13, 34),
    { width: 34, height: 13, left: 45, top: 4, dx: 1, dy: 0 })
  assert.equal(placement(100, 30, { ...side, x: 2 }, 13, 34)?.left, 6)
  assert.equal(placement(100, 30, { ...footer, y: 1 }, 13, 34)?.top, 3)
  for (const cols of [8, 25, 38, 120]) for (const lines of [2, 11, 40]) {
    for (const x of [0, cols - 3]) for (const y of [0, lines - 1]) for (const sidebar of [true, false]) {
      const rect = placement(cols, lines, { x, y, width: 3, sidebar }, 13, 34)!
      assert.ok(rect.left >= 0 && rect.top >= 0 && rect.left + rect.width <= cols && rect.top + rect.height <= lines)
      assert.ok(rect.top + rect.height < y || rect.top > y + 1 || rect.left + rect.width < x || rect.left > x + 3)
    }
  }
})

test("stacked breakdown apportions whole cells by largest remainder", () => {
  assert.deepEqual(segments([0, 25, 50, 25, 0, 0], 8), [0, 2, 4, 2, 0, 0])
  assert.deepEqual(segments([4999, 2, 4999, 0, 0, 0], 9), [5, 0, 4, 0, 0, 0])
  assert.deepEqual(segments([2, 3806, 682, 314, 0, 0], 46), [0, 36, 7, 3, 0, 0])
  assert.deepEqual(segments([75475, 3833, 772, 564, 419, 36134], 40), [26, 1, 0, 0, 0, 13])
  for (let width = 1; width <= 50; width++) {
    const parts = segments(Array(6).fill(1), width)
    assert.equal(parts.reduce((a, b) => a + b), width)
    assert.ok(Math.max(...parts) - Math.min(...parts) <= 1)
  }
})
