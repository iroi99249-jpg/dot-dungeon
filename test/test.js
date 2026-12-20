'use strict';
/* Automated tests for dot-dungeon: HTTP, WebSocket multiplayer flow,
   dungeon reachability, invalid input robustness, reconnect, rescue. */
const { spawn } = require('child_process');
const path = require('path');

const PORT = 18787;
const BASE = `http://localhost:${PORT}`;
let passed = 0, failed = 0;
const failures = [];
function check(name, cond, extra) {
  if (cond) { passed++; console.log(`  PASS ${name}`); }
  else { failed++; failures.push(name); console.log(`  FAIL ${name}${extra ? ' :: ' + extra : ''}`); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Client {
  constructor(label) {
    this.label = label;
    this.messages = [];
    this.ws = new WebSocket(`ws://localhost:${PORT}`);
    this.ws.addEventListener('message', (ev) => {
      try { this.messages.push(JSON.parse(ev.data)); } catch (e) { /* ignore */ }
    });
    this.opened = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
  }
  async send(obj) { await this.opened; this.ws.send(JSON.stringify(obj)); }
  async sendRaw(raw) { await this.opened; this.ws.send(raw); }
  async waitFor(pred, timeout = 6000, desc = 'message') {
    const start = Date.now();
    for (;;) {
      const found = this.messages.find(pred);
      if (found) return found;
      if (Date.now() - start > timeout) throw new Error(`${this.label} timeout waiting for ${desc}`);
      await sleep(30);
    }
  }
  latest(type) {
    for (let i = this.messages.length - 1; i >= 0; i--) {
      if (this.messages[i].type === type) return this.messages[i];
    }
    return null;
  }
  count(type) { return this.messages.filter((m) => m.type === type).length; }
  close() { try { this.ws.close(); } catch (e) { /* ignore */ } }
}
async function input(client, overrides) {
  await client.send(Object.assign({
    type: 'input', mx: 0, my: 0, aimx: 1, aimy: 0,
    attack: false, dodge: false, skill: false, interact: false, potion: false, autoAim: true,
  }, overrides || {}));
}

async function main() {
  // ---- unit: client script loads and renders (TDZ/init regression) ----
  // The browser client once died during init (showView -> updateTouchUI ->
  // isTouchDevice TDZ), so the render loop never started and the dungeon
  // stayed black in production while server tests all passed.
  console.log('[unit] client load + render');
  try {
    const fs = require('fs');
    const vm = require('vm');
    const counter = {};
    const makeCtx = () => new Proxy({}, {
      get(t, prop) {
        if (prop === 'createRadialGradient' || prop === 'createLinearGradient') return (...a) => {
          if (a.length < 6) throw new Error(`${prop}: 6 arguments required, but only ${a.length} present`);
          return { addColorStop() {} };
        };
        if (prop === 'measureText') return () => ({ width: 10 });
        if (typeof prop === 'string') return (...a) => {
          // mirror real Canvas arity errors (a 6-arg ellipse once broke prod)
          if (prop === 'ellipse' && a.length < 7) throw new Error(`ellipse: 7 arguments required, but only ${a.length} present`);
          if (prop === 'arc' && a.length < 5) throw new Error(`arc: 5 arguments required, but only ${a.length} present`);
          counter[prop] = (counter[prop] || 0) + 1;
        };
        return undefined;
      },
      set() { return true; },
    });
    const makeEl = () => ({
      children: [], style: {}, dataset: {}, value: '', textContent: '', className: '', disabled: false,
      width: 132, height: 132, _html: '',
      classList: { _s: new Set(), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); }, toggle(c, f) { if (f) this._s.add(c); else this._s.delete(c); }, contains(c) { return this._s.has(c); } },
      addEventListener() {}, appendChild(c) { this.children.push(c); return c; },
      getContext() { return makeCtx(); },
      querySelectorAll() { return []; }, querySelector() { return makeEl(); },
      set innerHTML(v) { this._html = v; this.children = []; }, get innerHTML() { return this._html; },
    });
    const elements = {};
    const sandbox = {
      console,
      document: {
        getElementById(id) { if (!elements[id]) elements[id] = makeEl(); return elements[id]; },
        createElement() { return makeEl(); },
        body: makeEl(), addEventListener() {},
      },
      window: { innerWidth: 390, innerHeight: 844, devicePixelRatio: 2, addEventListener() {} },
      navigator: { maxTouchPoints: 0 },
      localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
      sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
      location: { protocol: 'http:', host: 'localhost' },
      requestAnimationFrame() {},
      setTimeout, clearTimeout, setInterval, clearInterval,
      WebSocket: class {},
      performance: { now: () => Date.now() },
    };
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'client.js'), 'utf8'), sandbox);
    check('client script loads without init error', typeof sandbox.handleMessage === 'function' && typeof sandbox.frame === 'function');
    sandbox.handleMessage({ type: 'joined', code: 'ABC234', you: 'p1', token: 't', host: true });
    sandbox.handleMessage({ type: 'lobby', code: 'ABC234', hostId: 'p1', state: 'lobby', players: [{ id: 'p1', name: 'テスト', cls: 'knight', connected: true }] });
    check('lobby shows room code and member', elements['room-code'].textContent === 'ABC234' && elements['member-list'].children.length === 1,
      `code=${elements['room-code'].textContent} members=${elements['member-list'].children.length}`);
    const tiles = '1'.repeat(46 * 46);
    sandbox.handleMessage({ type: 'map', floor: 1, w: 46, h: 46, tiles, stairs: { x: 5, y: 5 }, entrance: { x: 23, y: 23 }, fountain: null, you: 'p1' });
    sandbox.handleMessage({
      type: 'state', floor: 1, t: Date.now(), lootGold: 0, lootItems: 0,
      players: [{ id: 'p1', name: 'テスト', cls: 'knight', x: 23.5, y: 23.5, hp: 150, maxHp: 150, facing: 0, downed: false, dead: false, bleed: 0, rescue: 0, potions: 2, skillCd: 0, dodgeCd: 0, shield: false, moving: false, connected: true, hurt: false }],
      enemies: [], projectiles: [], drops: [], chests: [], traps: [],
      stairs: { x: 5, y: 5 }, entrance: { x: 23, y: 23 }, portal: null, fountain: null, boss: null, events: [],
    });
    for (let i = 0; i < 5; i++) sandbox.frame(1000 + i * 16);
    check('dungeon frame actually draws tiles', (counter.fill || 0) > 50, `fill calls=${counter.fill || 0}`);
    check('no render error during dungeon frame', !sandbox.window.__ddRenderError, String(sandbox.window.__ddRenderError || ''));
  } catch (e) {
    check('client script loads without init error', false, e.message);
  }

  // ---- unit: dungeon generation reachability ----
  console.log('[unit] dungeon generation');
  const { generateDungeon } = require(path.join(__dirname, '..', 'server.js'));
  const W = 46, H = 46;
  function reachable(tiles, sx, sy, tx, ty) {
    const seen = new Set([sy * W + sx]);
    const queue = [[sx, sy]];
    while (queue.length) {
      const [x, y] = queue.pop();
      if (x === tx && y === ty) return true;
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const k = ny * W + nx;
        if (tiles[k] === 0 || seen.has(k)) continue;
        seen.add(k); queue.push([nx, ny]);
      }
    }
    return false;
  }
  let genOk = true, genDetail = '';
  for (let i = 0; i < 160 && genOk; i++) {
    const floor = (i % 5) + 1;
    const gen = generateDungeon(floor);
    const sx = Math.floor(gen.spawn.x), sy = Math.floor(gen.spawn.y);
    const targets = [...gen.chests, ...gen.enemySpawns];
    if (gen.stairs) targets.push(gen.stairs);
    if (gen.bossSpawn) targets.push(gen.bossSpawn);
    for (const t of targets) {
      if (!reachable(gen.tiles, sx, sy, Math.floor(t.x), Math.floor(t.y))) {
        genOk = false; genDetail = `floor ${floor} unreachable target ${JSON.stringify(t)}`;
        break;
      }
    }
    if (floor < 5 && gen.enemySpawns.length === 0) { genOk = false; genDetail = 'no enemies'; }
    if (floor === 5 && !gen.bossSpawn) { genOk = false; genDetail = 'no boss spawn'; }
  }
  check('160 generated dungeons: stairs/chests/enemies/boss all reachable', genOk, genDetail);

  // ---- boot server ----
  console.log('[server] boot');
  const serverProc = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, PORT: String(PORT), DOT_DUNGEON_TEST: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverLog = '';
  serverProc.stdout.on('data', (d) => { serverLog += d; });
  serverProc.stderr.on('data', (d) => { serverLog += d; });
  const clients = [];
  const mk = (label) => { const c = new Client(label); clients.push(c); return c; };
  try {
    let health = null;
    for (let i = 0; i < 50 && !health; i++) {
      try {
        const res = await fetch(`${BASE}/health`);
        if (res.ok) health = await res.json();
      } catch (e) { /* not up yet */ }
      if (!health) await sleep(150);
    }
    check('HTTP /health responds', !!(health && health.ok), serverLog);
    const indexRes = await fetch(`${BASE}/`);
    const indexHtml = await indexRes.text();
    check('HTTP / serves game page', indexRes.ok && indexHtml.includes('ドットダンジョン'));
    const traversal = await fetch(`${BASE}/../server.js`);
    check('path traversal blocked', traversal.status === 403 || traversal.status === 404, `status=${traversal.status}`);

    // ---- room lifecycle ----
    console.log('[rooms] create/join/errors');
    const a = mk('A');
    await a.send({ type: 'create', name: 'アリス', cls: 'knight', equip: { atk: 3, def: 1 } });
    const joinedA = await a.waitFor((m) => m.type === 'joined', 5000, 'joined A');
    check('room created with 6-char code', /^[A-Z0-9]{6}$/.test(joinedA.code), joinedA.code);
    check('creator is host', joinedA.host === true);

    const ghost = mk('ghost');
    await ghost.send({ type: 'join', code: 'ZZZZZZ', name: '幽霊', cls: 'mage' });
    const ghostErr = await ghost.waitFor((m) => m.type === 'error', 5000, 'ghost error');
    check('joining nonexistent room errors', !!ghostErr.text);
    ghost.close();

    const b = mk('B');
    await b.send({ type: 'join', code: joinedA.code, name: 'ボブ', cls: 'archer' });
    const joinedB = await b.waitFor((m) => m.type === 'joined', 5000, 'joined B');
    check('second player joins', joinedB.code === joinedA.code && joinedB.host === false);
    const lobby = await a.waitFor((m) => m.type === 'lobby' && m.players.length === 2, 5000, 'lobby 2 players');
    check('lobby shows 2 players', lobby.players.length === 2);

    // full room
    const fullHost = mk('fullHost');
    await fullHost.send({ type: 'create', name: 'ホスト', cls: 'knight' });
    const fullJoined = await fullHost.waitFor((m) => m.type === 'joined');
    const fillers = [];
    for (let i = 0; i < 3; i++) {
      const f = mk('filler' + i);
      fillers.push(f);
      await f.send({ type: 'join', code: fullJoined.code, name: 'F' + i, cls: 'mage' });
      await f.waitFor((m) => m.type === 'joined');
    }
    const fifth = mk('fifth');
    await fifth.send({ type: 'join', code: fullJoined.code, name: '五人目', cls: 'mage' });
    const fullErr = await fifth.waitFor((m) => m.type === 'error', 5000, 'full error');
    check('5th player rejected (room full)', !!fullErr.text);
    fifth.close(); fillers.forEach((f) => f.close()); fullHost.close();

    // invalid inputs must not crash the server
    console.log('[robustness] invalid input');
    await a.sendRaw('this is not json {{{');
    await a.sendRaw('{"type":"input","mx":1e999,"my":-1e999,"aimx":"x","attack":"yes"}');
    await a.send({ type: 'unknown-thing', payload: 'x'.repeat(5000) });
    await a.send({ type: 'class', cls: 'not-a-class' });
    await a.send({ type: 'equip', equip: { atk: 999999, def: -50 } });
    await sleep(250);
    const health2 = await (await fetch(`${BASE}/health`)).json();
    check('server survives garbage/huge/NaN-ish input', health2.ok === true);

    // non-host cannot start
    await b.send({ type: 'start' });
    const startErr = await b.waitFor((m) => m.type === 'error', 5000, 'non-host start error');
    check('non-host start rejected', !!startErr.text);

    // ---- gameplay flow ----
    console.log('[game] start/move/attack/chest/stairs/boss/return');
    await a.send({ type: 'start' });
    const map1 = await a.waitFor((m) => m.type === 'map' && m.floor === 1, 5000, 'map floor1');
    check('host start sends floor 1 map', map1.w === 46 && map1.tiles.length === 46 * 46);
    await b.waitFor((m) => m.type === 'map' && m.floor === 1, 5000, 'B map floor1');
    const state1 = await a.waitFor((m) => m.type === 'state' && m.players.length === 2, 5000, 'state 2 players');
    check('snapshot has 2 players and enemies', state1.enemies.length > 0, `enemies=${state1.enemies.length}`);

    // trap visibility: archer (B) sees unrevealed traps, knight (A) does not
    await sleep(300);
    const aState = a.latest('state'), bState = b.latest('state');
    check('archer sees traps, knight does not (unrevealed)',
      bState.traps.length > 0 && aState.traps.every((t) => t.revealed),
      `archer traps=${bState.traps.length} knight traps=${aState.traps.length}`);

    // double start must not reset the run
    const mapsBefore = a.count('map');
    await a.send({ type: 'start' });
    await sleep(350);
    check('double start ignored', a.count('map') === mapsBefore);

    // movement
    const meBefore = a.latest('state').players.find((p) => p.id === joinedA.you);
    await input(a, { mx: 0, my: 1 });
    await sleep(700);
    await input(a, {});
    const meAfter = a.latest('state').players.find((p) => p.id === joinedA.you);
    check('movement input moves player', Math.hypot(meAfter.x - meBefore.x, meAfter.y - meBefore.y) > 0.4,
      `before=${meBefore.x},${meBefore.y} after=${meAfter.x},${meAfter.y}`);

    // attack + skill + dodge spam must not crash
    for (let i = 0; i < 8; i++) {
      await input(a, { attack: true, skill: i % 2 === 0, dodge: i % 3 === 0, aimx: 1, aimy: 0.3 });
      await input(b, { attack: true, skill: true, aimx: -1, aimy: 0 });
      await sleep(90);
    }
    await input(a, {}); await input(b, {});
    await sleep(250);
    check('attack/skill/dodge spam keeps server alive', !!(a.latest('state')));

    // chest loot
    await a.send({ type: 'debug', action: 'teleportChest' });
    await sleep(200);
    await input(a, { interact: true });
    await sleep(350);
    await input(a, {});
    const lootState = a.latest('state');
    check('opening chest grants gold loot', lootState.lootGold > 0, `lootGold=${lootState.lootGold}`);

    // stairs to floor 2
    await a.send({ type: 'debug', action: 'teleportStairs' });
    await sleep(200);
    await input(a, { interact: true });
    const map2 = await a.waitFor((m) => m.type === 'map' && m.floor === 2, 5000, 'map floor2');
    await input(a, {});
    check('stairs transition to floor 2', map2.floor === 2);

    // boss floor
    await a.send({ type: 'debug', action: 'gotoFloor', floor: 5 });
    await a.waitFor((m) => m.type === 'map' && m.floor === 5, 5000, 'map floor5');
    await sleep(300);
    const bossState = a.latest('state');
    check('boss present on floor 5', !!bossState.boss && bossState.boss.hp > 0);
    await a.send({ type: 'debug', action: 'killBoss' });
    await sleep(400);
    const portalState = a.latest('state');
    check('return portal opens after boss death', !!portalState.portal);
    await a.send({ type: 'debug', action: 'teleportPortal' });
    await sleep(200);
    await input(a, { interact: true });
    const result = await a.waitFor((m) => m.type === 'result', 5000, 'result');
    await input(a, {});
    check('portal return succeeds with loot', result.success === true && result.gold > 0,
      `success=${result.success} gold=${result.gold} items=${result.items.length}`);
    const resultB = await b.waitFor((m) => m.type === 'result', 5000, 'B result');
    check('teammate also receives result', resultB.success === true);

    // ---- rescue ----
    console.log('[game] downed & rescue');
    const c1 = mk('C1'), c2 = mk('C2');
    await c1.send({ type: 'create', name: '救助者', cls: 'healer' });
    const c1Joined = await c1.waitFor((m) => m.type === 'joined');
    await c2.send({ type: 'join', code: c1Joined.code, name: '倒れる人', cls: 'knight' });
    const c2Joined = await c2.waitFor((m) => m.type === 'joined');
    await c1.send({ type: 'start' });
    await c1.waitFor((m) => m.type === 'map', 5000, 'rescue map');
    await sleep(300);
    await c2.send({ type: 'debug', action: 'hurtSelf', amount: 100000 });
    await sleep(400);
    let st = c1.latest('state');
    const downed = st.players.find((p) => p.id === c2Joined.you);
    check('lethal damage downs player (not instant death in party)', downed.downed === true && downed.hp === 0);
    // rescuer spawns next to ally; hold interact
    await input(c1, { interact: true });
    let revived = false;
    for (let i = 0; i < 40 && !revived; i++) {
      await sleep(200);
      st = c1.latest('state');
      const p = st.players.find((pp) => pp.id === c2Joined.you);
      if (p && !p.downed && p.hp > 0) revived = true;
    }
    await input(c1, {});
    check('holding interact rescues downed ally', revived);
    c1.close(); c2.close();

    // ---- solo wipe ----
    console.log('[game] solo wipe');
    const solo = mk('solo');
    await solo.send({ type: 'create', name: 'ソロ', cls: 'mage' });
    await solo.waitFor((m) => m.type === 'joined');
    await solo.send({ type: 'start' });
    await solo.waitFor((m) => m.type === 'map', 5000, 'solo map');
    await sleep(300);
    await solo.send({ type: 'debug', action: 'hurtSelf', amount: 100000 });
    const wipe = await solo.waitFor((m) => m.type === 'result', 5000, 'wipe result');
    check('solo downed = wipe, loot lost', wipe.success === false && wipe.gold === 0);
    solo.close();

    // ---- reconnect ----
    console.log('[net] reconnect');
    const r1 = mk('R1');
    await r1.send({ type: 'create', name: '再接続', cls: 'archer' });
    const r1Joined = await r1.waitFor((m) => m.type === 'joined');
    await r1.send({ type: 'start' });
    await r1.waitFor((m) => m.type === 'map', 5000, 'reconnect map');
    await sleep(300);
    r1.close();
    await sleep(600);
    const r2 = mk('R2');
    await r2.send({ type: 'reconnect', code: r1Joined.code, token: r1Joined.token });
    const r2Joined = await r2.waitFor((m) => m.type === 'joined', 5000, 'rejoined');
    check('reconnect restores same player', r2Joined.you === r1Joined.you && r2Joined.reconnected === true);
    await r2.waitFor((m) => m.type === 'map', 5000, 'reconnect map resend');
    const rState = await r2.waitFor((m) => m.type === 'state', 5000, 'reconnect state');
    check('reconnect resends map and state', rState.players.length === 1);
    const badToken = mk('badToken');
    await badToken.send({ type: 'reconnect', code: r1Joined.code, token: 'deadbeef'.repeat(4) });
    const badErr = await badToken.waitFor((m) => m.type === 'error', 5000, 'bad token error');
    check('bad reconnect token rejected', !!badErr.text);
    badToken.close(); r2.close();

    // ---- regression: host leaves lobby, next player becomes host ----
    console.log('[regression] host migration / goblin / disconnected stairs');
    const h1 = mk('H1'), h2 = mk('H2');
    await h1.send({ type: 'create', name: '旧ホスト', cls: 'knight' });
    const h1Joined = await h1.waitFor((m) => m.type === 'joined');
    await h2.send({ type: 'join', code: h1Joined.code, name: '新ホスト', cls: 'mage' });
    const h2Joined = await h2.waitFor((m) => m.type === 'joined');
    await h1.send({ type: 'leave' });
    const migrated = await h2.waitFor(
      (m) => m.type === 'lobby' && m.hostId === h2Joined.you && m.players.length === 1,
      5000, 'host migration');
    check('host leaving lobby promotes next player', migrated.hostId === h2Joined.you);
    await h2.send({ type: 'start' });
    await h2.waitFor((m) => m.type === 'map', 5000, 'new host start');
    check('promoted host can start the run', true);

    // goblin steals gold, killing it returns the gold (plus its own drop)
    await h2.send({ type: 'debug', action: 'giveGold', amount: 1000 });
    await sleep(200);
    const goldBefore = h2.latest('state').lootGold;
    await h2.send({ type: 'debug', action: 'spawnEnemy', enemyType: 'goblin' });
    let stolen = false;
    for (let i = 0; i < 30 && !stolen; i++) {
      await sleep(200);
      const s = h2.latest('state');
      if (s && s.lootGold < goldBefore) stolen = true;
    }
    check('goblin steals run gold and flees', stolen, `before=${goldBefore} now=${h2.latest('state').lootGold}`);
    await h2.send({ type: 'debug', action: 'killAllEnemies' });
    let returned = false;
    for (let i = 0; i < 25 && !returned; i++) {
      await sleep(200);
      const s = h2.latest('state');
      if (s && s.lootGold >= goldBefore) returned = true;
    }
    check('killing goblin returns stolen gold via drop pickup', returned,
      `before=${goldBefore} now=${h2.latest('state').lootGold}`);
    h1.close(); h2.close();

    // disconnected teammate must not block stairs transition
    const d1 = mk('D1'), d2 = mk('D2');
    await d1.send({ type: 'create', name: '残る人', cls: 'knight' });
    const d1Joined = await d1.waitFor((m) => m.type === 'joined');
    await d2.send({ type: 'join', code: d1Joined.code, name: '切れる人', cls: 'mage' });
    await d2.waitFor((m) => m.type === 'joined');
    await d1.send({ type: 'start' });
    await d1.waitFor((m) => m.type === 'map' && m.floor === 1, 5000, 'disconnect-stairs map');
    await sleep(300);
    d2.close();
    await sleep(500);
    await d1.send({ type: 'debug', action: 'teleportSelfStairs' });
    await sleep(200);
    await input(d1, { interact: true });
    const dMap2 = await d1.waitFor((m) => m.type === 'map' && m.floor === 2, 5000, 'stairs despite disconnect');
    await input(d1, {});
    check('disconnected teammate does not block stairs', dMap2.floor === 2);
    d1.close();

    const health3 = await (await fetch(`${BASE}/health`)).json();
    check('server still healthy at end', health3.ok === true);
  } catch (e) {
    failed++;
    failures.push('exception: ' + e.message);
    console.log('  FAIL exception :: ' + e.message);
    console.log(serverLog.slice(-2000));
  } finally {
    clients.forEach((c) => c.close());
    serverProc.kill('SIGTERM');
    await sleep(300);
    try { serverProc.kill('SIGKILL'); } catch (e) { /* ignore */ }
  }
  console.log(`\nRESULT: ${passed} passed, ${failed} failed`);
  if (failures.length) console.log('failures:', failures.join(' / '));
  process.exit(failed ? 1 : 0);
}
main();
