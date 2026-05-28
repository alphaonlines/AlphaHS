const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const rootDir = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(rootDir, file), 'utf8');

test('games page exposes public WOLF chess markers', () => {
  const html = read('games.html');
  assert.match(html, /WOLF Games/);
  assert.match(html, /data-game="chess"/);
  assert.match(html, /Two-player chess/);
  assert.match(html, /Create chess game/);
  assert.match(html, /Join by code/);
  assert.match(html, /id="chess-board"/);
  assert.match(html, /\/public\/games\/chess\.js/);
});

test('games frontend posts authenticated chess actions', () => {
  const js = read('public/games/chess.js');
  assert.match(js, /\/api\/games\/session/);
  assert.match(js, /\/api\/games\/auth\/google/);
  assert.match(js, /\/api\/games\/chess/);
  assert.match(js, /\/move/);
  assert.match(js, /from, to, promotion/);
  assert.match(js, /setInterval\(\(\) => refreshGame\(false\), 2500\)/);
});

test('server exposes public games routes and separate game auth', () => {
  const server = read('server.js');
  assert.match(server, /const \{ Chess \} = require\('chess\.js'\)/);
  assert.match(server, /app\.get\(\['\/games', '\/games\/', '\/games\/chess', '\/games\/chess\/:gameId'\]/);
  assert.match(server, /app\.post\('\/api\/games\/auth\/google'/);
  assert.match(server, /function requireGameUser\(req, res, next\)/);
  assert.match(server, /app\.post\('\/api\/games\/chess\/:gameId\/move', requireGameUser/);
  assert.match(server, /chess\.move\(\{ from, to, promotion \}\)/);
  assert.match(server, /CREATE TABLE IF NOT EXISTS chess_games/);
  assert.match(server, /CREATE TABLE IF NOT EXISTS chess_moves/);
});
