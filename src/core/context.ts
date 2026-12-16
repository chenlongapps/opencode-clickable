import type { Plugin } from "@opencode/plugin/tui"

export const categories = ["Messages", "System Tools", "System Prompt", "Skills", "MCP Tools", "Other"] as const
type Messages = ReturnType<Plugin.Context["data"]["session"]["message"]["list"]>
const count = (n: unknown): n is number => Number.isSafeInteger(n) && Number(n) >= 0

// Match @opencode/client/solid lastAssistantWithUsage, including an unloaded revert boundary.
export function currentRequest(messages: Messages, boundary?: string) {
  const end = boundary ? messages.findIndex(m => m.id === boundary) : messages.length
  for (let i = end - 1; i >= 0; i--) {
    const m = messages[i]
    if (m.type === "compaction" && m.status === "completed") return
    if (m.type !== "assistant" || m.tokens === undefined) continue
    const t = m.tokens
    const parts = [t.input, t.output, t.reasoning, t.cache?.read, t.cache?.write]
    if (!parts.every(count)) return
    const used = parts.reduce((sum, n) => sum + n, 0)
    if (!count(used) || !used) return
    // The context hook runs before the assistant record is created.
    const previous = messages[i - 1]
    const start = previous?.type === "assistant" ? previous.time.completed : previous?.time.created
    return { id: m.id, model: m.model, used, start, end: m.time.completed ?? m.time.firstToken }
  }
}

export function contextWindow(c: Plugin.Context, sessionID: string) {
  const session = c.data.session.get(sessionID)
  if (!session) return
  const request = currentRequest(c.data.session.message.list(sessionID), session.revert?.messageID)
  if (!request) return
  const { model, used } = request
  const info = c.data.location.model.list(session.location)?.find(m => m.providerID === model.providerID && m.id === model.id)
  const limit = info?.limit?.context
  if (!count(limit) || !limit) return
  return { ...request, location: session.location, name: info?.name || model.id, limit,
    percent: used / limit * 100, remaining: Math.max(0, limit - used) }
}

type Request = NonNullable<ReturnType<typeof currentRequest>>
export function breakdown(value: unknown, request: Request) {
  if (!value || typeof value !== "object") return
  const { model, capturedAt, tokens } = value as Record<string, unknown>
  if (model !== request.model.providerID + "/" + request.model.id || !count(capturedAt) ||
      !count(request.start) || !count(request.end) || capturedAt < request.start || capturedAt > request.end ||
      !tokens || typeof tokens !== "object" || Object.keys(tokens).length !== categories.length) return
  const values = categories.map(label => (tokens as Record<string, unknown>)[label])
  if (!values.every(count)) return
  const total = values.reduce((sum, n) => sum + n, 0)
  if (!count(total) || !total) return
  return categories.map((label, i) => ({ label, tokens: values[i], percent: values[i] / total * 100 }))
}

// Only the read method of opencode-token-usage.context is needed. Validate the untrusted output above.
const rpc = {
  id: "opencode-token-usage.context", events: {},
  methods: { latest: {
    input: { type: "object", properties: { sessionID: { type: "string" } }, required: ["sessionID"] },
    output: { type: "object", properties: { estimate: {} }, required: ["estimate"] },
  } },
} as const

export async function sources(c: Plugin.Context, sessionID: string,
  request: NonNullable<ReturnType<typeof contextWindow>>, signal: AbortSignal) {
  try {
    const result = await c.client.rpc(rpc).latest({ sessionID }, { location: request.location, signal })
    if (!signal.aborted && result && typeof result === "object" && "estimate" in result)
      return breakdown(result.estimate, request)
  } catch { /* Optional server plugin or RPC unavailable. */ }
}
