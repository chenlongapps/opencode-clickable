import type { Plugin } from "@opencode/plugin/tui"

type Context = Plugin.Context
type Model = { providerID: string; modelID: string }
interface Local {
  agent: {
    list(): readonly { id: string }[]
    current(): { id: string } | undefined
    set(id: string): void
  }
  model: {
    selection(): Model | undefined
    recent(): readonly Model[]
    set(model: Model, options: { recent: true }): void
  }
}
type Clipboard = { write(text: string): Promise<void> }

export const mode = "opencode-clickable.menu"

// Plugin API 2.5 creates keymap layers under the plugin host's Solid owner.
// Context keys are anonymous symbols. Never depend on their order or call
// arbitrary getters. Only accept unique matches for the host service shapes.
export function services(context: object | null) {
  const values = context ? Object.getOwnPropertySymbols(context)
    .map(key => Object.getOwnPropertyDescriptor(context, key)?.value)
    .filter(value => value && typeof value === "object") : []
  const methods = (value: object, ...names: string[]) =>
    names.every(name => typeof Object.getOwnPropertyDescriptor(value, name)?.value === "function")
  const data = (v: object, name: string) => Object.getOwnPropertyDescriptor(v, name)?.value
  const locals = values.filter(v => data(v, "agent") && data(v, "model") && data(v, "session") && data(v, "permission") &&
    methods(v.agent, "current", "list", "set", "move", "color") &&
    methods(v.model, "selection", "recent", "set", "favorite", "cycle"))
  const clips = values.filter(v => methods(v, "read", "write", "dispose"))
  const local = locals.length === 1 ? locals[0] as Local : undefined
  const clip = clips.length === 1 ? clips[0] as Clipboard : undefined
  return {
    copy: clip && ((text: string) => clip.write(text)),
    agents: local && {
      current: () => local.agent.current()?.id,
      list: () => local.agent.list().map(a => a.id),
      select(id: string) {
        if (local.agent.list().some(a => a.id === id)) local.agent.set(id)
      },
    },
    models: local && {
      current: () => local.model.selection(),
      recent: () => local.model.recent(),
      select: (model: Model) => local.model.set(model, { recent: true }),
    },
  }
}

export async function menuHost(c: Context, close: () => void, disposed: () => boolean) {
  const stringWidth = (globalThis as { Bun?: { stringWidth?(s: string): number } }).Bun?.stringWidth
  if (!stringWidth || ![c.renderer.root.add, c.renderer.getSelection, c.keymap.mode.push,
    c.keymap.layer].every(fn => typeof fn === "function")) return
  const [core, solid] = await Promise.all([import("@opentui/core"), import("solid-js")])
  if (disposed() || ![core.BoxRenderable, core.ScrollBoxRenderable, core.TextRenderable,
    solid.getOwner, solid.createRoot, solid.createComputed].every(fn => typeof fn === "function")) return
  let context: object | null = null
  c.keymap.layer(() => {
    context = solid.getOwner()?.context ?? null
    return { mode, enabled: () => !disposed(), commands: [{ bind: "escape,ctrl+c", title: "Close menu", run: close }] }
  })
  return { core, solid, stringWidth, services: () => services(context) }
}
export type MenuHost = NonNullable<Awaited<ReturnType<typeof menuHost>>>
