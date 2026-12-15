import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { pathToFileURL } from "node:url"

const dir = mkdtempSync(join(tmpdir(), "opencode-clickable-"))
try {
  const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"))
  const [pack] = JSON.parse(execFileSync("npm", ["pack", "--json", "--pack-destination", dir], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  }))
  const expected = ["package.json", "README.md", "LICENSE", ...manifest.files]
  assert.deepEqual(pack.files.map(file => file.path).sort(), expected.sort())
  assert.deepEqual(manifest.exports, { "./tui": "./dist/tui.js" })

  execFileSync("tar", ["-xzf", join(dir, pack.filename), "-C", dir])
  const entry = join(dir, "package", manifest.exports["./tui"])
  const { default: plugin } = await import(pathToFileURL(entry).href)
  assert.equal(plugin.id, manifest.name)
  assert.equal(typeof plugin.setup, "function")
  console.log(`Verified ${pack.filename} and its TUI entry point`)
} finally {
  rmSync(dir, { recursive: true, force: true })
}
