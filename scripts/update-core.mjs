// npm run update-core [-- <tag, branch or commit>]
// Moves the OpenCaster submodule to the newest upstream version (or the one given) and checks that
// the web app still works with it. If it doesn't, the version you had is put back.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const CORE = path.join(ROOT, 'OpenCaster');
const git = (...args) => execFileSync('git', ['-C', CORE, ...args], { encoding: 'utf8' }).trim();
const node = (...args) => spawnSync(process.execPath, args, { cwd: ROOT, stdio: 'inherit' }).status === 0;
const commit = (ref) => {
  const r = spawnSync('git', ['-C', CORE, 'rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
};
const fail = (message) => { console.error(message); process.exit(1); };

if (!existsSync(path.join(CORE, '.git'))) fail('The core is missing. Fetch it with:  git submodule update --init');
if (git('status', '--porcelain', '--untracked-files=no')) fail('OpenCaster/ has local changes. Commit or undo them first.');

const ref = process.argv[2];
git('fetch', '--quiet', '--tags', 'origin');
const next = ref ? commit(`origin/${ref}`) ?? commit(ref) : commit('origin/HEAD') ?? commit('origin/main');
if (!next) fail(`OpenCaster has no version "${ref ?? 'main'}"`);
const old = git('rev-parse', 'HEAD');
// the branch that was checked out, if any, so that a failed update leaves no trace
const back = spawnSync('git', ['-C', CORE, 'symbolic-ref', '--quiet', '--short', 'HEAD'], { encoding: 'utf8' }).stdout.trim() || old;
if (next === old) { console.log(`The core is already at ${git('log', '-1', '--format=%h (%cs) %s')}`); process.exit(0); }

console.log(`Changes in the core:\n${git('log', '--oneline', '--no-decorate', '-n', '30', `${old}..${next}`) || '(going back to an older version)'}\n`);
git('checkout', '--quiet', '--detach', next);
if (node('scripts/prepare.mjs') && node('--test', 'tests/core.test.mjs')) {
  console.log(`\nThe core is now at ${git('log', '-1', '--format=%h (%cs)')} and works with the web app.`);
  console.log('Keep it:  git add OpenCaster && git commit -m "Update the OpenCaster core"');
} else {
  git('checkout', '--quiet', back);
  node('scripts/prepare.mjs');
  fail(`\nThe web app doesn't work with ${next.slice(0, 7)} yet (see above), so ${old.slice(0, 7)} is back in place.\n`
    + 'What the web app expects of the core is in python/webhost.py and python/bleak.');
}
