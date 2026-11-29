// gas/src/main.ts と shared を1つの Code.gs にまとめる（W-02）。
// esbuild で IIFE にし、Apps Script が見つけられるよう入口の関数をトップレベルに並べる。
import { build } from 'esbuild';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const ENTRIES = ['doPost', 'doGet', 'setup', 'newAdminLink', 'dailyCleanup'];

const r = await build({
  entryPoints: [join(here, 'src/main.ts')],
  bundle: true,
  format: 'iife',
  globalName: 'Chorus',
  target: 'es2019',
  charset: 'utf8',
  write: false,
  legalComments: 'none',
});
const banner = `// コーラス練習ソフト 受付窓口（自動生成。直接書き換えず gas/src を直して npm run build:gas）\n`;
const footer = '\n' + ENTRIES.map((n) => `function ${n}(e) { return Chorus.${n}(e); }`).join('\n') + '\n';
mkdirSync(join(here, 'dist'), { recursive: true });
const out = join(here, 'dist', 'Code.gs');
writeFileSync(out, banner + r.outputFiles[0].text + footer);
writeFileSync(join(here, 'dist', 'appsscript.json'), readFileSync(join(here, 'appsscript.json')));
console.log(`gas/dist/Code.gs を書き出しました（${(r.outputFiles[0].text.length / 1024).toFixed(1)}KB）`);
