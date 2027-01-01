// `npm run check`: the one command that says whether the app is releasable.
// Prints ALL GREEN or FAILED. Pass --quick to run end-to-end tests in Chromium only, or --no-e2e to leave
// them out (CI runs each browser as its own job). Steps that do not need each other run side by side.
import { spawn } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const quick = process.argv.includes('--quick');
const noE2e = process.argv.includes('--no-e2e');
const isWin = process.platform === 'win32';
// Playwright's Firefox build will not start on Stewart's Windows machine (a side-by-side runtime
// error), so locally Firefox is left to CI, which runs all three browsers on Linux.
const e2eBrowsers = quick ? 'chromium' : process.env.CI ? 'chromium,firefox,webkit' : 'chromium,webkit';

// Gzipped JavaScript budgets, in KB. "Entry" is every script the page asks for before the garden can
// stand up: the ones named in index.html, not just the first of them. Most of it is three.js, which
// draws the garden. The rest (My year, Settings, printing, old files) comes down later.
const BUDGET_ENTRY_KB = 350;
const BUDGET_TOTAL_KB = 390;

function run(cmd, args, env = {}) {
  // On Windows npx is a .cmd file, so it needs a shell; pass one command string to avoid DEP0190.
  return new Promise((done) => {
    const child = spawn(isWin ? [cmd, ...args].join(' ') : cmd, isWin ? [] : args, {
      shell: isWin,
      env: { ...process.env, FORCE_COLOR: '0', ...env },
    });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    child.on('error', (e) => done({ ok: false, out: `${out}${e}` }));
    child.on('close', (code) => done({ ok: code === 0, out }));
  });
}

function budget() {
  const dir = 'dist/assets';
  let total = 0;
  let entry = 0;
  const page = readFileSync('dist/index.html', 'utf8');
  const lines = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.js')) continue;
    const kb = gzipSync(readFileSync(join(dir, name))).length / 1024;
    total += kb;
    if (page.includes(`/assets/${name}`)) entry += kb;
    lines.push(`${name}: ${kb.toFixed(1)} KB gz (${(statSync(join(dir, name)).size / 1024).toFixed(1)} KB raw)`);
  }
  lines.push(`entry ${entry.toFixed(1)} / ${BUDGET_ENTRY_KB} KB, total ${total.toFixed(1)} / ${BUDGET_TOTAL_KB} KB`);
  return { ok: entry <= BUDGET_ENTRY_KB && total <= BUDGET_TOTAL_KB, out: lines.join('\n') };
}

// Each row runs at once; the next row waits for it.
const rows = [
  [
    ['typecheck', () => run('npx', ['tsc', '--noEmit', '-p', 'tsconfig.json'])],
    ['unit (America/New_York)', () => run('npx', ['vitest', 'run'], { TZ: 'America/New_York' })],
    ['unit (Australia/Melbourne)', () => run('npx', ['vitest', 'run'], { TZ: 'Australia/Melbourne' })],
    ['build', () => run('npx', ['vite', 'build'])],
  ],
  [['bundle budget', budget]],
];
if (!noE2e)
  rows.push([
    [
      `e2e (${e2eBrowsers.replaceAll(',', ', ')}${process.env.CI || quick ? '' : '; firefox runs in CI'})`,
      () => run('npx', ['playwright', 'test'], { E2E_BROWSERS: e2eBrowsers }),
    ],
  ]);

const failed = [];
for (const row of rows) {
  await Promise.all(
    row.map(async ([name, fn]) => {
      const t0 = Date.now();
      const res = await fn();
      console.log(`${res.ok ? 'PASS' : 'FAIL'}  ${name}  (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
      if (name === 'bundle budget') console.log(res.out.split('\n').map((l) => `      ${l}`).join('\n'));
      if (res.ok) return;
      failed.push(name);
      const tail = res.out.trim().split('\n').slice(-80).join('\n');
      console.log(`\n----- ${name} output (last 80 lines) -----\n${tail}\n`);
    }),
  );
  if (failed.length) break;
}

console.log(failed.length ? `\nFAILED at: ${failed.join(', ')}` : noE2e ? '\nGREEN, browser tests left out' : '\nALL GREEN');
process.exit(failed.length ? 1 : 0);
