import fs from 'node:fs'
import path from 'node:path'
const install = process.env.DSH_INSTALL_DIR
const aiRoot = path.join(path.dirname(path.dirname(install)), '@deepseek-ai')
for (const pkg of ['dsh-agent-instructions','dsh-system-prompt','dsh-persona','dsh-agent-preset','dsh-agent-preset-registry','dsh-web-app']) {
  const lib = path.join(aiRoot, pkg, 'lib')
  let names = []
  try { names = fs.readdirSync(lib, { withFileTypes: true }).map(d => d.name + (d.isDirectory() ? '/' : '')).slice(0, 80) } catch (e) { names = ['ERR ' + e.message] }
  console.log(`\n== ${pkg}/lib == ${names.join(', ')}`)
}
const targets = ['dsh-agent-instructions/lib/index.js','dsh-agent-instructions/lib/render.js','dsh-system-prompt/lib/index.js','dsh-persona/lib/index.js']
for (const rel of targets) {
  const fp = path.join(aiRoot, rel)
  let text
  try { text = fs.readFileSync(fp, 'utf8') } catch (e) { console.log(`\n!! ${rel}: ${e.message}`); continue }
  console.log(`\n== ${rel} size=${text.length} lines=${text.split('\n').length} ==`)
  for (const needle of ['AGENT_INSTRUCTIONS_INTRO','do not override','when applicable','PERSONA_PREFIX_SECTION','complete']) {
    const lines = text.split('\n')
    const hits = []
    for (let i = 0; i < lines.length && hits.length < 4; i++) if (lines[i].includes(needle)) hits.push(`${i+1}: ${lines[i].slice(0,260)}`)
    if (hits.length) console.log(`[${needle}]\n` + hits.join('\n'))
  }
}
