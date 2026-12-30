// Inspect installed DSH packages through the ASAR-aware Electron Node runtime.
import fs from 'node:fs'
import path from 'node:path'
const nm = path.dirname(path.dirname(process.env.DSH_INSTALL_DIR))
const root = path.join(nm, '@deepseek-ai')
const names = fs.readdirSync(root)
console.log('installed @deepseek-ai count=', names.length)
for (const n of ['dsh', 'dsh-system-prompt', 'dsh-persona', 'dsh-agent-preset', 'dsh-agent-preset-registry', 'dsh-scope', 'dsh-agent', 'dsh-agent-loop', 'dsh-agent-instructions', 'dsh-web-app', 'dsh-base', 'cordis', 'dsh-session-persistence-jsonl']) {
  const p = path.join(root, n, 'package.json')
  try {
    const j = JSON.parse(fs.readFileSync(p, 'utf8'))
    console.log(n, j.version, 'engines=', JSON.stringify(j.engines || null), 'dsh=', JSON.stringify(j.dsh || null))
  } catch (e) { console.log(n, 'MISSING', e.code) }
}
// First-party bundle manifest fields that the plugin manager may rely on.
for (const n of ['dsh-web-app', 'dsh-experimental-auto-review']) {
  try {
    const p = path.join(root, n, 'package.json')
    const j = JSON.parse(fs.readFileSync(p, 'utf8'))
    console.log('--', n, 'keys=', Object.keys(j).join(','))
  } catch (e) { /* optional */ }
}
