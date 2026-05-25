const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const rootDir = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(rootDir, file), 'utf8');

test('server.js passes Node syntax check', () => {
  execFileSync(process.execPath, ['--check', path.join(rootDir, 'server.js')], { stdio: 'pipe' });
});

test('admin landing inline script parses as JavaScript', () => {
  const html = read('admin-landing.html');
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)].map((match) => match[1]);
  assert.ok(scripts.length > 0, 'expected at least one inline script');
  for (const script of scripts) {
    new vm.Script(script);
  }
});

test('admin version is aligned across static surfaces', () => {
  const version = JSON.parse(read('package.json')).version;
  assert.equal(version, '0.6.5');
  for (const file of ['index.html', 'admin-landing.html', 'hermes-admin.html']) {
    const text = read(file);
    assert.match(text, new RegExp(`v${version.replace(/\./g, '\\.')}|WOLF Admin v${version.replace(/\./g, '\\.')}`), `${file} should display current version`);
    assert.doesNotMatch(text, /0\.5\.3\.1960|Hermes task intake/i, `${file} should not show stale version text`);
  }
});

test('admin landing row/link helpers are safe by default', () => {
  const html = read('admin-landing.html');
  assert.match(html, /function row\(title, sub, status\) \{\s*return rowHtml\(esc\(title\), esc\(sub\), status\);/);
  assert.match(html, /function safeHrefValue\(value\)/);
  assert.match(html, /new URL\(href, window\.location\.origin\)/);
  assert.match(html, /\['http:', 'https:'\]\.includes\(parsed\.protocol\)/);
});

test('server exposes versioned health payload and admin health alias in source', () => {
  const server = read('server.js');
  assert.match(server, /const \{ version: ADMIN_VERSION \} = require\('\.\/package\.json'\);/);
  assert.match(server, /function healthPayload\(\)/);
  assert.match(server, /app\.get\(\['\/health', `\$\{ADMIN_BASE_PATH\}\/health`\]/);
  assert.match(server, /version: ADMIN_VERSION/);
});
