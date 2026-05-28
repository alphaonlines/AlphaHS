const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const http = require('http');
const https = require('https');
const os = require('os');
const { execFile } = require('child_process');
require('dotenv').config({ path: path.join(__dirname, '.env') });
require('dotenv').config({ path: '/home/alphahs/WOLF-CENTRAL.env' });
const express = require('express');
const socketIo = require('socket.io');
const { Chess } = require('chess.js');
const cors = require('cors');
const session = require('express-session');
const Database = require('better-sqlite3');
const { OAuth2Client } = require('google-auth-library');
const si = require('systeminformation');
const { monitorEventLoopDelay } = require('perf_hooks');
const { installHermesDashboard } = require('./hermes-dashboard');
const { version: ADMIN_VERSION } = require('./package.json');

const PORT = process.env.PORT || 9999;
const ADMIN_BASE_PATH = process.env.ADMIN_BASE_PATH || '/admin';
const AGENT_HUB_INTERNAL_URL = (process.env.AGENT_HUB_INTERNAL_URL || 'http://192.168.4.111:8787').replace(/\/+$/, '');
const AGENT_HUB_PUBLIC_PATH = (process.env.AGENT_HUB_PUBLIC_PATH || `${ADMIN_BASE_PATH}/agent-hub`).replace(/\/+$/, '');
const AGENT_HUB_OWNER_EMAIL = normalizeEmail(process.env.AGENT_HUB_OWNER_EMAIL || 'anthony@furnituredistributors.net');
const AGENT_HUB_ADMIN_TOKEN = process.env.AGENT_HUB_ADMIN_TOKEN || '';
const HERMES_OFFICE_INTERNAL_URL = (process.env.HERMES_OFFICE_INTERNAL_URL || 'http://192.168.4.111:3000').replace(/\/+$/, '');
const HERMES_OFFICE_PUBLIC_PATH = (process.env.HERMES_OFFICE_PUBLIC_PATH || `${ADMIN_BASE_PATH}/office`).replace(/\/+$/, '');
const HERMES_OFFICE_STUDIO_ACCESS_TOKEN = process.env.HERMES_OFFICE_STUDIO_ACCESS_TOKEN || '';
const OMI_SELF_HOST_URL = (process.env.OMI_SELF_HOST_URL || 'http://192.168.4.111:18080').replace(/\/+$/, '');
const OMI_API_BASE_URL = (process.env.OMI_API_BASE_URL || OMI_SELF_HOST_URL).replace(/\/+$/, '');
const OMI_API_KEY = process.env.OMI_API_KEY || '';
const OMI_DESKTOP_AGENT_URL = (process.env.OMI_DESKTOP_AGENT_URL || 'http://192.168.4.80:4317').replace(/\/+$/, '');
const OMI_SELF_HOST_PATH = process.env.OMI_SELF_HOST_PATH || '/home/alphahs2/omi-selfhost/omi';
const OMI_SELF_HOST_SSH_TARGET = process.env.OMI_SELF_HOST_SSH_TARGET || 'alphahs2@192.168.4.111';
const HERMES_OFFICE_ROOT_PROXY_PATHS = [
  '/_next',
  '/office-assets',
  '/api/gateway',
  '/api/office',
  '/api/path-suggestions',
  '/api/runtime',
  '/api/studio',
  '/api/task-store'
];
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
const ALLOWED_GOOGLE_DOMAIN = (process.env.ALLOWED_GOOGLE_DOMAIN || 'furnituredistributors.net').toLowerCase();
const REQUEST_SLOW_MS = Number(process.env.REQUEST_SLOW_MS || 1200);
const OWNER_EMAILS = new Set(
  (process.env.OWNER_EMAILS || '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean)
);
const ADMIN_ALLOWED_EMAILS = new Set(
  (process.env.ADMIN_ALLOWED_EMAILS || 'anthony@furnituredistributors.net')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean)
);
const SUPER_USER_EMAILS = ADMIN_ALLOWED_EMAILS;
const SESSION_SECRET = process.env.SESSION_SECRET || 'wolf-dashboard-dev-secret-change-me';
const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade'
]);
const DEFAULT_WORKSPACE_NAME = 'Furniture Distributors';
const DEFAULT_PROJECTS = [
  {
    id: 'wolf-admin',
    name: 'WOLF Admin',
    description: 'Private super-admin portal for server, project, and performance management.',
    kind: 'admin',
    appUrl: 'https://wolf.discount/admin',
    healthUrl: 'http://127.0.0.1:9999/health',
    notes: 'Primary owner control center',
    deepLinks: [
      { label: 'Admin home', url: 'https://wolf.discount/admin', kind: 'admin' },
      { label: 'Hermes control plane', url: 'https://wolf.discount/admin/hermes', kind: 'agents' },
      { label: 'Health', url: 'https://wolf.discount/admin/health', kind: 'health' }
    ]
  },
  {
    id: 'fd-dashboard',
    name: 'FD Dashboard',
    description: 'Furniture Distributors employee dashboard and analytics workspace.',
    kind: 'dashboard',
    appUrl: 'https://furnituredistributors.wolf.discount/fd/',
    healthUrl: 'http://127.0.0.1:5057/health',
    notes: 'Main internal operations dashboard',
    deepLinks: [
      { label: 'FD Dashboard', url: 'https://furnituredistributors.wolf.discount/fd/', kind: 'dashboard' },
      { label: 'FD API health', url: 'https://furnituredistributors.wolf.discount/fd/api/health', kind: 'health' }
    ]
  },
  {
    id: 'fd-public-site',
    name: 'FD Public Site',
    description: 'Public Furniture Distributors marketing and specials site.',
    kind: 'website',
    appUrl: 'https://furnituredistributors.wolf.discount/',
    healthUrl: 'https://furnituredistributors.wolf.discount/',
    notes: 'Public-facing web presence',
    deepLinks: [
      { label: 'Public site', url: 'https://furnituredistributors.wolf.discount/', kind: 'website' }
    ]
  }
];

const USER_WORKSPACE_ROOT = process.env.USER_WORKSPACE_ROOT || path.join(__dirname, 'data', 'user-workspaces', 'anthony');
const USER_AGENT_WORKSPACE_ROOT = path.join(USER_WORKSPACE_ROOT, 'agents');
const USER_WORKSPACE_FOLDERS = [
  { id: 'chats', label: 'Chats', kind: 'chat', description: 'Saved agent conversations and chat exports.' },
  { id: 'projects', label: 'Projects', kind: 'project', description: 'Project notes, specs, and working folders.' },
  { id: 'img', label: 'Images', kind: 'img', description: 'Generated images, screenshots, and visual references.' },
  { id: 'doc', label: 'Documents', kind: 'doc', description: 'Docs, PDFs, markdown, text, and office files.' },
  { id: 'database', label: 'Database', kind: 'database', description: 'SQLite, CSV, JSONL, and table exports.' },
  { id: 'audio', label: 'Audio', kind: 'audio', description: 'Voice notes, recordings, and audio output.' },
  { id: 'video', label: 'Video', kind: 'video', description: 'Clips, renders, and screen recordings.' },
  { id: 'code', label: 'Code', kind: 'code', description: 'Scripts, snippets, and generated source files.' },
  { id: 'other', label: 'Other', kind: 'other', description: 'Anything that does not fit the main bins yet.' }
];
const WORKSPACE_KIND_EXTENSIONS = {
  img: ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.bmp', '.ico', '.tif', '.tiff'],
  doc: ['.md', '.txt', '.pdf', '.doc', '.docx', '.rtf', '.odt', '.ppt', '.pptx', '.xls', '.xlsx'],
  database: ['.db', '.sqlite', '.sqlite3', '.csv', '.tsv', '.json', '.jsonl', '.ndjson', '.parquet'],
  audio: ['.mp3', '.wav', '.m4a', '.aac', '.flac', '.ogg', '.opus'],
  video: ['.mp4', '.mov', '.mkv', '.webm', '.avi'],
  code: ['.js', '.jsx', '.ts', '.tsx', '.py', '.sh', '.css', '.html', '.json', '.yaml', '.yml', '.toml'],
  chat: ['.md', '.txt', '.json', '.jsonl'],
  project: ['.md', '.txt', '.json', '.yaml', '.yml'],
  other: []
};

function normalizeWorkspaceAgentId(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9_-]/g, '');
}

function ensureUserWorkspaceForAgent(agentId) {
  const safeAgentId = normalizeWorkspaceAgentId(agentId || 'mason') || 'mason';
  const root = path.join(USER_AGENT_WORKSPACE_ROOT, safeAgentId);
  fs.mkdirSync(root, { recursive: true });
  for (const folder of USER_WORKSPACE_FOLDERS) {
    fs.mkdirSync(path.join(root, folder.id), { recursive: true });
  }
  return root;
}

function classifyWorkspaceFile(relativePath) {
  const normalized = String(relativePath || '').replace(/\\/g, '/');
  const topFolder = normalized.split('/')[0];
  const folder = USER_WORKSPACE_FOLDERS.find((item) => item.id === topFolder);
  if (folder) return folder.kind;
  const ext = path.extname(normalized).toLowerCase();
  for (const [kind, extensions] of Object.entries(WORKSPACE_KIND_EXTENSIONS)) {
    if (extensions.includes(ext)) return kind;
  }
  return 'other';
}

function listUserWorkspace({ agent, query = '', kind = 'all' } = {}) {
  const safeAgentId = normalizeWorkspaceAgentId(agent?.id || 'mason') || 'mason';
  const root = ensureUserWorkspaceForAgent(safeAgentId);
  const q = String(query || '').trim().toLowerCase();
  const selectedKind = String(kind || 'all').toLowerCase();
  const allFiles = [];
  const counts = Object.fromEntries(USER_WORKSPACE_FOLDERS.map((folder) => [folder.kind, 0]));

  function walk(currentDir, depth = 0) {
    if (depth > 5 || allFiles.length >= 1000) return;
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const fullPath = path.join(currentDir, entry.name);
      const relativePath = path.relative(root, fullPath).replace(/\\/g, '/');
      if (entry.isDirectory()) {
        walk(fullPath, depth + 1);
        continue;
      }
      if (!entry.isFile()) continue;
      const stats = fs.statSync(fullPath);
      const fileKind = classifyWorkspaceFile(relativePath);
      counts[fileKind] = (counts[fileKind] || 0) + 1;
      allFiles.push({
        name: entry.name,
        relativePath,
        folder: relativePath.split('/')[0] || '',
        kind: fileKind,
        sizeBytes: stats.size,
        modifiedAt: stats.mtime.toISOString()
      });
    }
  }

  walk(root);
  const filtered = allFiles
    .filter((file) => selectedKind === 'all' || file.kind === selectedKind || file.folder === selectedKind)
    .filter((file) => !q || file.name.toLowerCase().includes(q) || file.relativePath.toLowerCase().includes(q) || file.kind.toLowerCase().includes(q))
    .sort((a, b) => new Date(b.modifiedAt) - new Date(a.modifiedAt))
    .slice(0, 200);

  const folders = USER_WORKSPACE_FOLDERS.map((folder) => ({
    ...folder,
    relativePath: folder.id,
    count: counts[folder.kind] || 0
  }));
  return { agentId: safeAgentId, agentName: agent?.name || safeAgentId, root, folders, files: filtered, totalFiles: allFiles.length, query: q, kind: selectedKind };
}

const WOLF_AGENT_TIMEOUT_MS = Math.min(Math.max(Number(process.env.WOLF_AGENT_TIMEOUT_MS || 5000), 1000), 30000);
const WOLF_AGENT_MESSAGE_TIMEOUT_MS = Math.min(Math.max(Number(process.env.WOLF_AGENT_MESSAGE_TIMEOUT_MS || 60000), 5000), 180000);
const WOLF_AGENT_DEFAULT_MODEL = process.env.WOLF_AGENT_DEFAULT_MODEL || 'default';
const WOLF_AGENT_ROSTER = [
  { id: 'malik', name: 'Malik', machine: 'AlphaBS', host: '192.168.4.187', port: 8642, profile: 'malik', role: 'Docker Swarm worker / backend systems lane', specialty: 'Worker-node operations, service health, and Docker/Swarmside execution.' },
  { id: 'nia', name: 'Nia', machine: 'AlphaBS1', host: '192.168.4.174', port: 8642, profile: 'nia', role: 'Docker Swarm lab manager / HA lead', specialty: 'Swarm leadership, HA posture, and lab orchestration.' },
  { id: 'avery', name: 'Avery', machine: '', host: '', port: 8642, profile: 'avery', role: 'HR/docs coordinator and team-state keeper', specialty: 'People docs, Team Hub state, inbox/outbox, and operating summaries.' },
  { id: 'stone', name: 'Stone', machine: 'AlphaHS', host: '192.168.4.129', port: 8642, profile: 'harper', role: 'Public/live persona lane', specialty: 'Production communication route and public-facing persona operations.' },
  { id: 'kali', name: 'Kali', machine: '', host: '', port: 8642, profile: 'kali', role: 'Implementation / code operations lane', specialty: 'Software changes, experiments, and verification work.' },
  { id: 'cassandra', name: 'Cassandra', machine: '', host: '', port: 8642, profile: 'cassandra', role: 'Executive operator and priority filter', specialty: 'Planning, delegation, priority triage, and decision support.' },
  { id: 'mason', name: 'Mason', machine: 'MSILaptop', host: '192.168.4.80', port: 8642, profile: 'mason', role: 'Hardware / local AI / server specialist', specialty: 'Hardware diagnostics, local AI runtime, gateways, thermals, and server health.' }
].map((agent) => ({
  ...agent,
  baseUrl: (process.env[`WOLF_AGENT_${agent.id.toUpperCase()}_URL`] || (agent.host ? `http://${agent.host}:${agent.port || 8642}` : '')).replace(/\/+$/, ''),
  apiKeyEnv: `WOLF_AGENT_${agent.id.toUpperCase()}_API_KEY`,
  modelEnv: `WOLF_AGENT_${agent.id.toUpperCase()}_MODEL`
}));

const WOLF_MODULE_REGISTRY = [
  { id: 'pulse', label: 'Pulse', icon: 'P', section: 'WOLF modules', meta: 'signals and health', kicker: 'Signals', title: 'Pulse', pages: ['overview', 'alerts', 'activity'], enabled: true, audience: 'owner', requiredCapabilities: ['admin.overview'], portable: true, copy: 'Live health, alerts, and operating signals across WOLF surfaces.' },
  { id: 'den', label: 'Den', icon: 'D', section: 'WOLF modules', meta: 'business rollup', kicker: 'Businesses', title: 'Den', pages: ['rollup', 'clients', 'playbooks', 'recorder'], enabled: true, audience: 'owner', requiredCapabilities: ['den.recorder.link'], portable: true, copy: 'Business and client rollups using the same Den language as future dashboards.' },
  { id: 'pos', label: 'POS', icon: '$', section: 'WOLF modules', meta: 'commerce tools', kicker: 'Commerce', title: 'POS', pages: ['smart-calc', 'orders', 'ops'], enabled: true, audience: 'owner', requiredCapabilities: ['pos.links'], portable: true, copy: 'Commerce tools, Smart Calc links, and operational sales surfaces.' },
  { id: 'amp', label: 'AMP', icon: 'A', section: 'WOLF modules', meta: 'marketing engine', kicker: 'Growth', title: 'AMP', pages: ['campaigns', 'content', 'analytics'], enabled: true, audience: 'owner', requiredCapabilities: ['amp.planning'], portable: true, copy: 'Marketing, content, and promotion modules across brands.' },
  { id: 'command', label: 'Command', icon: 'C', section: 'WOLF modules', meta: 'agents and approvals', kicker: 'Owner Ops', title: 'Command', pages: ['overview', 'agents', 'tasks', 'approvals', 'systems'], enabled: true, audience: 'owner', requiredCapabilities: ['owner.approvals', 'system.health'], portable: false, copy: 'Owner-only control surface for agents, work queues, approvals, files, and system posture.' },
  { id: 'hermes', label: 'Hermes', icon: 'H', section: 'Agent surfaces', meta: 'agents and relays', kicker: 'Agent Surface', title: 'Hermes', pages: ['overview', 'inbox', 'relays'], enabled: true, audience: 'owner', requiredCapabilities: ['agents.hermes'], portable: true, copy: 'In-dashboard agent operations summary. The legacy Hermes page stays separate until this shell absorbs its controls.' },
  { id: 'omi', label: 'Omi', icon: 'O', section: 'Agent surfaces', meta: 'desktop memory', kicker: 'Second Brain', title: 'Omi', pages: ['overview', 'timeline', 'conversations', 'memories', 'actions', 'capture', 'settings'], enabled: true, audience: 'owner', requiredCapabilities: ['omi.self_host', 'omi.capture', 'omi.import'], portable: true, copy: 'Local-first second-brain module for screen/audio capture, memories, summaries, and approved imports.' },
  { id: 'office', label: 'Office', icon: 'R', section: 'Agent surfaces', meta: '3D workspace', kicker: 'Workspace', title: 'Office', pages: ['overview', 'rooms', 'presence'], enabled: true, audience: 'owner', requiredCapabilities: ['office.proxy'], portable: true, copy: 'In-dashboard workspace summary so Office stays inside Owner Ops instead of jumping to another style.' },
  { id: 'settings', label: 'Settings', icon: 'S', section: 'Agent surfaces', meta: 'access and plug-ins', kicker: 'Admin', title: 'Settings', pages: ['access', 'modules', 'roadmap'], enabled: true, audience: 'owner', requiredCapabilities: ['admin.settings'], portable: false, copy: 'Owner-only controls for who can see what, and which modules plug into each dashboard.' }
];

const DEFAULT_FLEET_NODES = [
  { id: 'msi-laptop', name: 'MSI Laptop', ip: '192.168.4.80', role: 'Windows AI Laptop', ports: [3389, 22, 11434], osType: 'windows', sshUser: 'antho' },
  { id: 'rogflow', name: 'rogflow', ip: '192.168.4.45', role: 'Windows Node', ports: [22, 3389], osType: 'windows', sshUser: 'antho' },
  { id: 'alphass', name: 'alphass', ip: '192.168.4.37', role: 'Linux Worker', ports: [22], osType: 'linux', sshUser: 'alphabs' },
  { id: 'alphabs1', name: 'alphabs1', ip: '192.168.4.174', role: 'Linux Worker', ports: [22, 11434], osType: 'linux', sshUser: 'alphabs1' },
  { id: 'alphabs', name: 'alphabs', ip: '192.168.4.187', role: 'Linux Worker', ports: [22, 11434], osType: 'linux', sshUser: 'alphabs' },
  { id: 'alphabs3', name: 'alphabs3', ip: '192.168.4.209', role: 'Wallboard Monitor', ports: [22, 3389], osType: 'linux', sshUser: 'alphabs3' },
  { id: 'alphahs2', name: 'alphahs2', ip: '192.168.4.111', role: 'LLM Node', ports: [11434, 22], osType: 'linux', sshUser: 'alphahs2' },
  { id: 'alphabs2', name: 'alphabs2', ip: '192.168.4.188', role: 'LLM Node', ports: [11434, 22], osType: 'linux', sshUser: 'alphabs2' },
  { id: 'home7', name: 'home7', ip: '192.168.4.155', role: 'LLM Node', ports: [11434, 22], osType: 'linux', sshUser: 'home7' },
  { id: 'debian', name: 'debian', ip: '192.168.4.179', role: 'Linux Node', ports: [11434, 22], osType: 'linux', sshUser: 'debian' },
  { id: 'kali', name: 'kali', ip: '192.168.4.177', role: 'Kali Linux', ports: [22], osType: 'linux', sshUser: 'kali' }
];
const DEFAULT_LOCAL_MONITOR_ALLOWED_IPS = ['192.168.4.209'];
const FLEET_SSH_KEY_PATH = '/home/alphahs/.ssh/id_ed25519';
const LOCAL_MONITOR_ALLOWED_IPS = new Set(
  (process.env.LOCAL_MONITOR_ALLOWED_IPS || DEFAULT_LOCAL_MONITOR_ALLOWED_IPS.join(','))
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
    .flatMap((ip) => [ip, `::ffff:${ip}`])
);
const EMPTY_GPU_STATUS = {
  available: false,
  name: 'GPU unavailable',
  utilization: null,
  memoryUsedMb: null,
  memoryTotalMb: null,
  temperatureC: null,
  driverVersion: null,
  powerDrawWatts: null,
  secureBootEnabled: false,
  note: 'GPU metrics pending'
};

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
  path: `${ADMIN_BASE_PATH}/socket.io`
});

const dataDir = path.join(__dirname, 'data');
const databasePath = path.join(dataDir, 'wolf-dashboard.sqlite');

fs.mkdirSync(dataDir, { recursive: true });

const db = new Database(databasePath);
const googleClient = GOOGLE_CLIENT_ID ? new OAuth2Client(GOOGLE_CLIENT_ID) : null;

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    email TEXT PRIMARY KEY,
    google_sub TEXT UNIQUE,
    given_name TEXT,
    family_name TEXT,
    full_name TEXT,
    phone TEXT,
    picture TEXT,
    role TEXT NOT NULL DEFAULT 'member',
    status TEXT NOT NULL DEFAULT 'pending',
    requested_workspace TEXT NOT NULL DEFAULT '${DEFAULT_WORKSPACE_NAME}',
    request_notes TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    requested_at TEXT,
    approved_at TEXT,
    approved_by TEXT,
    last_login_at TEXT
  )
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS performance_snapshots (
    timestamp TEXT PRIMARY KEY,
    cpu_usage INTEGER,
    cpu_cores INTEGER,
    memory_total INTEGER,
    memory_used INTEGER,
    memory_usage INTEGER,
    disk_total INTEGER,
    disk_used INTEGER,
    disk_usage INTEGER,
    network_rx INTEGER,
    network_tx INTEGER,
    load_1min REAL,
    load_5min REAL,
    load_15min REAL,
    uptime_seconds INTEGER,
    process_rss_bytes INTEGER,
    process_heap_used_bytes INTEGER,
    process_heap_total_bytes INTEGER,
    event_loop_lag_ms REAL,
    socket_clients INTEGER,
    approved_users INTEGER,
    pending_users INTEGER,
    denied_users INTEGER,
    active_sessions INTEGER
  );

  CREATE TABLE IF NOT EXISTS request_metrics (
    bucket_minute TEXT NOT NULL,
    method TEXT NOT NULL,
    route_key TEXT NOT NULL,
    request_count INTEGER NOT NULL DEFAULT 0,
    error_count INTEGER NOT NULL DEFAULT 0,
    slow_count INTEGER NOT NULL DEFAULT 0,
    total_duration_ms REAL NOT NULL DEFAULT 0,
    max_duration_ms REAL NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (bucket_minute, method, route_key)
  );

  CREATE TABLE IF NOT EXISTS performance_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT NOT NULL,
    level TEXT NOT NULL,
    scope TEXT NOT NULL,
    message TEXT NOT NULL,
    details_json TEXT
  );

  CREATE TABLE IF NOT EXISTS container_snapshots (
    bucket_minute TEXT NOT NULL,
    container_name TEXT NOT NULL,
    container_id TEXT,
    image TEXT,
    status TEXT,
    cpu_percent REAL,
    mem_usage_bytes INTEGER,
    mem_limit_bytes INTEGER,
    mem_percent REAL,
    net_rx_bytes INTEGER,
    net_tx_bytes INTEGER,
    pids INTEGER,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (bucket_minute, container_name)
  );

  CREATE TABLE IF NOT EXISTS client_performance (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT NOT NULL,
    bucket_minute TEXT NOT NULL,
    page_path TEXT NOT NULL,
    page_type TEXT NOT NULL,
    user_email TEXT,
    user_role TEXT,
    navigation_type TEXT,
    dns_ms REAL,
    connect_ms REAL,
    request_ms REAL,
    response_ms REAL,
    ttfb_ms REAL,
    dom_content_loaded_ms REAL,
    dom_complete_ms REAL,
    load_event_ms REAL,
    fcp_ms REAL,
    lcp_ms REAL,
    cls_score REAL,
    inp_ms REAL,
    js_heap_used_bytes INTEGER,
    device_memory_gb REAL,
    hardware_concurrency INTEGER,
    network_rtt_ms REAL,
    downlink_mbps REAL,
    render_blocking_count INTEGER,
    created_at TEXT NOT NULL
  );
`);

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_client_performance_bucket
  ON client_performance(bucket_minute);
`);


db.exec(`
  CREATE TABLE IF NOT EXISTS agent_token_usage (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    agent_id TEXT NOT NULL,
    agent_name TEXT NOT NULL,
    machine TEXT,
    model TEXT NOT NULL,
    provider TEXT,
    prompt_tokens INTEGER NOT NULL DEFAULT 0,
    completion_tokens INTEGER NOT NULL DEFAULT 0,
    total_tokens INTEGER NOT NULL DEFAULT 0,
    usage_source TEXT NOT NULL DEFAULT 'exact',
    request_chars INTEGER NOT NULL DEFAULT 0,
    reply_chars INTEGER NOT NULL DEFAULT 0,
    duration_ms INTEGER,
    ok INTEGER NOT NULL DEFAULT 1,
    error TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE INDEX IF NOT EXISTS idx_agent_token_usage_agent_created
  ON agent_token_usage(agent_id, created_at DESC);

  CREATE INDEX IF NOT EXISTS idx_agent_token_usage_model_created
  ON agent_token_usage(model, created_at DESC);

  CREATE INDEX IF NOT EXISTS idx_agent_token_usage_created
  ON agent_token_usage(created_at DESC);
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS module_settings (
    tenant_id TEXT NOT NULL DEFAULT 'owner',
    module_id TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    settings_json TEXT NOT NULL DEFAULT '{}',
    updated_by TEXT,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (tenant_id, module_id)
  );

  CREATE TABLE IF NOT EXISTS module_action_queue (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id TEXT NOT NULL DEFAULT 'owner',
    module_id TEXT NOT NULL,
    action_type TEXT NOT NULL,
    target TEXT NOT NULL,
    source_type TEXT NOT NULL,
    source_id TEXT,
    title TEXT NOT NULL,
    body TEXT,
    payload_json TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'pending_approval',
    requested_by TEXT,
    created_at TEXT NOT NULL,
    decided_at TEXT,
    decided_by TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_module_action_queue_module_created
  ON module_action_queue(module_id, created_at DESC);
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS game_users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    provider TEXT NOT NULL,
    provider_subject TEXT NOT NULL,
    email TEXT NOT NULL,
    name TEXT,
    avatar_url TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(provider, provider_subject)
  );

  CREATE TABLE IF NOT EXISTS chess_games (
    id TEXT PRIMARY KEY,
    invite_code TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'waiting',
    white_user_id INTEGER,
    black_user_id INTEGER,
    fen TEXT NOT NULL,
    pgn TEXT NOT NULL DEFAULT '',
    turn TEXT NOT NULL DEFAULT 'w',
    winner TEXT,
    result_reason TEXT,
    created_by_user_id INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY(white_user_id) REFERENCES game_users(id),
    FOREIGN KEY(black_user_id) REFERENCES game_users(id),
    FOREIGN KEY(created_by_user_id) REFERENCES game_users(id)
  );

  CREATE TABLE IF NOT EXISTS chess_moves (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    game_id TEXT NOT NULL,
    move_number INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    color TEXT NOT NULL,
    san TEXT NOT NULL,
    from_square TEXT,
    to_square TEXT,
    promotion TEXT,
    fen_after TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY(game_id) REFERENCES chess_games(id),
    FOREIGN KEY(user_id) REFERENCES game_users(id)
  );

  CREATE INDEX IF NOT EXISTS idx_chess_games_white_user ON chess_games(white_user_id, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_chess_games_black_user ON chess_games(black_user_id, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_chess_moves_game ON chess_moves(game_id, move_number);
`);

const insertAgentTokenUsageStatement = db.prepare(`
  INSERT INTO agent_token_usage (
    agent_id,
    agent_name,
    machine,
    model,
    provider,
    prompt_tokens,
    completion_tokens,
    total_tokens,
    usage_source,
    request_chars,
    reply_chars,
    duration_ms,
    ok,
    error,
    created_at
  ) VALUES (
    @agent_id,
    @agent_name,
    @machine,
    @model,
    @provider,
    @prompt_tokens,
    @completion_tokens,
    @total_tokens,
    @usage_source,
    @request_chars,
    @reply_chars,
    @duration_ms,
    @ok,
    @error,
    @created_at
  )
`);

const insertUserStatement = db.prepare(`
  INSERT INTO users (
    email,
    google_sub,
    given_name,
    family_name,
    full_name,
    phone,
    picture,
    role,
    status,
    requested_workspace,
    request_notes,
    created_at,
    updated_at,
    requested_at,
    approved_at,
    approved_by,
    last_login_at
  ) VALUES (
    @email,
    @google_sub,
    @given_name,
    @family_name,
    @full_name,
    @phone,
    @picture,
    @role,
    @status,
    @requested_workspace,
    @request_notes,
    @created_at,
    @updated_at,
    @requested_at,
    @approved_at,
    @approved_by,
    @last_login_at
  )
`);
const updateUserFromGoogleStatement = db.prepare(`
  UPDATE users
  SET
    google_sub = @google_sub,
    given_name = @given_name,
    family_name = @family_name,
    full_name = @full_name,
    picture = @picture,
    updated_at = @updated_at,
    last_login_at = @last_login_at
  WHERE email = @email
`);
const promoteOwnerStatement = db.prepare(`
  UPDATE users
  SET
    role = 'owner',
    status = 'approved',
    approved_at = COALESCE(approved_at, @approved_at),
    approved_by = COALESCE(approved_by, @approved_by),
    updated_at = @updated_at
  WHERE email = @email
`);
const getUserByEmailStatement = db.prepare(`
  SELECT
    email,
    google_sub,
    given_name,
    family_name,
    full_name,
    phone,
    picture,
    role,
    status,
    requested_workspace,
    request_notes,
    created_at,
    updated_at,
    requested_at,
    approved_at,
    approved_by,
    last_login_at
  FROM users
  WHERE email = ?
`);
const updateAccessRequestStatement = db.prepare(`
  UPDATE users
  SET
    phone = @phone,
    request_notes = @request_notes,
    requested_workspace = @requested_workspace,
    requested_at = @requested_at,
    updated_at = @updated_at
  WHERE email = @email
`);
const listUsersStatement = db.prepare(`
  SELECT
    email,
    given_name,
    family_name,
    full_name,
    phone,
    picture,
    role,
    status,
    requested_workspace,
    request_notes,
    requested_at,
    approved_at,
    approved_by,
    last_login_at
  FROM users
  ORDER BY
    CASE status
      WHEN 'pending' THEN 0
      WHEN 'approved' THEN 1
      ELSE 2
    END,
    COALESCE(requested_at, approved_at, last_login_at) DESC
`);
const updateApprovalStatement = db.prepare(`
  UPDATE users
  SET
    status = @status,
    role = @role,
    approved_at = @approved_at,
    approved_by = @approved_by,
    updated_at = @updated_at
  WHERE email = @email
`);
const upsertSnapshotStatement = db.prepare(`
  INSERT INTO performance_snapshots (
    timestamp,
    cpu_usage,
    cpu_cores,
    memory_total,
    memory_used,
    memory_usage,
    disk_total,
    disk_used,
    disk_usage,
    network_rx,
    network_tx,
    load_1min,
    load_5min,
    load_15min,
    uptime_seconds,
    process_rss_bytes,
    process_heap_used_bytes,
    process_heap_total_bytes,
    event_loop_lag_ms,
    socket_clients,
    approved_users,
    pending_users,
    denied_users,
    active_sessions
  ) VALUES (
    @timestamp,
    @cpu_usage,
    @cpu_cores,
    @memory_total,
    @memory_used,
    @memory_usage,
    @disk_total,
    @disk_used,
    @disk_usage,
    @network_rx,
    @network_tx,
    @load_1min,
    @load_5min,
    @load_15min,
    @uptime_seconds,
    @process_rss_bytes,
    @process_heap_used_bytes,
    @process_heap_total_bytes,
    @event_loop_lag_ms,
    @socket_clients,
    @approved_users,
    @pending_users,
    @denied_users,
    @active_sessions
  )
`);
const upsertRequestMetricStatement = db.prepare(`
  INSERT INTO request_metrics (
    bucket_minute,
    method,
    route_key,
    request_count,
    error_count,
    slow_count,
    total_duration_ms,
    max_duration_ms,
    updated_at
  ) VALUES (
    @bucket_minute,
    @method,
    @route_key,
    @request_count,
    @error_count,
    @slow_count,
    @total_duration_ms,
    @max_duration_ms,
    @updated_at
  )
  ON CONFLICT(bucket_minute, method, route_key) DO UPDATE SET
    request_count = request_count + excluded.request_count,
    error_count = error_count + excluded.error_count,
    slow_count = slow_count + excluded.slow_count,
    total_duration_ms = total_duration_ms + excluded.total_duration_ms,
    max_duration_ms = CASE
      WHEN excluded.max_duration_ms > request_metrics.max_duration_ms THEN excluded.max_duration_ms
      ELSE request_metrics.max_duration_ms
    END,
    updated_at = excluded.updated_at
`);
const insertPerformanceEventStatement = db.prepare(`
  INSERT INTO performance_events (
    timestamp,
    level,
    scope,
    message,
    details_json
  ) VALUES (
    @timestamp,
    @level,
    @scope,
    @message,
    @details_json
  )
`);
const upsertContainerSnapshotStatement = db.prepare(`
  INSERT INTO container_snapshots (
    bucket_minute,
    container_name,
    container_id,
    image,
    status,
    cpu_percent,
    mem_usage_bytes,
    mem_limit_bytes,
    mem_percent,
    net_rx_bytes,
    net_tx_bytes,
    pids,
    updated_at
  ) VALUES (
    @bucket_minute,
    @container_name,
    @container_id,
    @image,
    @status,
    @cpu_percent,
    @mem_usage_bytes,
    @mem_limit_bytes,
    @mem_percent,
    @net_rx_bytes,
    @net_tx_bytes,
    @pids,
    @updated_at
  )
  ON CONFLICT(bucket_minute, container_name) DO UPDATE SET
    container_id = excluded.container_id,
    image = excluded.image,
    status = excluded.status,
    cpu_percent = excluded.cpu_percent,
    mem_usage_bytes = excluded.mem_usage_bytes,
    mem_limit_bytes = excluded.mem_limit_bytes,
    mem_percent = excluded.mem_percent,
    net_rx_bytes = excluded.net_rx_bytes,
    net_tx_bytes = excluded.net_tx_bytes,
    pids = excluded.pids,
    updated_at = excluded.updated_at
`);
const insertClientPerformanceStatement = db.prepare(`
  INSERT INTO client_performance (
    timestamp,
    bucket_minute,
    page_path,
    page_type,
    user_email,
    user_role,
    navigation_type,
    dns_ms,
    connect_ms,
    request_ms,
    response_ms,
    ttfb_ms,
    dom_content_loaded_ms,
    dom_complete_ms,
    load_event_ms,
    fcp_ms,
    lcp_ms,
    cls_score,
    inp_ms,
    js_heap_used_bytes,
    device_memory_gb,
    hardware_concurrency,
    network_rtt_ms,
    downlink_mbps,
    render_blocking_count,
    created_at
  ) VALUES (
    @timestamp,
    @bucket_minute,
    @page_path,
    @page_type,
    @user_email,
    @user_role,
    @navigation_type,
    @dns_ms,
    @connect_ms,
    @request_ms,
    @response_ms,
    @ttfb_ms,
    @dom_content_loaded_ms,
    @dom_complete_ms,
    @load_event_ms,
    @fcp_ms,
    @lcp_ms,
    @cls_score,
    @inp_ms,
    @js_heap_used_bytes,
    @device_memory_gb,
    @hardware_concurrency,
    @network_rtt_ms,
    @downlink_mbps,
    @render_blocking_count,
    @created_at
  )
`);
const countUsersByStatusStatement = db.prepare(`
  SELECT
    SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved_users,
    SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_users,
    SUM(CASE WHEN status = 'denied' THEN 1 ELSE 0 END) AS denied_users
  FROM users
`);

const getModuleSettingStatement = db.prepare(`
  SELECT tenant_id, module_id, enabled, settings_json, updated_by, updated_at
  FROM module_settings
  WHERE tenant_id = ? AND module_id = ?
`);
const upsertModuleSettingStatement = db.prepare(`
  INSERT INTO module_settings (tenant_id, module_id, enabled, settings_json, updated_by, updated_at)
  VALUES (@tenant_id, @module_id, @enabled, @settings_json, @updated_by, @updated_at)
  ON CONFLICT(tenant_id, module_id) DO UPDATE SET
    enabled = excluded.enabled,
    settings_json = excluded.settings_json,
    updated_by = excluded.updated_by,
    updated_at = excluded.updated_at
`);
const insertModuleActionStatement = db.prepare(`
  INSERT INTO module_action_queue (
    tenant_id, module_id, action_type, target, source_type, source_id, title, body,
    payload_json, status, requested_by, created_at
  ) VALUES (
    @tenant_id, @module_id, @action_type, @target, @source_type, @source_id, @title, @body,
    @payload_json, @status, @requested_by, @created_at
  )
`);
const listModuleActionsStatement = db.prepare(`
  SELECT id, tenant_id, module_id, action_type, target, source_type, source_id, title, body,
    payload_json, status, requested_by, created_at, decided_at, decided_by
  FROM module_action_queue
  WHERE module_id = ?
  ORDER BY created_at DESC, id DESC
  LIMIT ?
`);

// Store dashboard historical data in memory for chart backfill.
let historicalData = [];
let latestAdminSnapshot = null;
let latestFleetSnapshot = { known: [], extra: [], updatedAt: null };
let latestLocalMonitorMeta = null;
let latestLocalMonitorGpu = { ...EMPTY_GPU_STATUS };
const eventCooldowns = new Map();
const eventLoopMonitor = monitorEventLoopDelay({ resolution: 20 });
eventLoopMonitor.enable();
const adminProjects = parseProjectRegistry(process.env.ADMIN_PROJECTS_JSON);

app.set('trust proxy', 1);
app.use(cors({ origin: true, credentials: true }));
app.use(express.json());
app.use((req, _res, next) => {
  if (
    req.url.startsWith(`${ADMIN_BASE_PATH}/api/`) ||
    req.url.startsWith(`${ADMIN_BASE_PATH}/auth/`)
  ) {
    req.wolfAdminPrefixed = true;
    req.url = req.url.slice(ADMIN_BASE_PATH.length) || '/';
  }
  next();
});

const sessionMiddleware = session({
  name: 'wolf_dashboard_sid',
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: 'auto',
    maxAge: 1000 * 60 * 60 * 12
  }
});
const sessionStore = sessionMiddleware.store;

app.use(sessionMiddleware);

app.use((req, res, next) => {
  if (!req.session.user?.email) {
    return next();
  }

  const freshUser = getUserByEmail(req.session.user.email);

  if (!freshUser) {
    req.session.destroy(() => next());
    return;
  }

  req.session.user = toSessionUser(freshUser);
  next();
});

app.use((req, res, next) => {
  const startedAt = process.hrtime.bigint();

  res.on('finish', () => {
    if (!req.path.startsWith('/api') && !req.path.startsWith(ADMIN_BASE_PATH)) {
      return;
    }

    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
    const routeKey = normalizeRouteKey(req.path);
    const bucketMinute = nowMinuteIso();
    const timestamp = nowIso();
    const isError = res.statusCode >= 400 ? 1 : 0;
    const isSlow = durationMs >= REQUEST_SLOW_MS ? 1 : 0;

    upsertRequestMetricStatement.run({
      bucket_minute: bucketMinute,
      method: req.method,
      route_key: routeKey,
      request_count: 1,
      error_count: isError,
      slow_count: isSlow,
      total_duration_ms: durationMs,
      max_duration_ms: durationMs,
      updated_at: timestamp
    });

    if (isSlow) {
      recordPerformanceEvent('warn', 'request', `Slow request on ${routeKey}`, {
        method: req.method,
        routeKey,
        statusCode: res.statusCode,
        durationMs: Math.round(durationMs)
      });
    }
  });

  next();
});

app.use(HERMES_OFFICE_PUBLIC_PATH, requireAgentHubOwner, proxyHermesOffice);
for (const rootProxyPath of HERMES_OFFICE_ROOT_PROXY_PATHS) {
  app.use(rootProxyPath, requireAgentHubOwner, proxyHermesOffice);
}
app.use(AGENT_HUB_PUBLIC_PATH, requireAgentHubOwner, proxyAgentHub);

io.use((socket, next) => {
  sessionMiddleware(socket.request, {}, (error) => {
    if (error) {
      return next(error);
    }

    const email = socket.request.session?.user?.email;
    const freshUser = email ? getUserByEmail(email) : null;

    if (!freshUser || freshUser.status !== 'approved') {
      return next(new Error('unauthorized'));
    }

    socket.request.session.user = toSessionUser(freshUser);
    next();
  });
});

app.get('/api/auth/session', (req, res) => {
  res.json({
    googleConfigured: Boolean(GOOGLE_CLIENT_ID),
    googleClientId: GOOGLE_CLIENT_ID,
    allowedDomain: ALLOWED_GOOGLE_DOMAIN,
    ownerConfigured: OWNER_EMAILS.size > 0,
    superUserConfigured: SUPER_USER_EMAILS.size > 0,
    adminAllowedEmail: Array.from(ADMIN_ALLOWED_EMAILS)[0] || null,
    adminRestrictedToSuperUsers: true,
    adminVersion: ADMIN_VERSION,
    user: req.session.user || null
  });
});

app.post('/auth/google', async (req, res) => {
  if (!GOOGLE_CLIENT_ID || !googleClient) {
    return res.status(503).json({
      error: 'Google sign-in is not configured yet.',
      code: 'google_not_configured'
    });
  }

  const credential = String(req.body?.credential || '').trim();

  if (!credential) {
    return res.status(400).json({ error: 'Missing Google credential.' });
  }

  try {
    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: GOOGLE_CLIENT_ID
    });
    const payload = ticket.getPayload();

    if (!payload?.email || payload.email_verified !== true) {
      return res.status(403).json({ error: 'Google email verification is required.' });
    }

    const email = normalizeEmail(payload.email);
    const signInTarget = String(req.body?.target || 'dashboard').trim().toLowerCase();

    if (signInTarget === 'admin') {
      if (!isAdminAllowedEmail(email)) {
        return res.status(403).json({
          error: 'This admin portal is limited to anthony@furnituredistributors.net.'
        });
      }
    } else if (!email.endsWith(`@${ALLOWED_GOOGLE_DOMAIN}`)) {
      return res.status(403).json({
        error: `Only @${ALLOWED_GOOGLE_DOMAIN} accounts can request access.`
      });
    }

    const user = upsertGoogleUser(payload);
    req.session.user = toSessionUser(user);

    res.json({
      ok: true,
      user: req.session.user
    });
  } catch (error) {
    console.error('Google sign-in failed:', error);
    res.status(401).json({ error: 'Google sign-in failed. Please try again.' });
  }
});

app.post('/api/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('wolf_dashboard_sid');
    res.json({ ok: true });
  });
});

app.post('/api/access-request', requireSignedIn, (req, res) => {
  const sessionUser = req.session.user;

  if (sessionUser.status === 'approved') {
    return res.status(400).json({ error: 'This account already has access.' });
  }

  const phone = String(req.body?.phone || '').trim();
  const requestNotes = String(req.body?.requestNotes || '').trim().slice(0, 500);

  if (!phone) {
    return res.status(400).json({ error: 'Phone number is required.' });
  }

  const timestamp = nowIso();
  updateAccessRequestStatement.run({
    email: sessionUser.email,
    phone,
    request_notes: requestNotes || null,
    requested_workspace: DEFAULT_WORKSPACE_NAME,
    requested_at: timestamp,
    updated_at: timestamp
  });

  const freshUser = getUserByEmail(sessionUser.email);
  req.session.user = toSessionUser(freshUser);

  res.json({
    ok: true,
    user: req.session.user
  });
});

app.get('/api/access-requests', requireOwner, (req, res) => {
  res.json({
    requests: listUsersStatement.all()
  });
});

app.post('/api/access-requests/approve', requireOwner, (req, res) => {
  const email = normalizeEmail(req.body?.email || '');
  const requestedRole = String(req.body?.role || 'member').trim().toLowerCase();
  const role = ['member', 'viewer', 'admin', 'owner'].includes(requestedRole) ? requestedRole : 'member';

  if (!email) {
    return res.status(400).json({ error: 'Email is required.' });
  }

  const existingUser = getUserByEmail(email);

  if (!existingUser) {
    return res.status(404).json({ error: 'Access request not found.' });
  }

  const timestamp = nowIso();
  updateApprovalStatement.run({
    email,
    status: 'approved',
    role,
    approved_at: timestamp,
    approved_by: req.session.user.email,
    updated_at: timestamp
  });

  res.json({
    ok: true,
    user: toSessionUser(getUserByEmail(email))
  });
});

app.post('/api/access-requests/deny', requireOwner, (req, res) => {
  const email = normalizeEmail(req.body?.email || '');

  if (!email) {
    return res.status(400).json({ error: 'Email is required.' });
  }

  const existingUser = getUserByEmail(email);

  if (!existingUser) {
    return res.status(404).json({ error: 'Access request not found.' });
  }

  const timestamp = nowIso();
  updateApprovalStatement.run({
    email,
    status: 'pending',
    role: existingUser.role || 'member',
    approved_at: null,
    approved_by: null,
    updated_at: timestamp
  });

  res.json({ ok: true });
});

app.get(['/admin', '/admin/', '/admin/index.html'], (req, res) => {
  res.set('Cache-Control', 'no-store');

  if (isAdminAllowedEmail(req.session?.user?.email)) {
    return res.sendFile(path.join(__dirname, 'admin-landing.html'));
  }

  res.sendFile(path.join(__dirname, 'index.html'));
});

app.get('/api/admin/overview', requireSuperUser, async (_req, res) => {
  try {
    const [stats, specs, requestSummary, projects, containerSummary, pageSummary] = await Promise.all([
      fetchStats(),
      fetchServerSpecs(),
      getRequestSummary(60),
      Promise.all(adminProjects.map(probeProjectHealth)),
      Promise.resolve(getContainerSummary(180)),
      Promise.resolve(getClientPerformanceSummary(180))
    ]);
    const recentEvents = getRecentEvents(20);
    res.json({
      ok: true,
      version: ADMIN_VERSION,
      now: nowIso(),
      stats,
      specs,
      requestSummary,
      containerSummary,
      pageSummary,
      projects,
      recentEvents
    });
  } catch (error) {
    console.error('Error fetching admin overview:', error);
    res.status(500).json({ error: 'Failed to fetch admin overview.' });
  }
});

app.get('/api/admin/users/activity', requireSuperUser, async (_req, res) => {
  try {
    const [activeSessions, allUsers] = await Promise.all([
      listActiveSessionUsers(),
      Promise.resolve(listUsersStatement.all())
    ]);
    const activeEmails = new Set(activeSessions.map((session) => session.email));
    const recentUsers = allUsers
      .filter((user) => user.last_login_at || user.status === 'approved')
      .sort((a, b) => new Date(b.last_login_at || b.approved_at || b.requested_at || 0) - new Date(a.last_login_at || a.approved_at || a.requested_at || 0))
      .slice(0, 25)
      .map((user) => ({
        email: user.email,
        fullName: user.full_name || user.email,
        role: user.role,
        status: user.status,
        phone: user.phone,
        lastLoginAt: user.last_login_at,
        approvedAt: user.approved_at,
        isActiveNow: activeEmails.has(user.email)
      }));

    res.json({
      ok: true,
      now: nowIso(),
      activeSessions,
      recentUsers
    });
  } catch (error) {
    console.error('Error fetching admin user activity:', error);
    res.status(500).json({ error: 'Failed to fetch user activity.' });
  }
});

app.get('/api/admin/performance', requireSuperUser, async (req, res) => {
  try {
    const windowMinutes = Math.min(Math.max(Number(req.query?.minutes || 180), 15), 24 * 60);
    res.json({
      ok: true,
      windowMinutes,
      snapshots: getPerformanceSnapshots(windowMinutes),
      requestMetrics: getRequestMetrics(windowMinutes),
      routeMetrics: getTopRouteMetrics(windowMinutes),
      containerMetrics: getContainerMetrics(windowMinutes),
      latestContainers: getLatestContainerSnapshots(),
      pageTrends: getClientPerformanceTrend(windowMinutes),
      pageMetrics: getClientPerformanceByPage(windowMinutes),
      recentPageViews: getRecentClientPerformance(15)
    });
  } catch (error) {
    console.error('Error fetching performance metrics:', error);
    res.status(500).json({ error: 'Failed to fetch performance metrics.' });
  }
});

app.get('/api/admin/errors', requireSuperUser, (req, res) => {
  try {
    const windowMinutes = Math.min(Math.max(Number(req.query?.minutes || 180), 15), 24 * 60);
    const limit = Math.min(Math.max(Number(req.query?.limit || 25), 1), 100);
    res.json({
      ok: true,
      windowMinutes,
      now: nowIso(),
      summary: getRequestSummary(windowMinutes),
      topRoutes: getTopErrorRoutes(windowMinutes),
      recentEvents: getRecentErrorEvents(limit)
    });
  } catch (error) {
    console.error('Error fetching admin errors:', error);
    res.status(500).json({ error: 'Failed to fetch admin error analytics.' });
  }
});

app.post('/api/admin/client-performance', requireSuperUser, (req, res) => {
  const pagePath = String(req.body?.pagePath || '').trim().slice(0, 160);

  if (!pagePath) {
    return res.status(400).json({ error: 'Page path is required.' });
  }

  const timestamp = nowIso();
  insertClientPerformanceStatement.run({
    timestamp,
    bucket_minute: nowMinuteIso(),
    page_path: pagePath,
    page_type: String(req.body?.pageType || 'admin').trim().slice(0, 40) || 'admin',
    user_email: req.session.user.email,
    user_role: req.session.user.role,
    navigation_type: nullableText(req.body?.navigationType, 40),
    dns_ms: nullableNumber(req.body?.dnsMs),
    connect_ms: nullableNumber(req.body?.connectMs),
    request_ms: nullableNumber(req.body?.requestMs),
    response_ms: nullableNumber(req.body?.responseMs),
    ttfb_ms: nullableNumber(req.body?.ttfbMs),
    dom_content_loaded_ms: nullableNumber(req.body?.domContentLoadedMs),
    dom_complete_ms: nullableNumber(req.body?.domCompleteMs),
    load_event_ms: nullableNumber(req.body?.loadEventMs),
    fcp_ms: nullableNumber(req.body?.fcpMs),
    lcp_ms: nullableNumber(req.body?.lcpMs),
    cls_score: nullableNumber(req.body?.clsScore),
    inp_ms: nullableNumber(req.body?.inpMs),
    js_heap_used_bytes: nullableInteger(req.body?.jsHeapUsedBytes),
    device_memory_gb: nullableNumber(req.body?.deviceMemoryGb),
    hardware_concurrency: nullableInteger(req.body?.hardwareConcurrency),
    network_rtt_ms: nullableNumber(req.body?.networkRttMs),
    downlink_mbps: nullableNumber(req.body?.downlinkMbps),
    render_blocking_count: nullableInteger(req.body?.renderBlockingCount),
    created_at: timestamp
  });

  db.prepare(`
    DELETE FROM client_performance
    WHERE id NOT IN (
      SELECT id FROM client_performance ORDER BY timestamp DESC, id DESC LIMIT 5000
    )
  `).run();

  res.json({ ok: true });
});

app.get('/api/admin/services', requireSuperUser, async (_req, res) => {
  try {
    const processes = await listPm2Processes();

    res.json({
      ok: true,
      services: processes.map(p => ({
        name: p.name,
        status: p.pm2_env.status,
        cpu: p.monit.cpu,
        memory: p.monit.memory,
        uptime: Math.round((Date.now() - p.pm2_env.pm_uptime) / 1000),
        restarts: p.pm2_env.restart_time,
        pid: p.pid
      }))
    });
  } catch (error) {
    console.error('Error fetching PM2 services:', error);
    res.status(500).json({ error: 'Failed to fetch services.' });
  }
});

app.post('/api/admin/services/:name/restart', requireSuperUser, async (req, res) => {
  const name = normalizePm2ServiceName(req.params.name);
  if (!name) return res.status(400).json({ error: 'Invalid service name.' });
  try {
    await assertPm2ServiceExists(name);
    await runCommand('pm2', ['restart', name], 30000);
    res.json({ ok: true, message: `Service ${name} restarted.` });
  } catch (error) {
    const status = error.code === 'SERVICE_NOT_FOUND' ? 404 : 500;
    console.error(`Error restarting ${name}:`, error);
    res.status(status).json({ error: status === 404 ? 'Service not found.' : `Failed to restart ${name}.` });
  }
});

app.get('/api/admin/services/:name/logs', requireSuperUser, async (req, res) => {
  const name = normalizePm2ServiceName(req.params.name);
  if (!name) return res.status(400).json({ error: 'Invalid service name.' });
  try {
    await assertPm2ServiceExists(name);
    const stdout = await runCommand('pm2', ['logs', name, '--lines', '100', '--nostream', '--raw'], 30000);
    res.json({ ok: true, logs: stdout });
  } catch (error) {
    const status = error.code === 'SERVICE_NOT_FOUND' ? 404 : 500;
    console.error(`Error fetching logs for ${name}:`, error);
    res.status(status).json({ error: status === 404 ? 'Service not found.' : `Failed to fetch logs for ${name}.` });
  }
});

app.post('/api/admin/deploy', requireSuperUser, async (req, res) => {
  const { flag } = req.body;
  const allowedFlags = ['', '--fd-only', '--admin-only'];
  
  if (!allowedFlags.includes(flag || '')) {
    return res.status(400).json({ error: 'Invalid deployment flag.' });
  }

  try {
    const { exec } = require('child_process');
    // Run in background so we don't timeout the request
    const command = `/home/alphahs/deploy-wolf.sh ${flag || ''}`;
    
    recordPerformanceEvent('info', 'deploy', `Deployment started: ${command}`, { flag });
    
    exec(command, (error, stdout, stderr) => {
      if (error) {
        console.error(`Deploy error: ${error}`);
        recordPerformanceEvent('error', 'deploy', `Deployment failed: ${command}`, { error: error.message });
        return;
      }
      recordPerformanceEvent('info', 'deploy', `Deployment finished: ${command}`);
    });

    res.json({ ok: true, message: 'Deployment triggered successfully. Check logs for progress.' });
  } catch (error) {
    console.error('Error triggering deploy:', error);
    res.status(500).json({ error: 'Failed to trigger deployment.' });
  }
});



app.get('/api/admin/modules', requireSuperUser, async (_req, res) => {
  res.json({
    ok: true,
    tenantId: 'owner',
    userId: 'owner',
    modules: getEnabledModulesForTenant('owner')
  });
});

app.get('/api/admin/modules/:id/status', requireSuperUser, async (req, res) => {
  const moduleId = normalizeModuleId(req.params.id);
  const mod = WOLF_MODULE_REGISTRY.find((item) => item.id === moduleId);
  if (!mod) return res.status(404).json({ ok: false, error: 'Module not found.' });

  try {
    const status = moduleId === 'omi' ? await getOmiModuleStatus() : getGenericModuleStatus(mod);
    res.json({ ok: true, tenantId: 'owner', moduleId, status });
  } catch (error) {
    console.error(`Error fetching module status for ${moduleId}:`, error);
    res.status(500).json({ ok: false, error: 'Failed to fetch module status.' });
  }
});

app.patch('/api/admin/modules/:id/settings', requireSuperUser, (req, res) => {
  const moduleId = normalizeModuleId(req.params.id);
  const mod = WOLF_MODULE_REGISTRY.find((item) => item.id === moduleId);
  if (!mod) return res.status(404).json({ ok: false, error: 'Module not found.' });

  const current = getModuleSetting('owner', moduleId);
  const requestedEnabled = typeof req.body?.enabled === 'boolean' ? req.body.enabled : Boolean(current.enabled);
  const safeSettings = sanitizeModuleSettings(req.body?.settings || {});
  const mergedSettings = { ...current.settings, ...safeSettings };
  const timestamp = nowIso();

  upsertModuleSettingStatement.run({
    tenant_id: 'owner',
    module_id: moduleId,
    enabled: requestedEnabled ? 1 : 0,
    settings_json: JSON.stringify(mergedSettings),
    updated_by: req.session.user.email,
    updated_at: timestamp
  });

  res.json({ ok: true, module: mergeModuleSetting(mod, getModuleSetting('owner', moduleId)) });
});

app.get('/api/admin/modules/:id/actions', requireSuperUser, (req, res) => {
  const moduleId = normalizeModuleId(req.params.id);
  const limit = Math.min(Math.max(Number(req.query?.limit || 25), 1), 100);
  res.json({ ok: true, actions: listModuleActionsStatement.all(moduleId, limit).map(formatModuleAction) });
});

app.post('/api/admin/omi/import', requireSuperUser, (req, res) => {
  const allowedTargets = new Set(['wolf_task', 'den', 'memory', 'team_hub']);
  const target = String(req.body?.target || '').trim();
  if (!allowedTargets.has(target)) return res.status(400).json({ ok: false, error: 'Invalid import target.' });

  const title = String(req.body?.title || '').trim().slice(0, 180);
  if (!title) return res.status(400).json({ ok: false, error: 'Title is required.' });

  const timestamp = nowIso();
  const payload = {
    itemType: String(req.body?.itemType || 'omi_item').slice(0, 80),
    source: 'omi',
    raw: req.body?.payload || null
  };
  const result = insertModuleActionStatement.run({
    tenant_id: 'owner',
    module_id: 'omi',
    action_type: 'import',
    target,
    source_type: String(req.body?.itemType || 'omi_item').slice(0, 80),
    source_id: String(req.body?.itemId || '').slice(0, 160) || null,
    title,
    body: String(req.body?.body || '').slice(0, 4000) || null,
    payload_json: JSON.stringify(payload),
    status: 'pending_approval',
    requested_by: req.session.user.email,
    created_at: timestamp
  });

  res.json({
    ok: true,
    action: formatModuleAction({
      id: result.lastInsertRowid,
      tenant_id: 'owner',
      module_id: 'omi',
      action_type: 'import',
      target,
      source_type: payload.itemType,
      source_id: String(req.body?.itemId || '').slice(0, 160) || null,
      title,
      body: String(req.body?.body || '').slice(0, 4000) || null,
      payload_json: JSON.stringify(payload),
      status: 'pending_approval',
      requested_by: req.session.user.email,
      created_at: timestamp,
      decided_at: null,
      decided_by: null
    })
  });
});

app.get('/api/admin/omi/overview', requireSuperUser, async (_req, res) => {
  const configured = Boolean(OMI_API_KEY);
  const status = await getOmiModuleStatus().catch((error) => ({ state: 'error', error: String(error?.message || error) }));

  if (!configured) {
    return res.json({
      ok: true,
      configured: false,
      baseUrl: OMI_API_BASE_URL,
      appUrl: 'https://app.omi.me',
      docsUrl: 'https://docs.omi.me/api-reference/introduction',
      message: 'Set OMI_API_KEY in /home/alphahs/WOLF-CENTRAL.env or /home/alphahs/web/.env, then restart wolf-admin.',
      status,
      imports: listModuleActionsStatement.all('omi', 12).map(formatModuleAction),
      timeline: [],
      conversations: [],
      memories: [],
      actionItems: [],
      folders: []
    });
  }

  try {
    const [conversations, memories, actionItems, folders] = await Promise.all([
      fetchOmiJson('/v1/dev/user/conversations?limit=8&include_transcript=false'),
      fetchOmiJson('/v1/dev/user/memories?limit=8'),
      fetchOmiJson('/v1/dev/user/action-items?limit=12'),
      fetchOmiJson('/v1/dev/user/folders')
    ]);

    res.json({
      ok: true,
      configured: true,
      baseUrl: OMI_API_BASE_URL,
      appUrl: 'https://app.omi.me',
      docsUrl: 'https://docs.omi.me/api-reference/introduction',
      conversations: Array.isArray(conversations) ? conversations : [],
      memories: Array.isArray(memories) ? memories : [],
      actionItems: Array.isArray(actionItems) ? actionItems : [],
      folders: Array.isArray(folders) ? folders : [],
      status,
      imports: listModuleActionsStatement.all('omi', 12).map(formatModuleAction),
      timeline: buildOmiTimeline(conversations, memories, actionItems)
    });
  } catch (error) {
    console.error('Error fetching Omi overview:', error);
    res.status(error.statusCode || 502).json({
      ok: false,
      configured: true,
      baseUrl: OMI_API_BASE_URL,
      error: error.publicMessage || 'Failed to fetch Omi data.'
    });
  }
});


app.get('/api/admin/agents', requireSuperUser, async (_req, res) => {
  res.json({
    ok: true,
    agents: WOLF_AGENT_ROSTER.map(serializeWolfAgent)
  });
});

app.get('/api/admin/agents/usage', requireSuperUser, async (req, res) => {
  try {
    res.json(getAgentUsageSummary(req.query.days));
  } catch (error) {
    console.error('Agent usage summary failed:', error?.message || error);
    res.status(500).json({ ok: false, error: 'Agent usage summary failed.' });
  }
});

app.get('/api/admin/agents/:agentId/health', requireSuperUser, async (req, res) => {
  const agent = getWolfAgent(req.params.agentId);
  if (!agent) return res.status(404).json({ ok: false, error: 'Agent not found.' });
  const status = await probeWolfAgentHealth(agent);
  res.status(status.ok || status.status === 'route-missing' ? 200 : 502).json(status);
});

app.post('/api/admin/agents/:agentId/message', requireSuperUser, async (req, res) => {
  const agent = getWolfAgent(req.params.agentId);
  if (!agent) return res.status(404).json({ ok: false, error: 'Agent not found.' });
  const message = String(req.body?.message || '').trim();
  if (!message) return res.status(400).json({ ok: false, error: 'Message is required.' });
  if (message.length > 12000) return res.status(400).json({ ok: false, error: 'Message is too long. Keep it under 12,000 characters.' });

  try {
    const result = await sendWolfAgentMessage(agent, message);
    res.json({
      ok: true,
      agent: serializeWolfAgent(agent),
      route: agent.baseUrl,
      durationMs: result.durationMs,
      model: result.model,
      reply: result.reply,
      usage: result.usage,
      receivedAt: nowIso()
    });
  } catch (error) {
    const status = error.statusCode === 409 ? 409 : error.statusCode === 401 || error.statusCode === 403 ? 502 : 502;
    res.status(status).json({
      ok: false,
      agent: serializeWolfAgent(agent),
      route: agent.baseUrl || null,
      error: error.statusCode === 409 ? error.message : normalizeAgentError(error)
    });
  }
});


app.get(['/games', '/games/', '/games/chess', '/games/chess/:gameId'], (_req, res) => {
  res.sendFile(path.join(__dirname, 'games.html'));
});

app.get('/api/games/session', (req, res) => {
  res.json({
    ok: true,
    googleConfigured: Boolean(GOOGLE_CLIENT_ID),
    googleClientId: GOOGLE_CLIENT_ID,
    user: req.session.gameUser || null
  });
});

app.post('/api/games/auth/google', async (req, res) => {
  if (!GOOGLE_CLIENT_ID || !googleClient) {
    return res.status(503).json({ ok: false, error: 'Google sign-in is not configured yet.' });
  }
  const credential = String(req.body?.credential || '').trim();
  if (!credential) return res.status(400).json({ ok: false, error: 'Missing Google credential.' });

  try {
    const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: GOOGLE_CLIENT_ID });
    const payload = ticket.getPayload();
    if (!payload?.sub || !payload?.email || payload.email_verified !== true) {
      return res.status(403).json({ ok: false, error: 'Verified Google email is required.' });
    }
    const user = upsertGameUserFromGoogle(payload);
    req.session.gameUser = serializeGameUser(user);
    res.json({ ok: true, user: req.session.gameUser });
  } catch (error) {
    console.error('Game Google sign-in failed:', error);
    res.status(401).json({ ok: false, error: 'Google sign-in failed. Please try again.' });
  }
});

app.post('/api/games/logout', (req, res) => {
  delete req.session.gameUser;
  res.json({ ok: true });
});

app.get('/api/games/chess', requireGameUser, (req, res) => {
  const userId = req.session.gameUser.id;
  const rows = db.prepare(`
    SELECT * FROM chess_games
    WHERE white_user_id = ? OR black_user_id = ? OR created_by_user_id = ?
    ORDER BY updated_at DESC
    LIMIT 50
  `).all(userId, userId, userId);
  res.json({ ok: true, games: rows.map((game) => serializeChessGame(game, userId)) });
});

app.post('/api/games/chess', requireGameUser, (req, res) => {
  const user = req.session.gameUser;
  const now = nowIso();
  const chess = new Chess();
  const game = {
    id: crypto.randomUUID(),
    invite_code: createInviteCode(),
    status: 'waiting',
    white_user_id: user.id,
    black_user_id: null,
    fen: chess.fen(),
    pgn: '',
    turn: 'w',
    winner: null,
    result_reason: null,
    created_by_user_id: user.id,
    created_at: now,
    updated_at: now
  };
  db.prepare(`
    INSERT INTO chess_games (id, invite_code, status, white_user_id, black_user_id, fen, pgn, turn, winner, result_reason, created_by_user_id, created_at, updated_at)
    VALUES (@id, @invite_code, @status, @white_user_id, @black_user_id, @fen, @pgn, @turn, @winner, @result_reason, @created_by_user_id, @created_at, @updated_at)
  `).run(game);
  res.json({ ok: true, game: serializeChessGame(game, user.id) });
});

app.post('/api/games/chess/:gameId/join', requireGameUser, (req, res) => {
  const user = req.session.gameUser;
  const game = getChessGameByIdOrCode(req.params.gameId);
  if (!game) return res.status(404).json({ ok: false, error: 'Chess game not found.' });
  if (game.white_user_id === user.id || game.black_user_id === user.id) {
    return res.json({ ok: true, game: serializeChessGame(game, user.id) });
  }
  if (game.black_user_id) return res.status(409).json({ ok: false, error: 'This chess game already has two players.' });
  if (game.status !== 'waiting') return res.status(409).json({ ok: false, error: 'This chess game is not accepting players.' });
  const updatedAt = nowIso();
  db.prepare(`UPDATE chess_games SET black_user_id = ?, status = 'active', updated_at = ? WHERE id = ?`).run(user.id, updatedAt, game.id);
  const updated = getChessGameByIdOrCode(game.id);
  res.json({ ok: true, game: serializeChessGame(updated, user.id) });
});

app.get('/api/games/chess/:gameId', requireGameUser, (req, res) => {
  const game = getChessGameByIdOrCode(req.params.gameId);
  if (!game) return res.status(404).json({ ok: false, error: 'Chess game not found.' });
  if (!isChessPlayer(game, req.session.gameUser.id)) return res.status(403).json({ ok: false, error: 'You are not a player in this game.' });
  res.json({ ok: true, game: serializeChessGame(game, req.session.gameUser.id), moves: listChessMoves(game.id) });
});

app.post('/api/games/chess/:gameId/move', requireGameUser, (req, res) => {
  const user = req.session.gameUser;
  const game = getChessGameByIdOrCode(req.params.gameId);
  if (!game) return res.status(404).json({ ok: false, error: 'Chess game not found.' });
  if (!isChessPlayer(game, user.id)) return res.status(403).json({ ok: false, error: 'You are not a player in this game.' });
  if (game.status !== 'active') return res.status(409).json({ ok: false, error: 'This game is not active.' });
  const color = game.white_user_id === user.id ? 'w' : 'b';
  if (game.turn !== color) return res.status(409).json({ ok: false, error: 'It is not your turn.' });

  const from = String(req.body?.from || '').trim().toLowerCase();
  const to = String(req.body?.to || '').trim().toLowerCase();
  const promotion = String(req.body?.promotion || 'q').trim().toLowerCase().slice(0, 1) || 'q';
  if (!/^[a-h][1-8]$/.test(from) || !/^[a-h][1-8]$/.test(to)) {
    return res.status(400).json({ ok: false, error: 'Move must include valid from/to squares.' });
  }

  try {
    const chess = new Chess(game.fen);
    const move = chess.move({ from, to, promotion });
    if (!move) return res.status(422).json({ ok: false, error: 'Illegal chess move.' });

    const finished = typeof chess.isGameOver === 'function' ? chess.isGameOver() : chess.game_over();
    const checkmate = typeof chess.isCheckmate === 'function' ? chess.isCheckmate() : chess.in_checkmate();
    const draw = typeof chess.isDraw === 'function' ? chess.isDraw() : chess.in_draw();
    const status = finished ? 'finished' : 'active';
    const winner = checkmate ? color : null;
    const resultReason = checkmate ? 'checkmate' : draw ? 'draw' : finished ? 'game-over' : null;
    const now = nowIso();
    const moveNumber = db.prepare('SELECT COUNT(*) AS count FROM chess_moves WHERE game_id = ?').get(game.id).count + 1;

    db.prepare(`
      UPDATE chess_games
      SET status = @status, fen = @fen, pgn = @pgn, turn = @turn, winner = @winner, result_reason = @result_reason, updated_at = @updated_at
      WHERE id = @id
    `).run({
      id: game.id,
      status,
      fen: chess.fen(),
      pgn: chess.pgn(),
      turn: chess.turn(),
      winner,
      result_reason: resultReason,
      updated_at: now
    });
    db.prepare(`
      INSERT INTO chess_moves (game_id, move_number, user_id, color, san, from_square, to_square, promotion, fen_after, created_at)
      VALUES (@game_id, @move_number, @user_id, @color, @san, @from_square, @to_square, @promotion, @fen_after, @created_at)
    `).run({
      game_id: game.id,
      move_number: moveNumber,
      user_id: user.id,
      color,
      san: move.san,
      from_square: move.from,
      to_square: move.to,
      promotion: move.promotion || null,
      fen_after: chess.fen(),
      created_at: now
    });

    const updated = getChessGameByIdOrCode(game.id);
    res.json({ ok: true, game: serializeChessGame(updated, user.id), move: { san: move.san, from: move.from, to: move.to } });
  } catch (error) {
    console.error('Chess move failed:', error);
    res.status(422).json({ ok: false, error: 'Illegal chess move.' });
  }
});

app.post('/api/games/chess/:gameId/resign', requireGameUser, (req, res) => {
  const user = req.session.gameUser;
  const game = getChessGameByIdOrCode(req.params.gameId);
  if (!game) return res.status(404).json({ ok: false, error: 'Chess game not found.' });
  if (!isChessPlayer(game, user.id)) return res.status(403).json({ ok: false, error: 'You are not a player in this game.' });
  if (game.status === 'finished') return res.status(409).json({ ok: false, error: 'This game is already finished.' });
  const color = game.white_user_id === user.id ? 'w' : 'b';
  const winner = color === 'w' ? 'b' : 'w';
  db.prepare(`UPDATE chess_games SET status = 'finished', winner = ?, result_reason = 'resignation', updated_at = ? WHERE id = ?`).run(winner, nowIso(), game.id);
  const updated = getChessGameByIdOrCode(game.id);
  res.json({ ok: true, game: serializeChessGame(updated, user.id) });
});

app.get('/api/admin/projects', requireSuperUser, async (_req, res) => {
  try {
    const projects = await Promise.all(adminProjects.map(probeProjectHealth));
    res.json({ ok: true, projects });
  } catch (error) {
    console.error('Error fetching project health:', error);
    res.status(500).json({ error: 'Failed to fetch project health.' });
  }
});

app.get('/api/admin/workspace', requireSuperUser, (req, res) => {
  try {
    const agentId = normalizeWorkspaceAgentId(req.query?.agentId || 'mason') || 'mason';
    const agent = WOLF_AGENT_ROSTER.find((item) => item.id === agentId);
    if (!agent) return res.status(404).json({ ok: false, error: 'Unknown agent.' });
    const workspace = listUserWorkspace({ agent, query: req.query?.q, kind: req.query?.kind });
    res.json({ ok: true, workspace });
  } catch (error) {
    console.error('Error reading user workspace:', error);
    res.status(500).json({ ok: false, error: 'Failed to read user workspace.' });
  }
});

app.get('/api/admin/events', requireSuperUser, (req, res) => {
  const limit = Math.min(Math.max(Number(req.query?.limit || 50), 1), 200);
  res.json({
    ok: true,
    events: getRecentEvents(limit)
  });
});

installHermesDashboard({ app, db, requireSuperUser, rootDir: __dirname });

app.get('/api/local-monitor', requireLocalRequest, async (_req, res) => {
  try {
    const [stats, monitorMeta, fleet] = await Promise.all([
      fetchStats(),
      getLocalMonitorMeta(),
      Promise.resolve(latestFleetSnapshot)
    ]);

    res.json({
      ok: true,
      timestamp: nowIso(),
      hostname: monitorMeta.hostname,
      platform: monitorMeta.platform,
      kernel: monitorMeta.kernel,
      cpuBrand: monitorMeta.cpuBrand,
      stats,
      ethernet: monitorMeta.ethernet,
      gpu: latestLocalMonitorGpu,
      fleet
    });
  } catch (error) {
    console.error('Error fetching local monitor payload:', error);
    res.status(500).json({ error: 'Failed to fetch wallboard data.' });
  }
});

app.get('/api/stats', requireApprovedUser, async (req, res) => {
  try {
    const stats = await fetchStats();
    res.json(stats);
  } catch (error) {
    console.error('Error fetching stats:', error);
    res.status(500).json({ error: 'Failed to fetch system stats' });
  }
});


function requireGameUser(req, res, next) {
  if (!req.session.gameUser?.id) {
    return res.status(401).json({ ok: false, error: 'Game sign-in is required.' });
  }
  next();
}

function upsertGameUserFromGoogle(payload) {
  const now = nowIso();
  const provider = 'google';
  const providerSubject = String(payload.sub);
  const email = normalizeEmail(payload.email);
  const name = String(payload.name || payload.given_name || email);
  const avatarUrl = String(payload.picture || '');
  db.prepare(`
    INSERT INTO game_users (provider, provider_subject, email, name, avatar_url, created_at, updated_at)
    VALUES (@provider, @provider_subject, @email, @name, @avatar_url, @created_at, @updated_at)
    ON CONFLICT(provider, provider_subject) DO UPDATE SET
      email = excluded.email,
      name = excluded.name,
      avatar_url = excluded.avatar_url,
      updated_at = excluded.updated_at
  `).run({ provider, provider_subject: providerSubject, email, name, avatar_url: avatarUrl || null, created_at: now, updated_at: now });
  return db.prepare('SELECT * FROM game_users WHERE provider = ? AND provider_subject = ?').get(provider, providerSubject);
}

function serializeGameUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    name: user.name || user.email,
    avatarUrl: user.avatar_url || null
  };
}

function createInviteCode() {
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

function getChessGameByIdOrCode(value) {
  const key = String(value || '').trim();
  return db.prepare(`
    SELECT game.*,
      white.email AS white_email, white.name AS white_name,
      black.email AS black_email, black.name AS black_name
    FROM chess_games game
    LEFT JOIN game_users white ON white.id = game.white_user_id
    LEFT JOIN game_users black ON black.id = game.black_user_id
    WHERE game.id = ? OR game.invite_code = ?
  `).get(key, key.toUpperCase());
}

function isChessPlayer(game, userId) {
  return Number(game?.white_user_id) === Number(userId) || Number(game?.black_user_id) === Number(userId);
}

function serializeChessGame(game, viewerUserId) {
  if (!game) return null;
  const viewerColor = Number(game.white_user_id) === Number(viewerUserId) ? 'w' : Number(game.black_user_id) === Number(viewerUserId) ? 'b' : null;
  return {
    id: game.id,
    inviteCode: game.invite_code,
    status: game.status,
    fen: game.fen,
    pgn: game.pgn || '',
    turn: game.turn,
    winner: game.winner || null,
    resultReason: game.result_reason || null,
    viewerColor,
    players: {
      white: game.white_user_id ? { id: game.white_user_id, email: game.white_email || null, name: game.white_name || game.white_email || 'White' } : null,
      black: game.black_user_id ? { id: game.black_user_id, email: game.black_email || null, name: game.black_name || game.black_email || 'Black' } : null
    },
    createdAt: game.created_at,
    updatedAt: game.updated_at
  };
}

function listChessMoves(gameId) {
  return db.prepare(`
    SELECT move_number AS moveNumber, color, san, from_square AS fromSquare, to_square AS toSquare, promotion, fen_after AS fenAfter, created_at AS createdAt
    FROM chess_moves
    WHERE game_id = ?
    ORDER BY move_number ASC
  `).all(gameId);
}

function healthPayload() {
  return {
    status: 'OK',
    uptime: process.uptime(),
    version: ADMIN_VERSION,
    auth: {
      googleConfigured: Boolean(GOOGLE_CLIENT_ID),
      allowedDomain: ALLOWED_GOOGLE_DOMAIN,
      ownerConfigured: OWNER_EMAILS.size > 0,
      superUserConfigured: SUPER_USER_EMAILS.size > 0
    }
  };
}

app.get(['/health', `${ADMIN_BASE_PATH}/health`], (_req, res) => {
  res.json(healthPayload());
});

// Only expose explicit public assets. Never serve the app root, source files, .env, or data/*.sqlite.
app.use('/public', express.static(path.join(__dirname, 'public'), { dotfiles: 'deny', index: false }));

io.on('connection', (socket) => {
  console.log('Approved client connected:', socket.request.session.user.email);
  socket.emit('historicalData', historicalData);

  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.request.session.user.email);
  });
});

setInterval(async () => {
  try {
    const stats = await fetchStats();
    historicalData.push(stats);

    if (historicalData.length > 100) {
      historicalData.shift();
    }

    io.emit('statsUpdate', stats);

    if (stats.cpu.usage > 80) {
      recordCooldownEvent('system:cpu-high', 'warn', 'system', `High CPU usage: ${stats.cpu.usage}%`, {
        cpuUsage: stats.cpu.usage
      });
    }

    if (stats.memory.usage > 90) {
      recordCooldownEvent('system:memory-high', 'warn', 'system', `High memory usage: ${stats.memory.usage}%`, {
        memoryUsage: stats.memory.usage,
        memoryUsedBytes: stats.memory.used,
        memoryAvailableBytes: stats.memory.free
      });
    }

    if (stats.disk && stats.disk.usage > 90) {
      recordCooldownEvent('system:disk-high', 'warn', 'system', `High disk usage: ${stats.disk.usage}%`, {
        diskUsage: stats.disk.usage
      });
    }
  } catch (error) {
    console.error('Error in stats update:', error);
    recordCooldownEvent('system:stats-loop-failed', 'error', 'system', 'Stats update loop failed', {
      error: String(error?.message || error)
    }, 60000);
  }
}, 5000);

setInterval(() => {
  collectContainerStats().catch((error) => {
    recordCooldownEvent('docker:collect-failed', 'warn', 'docker', 'Container stats collection failed', {
      error: String(error?.message || error)
    }, 60000);
  });
}, 30000);

collectContainerStats().catch(() => {});
refreshFleetStatus().catch(() => {});
refreshLocalMonitorCaches().catch(() => {});
setInterval(() => {
  refreshFleetStatus().catch((error) => {
    recordCooldownEvent('fleet:refresh-failed', 'warn', 'fleet', 'Fleet status refresh failed', {
      error: String(error?.message || error)
    }, 60000);
  });
}, 30000);
setInterval(() => {
  refreshLocalMonitorCaches().catch(() => {});
}, 30000);



function normalizeModuleId(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 80);
}

function getModuleSetting(tenantId, moduleId) {
  const row = getModuleSettingStatement.get(tenantId, moduleId);
  if (!row) return { tenantId, moduleId, enabled: true, settings: {}, updatedAt: null, updatedBy: null };
  return {
    tenantId: row.tenant_id,
    moduleId: row.module_id,
    enabled: row.enabled !== 0,
    settings: safeJson(row.settings_json, {}),
    updatedAt: row.updated_at,
    updatedBy: row.updated_by
  };
}

function mergeModuleSetting(mod, setting) {
  return {
    id: mod.id,
    label: mod.label,
    icon: mod.icon,
    section: mod.section,
    meta: mod.meta,
    kicker: mod.kicker,
    title: mod.title,
    pages: mod.pages,
    enabled: mod.enabled !== false && setting.enabled !== false,
    audience: mod.audience,
    requiredCapabilities: mod.requiredCapabilities || [],
    portable: Boolean(mod.portable),
    tenantId: setting.tenantId || 'owner',
    settings: setting.settings || {},
    copy: mod.copy
  };
}

function getEnabledModulesForTenant(tenantId) {
  return WOLF_MODULE_REGISTRY
    .map((mod) => mergeModuleSetting(mod, getModuleSetting(tenantId, mod.id)))
    .filter((mod) => mod.enabled);
}

function sanitizeModuleSettings(settings) {
  const out = {};
  for (const [key, value] of Object.entries(settings || {})) {
    if (/secret|token|key|password|credential/i.test(key)) continue;
    if (typeof value === 'string') out[key] = value.slice(0, 500);
    else if (typeof value === 'boolean' || typeof value === 'number') out[key] = value;
    else if (Array.isArray(value)) out[key] = value.slice(0, 20).map((item) => String(item).slice(0, 120));
  }
  return out;
}

function getGenericModuleStatus(mod) {
  return {
    state: 'ready',
    label: mod.label,
    tenantId: 'owner',
    portable: Boolean(mod.portable),
    capabilities: mod.requiredCapabilities || []
  };
}

async function getOmiModuleStatus() {
  const [apiHealth, desktopHealth] = await Promise.all([
    probeHttp(`${OMI_API_BASE_URL}/health`, 2500),
    probeHttp(`${OMI_DESKTOP_AGENT_URL}/health`, 1500)
  ]);
  const selfHostPathExists = await checkRemotePath(OMI_SELF_HOST_SSH_TARGET, OMI_SELF_HOST_PATH);
  return {
    state: apiHealth.ok ? 'online' : (OMI_API_KEY ? 'configured_offline' : 'setup_needed'),
    tenantId: 'owner',
    apiBaseUrl: OMI_API_BASE_URL,
    selfHostUrl: OMI_SELF_HOST_URL,
    selfHostPath: OMI_SELF_HOST_PATH,
    selfHostSshTarget: OMI_SELF_HOST_SSH_TARGET,
    selfHostPathExists,
    apiKeyConfigured: Boolean(OMI_API_KEY),
    backend: apiHealth,
    pusher: { state: process.env.OMI_PUSHER_URL || process.env.HOSTED_PUSHER_API_URL ? 'configured' : 'not_configured' },
    transcription: {
      mode: 'local-first',
      whisperMeetily: process.env.MEETILY_WHISPER_URL || 'http://127.0.0.1:8178',
      fallback: 'Omi default Deepgram path can be enabled with DEEPGRAM_API_KEY.'
    },
    summarization: {
      mode: 'local-first',
      ollama: process.env.OLLAMA_NODE_MSI_URL || 'http://192.168.4.80:11434'
    },
    desktopAgent: {
      url: OMI_DESKTOP_AGENT_URL,
      ...desktopHealth
    }
  };
}


async function checkRemotePath(target, remotePath) {
  try {
    await runCommand('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=3', target, `test -d ${shellQuote(remotePath)}`], 5000);
    return true;
  } catch (_error) {
    return false;
  }
}

function shellQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}


function getWolfAgent(agentId) {
  const normalized = normalizeModuleId(agentId);
  return WOLF_AGENT_ROSTER.find((agent) => agent.id === normalized) || null;
}

function serializeWolfAgent(agent) {
  return {
    id: agent.id,
    name: agent.name,
    machine: agent.machine || '',
    host: agent.host || '',
    port: agent.port || null,
    profile: agent.profile || '',
    role: agent.role || '',
    specialty: agent.specialty || '',
    endpointConfigured: Boolean(agent.baseUrl),
    messageConfigured: Boolean(process.env[agent.apiKeyEnv]),
    status: agent.baseUrl ? 'unchecked' : 'route-missing'
  };
}

function sanitizeHermesHealthPayload(payload) {
  const source = payload && typeof payload === 'object' ? payload : {};
  const platforms = source.platforms && typeof source.platforms === 'object'
    ? Object.fromEntries(Object.entries(source.platforms).map(([key, value]) => [
        key,
        {
          state: value?.state || null,
          errorCode: value?.error_code || value?.errorCode || null,
          updatedAt: value?.updated_at || value?.updatedAt || null
        }
      ]))
    : {};
  return {
    status: source.status || null,
    platform: source.platform || null,
    version: source.version || source.hermes_version || source.hermesVersion || null,
    gatewayState: source.gateway_state || source.gatewayState || null,
    activeAgents: Number.isFinite(Number(source.active_agents ?? source.activeAgents)) ? Number(source.active_agents ?? source.activeAgents) : null,
    exitReason: source.exit_reason || source.exitReason || null,
    updatedAt: source.updated_at || source.updatedAt || null,
    uptimeSeconds: Number.isFinite(Number(source.uptime ?? source.uptimeSeconds)) ? Number(source.uptime ?? source.uptimeSeconds) : null,
    pid: Number.isFinite(Number(source.pid)) ? Number(source.pid) : null,
    platforms
  };
}

function normalizeAgentError(error) {
  if (error?.name === 'AbortError') return 'Timed out contacting target Hermes API.';
  if (error?.statusCode === 401 || error?.statusCode === 403) return 'Target Hermes API rejected the configured credentials.';
  if (error?.statusCode && error?.message) return `Target Hermes API error: ${String(error.message).slice(0, 600)}`;
  if (error?.statusCode) return `Target Hermes API returned HTTP ${error.statusCode}.`;
  return 'Target Hermes API is unreachable.';
}

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = WOLF_AGENT_TIMEOUT_MS) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    const text = await response.text();
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch (_error) {
        data = { raw: text.slice(0, 4000) };
      }
    }
    if (!response.ok) {
      const error = new Error(data?.error?.message || data?.error || `HTTP ${response.status}`);
      error.statusCode = response.status;
      error.payload = data;
      throw error;
    }
    return data;
  } finally {
    clearTimeout(timeout);
  }
}

async function probeWolfAgentHealth(agent) {
  const safeAgent = serializeWolfAgent(agent);
  if (!agent.baseUrl) {
    return { ok: true, agent: safeAgent, status: 'route-missing', checkedAt: nowIso(), error: 'No Hermes API route is configured for this agent yet.', health: {} };
  }

  try {
    let detail = null;
    try {
      detail = await fetchJsonWithTimeout(`${agent.baseUrl}/health/detailed`, {}, WOLF_AGENT_TIMEOUT_MS);
    } catch (_detailError) {
      detail = await fetchJsonWithTimeout(`${agent.baseUrl}/health`, {}, WOLF_AGENT_TIMEOUT_MS);
    }
    return {
      ok: true,
      agent: { ...safeAgent, status: 'online' },
      status: 'online',
      route: agent.baseUrl,
      checkedAt: nowIso(),
      health: sanitizeHermesHealthPayload(detail)
    };
  } catch (error) {
    return {
      ok: false,
      agent: { ...safeAgent, status: error?.statusCode === 401 || error?.statusCode === 403 ? 'auth-failed' : 'offline' },
      status: error?.statusCode === 401 || error?.statusCode === 403 ? 'auth-failed' : 'offline',
      route: agent.baseUrl,
      checkedAt: nowIso(),
      error: normalizeAgentError(error),
      health: {}
    };
  }
}

function extractHermesReply(payload) {
  if (!payload || typeof payload !== 'object') return '';
  if (typeof payload.output_text === 'string') return payload.output_text;
  if (typeof payload.response === 'string') return payload.response;
  if (typeof payload.reply === 'string') return payload.reply;
  const choice = Array.isArray(payload.choices) ? payload.choices[0] : null;
  const content = choice?.message?.content || choice?.delta?.content || choice?.text;
  if (Array.isArray(content)) {
    return content.map((part) => typeof part === 'string' ? part : part?.text || '').filter(Boolean).join('\n');
  }
  return typeof content === 'string' ? content : '';
}

function normalizeTokenUsage(payload) {
  const usage = payload?.usage || payload?.response?.usage || payload?.metadata?.usage || null;
  const promptTokens = Number(
    usage?.prompt_tokens ??
    usage?.promptTokens ??
    usage?.input_tokens ??
    usage?.inputTokens ??
    0
  );
  const completionTokens = Number(
    usage?.completion_tokens ??
    usage?.completionTokens ??
    usage?.output_tokens ??
    usage?.outputTokens ??
    0
  );
  const totalTokens = Number(
    usage?.total_tokens ??
    usage?.totalTokens ??
    0
  );

  const safePrompt = Number.isFinite(promptTokens) && promptTokens > 0 ? Math.round(promptTokens) : 0;
  const safeCompletion = Number.isFinite(completionTokens) && completionTokens > 0 ? Math.round(completionTokens) : 0;
  const combined = safePrompt + safeCompletion;
  const safeTotal = Number.isFinite(totalTokens) && totalTokens > 0 ? Math.round(totalTokens) : combined;

  if (safeTotal > 0 || combined > 0) {
    return {
      promptTokens: safePrompt,
      completionTokens: safeCompletion,
      totalTokens: safeTotal || combined,
      source: 'exact'
    };
  }

  return {
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    source: 'missing'
  };
}

function recordAgentTokenUsage({ agent, model, usage, message, reply, durationMs, ok = true, error = '' }) {
  try {
    insertAgentTokenUsageStatement.run({
      agent_id: agent.id,
      agent_name: agent.name,
      machine: agent.machine || '',
      model: model || 'default',
      provider: null,
      prompt_tokens: usage?.promptTokens || 0,
      completion_tokens: usage?.completionTokens || 0,
      total_tokens: usage?.totalTokens || 0,
      usage_source: usage?.source || 'missing',
      request_chars: String(message || '').length,
      reply_chars: String(reply || '').length,
      duration_ms: Number.isFinite(Number(durationMs)) ? Math.round(Number(durationMs)) : null,
      ok: ok ? 1 : 0,
      error: error ? String(error).slice(0, 600) : null,
      created_at: nowIso()
    });
  } catch (recordError) {
    console.warn('Agent token usage record failed:', recordError?.message || recordError);
  }
}

function normalizeUsageRow(row) {
  return {
    ...row,
    messages: Number(row?.messages || 0),
    promptTokens: Number(row?.promptTokens || 0),
    completionTokens: Number(row?.completionTokens || 0),
    totalTokens: Number(row?.totalTokens || 0),
    estimatedTokens: Number(row?.estimatedTokens || 0)
  };
}

function getAgentUsageSummary(days = 30) {
  const safeDays = Math.min(Math.max(Number(days) || 30, 1), 3650);
  const since = new Date(Date.now() - safeDays * 24 * 60 * 60 * 1000).toISOString();
  const agents = db.prepare(`
    SELECT
      agent_id AS agentId,
      agent_name AS agentName,
      machine,
      COUNT(*) AS messages,
      SUM(prompt_tokens) AS promptTokens,
      SUM(completion_tokens) AS completionTokens,
      SUM(total_tokens) AS totalTokens,
      SUM(CASE WHEN usage_source = 'estimated' THEN total_tokens ELSE 0 END) AS estimatedTokens,
      MAX(created_at) AS lastUsedAt
    FROM agent_token_usage
    WHERE created_at >= @since
    GROUP BY agent_id, agent_name, machine
    ORDER BY totalTokens DESC, agentName ASC
  `).all({ since }).map(normalizeUsageRow);

  const models = db.prepare(`
    SELECT
      agent_id AS agentId,
      model,
      COUNT(*) AS messages,
      SUM(prompt_tokens) AS promptTokens,
      SUM(completion_tokens) AS completionTokens,
      SUM(total_tokens) AS totalTokens,
      SUM(CASE WHEN usage_source = 'estimated' THEN total_tokens ELSE 0 END) AS estimatedTokens,
      MAX(created_at) AS lastUsedAt
    FROM agent_token_usage
    WHERE created_at >= @since
    GROUP BY agent_id, model
    ORDER BY totalTokens DESC, model ASC
  `).all({ since }).map(normalizeUsageRow);

  const modelMap = new Map();
  for (const row of models) {
    if (!modelMap.has(row.agentId)) modelMap.set(row.agentId, []);
    modelMap.get(row.agentId).push(row);
  }

  const enrichedAgents = agents.map((agentRow) => ({
    ...agentRow,
    models: modelMap.get(agentRow.agentId) || []
  }));

  const allTime = normalizeUsageRow(db.prepare(`
    SELECT
      COUNT(*) AS messages,
      SUM(prompt_tokens) AS promptTokens,
      SUM(completion_tokens) AS completionTokens,
      SUM(total_tokens) AS totalTokens,
      SUM(CASE WHEN usage_source = 'estimated' THEN total_tokens ELSE 0 END) AS estimatedTokens
    FROM agent_token_usage
  `).get() || {});

  return {
    ok: true,
    days: safeDays,
    allTime,
    agents: enrichedAgents,
    updatedAt: nowIso()
  };
}

async function sendWolfAgentMessage(agent, message) {
  if (!agent.baseUrl) {
    const error = new Error('No Hermes API route is configured for this agent yet.');
    error.statusCode = 409;
    throw error;
  }
  const apiKey = process.env[agent.apiKeyEnv] || process.env.WOLF_AGENT_API_KEY || '';
  if (!apiKey) {
    const error = new Error(`Message token is not configured server-side for ${agent.name}. Set ${agent.apiKeyEnv} on AlphaHS.`);
    error.statusCode = 409;
    throw error;
  }
  const started = Date.now();
  const model = process.env[agent.modelEnv] || WOLF_AGENT_DEFAULT_MODEL;
  const payload = await fetchJsonWithTimeout(`${agent.baseUrl}/v1/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      stream: false,
      messages: [
        { role: 'system', content: `You are ${agent.name}. Reply concisely to Anthony through the WOLF Admin command module. Do not expose secrets.` },
        { role: 'user', content: message }
      ]
    })
  }, WOLF_AGENT_MESSAGE_TIMEOUT_MS);
  const reply = extractHermesReply(payload) || 'Target Hermes API returned no text reply.';
  const durationMs = Date.now() - started;
  const usage = normalizeTokenUsage(payload);
  recordAgentTokenUsage({ agent, model, usage, message, reply, durationMs, ok: true });
  return {
    payload,
    reply,
    usage,
    durationMs,
    model
  };
}

async function probeHttp(url, timeoutMs) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal });
    return { ok: response.ok, status: response.status, url };
  } catch (error) {
    return { ok: false, status: null, url, error: String(error?.message || error) };
  } finally {
    clearTimeout(timeout);
  }
}

function buildOmiTimeline(conversations, memories, actionItems) {
  const rows = [];
  for (const item of Array.isArray(conversations) ? conversations : []) rows.push({ type: 'conversation', ...item });
  for (const item of Array.isArray(memories) ? memories : []) rows.push({ type: 'memory', ...item });
  for (const item of Array.isArray(actionItems) ? actionItems : []) rows.push({ type: 'action', ...item });
  return rows
    .sort((a, b) => new Date(b.created_at || b.started_at || b.updated_at || 0) - new Date(a.created_at || a.started_at || a.updated_at || 0))
    .slice(0, 30);
}

function formatModuleAction(row) {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    moduleId: row.module_id,
    actionType: row.action_type,
    target: row.target,
    sourceType: row.source_type,
    sourceId: row.source_id,
    title: row.title,
    body: row.body,
    payload: safeJson(row.payload_json, {}),
    status: row.status,
    requestedBy: row.requested_by,
    createdAt: row.created_at,
    decidedAt: row.decided_at,
    decidedBy: row.decided_by
  };
}

function safeJson(value, fallback) {
  try { return value ? JSON.parse(value) : fallback; } catch (_error) { return fallback; }
}

async function fetchOmiJson(pathname) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(`${OMI_API_BASE_URL}${pathname}`, {
      headers: {
        Authorization: `Bearer ${OMI_API_KEY}`,
        Accept: 'application/json'
      },
      signal: controller.signal
    });
    const text = await response.text();
    let payload = null;
    if (text) {
      try { payload = JSON.parse(text); } catch (_error) { payload = text; }
    }
    if (!response.ok) {
      const error = new Error(`Omi API returned ${response.status}`);
      error.statusCode = response.status === 401 || response.status === 403 ? 502 : response.status;
      error.publicMessage = response.status === 401 || response.status === 403
        ? 'Omi rejected the configured API key. Create a fresh Developer key in the Omi app.'
        : `Omi API returned ${response.status}.`;
      error.payload = payload;
      throw error;
    }
    return payload;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchStats() {
  const [cpu, mem, disk, network, uptime, sessionCount, userStatusCounts] = await Promise.all([
    si.currentLoad(),
    si.mem(),
    si.fsSize(),
    si.networkStats(),
    si.time(),
    countActiveSessions(),
    Promise.resolve(countUsersByStatusStatement.get() || {})
  ]);
  const loadAverage = os.loadavg();
  const processMemory = process.memoryUsage();
  const eventLoopLagMs = Number(eventLoopMonitor.mean || 0) / 1e6;
  const memoryAvailable = Math.max(Number(mem.available || mem.free || 0), 0);
  const memoryUsed = Math.max(mem.total - memoryAvailable, 0);
  eventLoopMonitor.reset();

  const snapshot = {
    timestamp: nowIso(),
    cpu: {
      usage: Math.round(cpu.currentLoad),
      cores: cpu.cpus.length
    },
    memory: {
      total: mem.total,
      used: memoryUsed,
      free: memoryAvailable,
      usage: Math.round((memoryUsed / mem.total) * 100),
      cached: mem.cached,
      buffers: mem.buffers
    },
    disk: disk.length > 0 ? {
      total: disk[0].size,
      used: disk[0].used,
      available: disk[0].available,
      usage: Math.round((disk[0].used / disk[0].size) * 100)
    } : null,
    network: network.length > 0 ? {
      rx: network[0].rx_bytes,
      tx: network[0].tx_bytes
    } : null,
    load: {
      '1min': Math.round(loadAverage[0] * 100) / 100,
      '5min': Math.round(loadAverage[1] * 100) / 100,
      '15min': Math.round(loadAverage[2] * 100) / 100
    },
    uptime: uptime.uptime,
    process: {
      rss: processMemory.rss,
      heapUsed: processMemory.heapUsed,
      heapTotal: processMemory.heapTotal,
      eventLoopLagMs: Math.round(eventLoopLagMs * 100) / 100
    },
    app: {
      socketClients: io.of('/').sockets.size,
      approvedUsers: Number(userStatusCounts.approved_users || 0),
      pendingUsers: Number(userStatusCounts.pending_users || 0),
      deniedUsers: Number(userStatusCounts.denied_users || 0),
      activeSessions: sessionCount
    }
  };

  latestAdminSnapshot = snapshot;
  persistSnapshot(snapshot);

  return snapshot;
}

async function fetchServerSpecs() {
  const [cpu, osInfo, mem, fsSize, system, dockerInfo, dockerContainers, networkInterfaces] = await Promise.all([
    si.cpu(),
    si.osInfo(),
    si.mem(),
    si.fsSize(),
    si.system(),
    safeMetric(() => si.dockerInfo()),
    safeMetric(() => si.dockerContainers(true)),
    safeMetric(() => si.networkInterfaces())
  ]);

  return {
    hostname: os.hostname(),
    platform: `${osInfo.distro || os.platform()} ${osInfo.release || ''}`.trim(),
    kernel: osInfo.kernel || '',
    arch: os.arch(),
    cpu: {
      manufacturer: cpu.manufacturer || '',
      brand: cpu.brand || '',
      cores: cpu.cores || os.cpus().length,
      physicalCores: cpu.physicalCores || null,
      speedGHz: cpu.speed || null
    },
    memory: {
      total: mem.total,
      free: mem.free
    },
    system: {
      manufacturer: system.manufacturer || '',
      model: system.model || ''
    },
    disks: Array.isArray(fsSize)
      ? fsSize.map((entry) => ({
          fs: entry.fs,
          type: entry.type,
          size: entry.size,
          used: entry.used,
          use: entry.use
        }))
      : [],
    docker: {
      info: dockerInfo || null,
      containers: Array.isArray(dockerContainers)
        ? dockerContainers.slice(0, 20).map((container) => ({
            id: container.id,
            name: container.name,
            image: container.image,
            state: container.state,
            status: container.status,
            cpuPercent: container.cpuPercent,
            memUsage: container.memUsage,
            memPercent: container.memPercent
          }))
        : []
    },
    networkInterfaces: Array.isArray(networkInterfaces)
      ? networkInterfaces
          .filter((entry) => !entry.internal)
          .slice(0, 10)
          .map((entry) => ({
            iface: entry.iface,
            ip4: entry.ip4,
            speed: entry.speed,
            type: entry.type
          }))
      : []
  };
}

async function fetchGpuStatus() {
  const [graphics, secureBootState, pciGpuName] = await Promise.all([
    safeMetric(() => si.graphics()),
    safeMetric(() => runCommand('mokutil', ['--sb-state'])),
    safeMetric(async () => {
      const output = await runCommand('lspci', []);
      return output
        .split('\n')
        .find((line) => /nvidia/i.test(line)) || null;
    })
  ]);

  const controllers = Array.isArray(graphics?.controllers) ? graphics.controllers : [];
  const displays = Array.isArray(graphics?.displays) ? graphics.displays : [];
  const preferredController = controllers.find((entry) =>
    /nvidia/i.test(`${entry.vendor || ''} ${entry.model || ''}`)
  ) || controllers[0] || null;

  try {
    const output = await runCommand('nvidia-smi', [
      '--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu,driver_version,power.draw',
      '--format=csv,noheader,nounits'
    ]);
    const firstLine = output.split('\n').find(Boolean) || '';
    const [name, utilizationGpu, memoryUsed, memoryTotal, temperatureGpu, driverVersion, powerDraw] = firstLine
      .split(',')
      .map((value) => value.trim());

    return {
      available: true,
      name: name || preferredController?.model || pciGpuName || 'NVIDIA GPU',
      utilization: nullableNumber(utilizationGpu),
      memoryUsedMb: nullableNumber(memoryUsed),
      memoryTotalMb: nullableNumber(memoryTotal),
      temperatureC: nullableNumber(temperatureGpu),
      driverVersion: driverVersion || preferredController?.driverVersion || null,
      powerDrawWatts: nullableNumber(powerDraw),
      secureBootEnabled: /enabled/i.test(String(secureBootState || '')),
      note: 'Live NVIDIA metrics'
    };
  } catch (error) {
    return {
      available: false,
      name: preferredController?.model || pciGpuName || 'NVIDIA GPU detected',
      utilization: null,
      memoryUsedMb: null,
      memoryTotalMb: null,
      temperatureC: null,
      driverVersion: preferredController?.driverVersion || null,
      powerDrawWatts: null,
      secureBootEnabled: /enabled/i.test(String(secureBootState || '')),
      note: /key was rejected by service/i.test(String(error?.message || ''))
        ? 'Driver blocked by Secure Boot key enrollment.'
        : 'GPU detected, but live NVIDIA metrics are unavailable.'
    };
  }
}

async function fetchLocalMonitorMeta() {
  const [cpu, osInfo, networkInterfaces] = await Promise.all([
    si.cpu(),
    si.osInfo(),
    safeMetric(() => si.networkInterfaces())
  ]);

  const ethernet = (Array.isArray(networkInterfaces) ? networkInterfaces : []).find((entry) => {
    const type = String(entry?.type || '').toLowerCase();
    return type === 'wired' || type === 'ethernet';
  }) || (Array.isArray(networkInterfaces) ? networkInterfaces[0] : null) || null;

  return {
    hostname: os.hostname(),
    platform: `${osInfo.distro || os.platform()} ${osInfo.release || ''}`.trim(),
    kernel: osInfo.kernel || '',
    cpuBrand: cpu.brand || '',
    ethernet: ethernet
      ? {
          iface: ethernet.iface,
          ip4: ethernet.ip4,
          speed: ethernet.speed,
          type: ethernet.type
        }
      : null
  };
}

async function refreshLocalMonitorCaches() {
  try {
    latestLocalMonitorMeta = await fetchLocalMonitorMeta();
  } catch (_error) {
    if (!latestLocalMonitorMeta) {
      latestLocalMonitorMeta = {
        hostname: os.hostname(),
        platform: os.platform(),
        kernel: '',
        cpuBrand: '',
        ethernet: null
      };
    }
  }

  fetchGpuStatus()
    .then((gpu) => {
      latestLocalMonitorGpu = gpu || { ...EMPTY_GPU_STATUS };
    })
    .catch(() => {
      if (!latestLocalMonitorGpu) {
        latestLocalMonitorGpu = { ...EMPTY_GPU_STATUS };
      }
    });
}

async function getLocalMonitorMeta() {
  if (!latestLocalMonitorMeta) {
    await refreshLocalMonitorCaches();
  }

  return latestLocalMonitorMeta || {
    hostname: os.hostname(),
    platform: os.platform(),
    kernel: '',
    cpuBrand: '',
    ethernet: null
  };
}

async function fetchFleetStatus() {
  const knownNodes = await Promise.all(DEFAULT_FLEET_NODES.map((node) => probeFleetNode(node)));
  const extraNodes = await discoverAdditionalWiredNodes(new Set(knownNodes.map((node) => node.ip)));
  return {
    known: knownNodes,
    extra: extraNodes,
    updatedAt: nowIso()
  };
}

async function refreshFleetStatus() {
  latestFleetSnapshot = await fetchFleetStatus();
  return latestFleetSnapshot;
}

async function probeFleetNode(node) {
  const pingResult = await pingHost(node.ip);
  const portResults = await Promise.all((node.ports || []).map(async (port) => ({
    port,
    open: await probeTcpPort(node.ip, port)
  })));
  const openPorts = portResults.filter((entry) => entry.open).map((entry) => entry.port);
  const online = pingResult.online || openPorts.length > 0;
  const metrics = online
    ? await fetchNodeMonitorMetrics({
        ...node,
        openPorts
      })
    : null;

  return {
    id: node.id,
    name: node.name,
    ip: node.ip,
    role: node.role,
    online,
    latencyMs: pingResult.latencyMs,
    openPorts,
    metrics,
    primaryService: describePrimaryService(openPorts),
    note: online
      ? (pingResult.online ? `Ping ${pingResult.latencyMs ?? '--'} ms` : 'Responding on service port only')
      : 'Offline or not answering monitored probes'
  };
}

async function discoverAdditionalWiredNodes(knownIps) {
  const localIps = new Set(['192.168.4.1', '192.168.4.129', '192.168.4.130']);
  const neighborsRaw = await safeMetric(() => runCommand('ip', ['neigh', 'show', 'dev', 'enp2s0']));
  if (!neighborsRaw) {
    return [];
  }

  const ips = neighborsRaw
    .split('\n')
    .map((line) => line.trim().split(/\s+/)[0])
    .filter((ip) => ip && !localIps.has(ip) && !knownIps.has(ip));

  const uniqueIps = Array.from(new Set(ips)).slice(0, 12);
  const discovered = await Promise.all(uniqueIps.map(async (ip) => {
    const pingResult = await pingHost(ip);
    const commonPorts = [22, 80, 443, 445, 3389, 11434];
    const portResults = await Promise.all(commonPorts.map(async (port) => ({
      port,
      open: await probeTcpPort(ip, port)
    })));
    const openPorts = portResults.filter((entry) => entry.open).map((entry) => entry.port);
    const online = pingResult.online || openPorts.length > 0;

    if (!online) {
      return null;
    }

    return {
      ip,
      online,
      latencyMs: pingResult.latencyMs,
      openPorts,
      primaryService: describePrimaryService(openPorts)
    };
  }));

  return discovered.filter(Boolean);
}

async function pingHost(ip) {
  try {
    const output = await runCommand('ping', ['-c', '1', '-W', '1', ip]);
    const match = output.match(/time=([\d.]+)\s*ms/i);
    return {
      online: true,
      latencyMs: match ? Math.round(Number.parseFloat(match[1]) * 100) / 100 : null
    };
  } catch (_error) {
    return {
      online: false,
      latencyMs: null
    };
  }
}

async function probeTcpPort(ip, port) {
  try {
    await runCommand('nc', ['-z', '-w', '1', ip, String(port)]);
    return true;
  } catch (_error) {
    return false;
  }
}

function describePrimaryService(openPorts) {
  if (openPorts.includes(11434)) return 'Ollama';
  if (openPorts.includes(22)) return 'SSH';
  if (openPorts.includes(3389)) return 'RDP';
  if (openPorts.includes(445)) return 'SMB';
  if (openPorts.includes(443)) return 'HTTPS';
  if (openPorts.includes(80)) return 'HTTP';
  return openPorts.length ? `Ports ${openPorts.join(', ')}` : 'No probed ports open';
}

async function fetchNodeMonitorMetrics(node) {
  if (!node?.sshUser || !node?.ip || !node?.openPorts?.includes(22)) {
    return null;
  }

  try {
    const output = node.osType === 'windows'
      ? await runWindowsNodeMetrics(node)
      : await runLinuxNodeMetrics(node);
    return parseNodeMetricsOutput(output);
  } catch (error) {
    console.warn(`Fleet metrics failed for ${node.name || node.ip}:`, error?.message || error, error?.stderr || '');
    return null;
  }
}

async function runLinuxNodeMetrics(node) {
  const script = [
    'read _ u1 n1 s1 i1 w1 irq1 si1 st1 _ < /proc/stat',
    't1=$((u1+n1+s1+i1+w1+irq1+si1+st1))',
    'id1=$((i1+w1))',
    'sleep 0.2',
    'read _ u2 n2 s2 i2 w2 irq2 si2 st2 _ < /proc/stat',
    't2=$((u2+n2+s2+i2+w2+irq2+si2+st2))',
    'id2=$((i2+w2))',
    'dt=$((t2-t1))',
    'di=$((id2-id1))',
    'cpu=0',
    'if [ "$dt" -gt 0 ]; then cpu=$(((100*(dt-di))/dt)); fi',
    "mt=$(awk '/MemTotal:/ {print $2*1024}' /proc/meminfo)",
    "ma=$(awk '/MemAvailable:/ {print $2*1024}' /proc/meminfo)",
    'mu=$((mt-ma))',
    'mp=0',
    'if [ "$mt" -gt 0 ]; then mp=$(((100*mu)/mt)); fi',
    "read dtot duse dpct <<EOF2\n$(df -B1 / | awk 'NR==2 {gsub(/%/, \"\", $5); print $2, $3, $5}')\nEOF2",
    "up=$(cut -d. -f1 /proc/uptime)",
    "iface=$(ip route show default | awk '/default/ {print $5; exit}')",
    "if [ -z \"$iface\" ]; then iface=$(ls /sys/class/net | grep -v '^lo$' | head -n1); fi",
    'rx=0',
    'tx=0',
    'speed=0',
    'if [ -n "$iface" ]; then',
    '  rx=$(cat /sys/class/net/$iface/statistics/rx_bytes 2>/dev/null || echo 0)',
    '  tx=$(cat /sys/class/net/$iface/statistics/tx_bytes 2>/dev/null || echo 0)',
    '  speed=$(cat /sys/class/net/$iface/speed 2>/dev/null || echo 0)',
    'fi',
    'printf "cpu_pct=%s\nmem_total=%s\nmem_used=%s\nmem_pct=%s\ndisk_total=%s\ndisk_used=%s\ndisk_pct=%s\nuptime_s=%s\niface=%s\nrx=%s\ntx=%s\nspeed=%s\n" "$cpu" "$mt" "$mu" "$mp" "$dtot" "$duse" "$dpct" "$up" "$iface" "$rx" "$tx" "$speed"'
  ].join('\n');
  const encoded = Buffer.from(script).toString('base64');

  return runCommand('ssh', [
    '-F', '/dev/null',
    '-i', FLEET_SSH_KEY_PATH,
    '-o', 'BatchMode=yes',
    '-o', 'IdentitiesOnly=yes',
    '-o', 'StrictHostKeyChecking=no',
    '-o', 'UserKnownHostsFile=/dev/null',
    '-o', 'ConnectTimeout=4',
    `${node.sshUser}@${node.ip}`,
    `bash -lc "$(printf '%s' '${encoded}' | base64 -d)"`
  ], 6000);
}

async function runWindowsNodeMetrics(node) {
  const command = [
    '$cpu = [int][math]::Round((Get-CimInstance Win32_Processor | Measure-Object -Property LoadPercentage -Average).Average)',
    '$os = Get-CimInstance Win32_OperatingSystem',
    '$memTotal = [int64]$os.TotalVisibleMemorySize * 1024',
    '$memFree = [int64]$os.FreePhysicalMemory * 1024',
    '$memUsed = $memTotal - $memFree',
    '$memPct = if ($memTotal -gt 0) { [int][math]::Round(($memUsed / $memTotal) * 100) } else { 0 }',
    "$disk = Get-CimInstance Win32_LogicalDisk -Filter \"DeviceID='C:'\"",
    '$diskTotal = if ($disk) { [int64]$disk.Size } else { 0 }',
    '$diskFree = if ($disk) { [int64]$disk.FreeSpace } else { 0 }',
    '$diskUsed = $diskTotal - $diskFree',
    '$diskPct = if ($diskTotal -gt 0) { [int][math]::Round(($diskUsed / $diskTotal) * 100) } else { 0 }',
    '$uptime = [int][math]::Floor(((Get-Date) - $os.LastBootUpTime).TotalSeconds)',
    "$route = Get-NetRoute -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' | Sort-Object RouteMetric | Select-Object -First 1",
    '$iface = if ($route) { $route.InterfaceAlias } else { "" }',
    '$rx = 0; $tx = 0; $speed = 0',
    'if ($iface) {',
    '  $stats = Get-NetAdapterStatistics -Name $iface -ErrorAction SilentlyContinue',
    '  if ($stats) { $rx = [int64]$stats.ReceivedBytes; $tx = [int64]$stats.SentBytes }',
    '  $adapter = Get-NetAdapter -Name $iface -ErrorAction SilentlyContinue',
    '  if ($adapter -and $adapter.LinkSpeed) {',
    '    $speedString = [string]$adapter.LinkSpeed',
    '    if ($speedString -match "^(\\d+)") { $speed = [int64]$Matches[1] }',
    '  }',
    '}',
    'Write-Output "cpu_pct=$cpu"',
    'Write-Output "mem_total=$memTotal"',
    'Write-Output "mem_used=$memUsed"',
    'Write-Output "mem_pct=$memPct"',
    'Write-Output "disk_total=$diskTotal"',
    'Write-Output "disk_used=$diskUsed"',
    'Write-Output "disk_pct=$diskPct"',
    'Write-Output "uptime_s=$uptime"',
    'Write-Output "iface=$iface"',
    'Write-Output "rx=$rx"',
    'Write-Output "tx=$tx"',
    'Write-Output "speed=$speed"'
  ].join('; ');
  const encoded = Buffer.from(command, 'utf16le').toString('base64');

  return runCommand('ssh', [
    '-F', '/dev/null',
    '-i', FLEET_SSH_KEY_PATH,
    '-o', 'BatchMode=yes',
    '-o', 'IdentitiesOnly=yes',
    '-o', 'StrictHostKeyChecking=no',
    '-o', 'UserKnownHostsFile=/dev/null',
    '-o', 'ConnectTimeout=4',
    `${node.sshUser}@${node.ip}`,
    `powershell -NoProfile -EncodedCommand ${encoded}`
  ], 6000);
}

function parseNodeMetricsOutput(output) {
  const values = Object.fromEntries(
    String(output || '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const separator = line.indexOf('=');
        return separator === -1
          ? [line, '']
          : [line.slice(0, separator), line.slice(separator + 1)];
      })
  );

  if (!Object.keys(values).length) {
    return null;
  }

  return {
    cpuUsage: nullableNumber(values.cpu_pct),
    memoryTotal: nullableNumber(values.mem_total),
    memoryUsed: nullableNumber(values.mem_used),
    memoryUsage: nullableNumber(values.mem_pct),
    diskTotal: nullableNumber(values.disk_total),
    diskUsed: nullableNumber(values.disk_used),
    diskUsage: nullableNumber(values.disk_pct),
    uptimeSeconds: nullableNumber(values.uptime_s),
    iface: values.iface || '',
    rxBytes: nullableNumber(values.rx),
    txBytes: nullableNumber(values.tx),
    linkSpeedMbps: nullableNumber(values.speed)
  };
}

function persistSnapshot(snapshot) {
  upsertSnapshotStatement.run({
    timestamp: snapshot.timestamp,
    cpu_usage: snapshot.cpu.usage,
    cpu_cores: snapshot.cpu.cores,
    memory_total: snapshot.memory.total,
    memory_used: snapshot.memory.used,
    memory_usage: snapshot.memory.usage,
    disk_total: snapshot.disk?.total || null,
    disk_used: snapshot.disk?.used || null,
    disk_usage: snapshot.disk?.usage || null,
    network_rx: snapshot.network?.rx || null,
    network_tx: snapshot.network?.tx || null,
    load_1min: snapshot.load['1min'],
    load_5min: snapshot.load['5min'],
    load_15min: snapshot.load['15min'],
    uptime_seconds: snapshot.uptime,
    process_rss_bytes: snapshot.process.rss,
    process_heap_used_bytes: snapshot.process.heapUsed,
    process_heap_total_bytes: snapshot.process.heapTotal,
    event_loop_lag_ms: snapshot.process.eventLoopLagMs,
    socket_clients: snapshot.app.socketClients,
    approved_users: snapshot.app.approvedUsers,
    pending_users: snapshot.app.pendingUsers,
    denied_users: snapshot.app.deniedUsers,
    active_sessions: snapshot.app.activeSessions
  });

  db.prepare(`
    DELETE FROM performance_snapshots
    WHERE timestamp NOT IN (
      SELECT timestamp FROM performance_snapshots ORDER BY timestamp DESC LIMIT 2880
    )
  `).run();
}

function getPerformanceSnapshots(windowMinutes) {
  const since = minutesAgoIso(windowMinutes);
  return db.prepare(`
    SELECT
      timestamp,
      cpu_usage,
      cpu_cores,
      memory_total,
      memory_used,
      memory_usage,
      disk_total,
      disk_used,
      disk_usage,
      network_rx,
      network_tx,
      load_1min,
      load_5min,
      load_15min,
      uptime_seconds,
      process_rss_bytes,
      process_heap_used_bytes,
      process_heap_total_bytes,
      event_loop_lag_ms,
      socket_clients,
      approved_users,
      pending_users,
      denied_users,
      active_sessions
    FROM performance_snapshots
    WHERE timestamp >= ?
    ORDER BY timestamp ASC
  `).all(since);
}

function getRequestMetrics(windowMinutes) {
  const since = minutesAgoIso(windowMinutes);
  return db.prepare(`
    SELECT
      bucket_minute,
      SUM(request_count) AS request_count,
      SUM(error_count) AS error_count,
      SUM(slow_count) AS slow_count,
      ROUND(SUM(total_duration_ms) / NULLIF(SUM(request_count), 0), 2) AS avg_duration_ms,
      MAX(max_duration_ms) AS max_duration_ms
    FROM request_metrics
    WHERE bucket_minute >= ?
    GROUP BY bucket_minute
    ORDER BY bucket_minute ASC
  `).all(since);
}

function getTopRouteMetrics(windowMinutes) {
  const since = minutesAgoIso(windowMinutes);
  return db.prepare(`
    SELECT
      method,
      route_key,
      SUM(request_count) AS request_count,
      SUM(error_count) AS error_count,
      SUM(slow_count) AS slow_count,
      ROUND(SUM(total_duration_ms) / NULLIF(SUM(request_count), 0), 2) AS avg_duration_ms,
      MAX(max_duration_ms) AS max_duration_ms
    FROM request_metrics
    WHERE bucket_minute >= ?
    GROUP BY method, route_key
    ORDER BY avg_duration_ms DESC, request_count DESC
    LIMIT 15
  `).all(since);
}

function getTopErrorRoutes(windowMinutes) {
  const since = minutesAgoIso(windowMinutes);
  return db.prepare(`
    SELECT
      method,
      route_key,
      SUM(request_count) AS request_count,
      SUM(error_count) AS error_count,
      SUM(slow_count) AS slow_count,
      ROUND(SUM(total_duration_ms) / NULLIF(SUM(request_count), 0), 2) AS avg_duration_ms,
      MAX(max_duration_ms) AS max_duration_ms
    FROM request_metrics
    WHERE bucket_minute >= ?
      AND error_count > 0
    GROUP BY method, route_key
    ORDER BY error_count DESC, max_duration_ms DESC, request_count DESC
    LIMIT 15
  `).all(since);
}

function getRequestSummary(windowMinutes) {
  const since = minutesAgoIso(windowMinutes);
  return db.prepare(`
    SELECT
      SUM(request_count) AS total_requests,
      SUM(error_count) AS total_errors,
      SUM(slow_count) AS total_slow,
      ROUND(SUM(total_duration_ms) / NULLIF(SUM(request_count), 0), 2) AS avg_duration_ms,
      MAX(max_duration_ms) AS peak_duration_ms
    FROM request_metrics
    WHERE bucket_minute >= ?
  `).get(since) || {};
}

function getContainerMetrics(windowMinutes) {
  const since = minutesAgoIso(windowMinutes);
  return db.prepare(`
    SELECT
      bucket_minute,
      COUNT(*) AS container_count,
      ROUND(SUM(cpu_percent), 2) AS cpu_percent,
      ROUND(AVG(mem_percent), 2) AS avg_mem_percent,
      SUM(mem_usage_bytes) AS total_mem_usage_bytes
    FROM container_snapshots
    WHERE bucket_minute >= ?
    GROUP BY bucket_minute
    ORDER BY bucket_minute ASC
  `).all(since);
}

function getLatestContainerSnapshots() {
  const latestBucket = db.prepare(`
    SELECT bucket_minute
    FROM container_snapshots
    ORDER BY bucket_minute DESC
    LIMIT 1
  `).get();

  if (!latestBucket?.bucket_minute) {
    return [];
  }

  return db.prepare(`
    SELECT
      container_name,
      container_id,
      image,
      status,
      cpu_percent,
      mem_usage_bytes,
      mem_limit_bytes,
      mem_percent,
      net_rx_bytes,
      net_tx_bytes,
      pids,
      updated_at
    FROM container_snapshots
    WHERE bucket_minute = ?
    ORDER BY cpu_percent DESC, mem_usage_bytes DESC, container_name ASC
    LIMIT 12
  `).all(latestBucket.bucket_minute);
}

function getContainerSummary(windowMinutes) {
  const since = minutesAgoIso(windowMinutes);
  return db.prepare(`
    SELECT
      COUNT(DISTINCT container_name) AS tracked_containers,
      ROUND(AVG(cpu_percent), 2) AS avg_cpu_percent,
      ROUND(MAX(cpu_percent), 2) AS peak_cpu_percent,
      ROUND(AVG(mem_percent), 2) AS avg_mem_percent,
      MAX(mem_usage_bytes) AS peak_mem_usage_bytes
    FROM container_snapshots
    WHERE bucket_minute >= ?
  `).get(since) || {};
}

function getClientPerformanceTrend(windowMinutes) {
  const since = minutesAgoIso(windowMinutes);
  return db.prepare(`
    SELECT
      bucket_minute,
      COUNT(*) AS sample_count,
      ROUND(AVG(load_event_ms), 2) AS avg_load_event_ms,
      ROUND(AVG(lcp_ms), 2) AS avg_lcp_ms,
      ROUND(AVG(inp_ms), 2) AS avg_inp_ms,
      ROUND(AVG(cls_score), 4) AS avg_cls_score
    FROM client_performance
    WHERE bucket_minute >= ?
    GROUP BY bucket_minute
    ORDER BY bucket_minute ASC
  `).all(since);
}

function getClientPerformanceByPage(windowMinutes) {
  const since = minutesAgoIso(windowMinutes);
  return db.prepare(`
    SELECT
      page_path,
      COUNT(*) AS sample_count,
      ROUND(AVG(load_event_ms), 2) AS avg_load_event_ms,
      ROUND(AVG(lcp_ms), 2) AS avg_lcp_ms,
      ROUND(AVG(inp_ms), 2) AS avg_inp_ms,
      ROUND(AVG(cls_score), 4) AS avg_cls_score
    FROM client_performance
    WHERE bucket_minute >= ?
    GROUP BY page_path
    ORDER BY avg_load_event_ms DESC, sample_count DESC
    LIMIT 12
  `).all(since);
}

function getClientPerformanceSummary(windowMinutes) {
  const since = minutesAgoIso(windowMinutes);
  return db.prepare(`
    SELECT
      COUNT(*) AS sample_count,
      ROUND(AVG(load_event_ms), 2) AS avg_load_event_ms,
      ROUND(AVG(lcp_ms), 2) AS avg_lcp_ms,
      ROUND(AVG(inp_ms), 2) AS avg_inp_ms,
      ROUND(AVG(cls_score), 4) AS avg_cls_score
    FROM client_performance
    WHERE bucket_minute >= ?
  `).get(since) || {};
}

function getRecentClientPerformance(limit = 15) {
  return db.prepare(`
    SELECT
      timestamp,
      page_path,
      user_email,
      navigation_type,
      load_event_ms,
      lcp_ms,
      inp_ms,
      cls_score
    FROM client_performance
    ORDER BY timestamp DESC, id DESC
    LIMIT ?
  `).all(limit);
}

function getRecentEvents(limit = 50) {
  return db.prepare(`
    SELECT id, timestamp, level, scope, message, details_json
    FROM performance_events
    ORDER BY timestamp DESC, id DESC
    LIMIT ?
  `).all(limit).map(formatPerformanceEvent);
}

function getRecentErrorEvents(limit = 25) {
  return db.prepare(`
    SELECT id, timestamp, level, scope, message, details_json
    FROM performance_events
    WHERE level IN ('warn', 'error')
    ORDER BY timestamp DESC, id DESC
    LIMIT ?
  `).all(limit).map(formatPerformanceEvent);
}

function formatPerformanceEvent(entry) {
  return {
    ...entry,
    details: entry.details_json ? safeJsonParse(entry.details_json) : null
  };
}

function recordPerformanceEvent(level, scope, message, details = null) {
  insertPerformanceEventStatement.run({
    timestamp: nowIso(),
    level,
    scope,
    message,
    details_json: details ? JSON.stringify(details) : null
  });

  db.prepare(`
    DELETE FROM performance_events
    WHERE id NOT IN (
      SELECT id FROM performance_events ORDER BY timestamp DESC, id DESC LIMIT 1000
    )
  `).run();
}

function recordCooldownEvent(key, level, scope, message, details = null, cooldownMs = 5 * 60 * 1000) {
  const now = Date.now();
  const lastSeenAt = eventCooldowns.get(key) || 0;

  if (now - lastSeenAt < cooldownMs) {
    return;
  }

  eventCooldowns.set(key, now);
  recordPerformanceEvent(level, scope, message, details);
}

async function probeProjectHealth(project) {
  const started = Date.now();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const response = await fetch(project.healthUrl, {
      signal: controller.signal,
      redirect: 'follow'
    });
    clearTimeout(timer);
    return {
      ...project,
      status: response.ok ? 'healthy' : 'degraded',
      statusCode: response.status,
      latencyMs: Date.now() - started
    };
  } catch (error) {
    return {
      ...project,
      status: 'offline',
      statusCode: null,
      latencyMs: Date.now() - started,
      error: String(error?.message || error)
    };
  }
}

function parseProjectRegistry(rawJson) {
  if (!rawJson) {
    return DEFAULT_PROJECTS;
  }

  try {
    const parsed = JSON.parse(rawJson);
    if (!Array.isArray(parsed)) {
      return DEFAULT_PROJECTS;
    }
    return parsed
      .map((project) => ({
        id: String(project.id || ''),
        name: String(project.name || ''),
        description: String(project.description || ''),
        kind: String(project.kind || 'project'),
        appUrl: String(project.appUrl || ''),
        healthUrl: String(project.healthUrl || ''),
        notes: String(project.notes || ''),
        deepLinks: Array.isArray(project.deepLinks)
          ? project.deepLinks
              .map((link) => ({
                label: String(link.label || ''),
                url: String(link.url || ''),
                kind: String(link.kind || 'link')
              }))
              .filter((link) => link.label && link.url)
              .slice(0, 8)
          : []
      }))
      .filter((project) => project.id && project.name && project.appUrl && project.healthUrl);
  } catch (error) {
    console.error('Failed to parse ADMIN_PROJECTS_JSON:', error);
    return DEFAULT_PROJECTS;
  }
}

function normalizeRouteKey(routePath) {
  return String(routePath || '/')
    .replace(/\/+/g, '/')
    .replace(/\/\d+\b/g, '/:id')
    .replace(/\/[0-9a-f]{8,}\b/gi, '/:id')
    .replace(/\/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '/:email');
}

function nowMinuteIso() {
  const date = new Date();
  date.setSeconds(0, 0);
  return date.toISOString();
}

function minutesAgoIso(minutes) {
  return new Date(Date.now() - minutes * 60 * 1000).toISOString();
}

function safeJsonParse(value) {
  try {
    return JSON.parse(value);
  } catch (_error) {
    return null;
  }
}

async function safeMetric(loader) {
  try {
    return await loader();
  } catch (_error) {
    return null;
  }
}

function isLocalRequest(req) {
  const candidates = [
    req.ip,
    req.socket?.remoteAddress,
    req.connection?.remoteAddress
  ].filter(Boolean);

  return candidates.some((value) => {
    const ip = String(value).trim();
    return (
      ip === '127.0.0.1' ||
      ip === '::1' ||
      ip === '::ffff:127.0.0.1' ||
      LOCAL_MONITOR_ALLOWED_IPS.has(ip)
    );
  });
}

function requireLocalRequest(req, res, next) {
  if (!isLocalRequest(req)) {
    return res.status(403).json({ error: 'This endpoint is only available from the local machine.' });
  }

  next();
}

async function collectContainerStats() {
  const stats = await loadDockerStats();
  if (!stats.length) {
    return [];
  }

  const bucketMinute = nowMinuteIso();
  const timestamp = nowIso();

  for (const container of stats) {
    upsertContainerSnapshotStatement.run({
      bucket_minute: bucketMinute,
      container_name: container.name,
      container_id: container.id,
      image: container.image,
      status: container.status,
      cpu_percent: container.cpuPercent,
      mem_usage_bytes: container.memUsageBytes,
      mem_limit_bytes: container.memLimitBytes,
      mem_percent: container.memPercent,
      net_rx_bytes: container.netRxBytes,
      net_tx_bytes: container.netTxBytes,
      pids: container.pids,
      updated_at: timestamp
    });
  }

  db.prepare(`
    DELETE FROM container_snapshots
    WHERE bucket_minute NOT IN (
      SELECT bucket_minute FROM container_snapshots ORDER BY bucket_minute DESC LIMIT 2880
    )
  `).run();

  return stats;
}

async function loadDockerStats() {
  try {
    const [statsOutput, psOutput] = await Promise.all([
      runCommand('docker', ['stats', '--no-stream', '--format', '{{ json . }}']),
      runCommand('docker', ['ps', '--format', '{{ json . }}'])
    ]);
    const psById = new Map();

    for (const line of psOutput.split('\n').filter(Boolean)) {
      const parsed = safeJsonParse(line);
      if (parsed?.ID) {
        psById.set(parsed.ID, parsed);
      }
    }

    return statsOutput
      .split('\n')
      .filter(Boolean)
      .map((line) => parseDockerStatsLine(line, psById))
      .filter(Boolean);
  } catch (_error) {
    return [];
  }
}

function parseDockerStatsLine(line, psById) {
  const parsed = safeJsonParse(line);
  if (!parsed?.ID || !parsed?.Name) {
    return null;
  }

  const psEntry = psById.get(parsed.ID) || {};
  const [memUsageBytes, memLimitBytes] = String(parsed.MemUsage || '').split('/').map((value) => parseByteValue(value));
  const [netRxBytes, netTxBytes] = String(parsed.NetIO || '').split('/').map((value) => parseByteValue(value));

  return {
    id: parsed.ID,
    name: parsed.Name,
    image: psEntry.Image || '',
    status: psEntry.Status || 'running',
    cpuPercent: parsePercentValue(parsed.CPUPerc),
    memUsageBytes,
    memLimitBytes,
    memPercent: parsePercentValue(parsed.MemPerc),
    netRxBytes,
    netTxBytes,
    pids: nullableInteger(parsed.PIDs)
  };
}

async function listPm2Processes() {
  const stdout = await runCommand('pm2', ['jlist'], 10000);
  return JSON.parse(stdout || '[]');
}

function normalizePm2ServiceName(name) {
  const cleaned = String(name || '').trim();
  return /^[a-zA-Z0-9_.:-]{1,80}$/.test(cleaned) ? cleaned : null;
}

async function assertPm2ServiceExists(name) {
  const processes = await listPm2Processes();
  if (!processes.some((p) => p.name === name)) {
    const error = new Error('Service not found.');
    error.code = 'SERVICE_NOT_FOUND';
    throw error;
  }
}

function runCommand(command, args, timeout = 10000) {
  return new Promise((resolve, reject) => {
    execFile(command, args, { timeout, maxBuffer: 1024 * 1024 * 4 }, (error, stdout, stderr) => {
      if (error) {
        if (stderr) {
          error.stderr = String(stderr);
        }
        reject(error);
        return;
      }
      resolve(stdout.trim());
    });
  });
}

function parsePercentValue(value) {
  const numeric = Number.parseFloat(String(value || '').replace('%', '').trim());
  return Number.isFinite(numeric) ? numeric : 0;
}

function parseByteValue(value) {
  const trimmed = String(value || '').trim();
  if (!trimmed || trimmed === '0B') {
    return 0;
  }

  const match = trimmed.match(/^([\d.]+)\s*([A-Za-z]+)$/);
  if (!match) {
    return 0;
  }

  const numeric = Number.parseFloat(match[1]);
  const unit = match[2];
  const units = {
    B: 1,
    kB: 1000,
    KB: 1000,
    MB: 1000 ** 2,
    GB: 1000 ** 3,
    TB: 1000 ** 4,
    KiB: 1024,
    MiB: 1024 ** 2,
    GiB: 1024 ** 3,
    TiB: 1024 ** 4
  };

  return Number.isFinite(numeric) && units[unit]
    ? Math.round(numeric * units[unit])
    : 0;
}

function nullableNumber(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function nullableInteger(value) {
  const numeric = Number.parseInt(value, 10);
  return Number.isFinite(numeric) ? numeric : null;
}

function nullableText(value, maxLength = 255) {
  const text = String(value || '').trim();
  return text ? text.slice(0, maxLength) : null;
}

async function countActiveSessions() {
  if (!sessionStore || typeof sessionStore.length !== 'function') {
    return 0;
  }

  return new Promise((resolve) => {
    sessionStore.length((error, count) => {
      if (error) {
        resolve(0);
        return;
      }
      resolve(Number(count || 0));
    });
  });
}

async function listActiveSessionUsers() {
  if (!sessionStore || typeof sessionStore.all !== 'function') {
    return [];
  }

  return new Promise((resolve) => {
    sessionStore.all((error, sessions) => {
      if (error || !sessions) {
        resolve([]);
        return;
      }

      const rows = Object.entries(sessions)
        .map(([sessionId, sessionValue]) => {
          const user = sessionValue?.user;
          if (!user?.email) return null;
          const freshUser = getUserByEmail(user.email);
          return {
            sessionId: String(sessionId).slice(0, 8),
            email: user.email,
            fullName: freshUser?.full_name || user.fullName || user.email,
            role: freshUser?.role || user.role || 'member',
            status: freshUser?.status || user.status || 'unknown',
            lastLoginAt: freshUser?.last_login_at || null,
            expiresAt: sessionValue?.cookie?.expires || null
          };
        })
        .filter(Boolean)
        .sort((a, b) => String(a.email).localeCompare(String(b.email)));

      resolve(rows);
    });
  });
}

function nowIso() {
  return new Date().toISOString();
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function getUserByEmail(email) {
  return getUserByEmailStatement.get(normalizeEmail(email));
}

function isAdminAllowedEmail(email) {
  return ADMIN_ALLOWED_EMAILS.has(normalizeEmail(email));
}

function toSessionUser(user) {
  const email = normalizeEmail(user.email);
  return {
    email,
    givenName: user.given_name || '',
    familyName: user.family_name || '',
    fullName: user.full_name || user.email,
    phone: user.phone || '',
    picture: user.picture || '',
    role: user.role,
    status: user.status,
    isSuperUser: isAdminAllowedEmail(email),
    requestedWorkspace: user.requested_workspace,
    requestNotes: user.request_notes || '',
    requestedAt: user.requested_at,
    approvedAt: user.approved_at
  };
}


function proxyHermesOffice(req, res) {
  if (!HERMES_OFFICE_STUDIO_ACCESS_TOKEN) {
    return res.status(503).type('text/plain').send('Hermes Office proxy is missing its upstream studio token.');
  }

  let upstreamUrl;
  try {
    upstreamUrl = new URL(hermesOfficeUpstreamPath(req), `${HERMES_OFFICE_INTERNAL_URL}/`);
  } catch (_error) {
    return res.status(502).json({ error: 'Invalid Hermes Office upstream URL.' });
  }

  const headers = hermesOfficeProxyRequestHeaders(req, upstreamUrl);
  const parsedBody = agentHubParsedRequestBody(req, headers);
  const transport = upstreamUrl.protocol === 'https:' ? https : http;
  const upstreamRequest = transport.request(
    {
      protocol: upstreamUrl.protocol,
      hostname: upstreamUrl.hostname,
      port: upstreamUrl.port,
      method: req.method,
      path: `${upstreamUrl.pathname}${upstreamUrl.search}`,
      headers,
      timeout: 60000
    },
    (upstreamResponse) => {
      const responseHeaders = hermesOfficeProxyResponseHeaders(upstreamResponse.headers);
      const statusCode = upstreamResponse.statusCode || 502;
      const contentType = String(upstreamResponse.headers['content-type'] || '');

      const transformMode = hermesOfficeResponseTransformMode(contentType, statusCode, req);
      if (transformMode) {
        const rewrittenResponseHeaders = hermesOfficeTransformedResponseHeaders(responseHeaders);
        const chunks = [];
        upstreamResponse.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
        upstreamResponse.on('end', () => {
          const body = Buffer.concat(chunks).toString('utf8');
          const rewritten = transformMode === 'html'
            ? rewriteHermesOfficeHtml(body)
            : rewriteHermesOfficeTextAsset(body);
          res.writeHead(statusCode, {
            ...rewrittenResponseHeaders,
            'content-length': Buffer.byteLength(rewritten)
          });
          res.end(rewritten);
        });
        return;
      }

      res.writeHead(statusCode, responseHeaders);
      upstreamResponse.pipe(res);
    }
  );

  upstreamRequest.on('timeout', () => {
    upstreamRequest.destroy(new Error('Hermes Office upstream timeout.'));
  });
  upstreamRequest.on('error', (error) => {
    if (!res.headersSent) {
      res.status(502).json({ error: 'Hermes Office is not reachable from WOLF right now.' });
    } else {
      res.end();
    }
    console.error('Hermes Office proxy error:', error.message);
  });

  if (parsedBody) {
    upstreamRequest.end(parsedBody);
    return;
  }

  req.pipe(upstreamRequest);
}

function hermesOfficeUpstreamPath(req) {
  const originalUrl = req.originalUrl || req.url || '/';
  const parsed = new URL(originalUrl, 'http://wolf.local');
  let suffix = parsed.pathname.startsWith(HERMES_OFFICE_PUBLIC_PATH)
    ? parsed.pathname.slice(HERMES_OFFICE_PUBLIC_PATH.length)
    : parsed.pathname;

  if (!suffix || suffix === '/') {
    suffix = '/office';
  }

  return `${suffix}${parsed.search}`;
}

function hermesOfficeProxyRequestHeaders(req, upstreamUrl) {
  const headers = {};

  for (const [name, value] of Object.entries(req.headers)) {
    const key = name.toLowerCase();
    if (HOP_BY_HOP_HEADERS.has(key) || key === 'host' || key === 'cookie' || key === 'content-length' || key === 'accept-encoding') {
      continue;
    }
    headers[name] = value;
  }

  headers['accept-encoding'] = 'identity';
  headers.host = upstreamUrl.host;
  headers.cookie = `studio_access=${safeCookieValue(HERMES_OFFICE_STUDIO_ACCESS_TOKEN)}`;
  headers['x-forwarded-host'] = typeof req.get === 'function' ? (req.get('host') || '') : (req.headers.host || '');
  headers['x-forwarded-proto'] = req.protocol || req.headers['x-forwarded-proto'] || 'https';
  headers['x-forwarded-prefix'] = hermesOfficeExternalPrefix(req);

  return headers;
}

function hermesOfficeExternalPrefix(req) {
  try {
    const pathname = new URL(req.originalUrl || req.url || '/', 'http://wolf.local').pathname;
    if (pathname === '/office' || pathname.startsWith('/office/')) {
      return '/office';
    }
  } catch (_error) {}
  return HERMES_OFFICE_PUBLIC_PATH;
}

function hermesOfficeProxyResponseHeaders(upstreamHeaders) {
  const headers = {};

  for (const [name, value] of Object.entries(upstreamHeaders)) {
    const key = name.toLowerCase();
    if (HOP_BY_HOP_HEADERS.has(key) || key === 'content-length' || key === 'set-cookie') {
      continue;
    }
    if (key === 'location') {
      headers[name] = rewriteHermesOfficeLocation(String(value || ''));
      continue;
    }
    headers[name] = value;
  }

  headers['cache-control'] = 'no-store';
  return headers;
}

function hermesOfficeTransformedResponseHeaders(responseHeaders) {
  const headers = {};

  for (const [name, value] of Object.entries(responseHeaders)) {
    const key = name.toLowerCase();
    if (key === 'content-encoding' || key === 'etag') {
      continue;
    }
    headers[name] = value;
  }

  return headers;
}

function hermesOfficeResponseTransformMode(contentType, statusCode, req) {
  if (statusCode === 204 || statusCode === 304) return '';

  const type = String(contentType || '').toLowerCase();
  if (type.includes('text/html')) return 'html';
  if (
    type.includes('javascript') ||
    type.includes('ecmascript') ||
    type.includes('text/css') ||
    type.includes('text/plain') ||
    type.includes('text/x-component') ||
    type.includes('application/json')
  ) {
    return 'text';
  }

  return '';
}

function rewriteHermesOfficeTextAsset(body) {
  return String(body || '')
    .replace(/(["'`])\/_next\//g, `$1${HERMES_OFFICE_PUBLIC_PATH}/_next/`)
    .replace(/\\(["'`])\/_next\//g, `\\$1${HERMES_OFFICE_PUBLIC_PATH}/_next/`)
    .replace(/url\((["']?)\/_next\//g, `url($1${HERMES_OFFICE_PUBLIC_PATH}/_next/`)
    .replace(/(["'`])\/office-assets\//g, `$1${HERMES_OFFICE_PUBLIC_PATH}/office-assets/`)
    .replace(/\\(["'`])\/office-assets\//g, `\\$1${HERMES_OFFICE_PUBLIC_PATH}/office-assets/`)
    .replace(/url\((["']?)\/office-assets\//g, `url($1${HERMES_OFFICE_PUBLIC_PATH}/office-assets/`)
    .replace(/(["'`])\/api\/(gateway|office|path-suggestions|runtime|studio|task-store)(?=[/?#"'`])/g, `$1${HERMES_OFFICE_PUBLIC_PATH}/api/$2`)
    .replace(/\\(["'`])\/api\/(gateway|office|path-suggestions|runtime|studio|task-store)(?=[/?#"'`])/g, `\\$1${HERMES_OFFICE_PUBLIC_PATH}/api/$2`)
    .replace(/(["'`])\/office(?=[/?#"'`])/g, `$1${HERMES_OFFICE_PUBLIC_PATH}`)
    .replace(/\\(["'`])\/office(?=[/?#"'`])/g, `\\$1${HERMES_OFFICE_PUBLIC_PATH}`);
}

function rewriteHermesOfficeHtml(html) {
  const withPrefixedAttributes = html.replace(/\b(href|src|action)=(["'])\/(?!\/)/gi, (_match, attr, quote) => {
    return `${attr}=${quote}${HERMES_OFFICE_PUBLIC_PATH}/`;
  });
  const rewritten = rewriteHermesOfficeTextAsset(withPrefixedAttributes);
  const bootstrapScript = hermesOfficeProxyBootstrapScript();
  if (rewritten.includes('<head>')) {
    return rewritten.replace('<head>', `<head>${bootstrapScript}`);
  }
  return `${bootstrapScript}${rewritten}`;
}

function hermesOfficeProxyBootstrapScript() {
  const prefixJson = JSON.stringify(HERMES_OFFICE_PUBLIC_PATH);
  return `<script data-hermes-office-proxy>
(() => {
  const prefix = ${prefixJson};
  const rewriteUrl = (value) => {
    if (typeof value !== 'string') return value;
    if (value.startsWith('/api/') || value.startsWith('/office-assets/')) return prefix + value;
    try {
      const url = new URL(value, window.location.href);
      if (
        url.host === window.location.host &&
        (url.pathname.startsWith('/api/') || url.pathname.startsWith('/office-assets/')) &&
        !url.pathname.startsWith(prefix + '/')
      ) {
        url.pathname = prefix + url.pathname;
        return url.toString();
      }
    } catch (_error) {}
    return value;
  };

  const nativeFetch = window.fetch;
  if (typeof nativeFetch === 'function') {
    window.fetch = (input, init) => {
      if (input instanceof Request) {
        const rewritten = rewriteUrl(input.url);
        if (rewritten !== input.url) input = new Request(rewritten, input);
      } else {
        input = rewriteUrl(input);
      }
      return nativeFetch(input, init);
    };
  }

  const NativeWebSocket = window.WebSocket;
  if (typeof NativeWebSocket === 'function') {
    const ProxyWebSocket = function (url, protocols) {
      const rewritten = rewriteUrl(String(url));
      return protocols === undefined
        ? new NativeWebSocket(rewritten)
        : new NativeWebSocket(rewritten, protocols);
    };
    for (const key of ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED']) {
      Object.defineProperty(ProxyWebSocket, key, { value: NativeWebSocket[key] });
    }
    ProxyWebSocket.prototype = NativeWebSocket.prototype;
    window.WebSocket = ProxyWebSocket;
  }
})();
</script>`;
}

function rewriteHermesOfficeLocation(location) {
  if (!location) return location;

  if (location === '/' || location === '/office') {
    return HERMES_OFFICE_PUBLIC_PATH;
  }

  if (location.startsWith('/office/')) {
    return `${HERMES_OFFICE_PUBLIC_PATH}${location.slice('/office'.length)}`;
  }

  if (location.startsWith('/')) {
    return `${HERMES_OFFICE_PUBLIC_PATH}${location}`;
  }

  try {
    const upstream = new URL(HERMES_OFFICE_INTERNAL_URL);
    const parsed = new URL(location);
    if (parsed.origin === upstream.origin) {
      return `${HERMES_OFFICE_PUBLIC_PATH}${parsed.pathname}${parsed.search}${parsed.hash}`;
    }
  } catch (_error) {
    return location;
  }

  return location;
}

function handleHermesOfficeUpgrade(req, socket, head) {
  if (!isHermesOfficePublicPath(req.url || '')) {
    return;
  }

  if (!HERMES_OFFICE_STUDIO_ACCESS_TOKEN) {
    socket.write('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return;
  }

  sessionMiddleware(req, {}, (error) => {
    const email = normalizeEmail(req.session?.user?.email);
    const authorized = !error && email === AGENT_HUB_OWNER_EMAIL && req.session?.user?.status === 'approved';
    if (!authorized) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    proxyHermesOfficeUpgrade(req, socket, head);
  });
}

function isHermesOfficePublicPath(rawUrl) {
  try {
    const parsed = new URL(rawUrl, 'http://wolf.local');
    return isHermesOfficePublicPathname(parsed.pathname) || isHermesOfficeRootProxyPath(parsed.pathname);
  } catch (_error) {
    return false;
  }
}

function isHermesOfficePublicPathname(pathname) {
  return pathname === HERMES_OFFICE_PUBLIC_PATH || pathname.startsWith(`${HERMES_OFFICE_PUBLIC_PATH}/`);
}

function isHermesOfficeRootProxyPath(pathname) {
  return HERMES_OFFICE_ROOT_PROXY_PATHS.some(
    (rootProxyPath) => pathname === rootProxyPath || pathname.startsWith(`${rootProxyPath}/`)
  );
}

function proxyHermesOfficeUpgrade(req, socket, head) {
  let upstreamUrl;
  try {
    upstreamUrl = new URL(hermesOfficeUpstreamPath(req), `${HERMES_OFFICE_INTERNAL_URL}/`);
    upstreamUrl.protocol = upstreamUrl.protocol === 'https:' ? 'wss:' : 'ws:';
  } catch (_error) {
    socket.write('HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return;
  }

  const transport = upstreamUrl.protocol === 'wss:' ? https : http;
  const headers = hermesOfficeProxyRequestHeaders(req, upstreamUrl);
  headers.connection = 'Upgrade';
  headers.upgrade = req.headers.upgrade || 'websocket';
  if (req.headers['sec-websocket-key']) headers['sec-websocket-key'] = req.headers['sec-websocket-key'];
  if (req.headers['sec-websocket-version']) headers['sec-websocket-version'] = req.headers['sec-websocket-version'];
  if (req.headers['sec-websocket-protocol']) headers['sec-websocket-protocol'] = req.headers['sec-websocket-protocol'];
  if (req.headers['sec-websocket-extensions']) headers['sec-websocket-extensions'] = req.headers['sec-websocket-extensions'];

  const upstreamRequest = transport.request({
    protocol: upstreamUrl.protocol.replace('ws', 'http'),
    hostname: upstreamUrl.hostname,
    port: upstreamUrl.port,
    method: 'GET',
    path: `${upstreamUrl.pathname}${upstreamUrl.search}`,
    headers
  });

  upstreamRequest.on('upgrade', (upstreamResponse, upstreamSocket, upstreamHead) => {
    socket.write(
      `HTTP/1.1 ${upstreamResponse.statusCode} ${upstreamResponse.statusMessage}\r\n` +
      Object.entries(upstreamResponse.headers)
                .filter(([name]) => {
          const key = name.toLowerCase();
          return !HOP_BY_HOP_HEADERS.has(key) || key === 'upgrade' || key === 'connection';
        })
        .map(([name, value]) => `${name}: ${Array.isArray(value) ? value.join(', ') : value}\r\n`)
        .join('') +
      '\r\n'
    );
    if (upstreamHead?.length) socket.write(upstreamHead);
    if (head?.length) upstreamSocket.write(head);
    upstreamSocket.pipe(socket);
    socket.pipe(upstreamSocket);
  });

  upstreamRequest.on('response', (upstreamResponse) => {
    socket.write(`HTTP/1.1 ${upstreamResponse.statusCode || 502} ${upstreamResponse.statusMessage || 'Bad Gateway'}\r\nConnection: close\r\n\r\n`);
    upstreamResponse.resume();
    socket.destroy();
  });

  upstreamRequest.on('error', (error) => {
    console.error('Hermes Office websocket proxy error:', error.message);
    socket.write('HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n');
    socket.destroy();
  });

  upstreamRequest.end();
}

function requireAgentHubOwner(req, res, next) {
  const email = normalizeEmail(req.session?.user?.email);

  if (!email) {
    return res.redirect(303, `${ADMIN_BASE_PATH}?agentHub=1`);
  }

  if (email !== AGENT_HUB_OWNER_EMAIL || req.session.user.status !== 'approved') {
    return res.status(403).type('text/plain').send('Agent Hub access is limited to Anthony at Furniture Distributors.');
  }

  next();
}

function proxyAgentHub(req, res) {
  if (!AGENT_HUB_ADMIN_TOKEN) {
    return res.status(503).type('text/plain').send('Agent Hub proxy is missing its upstream token.');
  }

  let upstreamUrl;
  try {
    upstreamUrl = new URL(req.url || '/', `${AGENT_HUB_INTERNAL_URL}/`);
  } catch (_error) {
    return res.status(502).json({ error: 'Invalid Agent Hub upstream URL.' });
  }

  const headers = agentHubProxyRequestHeaders(req, upstreamUrl);
  const parsedBody = agentHubParsedRequestBody(req, headers);
  const transport = upstreamUrl.protocol === 'https:' ? https : http;
  const upstreamRequest = transport.request(
    {
      protocol: upstreamUrl.protocol,
      hostname: upstreamUrl.hostname,
      port: upstreamUrl.port,
      method: req.method,
      path: `${upstreamUrl.pathname}${upstreamUrl.search}`,
      headers,
      timeout: 60000
    },
    (upstreamResponse) => {
      const responseHeaders = agentHubProxyResponseHeaders(upstreamResponse.headers);
      const statusCode = upstreamResponse.statusCode || 502;
      const contentType = String(upstreamResponse.headers['content-type'] || '');

      if (/text\/html/i.test(contentType)) {
        const chunks = [];
        upstreamResponse.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
        upstreamResponse.on('end', () => {
          const html = Buffer.concat(chunks).toString('utf8');
          const rewritten = rewriteAgentHubHtml(html);
          res.writeHead(statusCode, {
            ...responseHeaders,
            'content-length': Buffer.byteLength(rewritten)
          });
          res.end(rewritten);
        });
        return;
      }

      res.writeHead(statusCode, responseHeaders);
      upstreamResponse.pipe(res);
    }
  );

  upstreamRequest.on('timeout', () => {
    upstreamRequest.destroy(new Error('Agent Hub upstream timeout.'));
  });
  upstreamRequest.on('error', (error) => {
    if (!res.headersSent) {
      res.status(502).json({ error: 'Agent Hub is not reachable from WOLF right now.' });
    } else {
      res.end();
    }
    console.error('Agent Hub proxy error:', error.message);
  });

  if (parsedBody) {
    upstreamRequest.end(parsedBody);
    return;
  }

  req.pipe(upstreamRequest);
}

function agentHubProxyRequestHeaders(req, upstreamUrl) {
  const headers = {};

  for (const [name, value] of Object.entries(req.headers)) {
    const key = name.toLowerCase();
    if (HOP_BY_HOP_HEADERS.has(key) || key === 'host' || key === 'cookie' || key === 'content-length') {
      continue;
    }
    headers[name] = value;
  }

  headers.host = upstreamUrl.host;
  headers.cookie = `agent_hub_session=${safeCookieValue(AGENT_HUB_ADMIN_TOKEN)}`;
  headers['x-forwarded-host'] = req.get('host') || '';
  headers['x-forwarded-proto'] = req.protocol;
  headers['x-forwarded-prefix'] = AGENT_HUB_PUBLIC_PATH;

  return headers;
}

function agentHubParsedRequestBody(req, headers) {
  const contentType = String(req.headers['content-type'] || '');
  if (!/application\/json/i.test(contentType) || req.body === undefined) {
    return null;
  }

  const body = Buffer.from(JSON.stringify(req.body));
  headers['content-type'] = contentType;
  headers['content-length'] = body.length;
  return body;
}

function agentHubProxyResponseHeaders(upstreamHeaders) {
  const headers = {};

  for (const [name, value] of Object.entries(upstreamHeaders)) {
    const key = name.toLowerCase();
    if (HOP_BY_HOP_HEADERS.has(key) || key === 'content-length' || key === 'set-cookie') {
      continue;
    }
    if (key === 'location') {
      headers[name] = rewriteAgentHubLocation(String(value || ''));
      continue;
    }
    headers[name] = value;
  }

  headers['cache-control'] = 'no-store';
  return headers;
}

function rewriteAgentHubHtml(html) {
  return html.replace(/\b(href|src|action)=(["'])\/(?!\/)/gi, (_match, attr, quote) => {
    return `${attr}=${quote}${AGENT_HUB_PUBLIC_PATH}/`;
  });
}

function rewriteAgentHubLocation(location) {
  if (!location) return location;

  if (location.startsWith('/')) {
    return `${AGENT_HUB_PUBLIC_PATH}${location === '/' ? '/' : location}`;
  }

  try {
    const upstream = new URL(AGENT_HUB_INTERNAL_URL);
    const parsed = new URL(location);
    if (parsed.origin === upstream.origin) {
      return `${AGENT_HUB_PUBLIC_PATH}${parsed.pathname}${parsed.search}${parsed.hash}`;
    }
  } catch (_error) {
    return location;
  }

  return location;
}

function safeCookieValue(value) {
  return String(value || '').replace(/[;\r\n]/g, '');
}

function upsertGoogleUser(payload) {
  const timestamp = nowIso();
  const email = normalizeEmail(payload.email);
  const existingUser = getUserByEmail(email);
  const isOwner = OWNER_EMAILS.has(email) || isAdminAllowedEmail(email);

  if (!existingUser) {
    insertUserStatement.run({
      email,
      google_sub: payload.sub || null,
      given_name: payload.given_name || '',
      family_name: payload.family_name || '',
      full_name: payload.name || `${payload.given_name || ''} ${payload.family_name || ''}`.trim() || email,
      phone: null,
      picture: payload.picture || '',
      role: isOwner ? 'owner' : 'member',
      status: isOwner ? 'approved' : 'pending',
      requested_workspace: DEFAULT_WORKSPACE_NAME,
      request_notes: null,
      created_at: timestamp,
      updated_at: timestamp,
      requested_at: null,
      approved_at: isOwner ? timestamp : null,
      approved_by: isOwner ? email : null,
      last_login_at: timestamp
    });

    return getUserByEmail(email);
  }

  updateUserFromGoogleStatement.run({
    email,
    google_sub: payload.sub || existingUser.google_sub,
    given_name: payload.given_name || existingUser.given_name || '',
    family_name: payload.family_name || existingUser.family_name || '',
    full_name: payload.name || existingUser.full_name || email,
    picture: payload.picture || existingUser.picture || '',
    updated_at: timestamp,
    last_login_at: timestamp
  });

  if (isOwner) {
    promoteOwnerStatement.run({
      email,
      approved_at: timestamp,
      approved_by: email,
      updated_at: timestamp
    });
  }

  return getUserByEmail(email);
}

function requireSignedIn(req, res, next) {
  if (!req.session.user) {
    return res.status(401).json({ error: 'Sign in is required.' });
  }

  next();
}

function requireApprovedUser(req, res, next) {
  if (!req.session.user) {
    return res.status(401).json({ error: 'Sign in is required.' });
  }

  if (req.session.user.status !== 'approved') {
    return res.status(403).json({ error: 'Access has not been approved yet.' });
  }

  next();
}

function requireOwner(req, res, next) {
  if (!req.session.user) {
    return res.status(401).json({ error: 'Sign in is required.' });
  }

  if (req.session.user.status !== 'approved') {
    return res.status(403).json({ error: 'Access has not been approved yet.' });
  }

  if (!['owner', 'admin'].includes(req.session.user.role)) {
    return res.status(403).json({ error: 'Owner access is required.' });
  }

  next();
}

function requireSuperUser(req, res, next) {
  if (!req.session.user) {
    return res.status(401).json({ error: 'Sign in is required.' });
  }

  if (!isAdminAllowedEmail(req.session.user.email)) {
    return res.status(403).json({ error: 'Super-user access is required.' });
  }

  next();
}

server.on('upgrade', handleHermesOfficeUpgrade);

server.listen(PORT, () => {
  console.log(`WOLF Server Dashboard running at http://localhost:${PORT}`);
  console.log(`Google auth configured: ${Boolean(GOOGLE_CLIENT_ID)}`);
  console.log(`Allowed Google domain: ${ALLOWED_GOOGLE_DOMAIN}`);
  console.log(`Owner emails configured: ${OWNER_EMAILS.size}`);
  console.log(`Super-user emails configured: ${SUPER_USER_EMAILS.size}`);
});
