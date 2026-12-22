import fs from 'node:fs'; import path from 'node:path';
const ai=path.join(path.dirname(path.dirname(process.env.DSH_INSTALL_DIR)),'@deepseek-ai');
console.log(fs.readdirSync(ai).filter(n=>/mock|llm|headless|testkit/i.test(n)).join('\n'))
