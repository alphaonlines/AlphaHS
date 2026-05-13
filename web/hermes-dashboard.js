const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

function installHermesDashboard({ app, db, requireSuperUser, rootDir }) {
  const nowIso = () => new Date().toISOString();
  const requestTimeoutMs = num(process.env.HERMES_AGENT_REQUEST_TIMEOUT_MS, 600000, 30000, 3600000);
  const healthIntervalMs = num(process.env.HERMES_AGENT_HEALTH_INTERVAL_MS, 30000, 5000, 300000);
  const taskIntervalMs = num(process.env.HERMES_AGENT_TASK_INTERVAL_MS, 3000, 1000, 60000);
  const staleAgentMs = num(process.env.HERMES_AGENT_STALE_MS, 120000, 30000, 3600000);
  const activeDirectAgents = new Set();

  db.exec(`
    CREATE TABLE IF NOT EXISTS hermes_agent_status (
      agent_id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      role TEXT,
      host TEXT,
      base_url TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      health_status TEXT NOT NULL DEFAULT 'unknown',
      models_json TEXT,
      last_seen_at TEXT,
      last_checked_at TEXT,
      latency_ms INTEGER,
      active_task_count INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS hermes_agent_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_uuid TEXT NOT NULL UNIQUE,
      target_agent_id TEXT NOT NULL,
      prompt TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'queued',
      priority TEXT NOT NULL DEFAULT 'normal',
      tags_json TEXT,
      created_by_email TEXT NOT NULL,
      created_at TEXT NOT NULL,
      started_at TEXT,
      completed_at TEXT,
      updated_at TEXT NOT NULL,
      remote_model TEXT,
      remote_session_id TEXT,
      response_text TEXT,
      error_text TEXT,
      duration_ms INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_hermes_agent_tasks_status_created ON hermes_agent_tasks(status, created_at);
    CREATE INDEX IF NOT EXISTS idx_hermes_agent_tasks_agent_created ON hermes_agent_tasks(target_agent_id, created_at);
    CREATE TABLE IF NOT EXISTS hermes_agents (
      id TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      role TEXT,
      notes TEXT,
      tags_json TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      connection_mode TEXT NOT NULL DEFAULT 'relay',
      direct_base_url TEXT,
      direct_health_url TEXT,
      token_hash TEXT,
      token_last_four TEXT,
      capabilities_json TEXT,
      system_info_json TEXT,
      hermes_version TEXT,
      hostname TEXT,
      platform TEXT,
      os_release TEXT,
      last_seen_at TEXT,
      last_ip TEXT,
      last_error TEXT,
      enabled INTEGER NOT NULL DEFAULT 1,
      approved INTEGER NOT NULL DEFAULT 0,
      created_by_email TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      revoked_at TEXT
    );
    CREATE TABLE IF NOT EXISTS hermes_agent_pairing_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code_hash TEXT NOT NULL UNIQUE,
      requested_display_name TEXT,
      requested_role TEXT,
      requested_tags_json TEXT,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      used_by_agent_id TEXT,
      created_by_email TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS hermes_agent_join_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_uuid TEXT NOT NULL UNIQUE,
      request_token_hash TEXT NOT NULL,
      requested_display_name TEXT NOT NULL,
      requested_role TEXT,
      requested_tags_json TEXT,
      capabilities_json TEXT,
      system_info_json TEXT,
      network_json TEXT,
      wireguard_json TEXT,
      agent_token_hash TEXT NOT NULL,
      agent_token_last_four TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      agent_id TEXT,
      requested_ip TEXT,
      last_poll_at TEXT,
      approved_by_email TEXT,
      approved_at TEXT,
      denied_by_email TEXT,
      denied_at TEXT,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_hermes_agent_join_requests_status_created ON hermes_agent_join_requests(status, created_at);
    CREATE TABLE IF NOT EXISTS hermes_agent_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      agent_id TEXT,
      task_uuid TEXT,
      event_type TEXT NOT NULL,
      event_text TEXT,
      event_json TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_hermes_agents_status_last_seen ON hermes_agents(status, last_seen_at);
    CREATE INDEX IF NOT EXISTS idx_hermes_agent_events_agent_created ON hermes_agent_events(agent_id, created_at);
  `);
  for (const [name, type] of [['connection_mode','TEXT'], ['claimed_at','TEXT'], ['last_heartbeat_at','TEXT'], ['expires_at','TEXT'], ['artifacts_json','TEXT'], ['cancelled_at','TEXT'], ['cancelled_by_email','TEXT']]) ensureColumn('hermes_agent_tasks', name, type);
  for (const [name, type] of [['network_json','TEXT'], ['wireguard_json','TEXT'], ['server_observed_ip','TEXT'], ['last_poll_at','TEXT'], ['last_task_started_at','TEXT'], ['last_task_completed_at','TEXT']]) ensureColumn('hermes_agents', name, type);

  const st = {
    upsertStatus: db.prepare(`INSERT INTO hermes_agent_status (agent_id,name,role,host,base_url,enabled,health_status,models_json,last_seen_at,last_checked_at,latency_ms,active_task_count,last_error,updated_at) VALUES (@agent_id,@name,@role,@host,@base_url,@enabled,@health_status,@models_json,@last_seen_at,@last_checked_at,@latency_ms,@active_task_count,@last_error,@updated_at) ON CONFLICT(agent_id) DO UPDATE SET name=excluded.name, role=excluded.role, host=excluded.host, base_url=excluded.base_url, enabled=excluded.enabled, health_status=excluded.health_status, models_json=excluded.models_json, last_seen_at=excluded.last_seen_at, last_checked_at=excluded.last_checked_at, latency_ms=excluded.latency_ms, active_task_count=excluded.active_task_count, last_error=excluded.last_error, updated_at=excluded.updated_at`),
    listStatus: db.prepare('SELECT * FROM hermes_agent_status'),
    upsertDirectAgent: db.prepare(`INSERT INTO hermes_agents (id,display_name,role,notes,tags_json,status,connection_mode,direct_base_url,direct_health_url,enabled,approved,created_by_email,created_at,updated_at) VALUES (@id,@display_name,@role,@notes,@tags_json,@status,'direct',@direct_base_url,@direct_health_url,@enabled,1,'system',@created_at,@updated_at) ON CONFLICT(id) DO UPDATE SET display_name=excluded.display_name, role=excluded.role, direct_base_url=excluded.direct_base_url, direct_health_url=excluded.direct_health_url, enabled=excluded.enabled, approved=1, updated_at=excluded.updated_at`),
    listAgents: db.prepare('SELECT * FROM hermes_agents ORDER BY display_name COLLATE NOCASE'),
    getAgent: db.prepare('SELECT * FROM hermes_agents WHERE id=?'),
    updateAgent: db.prepare(`UPDATE hermes_agents SET display_name=COALESCE(@display_name,display_name), role=COALESCE(@role,role), notes=COALESCE(@notes,notes), tags_json=COALESCE(@tags_json,tags_json), enabled=COALESCE(@enabled,enabled), approved=COALESCE(@approved,approved), updated_at=@updated_at WHERE id=@id`),
    revokeAgent: db.prepare(`UPDATE hermes_agents SET enabled=0, approved=0, status='revoked', token_hash=NULL, revoked_at=@now, updated_at=@now WHERE id=@id`),
    insertPair: db.prepare(`INSERT INTO hermes_agent_pairing_codes (code_hash,requested_display_name,requested_role,requested_tags_json,expires_at,created_by_email,created_at) VALUES (@code_hash,@display_name,@role,@tags_json,@expires_at,@created_by_email,@created_at)`),
    getPair: db.prepare('SELECT * FROM hermes_agent_pairing_codes WHERE code_hash=?'),
    usePair: db.prepare('UPDATE hermes_agent_pairing_codes SET used_at=@used_at, used_by_agent_id=@agent_id WHERE id=@id AND used_at IS NULL'),
    insertJoinRequest: db.prepare(`INSERT INTO hermes_agent_join_requests (request_uuid,request_token_hash,requested_display_name,requested_role,requested_tags_json,capabilities_json,system_info_json,network_json,wireguard_json,agent_token_hash,agent_token_last_four,status,requested_ip,expires_at,created_at,updated_at) VALUES (@request_uuid,@request_token_hash,@display_name,@role,@tags_json,@capabilities_json,@system_info_json,@network_json,@wireguard_json,@agent_token_hash,@agent_token_last_four,'pending',@requested_ip,@expires_at,@created_at,@updated_at)`),
    getJoinRequest: db.prepare('SELECT * FROM hermes_agent_join_requests WHERE request_uuid=?'),
    listJoinRequests: db.prepare(`SELECT * FROM hermes_agent_join_requests ORDER BY CASE status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END, created_at DESC LIMIT ?`),
    approveJoinRequest: db.prepare(`UPDATE hermes_agent_join_requests SET status='approved', agent_id=@agent_id, approved_by_email=@email, approved_at=@now, updated_at=@now WHERE request_uuid=@request_uuid AND status='pending'`),
    denyJoinRequest: db.prepare(`UPDATE hermes_agent_join_requests SET status='denied', denied_by_email=@email, denied_at=@now, updated_at=@now WHERE request_uuid=@request_uuid AND status='pending'`),
    touchJoinRequest: db.prepare('UPDATE hermes_agent_join_requests SET last_poll_at=@now, updated_at=@now WHERE request_uuid=@request_uuid'),
    insertRelay: db.prepare(`INSERT INTO hermes_agents (id,display_name,role,notes,tags_json,status,connection_mode,token_hash,token_last_four,capabilities_json,system_info_json,network_json,wireguard_json,hermes_version,hostname,platform,os_release,last_seen_at,last_ip,server_observed_ip,enabled,approved,created_by_email,created_at,updated_at) VALUES (@id,@display_name,@role,@notes,@tags_json,@status,'relay',@token_hash,@token_last_four,@capabilities_json,@system_info_json,@network_json,@wireguard_json,@hermes_version,@hostname,@platform,@os_release,@last_seen_at,@last_ip,@server_observed_ip,1,@approved,@created_by_email,@created_at,@updated_at)`),
    updateHeartbeat: db.prepare(`UPDATE hermes_agents SET status=@status, capabilities_json=@capabilities_json, system_info_json=@system_info_json, network_json=@network_json, wireguard_json=@wireguard_json, hermes_version=@hermes_version, hostname=@hostname, platform=@platform, os_release=@os_release, last_seen_at=@last_seen_at, last_ip=@last_ip, server_observed_ip=@server_observed_ip, last_error=@last_error, updated_at=@updated_at WHERE id=@id`),
    insertEvent: db.prepare(`INSERT INTO hermes_agent_events (agent_id,task_uuid,event_type,event_text,event_json,created_at) VALUES (@agent_id,@task_uuid,@event_type,@event_text,@event_json,@created_at)`),
    listEvents: db.prepare('SELECT id,agent_id,task_uuid,event_type,event_text,event_json,created_at FROM hermes_agent_events WHERE agent_id=? ORDER BY created_at DESC LIMIT ?'),
    insertTask: db.prepare(`INSERT INTO hermes_agent_tasks (task_uuid,target_agent_id,prompt,status,priority,tags_json,created_by_email,created_at,updated_at,connection_mode,expires_at) VALUES (@task_uuid,@target_agent_id,@prompt,'queued',@priority,@tags_json,@created_by_email,@created_at,@updated_at,@connection_mode,@expires_at)`),
    listTasks: db.prepare(`SELECT task_uuid,target_agent_id,status,priority,tags_json,created_by_email,created_at,started_at,claimed_at,completed_at,updated_at,remote_model,response_text,error_text,duration_ms,connection_mode,last_heartbeat_at,artifacts_json FROM hermes_agent_tasks WHERE (@status='all' OR status=@status) AND (@agent_id='all' OR target_agent_id=@agent_id) ORDER BY created_at DESC LIMIT @limit`),
    getTask: db.prepare('SELECT * FROM hermes_agent_tasks WHERE task_uuid=?'),
    claimDirect: db.prepare(`UPDATE hermes_agent_tasks SET status='running', started_at=@now, updated_at=@now WHERE id=(SELECT id FROM hermes_agent_tasks WHERE status='queued' AND target_agent_id=@agent_id ORDER BY CASE priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END, created_at ASC LIMIT 1) RETURNING *`),
    claimRelay: db.prepare(`UPDATE hermes_agent_tasks SET status='claimed', claimed_at=@now, updated_at=@now, last_heartbeat_at=@now WHERE id=(SELECT id FROM hermes_agent_tasks WHERE status='queued' AND target_agent_id=@agent_id ORDER BY CASE priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END, created_at ASC LIMIT 1) RETURNING *`),
    completeTask: db.prepare(`UPDATE hermes_agent_tasks SET status='completed', completed_at=@now, updated_at=@now, response_text=@response_text, remote_model=@remote_model, remote_session_id=@remote_session_id, duration_ms=@duration_ms, artifacts_json=@artifacts_json WHERE task_uuid=@task_uuid`),
    failTask: db.prepare(`UPDATE hermes_agent_tasks SET status='failed', completed_at=@now, updated_at=@now, error_text=@error_text, duration_ms=@duration_ms WHERE task_uuid=@task_uuid`),
    cancelTask: db.prepare(`UPDATE hermes_agent_tasks SET status='cancelled', cancelled_at=@now, cancelled_by_email=@email, completed_at=COALESCE(completed_at,@now), updated_at=@now WHERE task_uuid=@task_uuid AND status IN ('queued','claimed','running')`),
    taskEvents: db.prepare('SELECT id,agent_id,task_uuid,event_type,event_text,event_json,created_at FROM hermes_agent_events WHERE task_uuid=? ORDER BY created_at ASC LIMIT ?'),
    markRunning: db.prepare(`UPDATE hermes_agent_tasks SET status='running', started_at=COALESCE(started_at,@now), updated_at=@now, last_heartbeat_at=@now WHERE task_uuid=@task_uuid AND target_agent_id=@agent_id`),
    touchTask: db.prepare(`UPDATE hermes_agent_tasks SET last_heartbeat_at=@now, updated_at=@now WHERE task_uuid=@task_uuid AND target_agent_id=@agent_id AND status IN ('claimed','running')`),
    activeCount: db.prepare(`SELECT COUNT(*) AS count FROM hermes_agent_tasks WHERE target_agent_id=? AND status IN ('queued','claimed','running')`)
  };

  seedDirectAgents();
  refreshHermesAgents().catch((e) => console.warn('Hermes initial refresh failed:', redactSecretText(e.message || e)));
  setInterval(() => refreshHermesAgents().catch((e) => console.warn('Hermes refresh failed:', redactSecretText(e.message || e))), healthIntervalMs).unref();
  setInterval(processHermesQueue, taskIntervalMs).unref();
  setInterval(markStaleRelayAgents, Math.min(staleAgentMs, 60000)).unref();

  const publicServer = String(process.env.HERMES_AGENT_PUBLIC_SERVER_URL || 'https://wolf.discount/admin').replace(/\/+$/, '');

  app.get(['/admin/hermes/connect', '/admin/hermes/connect/'], (_req, res) => res.type('html').send(publicConnectHtml(publicServer)));
  app.get(['/admin/hermes', '/admin/hermes/'], (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!req.session?.user?.isSuperUser) return res.sendFile(path.join(rootDir, 'index.html'));
    return res.sendFile(path.join(rootDir, 'hermes-admin.html'));
  });
  app.get('/api/admin/hermes/agents', requireSuperUser, (_req, res) => res.json({ ok: true, agents: sanitizedAgents() }));
  app.post('/api/admin/hermes/agents/refresh', requireSuperUser, async (_req, res) => { await refreshHermesAgents(); res.json({ ok: true, agents: sanitizedAgents() }); });
  app.post('/api/admin/hermes/agents/pairing-code', requireSuperUser, (req, res) => {
    const displayName = cleanText(req.body?.displayName, 80) || 'New Hermes Agent';
    const role = cleanText(req.body?.role, 160);
    const tags = normalizeTags(req.body?.tags);
    const ttl = Math.min(Math.max(Number(req.body?.expiresInMinutes || 15), 5), 60);
    const code = secret(18), ts = nowIso(), expiresAt = new Date(Date.now() + ttl * 60000).toISOString();
    st.insertPair.run({ code_hash: hashSecret(code), display_name: displayName, role, tags_json: JSON.stringify(tags), expires_at: expiresAt, created_by_email: req.session.user.email, created_at: ts });
    const linuxCommand = buildInstallCommand(publicServer, { pairCode: code, displayName });
    const requestAccessCommand = buildInstallCommand(publicServer, { requestAccess: true, displayName });
    res.json({ ok: true, pairing: { code, expiresAt, linuxCommand, requestAccessCommand, connectUrl: `${publicServer}/hermes/connect`, note: 'Code is shown once and stored hashed server-side.' } });
  });
  app.patch('/api/admin/hermes/agents/:id', requireSuperUser, (req, res) => {
    const a = st.getAgent.get(req.params.id); if (!a) return res.status(404).json({ error: 'Agent not found.' });
    st.updateAgent.run({ id: a.id, display_name: req.body?.displayName === undefined ? null : cleanText(req.body.displayName, 80), role: req.body?.role === undefined ? null : cleanText(req.body.role, 160), notes: req.body?.notes === undefined ? null : cleanText(req.body.notes, 1000), tags_json: req.body?.tags === undefined ? null : JSON.stringify(normalizeTags(req.body.tags)), enabled: req.body?.enabled === undefined ? null : (req.body.enabled ? 1 : 0), approved: req.body?.approved === undefined ? null : (req.body.approved ? 1 : 0), updated_at: nowIso() });
    res.json({ ok: true, agent: sanitizedAgent(st.getAgent.get(a.id), statusMap().get(a.id)) });
  });
  app.post('/api/admin/hermes/agents/:id/approve', requireSuperUser, (req, res) => { const a = st.getAgent.get(req.params.id); if (!a) return res.status(404).json({ error: 'Agent not found.' }); st.updateAgent.run({ id: a.id, display_name: null, role: null, notes: null, tags_json: null, enabled: null, approved: 1, updated_at: nowIso() }); res.json({ ok: true }); });
  app.post('/api/admin/hermes/agents/:id/revoke', requireSuperUser, (req, res) => { const a = st.getAgent.get(req.params.id); if (!a) return res.status(404).json({ error: 'Agent not found.' }); st.revokeAgent.run({ id: a.id, now: nowIso() }); event(a.id, null, 'revoked', 'Agent revoked by admin.'); res.json({ ok: true }); });
  app.get('/api/admin/hermes/agents/:id/events', requireSuperUser, (req, res) => res.json({ ok: true, events: st.listEvents.all(req.params.id, Math.min(Math.max(Number(req.query?.limit || 50), 1), 200)).map((e) => ({ ...e, event_json: safeJson(e.event_json, null) })) }));
  app.get('/api/admin/hermes/join-requests', requireSuperUser, (req, res) => res.json({ ok: true, requests: st.listJoinRequests.all(Math.min(Math.max(Number(req.query?.limit || 25), 1), 100)).map(sanitizeJoinRequest) }));
  app.post('/api/admin/hermes/join-requests/:requestId/approve', requireSuperUser, approveJoinRequest);
  app.post('/api/admin/hermes/join-requests/:requestId/deny', requireSuperUser, denyJoinRequest);
  app.get('/api/admin/hermes/tasks', requireSuperUser, (req, res) => res.json({ ok: true, tasks: st.listTasks.all({ limit: Math.min(Math.max(Number(req.query?.limit || 50), 1), 200), status: cleanText(req.query?.status, 20) || 'all', agent_id: cleanText(req.query?.agentId, 80) || 'all' }).map(sanitizeTask) }));
  app.post('/api/admin/hermes/tasks', requireSuperUser, (req, res) => {
    const agentId = cleanText(req.body?.agentId, 80), prompt = String(req.body?.prompt || '').trim();
    const priority = ['low','normal','high'].includes(req.body?.priority) ? req.body.priority : 'normal';
    if (!agentId) return res.status(400).json({ error: 'Agent is required.' });
    if (!prompt) return res.status(400).json({ error: 'Task prompt is required.' });
    if (prompt.length > 20000) return res.status(400).json({ error: 'Task prompt is too long.' });
    const a = st.getAgent.get(agentId); if (!a || !a.enabled || a.revoked_at) return res.status(400).json({ error: 'Agent is not available.' });
    if (a.connection_mode === 'relay' && !a.approved) return res.status(400).json({ error: 'Relay agent is not approved.' });
    const ts = nowIso(), task_uuid = `task_${crypto.randomUUID()}`;
    st.insertTask.run({ task_uuid, target_agent_id: agentId, prompt, priority, tags_json: JSON.stringify(normalizeTags(req.body?.tags)), created_by_email: req.session.user.email, created_at: ts, updated_at: ts, connection_mode: a.connection_mode || 'direct', expires_at: null });
    res.status(202).json({ ok: true, task: sanitizeTask(st.getTask.get(task_uuid)) });
    setImmediate(processHermesQueue);
  });
  app.get('/api/admin/hermes/tasks/:uuid', requireSuperUser, (req, res) => { const task = st.getTask.get(req.params.uuid); if (!task) return res.status(404).json({ error: 'Task not found.' }); res.json({ ok: true, task: sanitizeTask(task, true), events: st.taskEvents.all(task.task_uuid, 200).map((e) => ({ ...e, event_json: safeJson(e.event_json, null) })) }); });
  app.post('/api/admin/hermes/tasks/:uuid/cancel', requireSuperUser, (req, res) => { const task = st.getTask.get(req.params.uuid); if (!task) return res.status(404).json({ error: 'Task not found.' }); st.cancelTask.run({ task_uuid: task.task_uuid, now: nowIso(), email: req.session.user.email }); event(task.target_agent_id, task.task_uuid, 'cancelled', 'Task cancelled by admin.'); res.json({ ok: true, task: sanitizeTask(st.getTask.get(task.task_uuid)) }); });

  app.use('/api/hermes', (req, res, next) => {
    if (req.wolfAdminPrefixed || req.originalUrl?.startsWith('/admin/api/hermes') || process.env.HERMES_AGENT_ALLOW_BARE_API === '1') return next();
    return res.status(404).json({ error: 'Use the /admin/api/hermes endpoint.' });
  });
  app.get('/api/hermes/bootstrap/install.sh', (_req, res) => res.type('text/x-shellscript').send(fs.readFileSync(path.join(rootDir, 'public/hermes/install.sh'), 'utf8')));
  app.get('/api/hermes/bootstrap/hermes_roster_client.py', (_req, res) => res.type('text/x-python').send(fs.readFileSync(path.join(rootDir, 'public/hermes/hermes_roster_client.py'), 'utf8')));
  app.post('/api/hermes/join-requests', createJoinRequest);
  app.post('/api/hermes/join-requests/:requestId/status', joinRequestStatus);
  app.post('/api/hermes/agents/pair', pairRelayAgent);
  app.post('/api/hermes/agents/enroll', pairRelayAgent);
  app.post('/api/hermes/agents/heartbeat', requireAgentToken, handleHeartbeat);
  app.post('/api/hermes/agents/:id/heartbeat', requireAgentToken, requireAgentIdMatch, handleHeartbeat);
  app.post('/api/hermes/agents/tasks/poll', requireAgentToken, handleTaskPoll);
  app.post('/api/hermes/agents/:id/tasks/poll', requireAgentToken, requireAgentIdMatch, handleTaskPoll);
  app.post('/api/hermes/agents/tasks/:uuid/event', requireAgentToken, handleTaskEvent);
  app.post('/api/hermes/agents/:id/tasks/:uuid/event', requireAgentToken, requireAgentIdMatch, handleTaskEvent);
  app.post('/api/hermes/agents/tasks/:uuid/complete', requireAgentToken, (req, res) => finishRelay(req, res, true));
  app.post('/api/hermes/agents/:id/tasks/:uuid/complete', requireAgentToken, requireAgentIdMatch, (req, res) => finishRelay(req, res, true));
  app.post('/api/hermes/agents/tasks/:uuid/fail', requireAgentToken, (req, res) => finishRelay(req, res, false));
  app.post('/api/hermes/agents/:id/tasks/:uuid/fail', requireAgentToken, requireAgentIdMatch, (req, res) => finishRelay(req, res, false));

  function createJoinRequest(req, res) {
    const remoteIp = ip(req);
    if (!allowPairAttempt(`join:${remoteIp}`)) return res.status(429).json({ error: 'Too many join requests. Wait a minute and try again.' });
    const displayName = cleanText(req.body?.displayName, 80) || cleanText(req.body?.name, 80) || 'Remote Hermes Agent';
    const role = cleanText(req.body?.role, 160) || 'approval-request relay agent';
    const tokenHash = cleanText(req.body?.agentTokenHash, 128).toLowerCase();
    if (!/^[a-f0-9]{64}$/.test(tokenHash)) return res.status(400).json({ error: 'agentTokenHash must be a SHA-256 hex digest generated on the requesting machine.' });
    const ts = nowIso(), requestId = `join_${crypto.randomBytes(8).toString('hex')}`, requestToken = secret(24);
    const ttl = Math.min(Math.max(Number(req.body?.expiresInMinutes || 30), 5), 120);
    st.insertJoinRequest.run({
      request_uuid: requestId,
      request_token_hash: hashSecret(requestToken),
      display_name: displayName,
      role,
      tags_json: JSON.stringify(normalizeTags(req.body?.tags)),
      capabilities_json: JSON.stringify(normalizeCapabilities(req.body?.capabilities)),
      system_info_json: JSON.stringify(limitObj(req.body?.systemInfo)),
      network_json: JSON.stringify(limitObj(req.body?.networkInfo)),
      wireguard_json: JSON.stringify(limitObj(req.body?.wireguardStatus)),
      agent_token_hash: tokenHash,
      agent_token_last_four: cleanText(req.body?.agentTokenLastFour, 12).slice(-8),
      requested_ip: remoteIp,
      expires_at: new Date(Date.now() + ttl * 60000).toISOString(),
      created_at: ts,
      updated_at: ts
    });
    res.status(202).json({ ok: true, requestId, requestToken, status: 'pending', expiresAt: new Date(Date.now() + ttl * 60000).toISOString(), pollIntervalSeconds: 5, message: 'Join request submitted. Keep polling this request until an admin approves it.' });
  }

  function joinRequestStatus(req, res) {
    const row = st.getJoinRequest.get(cleanText(req.params.requestId, 80));
    const token = String(req.body?.requestToken || req.headers['x-hermes-request-token'] || '').trim();
    if (!row || !token || !safeEqual(hashSecret(token), row.request_token_hash)) return res.status(404).json({ error: 'Join request not found.' });
    const now = nowIso();
    st.touchJoinRequest.run({ request_uuid: row.request_uuid, now });
    if (row.status === 'pending' && new Date(row.expires_at).getTime() < Date.now()) return res.json({ ok: true, status: 'expired', approved: false, now });
    res.json({ ok: true, status: row.status, approved: row.status === 'approved', agentId: row.agent_id || null, pollIntervalSeconds: 5, heartbeatIntervalSeconds: 30, now });
  }

  function approveJoinRequest(req, res) {
    const row = st.getJoinRequest.get(cleanText(req.params.requestId, 80));
    if (!row) return res.status(404).json({ error: 'Join request not found.' });
    if (row.status === 'approved') return res.json({ ok: true, request: sanitizeJoinRequest(row), agent: row.agent_id ? sanitizedAgent(st.getAgent.get(row.agent_id), statusMap().get(row.agent_id)) : null });
    if (row.status !== 'pending') return res.status(409).json({ error: `Join request is ${row.status}.` });
    if (new Date(row.expires_at).getTime() < Date.now()) return res.status(400).json({ error: 'Join request expired. Ask the remote agent to request again.' });
    const ts = nowIso(), info = safeJson(row.system_info_json, {}), network = safeJson(row.network_json, {}), wg = safeJson(row.wireguard_json, {});
    const id = uniqueAgentId(row.requested_display_name || info.hostname || 'remote-agent');
    try {
      db.transaction(() => {
        st.insertRelay.run({
          id,
          display_name: row.requested_display_name || id,
          role: row.requested_role || 'approved relay agent',
          notes: 'Approved from public join request.',
          tags_json: row.requested_tags_json || JSON.stringify(['relay','approved-request']),
          status: 'online',
          token_hash: row.agent_token_hash,
          token_last_four: row.agent_token_last_four,
          capabilities_json: row.capabilities_json || JSON.stringify([]),
          system_info_json: row.system_info_json || JSON.stringify({}),
          network_json: row.network_json || JSON.stringify({}),
          wireguard_json: row.wireguard_json || JSON.stringify({}),
          hermes_version: cleanText(info.hermesVersion,80),
          hostname: cleanText(info.hostname,120),
          platform: cleanText(info.platform,80),
          os_release: cleanText(info.osRelease,160),
          last_seen_at: ts,
          last_ip: row.requested_ip,
          server_observed_ip: row.requested_ip,
          approved: 1,
          created_by_email: req.session.user.email,
          created_at: ts,
          updated_at: ts
        });
        const ok = st.approveJoinRequest.run({ request_uuid: row.request_uuid, agent_id: id, email: req.session.user.email, now: ts });
        if (ok.changes !== 1) { const e = new Error('Join request was already handled.'); e.code = 'JOIN_HANDLED'; throw e; }
        event(id, null, 'approved', 'Public join request approved by admin.');
      })();
    } catch (e) {
      if (e.code === 'JOIN_HANDLED') return res.status(409).json({ error: 'Join request was already handled.' });
      console.error('Hermes join approval failed:', redactSecretText(e.message || e));
      return res.status(500).json({ error: 'Join approval failed.' });
    }
    const updated = st.getJoinRequest.get(row.request_uuid);
    res.json({ ok: true, request: sanitizeJoinRequest(updated), agent: sanitizedAgent(st.getAgent.get(id), statusMap().get(id)) });
  }

  function denyJoinRequest(req, res) {
    const row = st.getJoinRequest.get(cleanText(req.params.requestId, 80));
    if (!row) return res.status(404).json({ error: 'Join request not found.' });
    if (row.status !== 'pending') return res.status(409).json({ error: `Join request is ${row.status}.` });
    st.denyJoinRequest.run({ request_uuid: row.request_uuid, email: req.session.user.email, now: nowIso() });
    res.json({ ok: true, request: sanitizeJoinRequest(st.getJoinRequest.get(row.request_uuid)) });
  }

  function pairRelayAgent(req, res) {
    const remoteIp = ip(req);
    if (!allowPairAttempt(remoteIp)) return res.status(429).json({ error: 'Too many pairing attempts. Wait a minute and try again.' });
    const code = String(req.body?.pairCode || req.body?.pair_code || '').trim();
    const row = code ? st.getPair.get(hashSecret(code)) : null;
    if (!row || row.used_at || new Date(row.expires_at).getTime() < Date.now()) return res.status(400).json({ error: 'Invalid or expired pairing code.' });
    const ts = nowIso(), token = secret(32), info = limitObj(req.body?.systemInfo), network = limitObj(req.body?.networkInfo), wg = limitObj(req.body?.wireguardStatus);
    const requestedId = cleanText(req.body?.agentId, 80);
    const id = validId(requestedId) && !st.getAgent.get(requestedId) ? requestedId : `agent_${crypto.randomBytes(8).toString('hex')}`;
    const approved = process.env.HERMES_AGENT_REQUIRE_APPROVAL === '1' ? 0 : 1;
    try {
      db.transaction(() => {
        const consumed = st.usePair.run({ used_at: ts, agent_id: id, id: row.id });
        if (consumed.changes !== 1) { const e = new Error('Pairing code already used.'); e.code = 'PAIR_CONSUMED'; throw e; }
        st.insertRelay.run({ id, display_name: cleanText(req.body?.displayName, 80) || row.requested_display_name || info.hostname || id, role: cleanText(req.body?.role,160) || row.requested_role || 'Outbound relay agent', notes: null, tags_json: row.requested_tags_json || JSON.stringify(normalizeTags(req.body?.tags)), status: 'online', token_hash: hashSecret(token), token_last_four: token.slice(-4), capabilities_json: JSON.stringify(normalizeCapabilities(req.body?.capabilities)), system_info_json: JSON.stringify(info), network_json: JSON.stringify(network), wireguard_json: JSON.stringify(wg), hermes_version: cleanText(req.body?.hermesVersion || info.hermesVersion,80), hostname: cleanText(info.hostname,120), platform: cleanText(info.platform,80), os_release: cleanText(info.osRelease,160), last_seen_at: ts, last_ip: remoteIp, server_observed_ip: remoteIp, approved, created_by_email: row.created_by_email, created_at: ts, updated_at: ts });
        event(id, null, 'paired', 'Agent paired successfully.');
      })();
    } catch (e) {
      if (e.code === 'PAIR_CONSUMED') return res.status(400).json({ error: 'Invalid or expired pairing code.' });
      console.error('Hermes pairing failed:', redactSecretText(e.message || e));
      return res.status(500).json({ error: 'Pairing failed.' });
    }
    res.json({ ok: true, agentId: id, token, approved: Boolean(approved), pollIntervalSeconds: 5, heartbeatIntervalSeconds: 30 });
  }
  function handleHeartbeat(req, res) {
    const a = req.hermesAgent, ts = nowIso(), info = limitObj(req.body?.systemInfo), network = limitObj(req.body?.networkInfo), wg = limitObj(req.body?.wireguardStatus);
    st.updateHeartbeat.run({ id: a.id, status: ['online','busy','idle','degraded'].includes(req.body?.status) ? req.body.status : 'online', capabilities_json: JSON.stringify(normalizeCapabilities(req.body?.capabilities || safeJson(a.capabilities_json, []))), system_info_json: JSON.stringify(info), network_json: JSON.stringify(network), wireguard_json: JSON.stringify(wg), hermes_version: cleanText(req.body?.hermesVersion || info.hermesVersion,80), hostname: cleanText(info.hostname || a.hostname,120), platform: cleanText(info.platform || a.platform,80), os_release: cleanText(info.osRelease || a.os_release,160), last_seen_at: ts, last_ip: ip(req), server_observed_ip: ip(req), last_error: req.body?.lastError ? redactSecretText(cleanText(req.body.lastError, 1000)) : null, updated_at: ts });
    res.json({ ok: true, now: ts });
  }
  function handleTaskPoll(req, res) {
    db.prepare('UPDATE hermes_agents SET last_poll_at=?, updated_at=? WHERE id=?').run(nowIso(), nowIso(), req.hermesAgent.id);
    const ts = nowIso(), task = st.claimRelay.get({ agent_id: req.hermesAgent.id, now: ts });
    if (!task) return res.json({ ok: true, task: null, now: ts });
    event(req.hermesAgent.id, task.task_uuid, 'claimed', 'Task claimed by relay agent.');
    res.json({ ok: true, task: sanitizeTask(task, true), leaseSeconds: 3600, now: ts });
  }
  function handleTaskEvent(req, res) {
    const t = st.getTask.get(req.params.uuid); if (!t || t.target_agent_id !== req.hermesAgent.id) return res.status(404).json({ error: 'Task not found.' });
    if (!['claimed','running'].includes(t.status)) return res.status(409).json({ error: `Task is ${t.status}; cannot update it from this state.` });
    const ts = nowIso(), type = cleanText(req.body?.type,40) || 'progress';
    if (type === 'running') { st.markRunning.run({ task_uuid: t.task_uuid, agent_id: req.hermesAgent.id, now: ts }); db.prepare("UPDATE hermes_agents SET status='busy', last_task_started_at=?, updated_at=? WHERE id=?").run(ts, ts, req.hermesAgent.id); }
    else st.touchTask.run({ task_uuid: t.task_uuid, agent_id: req.hermesAgent.id, now: ts });
    event(req.hermesAgent.id, t.task_uuid, type, redactSecretText(cleanText(req.body?.text, 2000)));
    res.json({ ok: true });
  }
  function requireAgentIdMatch(req, res, next) { if (req.params.id && req.params.id !== req.hermesAgent.id) return res.status(403).json({ error: 'Agent id does not match bearer token.' }); next(); }

  function requireAgentToken(req, res, next) {
    const m = String(req.headers.authorization || '').match(/^Bearer\s+(.+)$/i); if (!m) return res.status(401).json({ error: 'Agent token is required.' });
    const h = hashSecret(m[1].trim());
    for (const a of st.listAgents.all()) if (a.token_hash && a.enabled && !a.revoked_at && safeEqual(h, a.token_hash)) { req.hermesAgent = a; return next(); }
    res.status(401).json({ error: 'Invalid agent token.' });
  }
  function finishRelay(req, res, ok) {
    const t = st.getTask.get(req.params.uuid); if (!t || t.target_agent_id !== req.hermesAgent.id) return res.status(404).json({ error: 'Task not found.' });
    const duration_ms = Math.max(0, Number(req.body?.durationMs || 0)) || null, ts = nowIso();
    if (!['claimed','running'].includes(t.status)) return res.status(409).json({ error: `Task is ${t.status}; cannot finish it from this state.` });
    if (ok) { st.completeTask.run({ task_uuid: t.task_uuid, now: ts, response_text: redactSecretText(cleanText(req.body?.responseText || req.body?.output, 80000)), remote_model: cleanText(req.body?.remoteModel,120), remote_session_id: cleanText(req.body?.remoteSessionId,120), duration_ms, artifacts_json: JSON.stringify(limitArray(req.body?.artifacts, 10)) }); event(req.hermesAgent.id, t.task_uuid, 'completed', 'Task completed.'); }
    else { st.failTask.run({ task_uuid: t.task_uuid, now: ts, error_text: redactSecretText(cleanText(req.body?.errorText || req.body?.error, 4000)), duration_ms }); event(req.hermesAgent.id, t.task_uuid, 'failed', 'Task failed.'); }
    db.prepare("UPDATE hermes_agents SET status='online', last_task_completed_at=?, updated_at=? WHERE id=? AND status='busy'").run(ts, ts, req.hermesAgent.id);
    res.json({ ok: true });
  }
  function event(agent_id, task_uuid, event_type, event_text) { st.insertEvent.run({ agent_id, task_uuid, event_type, event_text, event_json: null, created_at: nowIso() }); }
  function ensureColumn(table, name, type) { const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name); if (!cols.includes(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`); }
  function directAgents() {
    const defaults = [
      { id: 'kali', name: 'Kali legacy stub', role: 'Legacy direct Hermes stub - use Callie relay', host: '192.168.4.177', enabled: false, apiKeyEnv: 'HERMES_AGENT_KALI_API_KEY' },
      { id: 'alphahs2', name: 'alphahs2 Hermes', role: 'Hot backup mirror / secondary worker', host: '192.168.4.111', enabled: true, apiKeyEnv: 'HERMES_AGENT_ALPHAHS2_API_KEY' }
    ].map((a) => ({ ...a, baseUrl: `http://${a.host}:8642/v1`, healthUrl: `http://${a.host}:8642/health` }));
    if (!process.env.HERMES_AGENTS_JSON) return defaults;
    try { const parsed = JSON.parse(process.env.HERMES_AGENTS_JSON); if (!Array.isArray(parsed)) return defaults; const byId = new Map(defaults.map((a) => [a.id, a])); for (const a of parsed) if (validId(a.id) && /^https?:\/\//i.test(a.baseUrl || '') && /^https?:\/\//i.test(a.healthUrl || '')) byId.set(a.id, { id: a.id, name: cleanText(a.name,80) || a.id, role: cleanText(a.role,160), host: cleanText(a.host,120), baseUrl: a.baseUrl, healthUrl: a.healthUrl, apiKeyEnv: cleanText(a.apiKeyEnv,80), enabled: a.enabled !== false, model: cleanText(a.model,120) }); return Array.from(byId.values()); } catch { return defaults; }
  }
  function seedDirectAgents() { for (const a of directAgents()) { const ts = nowIso(); st.upsertDirectAgent.run({ id: a.id, display_name: a.name, role: a.role, notes: null, tags_json: JSON.stringify(['direct','lan']), status: 'unknown', direct_base_url: a.baseUrl, direct_health_url: a.healthUrl, enabled: a.enabled ? 1 : 0, created_at: ts, updated_at: ts }); } }
  async function refreshHermesAgents() { seedDirectAgents(); await Promise.all(directAgents().filter((a) => a.enabled).map(refreshDirect)); }
  async function refreshDirect(a) {
    const started = Date.now(); let health_status = 'offline', models = [], last_error = '', last_seen_at = null;
    try { const r = await fetchTimeout(a.healthUrl, { method: 'GET' }, Math.min(requestTimeoutMs, 10000)); if (!r.ok) throw new Error(`health HTTP ${r.status}`); health_status = 'online'; last_seen_at = nowIso(); const key = a.apiKeyEnv ? process.env[a.apiKeyEnv] : ''; try { const mr = await fetchTimeout(`${a.baseUrl.replace(/\/$/,'')}/models`, { headers: key ? { Authorization: `Bearer ${key}` } : {} }, Math.min(requestTimeoutMs, 15000)); if (mr.ok) { const p = await mr.json(); models = Array.isArray(p.data) ? p.data.map((m) => m.id || m.name).filter(Boolean).slice(0,20) : []; } else { health_status = 'degraded'; last_error = `models HTTP ${mr.status}`; } } catch(e) { health_status = 'degraded'; last_error = e.message; } } catch(e) { last_error = e.message; }
    st.upsertStatus.run({ agent_id: a.id, name: a.name, role: a.role, host: a.host || '', base_url: a.baseUrl, enabled: a.enabled ? 1 : 0, health_status, models_json: JSON.stringify(models), last_seen_at, last_checked_at: nowIso(), latency_ms: Date.now() - started, active_task_count: st.activeCount.get(a.id).count || 0, last_error: redactSecretText(last_error), updated_at: nowIso() });
  }
  function processHermesQueue() { for (const a of directAgents()) { if (!a.enabled || activeDirectAgents.has(a.id)) continue; const row = st.getAgent.get(a.id); if (!row || row.connection_mode !== 'direct' || !row.enabled) continue; const task = st.claimDirect.get({ agent_id: a.id, now: nowIso() }); if (task) dispatchDirect(a, task).catch((e) => console.warn('Hermes dispatch failed:', redactSecretText(e.message || e))); } }
  async function dispatchDirect(a, task) {
    activeDirectAgents.add(a.id); const started = Date.now();
    try { const status = st.listStatus.all().find((s) => s.agent_id === a.id); const models = status ? safeJson(status.models_json, []) : []; const key = a.apiKeyEnv ? process.env[a.apiKeyEnv] : ''; const body = { model: a.model || models[0] || a.id, messages: [{ role: 'system', content: 'You are a Hermes worker agent receiving a dashboard-assigned task. Work autonomously. Return a concise final status, evidence, and any paths/URLs changed. Do not ask the dashboard user questions unless the task is impossible without clarification.' }, { role: 'user', content: task.prompt }] }; const r = await fetchTimeout(`${a.baseUrl.replace(/\/$/,'')}/chat/completions`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify(body) }, requestTimeoutMs); const txt = await r.text(); if (!r.ok) throw new Error(`chat HTTP ${r.status}: ${txt.slice(0,1000)}`); const p = safeJson(txt, {}); const out = p.choices?.[0]?.message?.content || p.output_text || txt; st.completeTask.run({ task_uuid: task.task_uuid, now: nowIso(), response_text: redactSecretText(cleanText(out,80000)), remote_model: cleanText(p.model || body.model,120), remote_session_id: cleanText(p.id,120), duration_ms: Date.now()-started, artifacts_json: JSON.stringify([]) }); } catch(e) { st.failTask.run({ task_uuid: task.task_uuid, now: nowIso(), error_text: redactSecretText(e.message || String(e)), duration_ms: Date.now()-started }); } finally { activeDirectAgents.delete(a.id); refreshDirect(a).catch(() => {}); }
  }
  function uniqueAgentId(name) { const base = slugAgentName(name); let id = base, i = 2; while (st.getAgent.get(id)) id = `${base}-${i++}`; return id; }
  function sanitizedAgents() { const sm = statusMap(); return st.listAgents.all().map((a) => sanitizedAgent(a, sm.get(a.id))); }
  function sanitizeJoinRequest(r) {
    if (!r) return null;
    return { requestId: r.request_uuid, displayName: r.requested_display_name, role: r.requested_role || '', tags: safeJson(r.requested_tags_json, []), status: r.status, agentId: r.agent_id || null, requestedIp: r.requested_ip || '', createdAt: r.created_at, updatedAt: r.updated_at, expiresAt: r.expires_at, lastPollAt: r.last_poll_at || null, approvedAt: r.approved_at || null, deniedAt: r.denied_at || null, approvedByEmail: r.approved_by_email || null, deniedByEmail: r.denied_by_email || null, capabilities: safeJson(r.capabilities_json, []), systemInfo: limitObj(safeJson(r.system_info_json, {})), network: limitObj(safeJson(r.network_json, {})), wireguard: limitObj(safeJson(r.wireguard_json, {})), tokenLastFour: r.agent_token_last_four || null };
  }
  function statusMap() { return new Map(st.listStatus.all().map((s) => [s.agent_id, s])); }
  function sanitizedAgent(a, s) { const network = safeJson(a.network_json, {}), wireguard = safeJson(a.wireguard_json, {}); return { id: a.id, name: a.display_name, displayName: a.display_name, role: a.role || '', notes: a.notes || '', tags: safeJson(a.tags_json, []), host: s?.host || a.hostname || '', enabled: Boolean(a.enabled), approved: Boolean(a.approved), status: a.connection_mode === 'direct' ? (s?.health_status || 'unknown') : a.status, health: s?.health_status || a.status || 'unknown', connectionMode: a.connection_mode, lastSeenAt: a.last_seen_at || s?.last_seen_at || null, lastCheckedAt: s?.last_checked_at || null, latencyMs: s?.latency_ms || null, models: safeJson(s?.models_json, []), activeTaskCount: st.activeCount.get(a.id).count || 0, lastError: redactSecretText(a.last_error || s?.last_error || ''), capabilities: safeJson(a.capabilities_json, []), hostname: a.hostname || '', platform: a.platform || '', osRelease: a.os_release || '', hermesVersion: a.hermes_version || '', tokenLastFour: a.token_last_four || null, revokedAt: a.revoked_at || null, network, wireguard, serverObservedIp: a.server_observed_ip || a.last_ip || '', lastPollAt: a.last_poll_at || null, lastTaskStartedAt: a.last_task_started_at || null, lastTaskCompletedAt: a.last_task_completed_at || null }; }
  function sanitizeTask(t, includePrompt = false) { return t ? { uuid: t.task_uuid, taskUuid: t.task_uuid, targetAgentId: t.target_agent_id, prompt: includePrompt ? t.prompt : undefined, promptPreview: t.prompt ? t.prompt.slice(0,180) : '', status: t.status, priority: t.priority, tags: safeJson(t.tags_json, []), createdByEmail: t.created_by_email, createdAt: t.created_at, startedAt: t.started_at, claimedAt: t.claimed_at, completedAt: t.completed_at, updatedAt: t.updated_at, remoteModel: t.remote_model, responseText: t.response_text ? redactSecretText(t.response_text) : null, errorText: t.error_text ? redactSecretText(t.error_text) : null, durationMs: t.duration_ms, connectionMode: t.connection_mode, lastHeartbeatAt: t.last_heartbeat_at, artifacts: safeJson(t.artifacts_json, []) } : null; }
  function markStaleRelayAgents() { const cutoff = Date.now() - staleAgentMs; for (const a of st.listAgents.all()) if (a.connection_mode === 'relay' && a.enabled && !a.revoked_at && (!a.last_seen_at || new Date(a.last_seen_at).getTime() < cutoff)) db.prepare("UPDATE hermes_agents SET status='offline', updated_at=? WHERE id=? AND status NOT IN ('revoked','disabled')").run(nowIso(), a.id); }
}
function fetchTimeout(url, options, timeoutMs) { const c = new AbortController(); const t = setTimeout(() => c.abort(), timeoutMs); return fetch(url, { ...options, signal: c.signal }).finally(() => clearTimeout(t)); }
function num(v, fallback, min, max) { const n = Number(v); return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : fallback; }
function validId(id) { return /^[a-z0-9_-]+$/i.test(String(id || '')); }
function cleanText(v, max = 1000) { return String(v || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max); }
function normalizeTags(v) { const list = Array.isArray(v) ? v : String(v || '').split(','); return list.map((x) => cleanText(x,32)).filter(Boolean).slice(0,10); }
function secret(bytes) { return crypto.randomBytes(bytes).toString('base64url'); }
function hashSecret(v) { return crypto.createHash('sha256').update(String(v)).digest('hex'); }
function safeEqual(a, b) { const aa = Buffer.from(String(a)); const bb = Buffer.from(String(b)); return aa.length === bb.length && crypto.timingSafeEqual(aa, bb); }
function safeJson(v, fallback) { try { return v ? JSON.parse(v) : fallback; } catch { return fallback; } }
function limitObj(o, max = 6000) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return {};
  const copy = {};
  for (const [k, v] of Object.entries(o).slice(0, 40)) {
    const key = cleanText(k, 48);
    if (!key || /secret|token|password|cookie|private/i.test(key)) continue;
    if (v == null || ['string','number','boolean'].includes(typeof v)) copy[key] = cleanText(v, 500);
    else if (Array.isArray(v)) copy[key] = v.slice(0, 20).map((x) => typeof x === 'object' ? limitObj(x, 1200) : cleanText(x, 200));
    else copy[key] = limitObj(v, 1200);
  }
  return safeJson(JSON.stringify(copy).slice(0, max), {});
}
function limitArray(v, max = 20) { return Array.isArray(v) ? v.slice(0, max).map((x) => typeof x === 'object' ? limitObj(x, 1200) : cleanText(x, 500)) : []; }
function normalizeCapabilities(v) { return limitArray(v, 40).map((x) => cleanText(x, 80)).filter(Boolean); }
function allowPairAttempt(key) { const now = Date.now(), row = pairAttemptBucket(key || 'unknown'); row.times = row.times.filter((t) => now - t < 60000); if (row.times.length >= 20) return false; row.times.push(now); return true; }
function pairAttemptBucket(key) { if (!global.__wolfHermesPairAttempts) global.__wolfHermesPairAttempts = new Map(); const m = global.__wolfHermesPairAttempts; if (!m.has(key)) m.set(key, { times: [] }); return m.get(key); }
function shellQuote(v) { return `'${String(v).replace(/'/g, `'\''`)}'`; }
function ip(req) { return String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim().slice(0,80); }
function slugAgentName(v) { return String(v || 'remote-agent').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 42) || 'remote-agent'; }
function buildInstallCommand(server, { pairCode, displayName, requestAccess = false } = {}) {
  const parts = [`curl -fsSL ${server}/api/hermes/bootstrap/install.sh | bash -s --`, '--server', shellQuote(server)];
  if (requestAccess) parts.push('--request-access');
  if (pairCode) parts.push('--pair-code', shellQuote(pairCode));
  if (displayName) parts.push('--name', shellQuote(displayName));
  return parts.join(' ');
}
function publicConnectHtml(server) {
  const requestCommand = buildInstallCommand(server, { requestAccess: true, displayName: 'New-Hermes-Agent' });
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Connect Hermes Agent</title><style>body{font-family:Inter,system-ui,-apple-system,Segoe UI,sans-serif;background:#08111f;color:#edf3ff;margin:0;padding:32px}main{max-width:900px;margin:0 auto}.card{background:#101c2f;border:1px solid #2a3954;border-radius:18px;padding:24px;box-shadow:0 18px 60px rgba(0,0,0,.35)}h1{margin-top:0}.subtle{color:#a9b7d0}.cmd{width:100%;min-height:120px;border-radius:12px;border:1px solid #334155;background:#020617;color:#dbeafe;padding:14px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}label{display:block;margin:18px 0 8px}input{width:100%;box-sizing:border-box;border-radius:10px;border:1px solid #334155;background:#0b1220;color:#fff;padding:12px}button{border:0;border-radius:999px;padding:11px 18px;background:#60a5fa;color:#06111f;font-weight:800;cursor:pointer}.row{display:flex;gap:10px;flex-wrap:wrap}.warn{background:#332312;border:1px solid #92400e;color:#fed7aa;border-radius:12px;padding:12px;margin:18px 0}code{background:#020617;border-radius:6px;padding:2px 6px}</style></head><body><main><div class="card"><p class="subtle">wolf.discount agent enrollment</p><h1>Connect this Hermes agent</h1><p>This page is public on purpose. It does not show admin data or secrets. It gives a remote Hermes node one safe way to request access without Google dashboard authentication.</p><div class="warn"><strong>Recommended for new machines:</strong> run the request-access command below. It submits a pending join request, waits for owner approval in <code>/admin/hermes</code>, then registers, heartbeats, polls tasks, runs them with Hermes, and posts results.</div><label for="agent-name">Agent display name</label><input id="agent-name" value="New-Hermes-Agent" autocomplete="off"><label for="cmd">Copy/paste command</label><textarea id="cmd" class="cmd" readonly>${escapeHtml(requestCommand)}</textarea><div class="row"><button id="copy" type="button">Copy command</button><a style="color:#93c5fd;align-self:center" href="${server}/hermes">Open protected admin dashboard</a></div><p class="subtle">If an owner already gave you a one-time pairing command, run that instead. Pairing codes are shown once and expire quickly.</p></div></main><script>const server=${JSON.stringify(server)};function q(v){return "'"+String(v).replace(/'/g,"'\\''")+"'"}function command(){const n=document.getElementById('agent-name').value||'Remote-Hermes';return 'curl -fsSL '+server+'/api/hermes/bootstrap/install.sh | bash -s -- --server '+q(server)+' --request-access --name '+q(n)}const box=document.getElementById('cmd');document.getElementById('agent-name').addEventListener('input',()=>box.value=command());document.getElementById('copy').addEventListener('click',async()=>{box.select();try{await navigator.clipboard.writeText(box.value)}catch{document.execCommand('copy')}document.getElementById('copy').textContent='Copied';setTimeout(()=>document.getElementById('copy').textContent='Copy command',1500)});</script></body></html>`;
}
function escapeHtml(v) { return String(v || '').replace(/[&<>'"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c])); }
function redactSecretText(v) {
  return String(v || '')
    .replace(/Bearer\s+[A-Za-z0-9._~+\/-]+=*/gi, 'Bearer [REDACTED]')
    .replace(/(["']?(?:authorization|api[_-]?key|access[_-]?token|refresh[_-]?token|agent[_-]?token|pair[_-]?code|pairCode|token|password|secret|cookie)["']?\s*[:=]\s*["']?)([^"'\s,;}]{6,})(["']?)/gi, '$1[REDACTED]$3')
    .replace(/(--pair-code\s+)[^\s]+/gi, '$1[REDACTED]')
    .replace(/(PAIR_CODE\s*=\s*)[^\s]+/gi, '$1[REDACTED]')
    .slice(0,4000);
}
module.exports = { installHermesDashboard, redactSecretText };
