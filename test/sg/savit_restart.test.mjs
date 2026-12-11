// SaVIt: run from a copy of the repository, the files can be updated under a running server. The status then says
// which version is on disk, and the page offers a restart into it (POST /api/restart).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { VERSION, versionOnDisk } from '../../lib/app.mjs';

test('SaVIt: no update on disk while the files and the server agree', () => {
  assert.equal(versionOnDisk(), null);
  assert.equal(JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version, VERSION);
});

test('SaVIt: the page and the server agree on the restart', () => {
  const server = fs.readFileSync(new URL('../../lib/app.mjs', import.meta.url), 'utf8');
  const page = fs.readFileSync(new URL('../../public/app.js', import.meta.url), 'utf8');
  assert.match(server, /'POST \/api\/restart'/);
  assert.match(server, /onDisk: versionOnDisk\(\)/);
  assert.match(page, /api\('POST', '\/api\/restart'\)/);
  assert.match(page, /s\.onDisk/);
});
