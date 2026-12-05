// Tenant isolation (BUG-035). Run with: npm test
// Forge may reuse a warm function instance for another site, so backend code must
// keep no customer data in module-level variables. This scans the backend source
// for top-level `let` / `var` (mutable module state); constants and functions are fine.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const backendFiles = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? (e.name === 'frontend' ? [] : backendFiles(join(dir, e.name))) : e.name.endsWith('.js') ? [join(dir, e.name)] : []
  );

test('no module-level mutable state in backend code (BUG-035)', () => {
  const files = backendFiles('src');
  assert.ok(files.length > 10);
  const found = files.flatMap((f) =>
    readFileSync(f, 'utf8')
      .split(/\r?\n/)
      .map((line, i) => ({ f, i: i + 1, line }))
      .filter(({ line }) => /^(let|var)\s/.test(line))
  );
  assert.deepEqual(found.map(({ f, i, line }) => `${f}:${i} ${line}`), []);
});
