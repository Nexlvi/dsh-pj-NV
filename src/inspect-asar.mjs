// Bounded inspection of the installed DSH ASAR using the ASAR-aware Electron runtime.
import fs from 'node:fs'
import path from 'node:path'

const install = process.env.DSH_INSTALL_DIR
const nm = path.dirname(path.dirname(install)) // .../node_modules
const appRoot = path.dirname(nm)                // .../dsh
const aiRoot = path.join(nm, '@deepseek-ai')

function safeStat(p) { try { return fs.statSync(p) } catch { return null } }
function list(dir, limit = 80) {
  try { return fs.readdirSync(dir, { withFileTypes: true }).filter(d => d.isDirectory() || d.isFile()).slice(0, limit).map(d => d.name) } catch (e) { return ['ERR ' + e.message] }
}
console.log('DSH_INSTALL_DIR=' + install)
console.log('install package=' + JSON.stringify(JSON.parse(fs.readFileSync(path.join(install, 'package.json'), 'utf8')).name + '@' + JSON.parse(fs.readFileSync(path.join(install, 'package.json'), 'utf8')).version))
console.log('aiRoot count=' + (safeStat(aiRoot) ? fs.readdirSync(aiRoot).length : 'missing'))
console.log('top dsh dir=' + list(appRoot, 40).join(', '))
for (const name of ['dsh-system-prompt','dsh-agent-instructions','dsh-agent-preset','dsh-agent-preset-registry','dsh-base','dsh-web-app','dsh-desktop-host','dsh-persona','dsh-agent-loop','dsh-llm-pi-ai','dsh-agent-default-model']) {
  const p = path.join(aiRoot, name)
  const st = safeStat(p)
  if (!st) { console.log(name + ': MISSING'); continue }
  let pkg = ''
  try { const j = JSON.parse(fs.readFileSync(path.join(p, 'package.json'), 'utf8')); pkg = j.name + '@' + j.version + ' main=' + j.main + ' exports=' + JSON.stringify(j.exports || {}).slice(0,160) } catch (e) { pkg = 'no-pkg ' + e.message }
  console.log(name + ': dir=' + st.isDirectory() + ' ' + pkg)
  console.log('  entries=' + list(p, 30).join(', '))
}
const profileDir = process.env.DSH_PROFILE_DIR
if (profileDir) console.log('profile package bytes=' + fs.readFileSync(path.join(profileDir, 'package.json'), 'utf8').length)
