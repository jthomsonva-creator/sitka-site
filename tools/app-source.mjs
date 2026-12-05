/**
 * app-source.mjs — the Sitka app's source, at a git ref, for the build scripts
 * (build-visuals.mjs, build-tunings.mjs). Shared so the two can never read
 * different apps.
 *
 * By default it reads the main repo (../guitar-tuner) at origin/release/48 by
 * `git archive` into a temporary folder: no branch and no working tree is
 * changed, and the output comes from the commit named. `--app <checkout>`
 * reads a working tree instead. Fetching is left to the caller, on purpose:
 * the scripts never talk to the network.
 *
 *   const { APP, appCommit, imp, argOf } = loadApp('build-tunings');
 *   const { TUNING_LIBRARY } = await imp('src/features/tuner/tuningLibrary.ts');
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { execSync, execFileSync } from 'node:child_process';
import os from 'node:os';

export const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function loadApp(tool, argv = process.argv.slice(2)) {
  const argOf = (n, d) => { const i = argv.indexOf(`--${n}`); return i < 0 ? d : argv[i + 1]; };
  const APP_DIR = argOf('app', null);
  const REPO = path.resolve(SITE, argOf('repo', '../guitar-tuner'));
  const REF = argOf('ref', 'origin/release/48');
  const git = (args, cwd) => execSync(`git ${args}`, { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();

  let APP, appCommit;
  if (APP_DIR) {
    APP = path.resolve(SITE, APP_DIR);
    try { appCommit = `${git('rev-parse --abbrev-ref HEAD', APP)} ${git('rev-parse --short HEAD', APP)} (working tree)`; } catch { appCommit = 'unknown commit'; }
  } else {
    let sha;
    try { sha = git(`rev-parse --short ${REF}`, REPO); } catch { console.error(`${tool}: no ${REF} in ${REPO}`); process.exit(1); }
    APP = fs.mkdtempSync(path.join(os.tmpdir(), 'sitka-app-'));
    // only what the figures import: the source and the rhyme dictionary
    const tarPath = path.join(APP, 'app.tar');
    execFileSync('git', ['archive', '--format=tar', '-o', tarPath, REF, 'src', 'assets/rhyme'], { cwd: REPO });
    execFileSync('tar', ['-xf', 'app.tar'], { cwd: APP }); // relative: GNU tar reads 'C:' as a remote host
    fs.rmSync(tarPath);
    appCommit = `${REF} ${sha}`;
    process.on('exit', () => { try { fs.rmSync(APP, { recursive: true, force: true }); } catch { /* temp */ } });
  }

  const imp = (rel) => import(pathToFileURL(path.join(APP, rel)).href);
  return { APP, appCommit, imp, argOf };
}
