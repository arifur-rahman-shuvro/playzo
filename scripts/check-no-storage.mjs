// Fails if source code touches persistent browser storage.
// PLAYZO policy: gameplay data lives in runtime memory only.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const banned = [
  /\blocalStorage\b/,
  /\bsessionStorage\b/,
  /\bindexedDB\b/,
  /\bdocument\.cookie\b/,
  /\bcaches\.open\b/,
];

const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|tsx|js|jsx|mjs)$/.test(name)) files.push(p);
  }
};
walk('src');

let failed = false;
for (const f of files) {
  const lines = readFileSync(f, 'utf8').split('\n');
  lines.forEach((line, i) => {
    if (line.trim().startsWith('//') || line.trim().startsWith('*')) return;
    for (const re of banned) {
      if (re.test(line)) {
        console.error(`${f}:${i + 1}: persistent storage is not allowed (${re})`);
        failed = true;
      }
    }
  });
}
if (failed) process.exit(1);
console.log(`check:storage ok (${files.length} files scanned)`);
