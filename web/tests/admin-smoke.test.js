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
  assert.equal(version, '0.5.28.1531');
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

test('server exposes owner-only top-error endpoint analytics', () => {
  const server = read('server.js');
  assert.match(server, /app\.get\('\/api\/admin\/errors', requireSuperUser/);
  assert.match(server, /function getTopErrorRoutes\(windowMinutes/);
  assert.match(server, /function getRecentErrorEvents\(limit/);
  assert.match(server, /SUM\(error_count\) AS error_count/);
  assert.match(server, /WHERE bucket_minute >= \?\s+AND error_count > 0/s);
});

test('admin landing loads and renders error drilldowns', () => {
  const html = read('admin-landing.html');
  assert.match(html, /errors: null/);
  assert.match(html, /loadErrors\(\)/);
  assert.match(html, /api\/admin\/errors\?minutes=/);
  assert.match(html, /renderErrors\(\)/);
  assert.match(html, /Top failing routes/);
  assert.match(html, /Recent warnings and errors/);
});

test('sidebar auto-expands on hover and collapses on mouse off', () => {
  const html = read('admin-landing.html');
  assert.match(html, /const sidebar = document\.querySelector\('\.sidebar'\)/);
  assert.match(html, /sidebar\.addEventListener\('mouseenter', openSidebar\)/);
  assert.match(html, /sidebar\.addEventListener\('mouseleave', collapseSidebar\)/);
  assert.match(html, /document\.body\.classList\.remove\('sidebar-collapsed'\)/);
  assert.match(html, /document\.body\.classList\.add\('sidebar-collapsed'\)/);
});

test('project registry includes safe owner deep links and dashboard renders them', () => {
  const server = read('server.js');
  const html = read('admin-landing.html');
  assert.match(server, /deepLinks: \[/);
  assert.match(server, /Admin home/);
  assert.match(server, /FD Dashboard/);
  assert.match(html, /renderProjectLinks\(/);
  assert.match(html, /project\.deepLinks/);
});


test('server exposes protected selected-agent workspace search endpoint', () => {
  const server = read('server.js');
  assert.match(server, /const USER_WORKSPACE_ROOT/);
  assert.match(server, /const USER_AGENT_WORKSPACE_ROOT/);
  assert.match(server, /data', 'user-workspaces', 'anthony'/);
  assert.match(server, /path\.join\(USER_WORKSPACE_ROOT, 'agents'\)/);
  assert.match(server, /const USER_WORKSPACE_FOLDERS = \[/);
  assert.match(server, /function listUserWorkspace\(\{ agent/);
  assert.match(server, /req\.query\?\.agentId/);
  assert.match(server, /Unknown agent/);
  assert.match(server, /app\.get\('\/api\/admin\/workspace', requireSuperUser/);
});

test('server exposes protected WOLF agent router endpoints', () => {
  const server = read('server.js');
  assert.match(server, /const WOLF_AGENT_ROSTER = \[/);
  for (const name of ['Malik', 'Nia', 'Avery', 'Stone', 'Kali', 'Cassandra', 'Mason']) {
    assert.match(server, new RegExp(name));
  }
  assert.match(server, /app\.get\('\/api\/admin\/agents', requireSuperUser/);
  assert.match(server, /app\.get\('\/api\/admin\/agents\/usage', requireSuperUser/);
  assert.match(server, /app\.get\('\/api\/admin\/agents\/:agentId\/health', requireSuperUser/);
  assert.match(server, /app\.post\('\/api\/admin\/agents\/:agentId\/message', requireSuperUser/);
  assert.match(server, /CREATE TABLE IF NOT EXISTS agent_token_usage/);
  assert.match(server, /function normalizeTokenUsage\(payload\)/);
  assert.match(server, /function getAgentUsageSummary\(days = 30\)/);
  assert.match(server, /usage: result\.usage/);
  assert.match(server, /function probeWolfAgentHealth\(agent\)/);
  assert.match(server, /function sendWolfAgentMessage\(agent, message\)/);
  assert.match(server, /WOLF_AGENT_MESSAGE_TIMEOUT_MS/);
  assert.match(server, /WOLF_AGENT_\$\{agent\.id\.toUpperCase\(\)\}_API_KEY/);
});

test('command agents tab renders selected-agent workspace search controls', () => {
  const html = read('admin-landing.html');
  assert.doesNotMatch(html, /pages: \['overview', 'agents', 'workspace', 'tasks', 'approvals', 'systems'\]/);
  assert.match(html, /pages: \['overview', 'agents', 'tasks', 'approvals', 'systems'\]/);
  assert.match(html, /renderAgentWorkspace\(selected\)/);
  assert.match(html, /loadWorkspace\(\)/);
  assert.match(html, /api\/admin\/workspace/);
  assert.match(html, /params\.set\('agentId', state\.selectedAgentId \|\| 'mason'\)/);
  assert.match(html, /workspace-search-form/);
  assert.match(html, /data-workspace-kind/);
  assert.match(html, /Files and saved work scoped to the selected agent/);
  assert.ok(html.indexOf('renderAgentWorkspace(selected)') < html.indexOf("${esc(selected?.name || 'Agent')} system"), 'workspace should render above selected agent system card');
  assert.match(html, /data\/user-workspaces\/anthony\/agents/);
  assert.doesNotMatch(html, /function renderWorkspace\(/);
});

test('command agents tab renders live roster, specs, and message controls', () => {
  const html = read('admin-landing.html');
  assert.match(html, /renderCommandAgents\(\)/);
  assert.match(html, /loadAgents\(\)/);
  assert.match(html, /api\/admin\/agents/);
  assert.match(html, /api\/admin\/agents\/\$\{encodeURIComponent\(agentId\)\}\/health/);
  assert.match(html, /api\/admin\/agents\/\$\{encodeURIComponent\(agentId\)\}\/message/);
  assert.match(html, /data-agent-picker/);
  assert.match(html, /data-command-agent/);
  assert.match(html, /Target agent/);
  assert.match(html, /Other available agents are shown below\. Click a card to switch target\./);
  assert.match(html, /Press Enter to send; use Shift\+Enter for a new line\./);
  assert.match(html, /event\.key === 'Enter' && !event\.shiftKey/);
  assert.match(html, /form\?\.requestSubmit\(\)/);
  assert.match(html, /state\.agentMessage = '';\s+if \(input\) input\.value = '';\s+sendAgentMessage\(state\.selectedAgentId, message\);/);
  assert.match(html, /Send to Hermes agent/);
  assert.match(html, /message token needed/);
  assert.match(html, /api\/admin\/agents\/usage\?days=30/);
  assert.match(html, /Tokens \/ 30d/);
  assert.match(html, /No token ledger yet/);
  assert.match(html, /compactNumber\(state\.agentReply\.usage\.totalTokens\)/);
  assert.match(html, /Sending to \$\{targetName\}/);
  assert.match(html, /Type a message before sending\./);
  assert.match(html, /agentThread/);
  assert.match(html, /AGENT_THREAD_STORAGE_KEY/);
  assert.match(html, /wolfAdmin\.command\.agentThreads\.v1/);
  assert.match(html, /loadPersistedAgentThread\(persistedSelectedAgentId\)/);
  assert.match(html, /persistAgentThread\(agentId\)/);
  assert.match(html, /state\.agentThread = loadPersistedAgentThread\(state\.selectedAgentId\);/);
  assert.doesNotMatch(html, /state\.agentThread = \[\];/);
  assert.match(html, /agent-feed/);
  assert.match(html, /agent-bubble/);
  assert.doesNotMatch(html, /Latest agent response/);
  assert.doesNotMatch(html, /<section class=\"card pad span-12\"><h2>Agents<\/h2>/);
  assert.match(html, /card pad span-12\"><form class=\"agent-compose/);
  assert.match(html, /card pad span-12\"><h2>\$\{esc\(selected\?\.name \|\| 'Agent'\)\} system/);
});


test('admin shell removes dead menu buttons and placeholder blocks', () => {
  const html = read('admin-landing.html');
  assert.doesNotMatch(html, /id="mobile-menu"/);
  assert.doesNotMatch(html, /id="sidebar-toggle"/);
  assert.doesNotMatch(html, /document\.getElementById\('mobile-menu'\)/);
  assert.doesNotMatch(html, /document\.getElementById\('sidebar-toggle'\)/);
  assert.doesNotMatch(html, /WOLF layout standard/);
  assert.doesNotMatch(html, /prototype: local draft/);
  assert.doesNotMatch(html, /Queue task/);
  assert.match(html, /Open Command Agents/);
  assert.match(html, /data-jump-page="agents"/);
});


test('admin hero live pulse only appears on Pulse module', () => {
  const html = read('admin-landing.html');
  assert.match(html, /\.hero \{\s*display: none;/);
  assert.match(html, /body\.pulse-module \.hero \{ display: grid; \}/);
  assert.match(html, /document\.body\.classList\.toggle\('pulse-module', state\.module === 'pulse'\)/);
  assert.match(html, /<h2>Live pulse<\/h2>/);
  assert.match(html, /id="live-metrics"/);
});
