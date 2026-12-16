import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"

const dir = mkdtempSync(join(tmpdir(), "opencode-clickable-"))
try {
  const archive = process.argv[2] ? resolve(process.argv[2]) :
    join(dir, execFileSync("npm", ["pack", "--silent", "--pack-destination", dir], { encoding: "utf8" }).trim())
  const expected = ["LICENSE", "README.md", "README.zh-CN.md", "package.json",
    "src/core/context.ts", "src/ui/context-view.ts", "src/ui/popover.ts", "src/tui.ts", "src/core/frame.ts", "src/ui/host.ts", "src/ui/hit.ts", "src/ui/mouse.ts", "src/ui/mouse-events.ts",
    "src/ui/click-glow.ts", "src/ui/menu.ts", "src/ui/menu-host.ts", "src/ui/actions.ts", "src/ui/menu-view.ts"]
  const paths = execFileSync("tar", ["-tzf", archive], { encoding: "utf8" }).trim().split("\n")
  assert.deepEqual(paths.sort(), expected.map(path => "package/" + path).sort())
  execFileSync("tar", ["-xzf", archive, "-C", dir])
  const cwd = join(dir, "package")
  for (const file of expected) assert.deepEqual(readFileSync(join(cwd, file)), readFileSync(file), file)
  const pkg = JSON.parse(readFileSync(join(cwd, "package.json"), "utf8"))
  assert.deepEqual(pkg.exports, { "./tui": "./src/tui.ts" })
  for (const field of ["dependencies", "optionalDependencies", "peerDependencies"]) {
    assert.deepEqual(Object.keys(pkg[field] ?? {}), [])
  }
  assert.deepEqual(Object.keys(pkg.scripts).sort(), ["check", "check:package", "test", "test:host"])
  // Exercise package self-resolution outside node_modules. Installed loading is tested by OpenCode.
  execFileSync(process.execPath, ["--input-type=module", "-e", `
    import assert from "node:assert/strict"
    import plugin from "opencode-clickable/tui"
    assert.equal(plugin.id, "opencode-clickable")
    assert.equal(typeof plugin.setup, "function")
    assert.equal(plugin.setup({}), undefined)
  `], { cwd, stdio: "inherit" })
  console.log("Verified", archive)
} finally {
  rmSync(dir, { recursive: true, force: true })
}
