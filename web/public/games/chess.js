const state = { user: null, games: [], game: null, moves: [], selected: null, poll: null, lastMove: null };
const pieceMap = { p:'♟', r:'♜', n:'♞', b:'♝', q:'♛', k:'♚', P:'♙', R:'♖', N:'♘', B:'♗', Q:'♕', K:'♔' };
const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const $ = (id) => document.getElementById(id);
boot();

async function boot() {
  $('create-game').addEventListener('click', createGame);
  $('join-form').addEventListener('submit', (event) => { event.preventDefault(); joinGame($('join-code').value); });
  $('logout-button').addEventListener('click', logout);
  $('copy-invite').addEventListener('click', copyInvite);
  $('resign-game').addEventListener('click', resignGame);
  await refreshSession();
}

async function api(path, options = {}) {
  const response = await fetch(path, { credentials: 'same-origin', headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }, ...options });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.ok === false) throw new Error(payload.error || `Request failed: ${response.status}`);
  return payload;
}

async function refreshSession() {
  try {
    const session = await api('/api/games/session');
    state.user = session.user;
    renderAuth(session);
    if (state.user) await loadGames();
  } catch (error) { showMessage(error.message); }
}

function renderAuth(session) {
  $('session-label').textContent = state.user ? `Signed in as ${state.user.name || state.user.email}` : 'Sign in to play.';
  $('logout-button').hidden = !state.user;
  $('game-status').textContent = state.user ? 'ready' : 'not signed in';
  $('create-game').disabled = !state.user;
  const slot = $('login-slot');
  slot.innerHTML = '';
  if (!state.user && session.googleConfigured && window.google?.accounts?.id) {
    window.google.accounts.id.initialize({ client_id: session.googleClientId, callback: handleCredential });
    window.google.accounts.id.renderButton(slot, { theme: 'filled_black', size: 'large', text: 'signin_with' });
  } else if (!state.user && !session.googleConfigured) {
    slot.textContent = 'Google login is not configured.';
  }
}

async function handleCredential(result) {
  try {
    const payload = await api('/api/games/auth/google', { method: 'POST', body: JSON.stringify({ credential: result.credential }) });
    state.user = payload.user;
    await refreshSession();
  } catch (error) { showMessage(error.message); }
}

async function logout() {
  await api('/api/games/logout', { method: 'POST', body: '{}' });
  state.user = null; state.games = []; state.game = null; state.moves = [];
  clearInterval(state.poll); state.poll = null;
  $('board-card').hidden = true;
  renderGames();
  await refreshSession();
}

async function loadGames() {
  const payload = await api('/api/games/chess');
  state.games = payload.games || [];
  renderGames();
}

function renderGames() {
  const list = $('games-list');
  if (!state.user) { list.innerHTML = '<p class="muted">Login to create or join a chess game.</p>'; return; }
  if (!state.games.length) { list.innerHTML = '<p class="muted">No games yet. Create one and send the invite code.</p>'; return; }
  list.innerHTML = state.games.map((game) => `<div class="game-row"><div><strong>${game.status.toUpperCase()} · ${game.inviteCode}</strong><div class="muted">White: ${escapeHtml(game.players.white?.name || 'open')} · Black: ${escapeHtml(game.players.black?.name || 'open')} · Turn: ${game.turn === 'w' ? 'White' : 'Black'}</div></div><button class="button" type="button" data-open-game="${game.id}">Open</button></div>`).join('');
  list.querySelectorAll('[data-open-game]').forEach((button) => button.addEventListener('click', () => openGame(button.dataset.openGame)));
}

async function createGame() {
  try {
    const payload = await api('/api/games/chess', { method: 'POST', body: '{}' });
    await loadGames();
    await openGame(payload.game.id);
  } catch (error) { showMessage(error.message); }
}

async function joinGame(value) {
  const code = String(value || '').trim();
  if (!code) return showMessage('Enter an invite code or game ID.');
  try {
    const payload = await api(`/api/games/chess/${encodeURIComponent(code)}/join`, { method: 'POST', body: '{}' });
    $('join-code').value = '';
    await loadGames();
    await openGame(payload.game.id);
  } catch (error) { showMessage(error.message); }
}

async function openGame(id) {
  try {
    const payload = await api(`/api/games/chess/${encodeURIComponent(id)}`);
    state.game = payload.game; state.moves = payload.moves || []; state.selected = null;
    renderBoard();
    $('board-card').hidden = false;
    clearInterval(state.poll);
    state.poll = setInterval(() => refreshGame(false), 2500);
  } catch (error) { showMessage(error.message); }
}

async function refreshGame(noisy = true) {
  if (!state.game) return;
  try {
    const payload = await api(`/api/games/chess/${encodeURIComponent(state.game.id)}`);
    state.game = payload.game; state.moves = payload.moves || [];
    renderBoard();
  } catch (error) { if (noisy) showMessage(error.message); }
}

function renderBoard() {
  const game = state.game;
  if (!game) return;
  $('board-title').textContent = `Chess · ${game.inviteCode}`;
  $('board-subtitle').textContent = `${game.players.white?.name || 'White'} vs ${game.players.black?.name || 'Waiting for black'} · You are ${game.viewerColor === 'w' ? 'White' : 'Black'}`;
  $('turn-panel').textContent = game.status === 'finished' ? `Finished: ${game.resultReason || 'game over'}${game.winner ? ` · winner ${game.winner === 'w' ? 'White' : 'Black'}` : ''}` : `Turn: ${game.turn === 'w' ? 'White' : 'Black'}`;
  const board = boardFromFen(game.fen || startFen);
  const files = ['a','b','c','d','e','f','g','h'];
  const ranks = [8,7,6,5,4,3,2,1];
  $('chess-board').innerHTML = ranks.flatMap((rank, rIdx) => files.map((file, fIdx) => {
    const square = `${file}${rank}`;
    const piece = board[square] || '';
    const classes = ['square', (rIdx + fIdx) % 2 ? 'dark' : 'light'];
    if (state.selected === square) classes.push('selected');
    if (state.lastMove?.from === square || state.lastMove?.to === square) classes.push('last');
    return `<button class="${classes.join(' ')}" type="button" data-square="${square}">${pieceMap[piece] || ''}</button>`;
  })).join('');
  $('chess-board').querySelectorAll('[data-square]').forEach((button) => button.addEventListener('click', () => chooseSquare(button.dataset.square)));
  $('move-list').innerHTML = state.moves.map((move) => `<li>${move.color === 'w' ? 'White' : 'Black'}: ${escapeHtml(move.san)}</li>`).join('');
}

function boardFromFen(fen) {
  const rows = fen.split(' ')[0].split('/');
  const board = {}; const files = ['a','b','c','d','e','f','g','h'];
  rows.forEach((row, index) => {
    let fileIndex = 0; const rank = 8 - index;
    for (const char of row) {
      if (/\d/.test(char)) fileIndex += Number(char);
      else { board[`${files[fileIndex]}${rank}`] = char; fileIndex += 1; }
    }
  });
  return board;
}

async function chooseSquare(square) {
  if (!state.game || state.game.status !== 'active') return;
  if (!state.selected) { state.selected = square; renderBoard(); return; }
  const from = state.selected; const to = square; state.selected = null;
  try {
    const payload = await api(`/api/games/chess/${encodeURIComponent(state.game.id)}/move`, { method: 'POST', body: JSON.stringify({ from, to, promotion: 'q' }) });
    state.lastMove = payload.move;
    await refreshGame(false);
    await loadGames();
  } catch (error) { showMessage(error.message); renderBoard(); }
}

async function resignGame() {
  if (!state.game || !confirm('Resign this chess game?')) return;
  try { await api(`/api/games/chess/${encodeURIComponent(state.game.id)}/resign`, { method: 'POST', body: '{}' }); await refreshGame(false); await loadGames(); }
  catch (error) { showMessage(error.message); }
}

async function copyInvite() {
  if (!state.game) return;
  const url = `${window.location.origin}/games/chess/${state.game.inviteCode}`;
  await navigator.clipboard?.writeText(url).catch(() => null);
  showMessage(`Invite copied: ${url}`);
}

function showMessage(text) { $('message').textContent = text; setTimeout(() => { if ($('message').textContent === text) $('message').textContent = ''; }, 6000); }
function escapeHtml(value) { return String(value ?? '').replace(/[&<>\"]/g, (ch) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[ch] || ch)); }
