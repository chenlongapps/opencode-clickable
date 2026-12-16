import type { Plugin } from "@opencode/plugin/tui"
import type { Kind } from "./hit.ts"
import type { services } from "./menu-host.ts"

export type Action = { title: string; run?: () => void }
type Provider = (c: Plugin.Context, host: ReturnType<typeof services>) => Action[]
const mark = (title: string, current: boolean) => current ? "✓ " + title : title
const valid = (value: string) => typeof value === "string" && !!value.trim() && !/[\x00-\x1f\x7f]/.test(value)

export const menus: Record<Kind, Provider> = {
  variant(c) {
    const api = c.ui.model.variant
    if (typeof api?.list !== "function" || typeof api.set !== "function") return []
    const current = c.ui.model.current()?.variant
    const ids = api.list()
    if (!ids.length || !ids.every(valid) || new Set(ids).size !== ids.length || !current || !ids.includes(current)) return []
    return [
      { title: mark("Default", current === "default"), run: () => api.set(undefined) },
      ...ids.filter(id => id !== "default").map(id => ({
        title: mark(id, id === current), run: () => api.set(id),
      })),
    ]
  },
  agent(c, { agents }) {
    if (!agents) return []
    const ids = agents.list()
    const current = agents.current()
    const available = c.data.location.agent.list(c.location)?.filter(a => !a.hidden && a.mode !== "subagent")
    if (!current || !ids.every(valid) || new Set(ids).size !== ids.length ||
        available?.length !== ids.length || !ids.every((id, i) => available[i].id === id)) return []
    return ids.map(id => ({ title: mark(id, current === id), run: () => agents.select(id) }))
  },
  model(c, { models, copy }) {
    const current = c.ui.model.current()
    if (!current) return []
    const actions: Action[] = [{ title: "Switch model", run: () => c.keymap.dispatch("model.list") }]
    if (copy && typeof c.ui.toast?.show === "function" && valid(current.modelID)) actions.push({ title: "Copy model ID", run: () => {
      void copy(current.modelID).then(
        () => c.ui.toast.show({ message: "Model ID copied to clipboard", variant: "info" }),
        () => c.ui.toast.show({ message: "Could not copy model ID", variant: "error" }),
      )
    } })
    const selected = models?.current()
    if (!models || selected?.modelID !== current.modelID || selected.providerID !== current.providerID) return actions
    const catalog = c.data.location.model.list(c.location)
    const recent: Action[] = []
    for (const { providerID, modelID } of models.recent()) {
      const matches = catalog?.filter(m => m.providerID === providerID && m.id === modelID)
      if (matches?.length !== 1 || !valid(matches[0].name) || !valid(providerID)) continue
      recent.push({
        title: mark(matches[0].name + " · " + providerID, providerID === current.providerID && modelID === current.modelID),
        run: () => models.select({ providerID, modelID }),
      })
    }
    return [...actions, { title: "Recent models" }, ...(recent.length ? recent : [{ title: "No recent models" }])]
  },
}
