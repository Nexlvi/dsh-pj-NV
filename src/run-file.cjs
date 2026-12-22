// Import the ESM script named by PJ_SCRIPT in the ASAR-aware Electron Node runtime.
const { pathToFileURL } = require('node:url')
const target = process.env.PJ_SCRIPT
if (!target) throw new Error('PJ_SCRIPT is not set')
const url = pathToFileURL(target).href
process.argv = [process.argv[0], target, ...process.argv.slice(2)]
import(url).catch((err) => { console.error(err); process.exitCode = 1 })
