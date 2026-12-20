'use strict';
/*
 * ドットダンジョン - 2D isometric pixel-art co-op dungeon crawler
 * Standalone web game. No Discord integration, no accounts.
 * Dependency-free: HTTP static server + minimal RFC6455 WebSocket implementation.
 * Server-authoritative: dungeon generation, enemies, combat, loot, floor transitions.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 8787;
const TEST_MODE = process.env.DOT_DUNGEON_TEST === '1';
const PUBLIC_DIR = path.join(__dirname, 'public');
const TICK_MS = 50;
const MAX_PLAYERS = 4;
const RECONNECT_MS = 60 * 1000;
const MAX_MESSAGE_BYTES = 64 * 1024;

// ---------- utilities ----------
const clamp = (v, lo, hi) => {
  v = Number(v);
  if (!Number.isFinite(v)) return lo;
  return Math.min(hi, Math.max(lo, v));
};
const rand = (lo, hi) => lo + Math.random() * (hi - lo);
const randInt = (lo, hi) => Math.floor(rand(lo, hi + 1));
const choice = (arr) => arr[Math.floor(Math.random() * arr.length)];
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const dist2 = (ax, ay, bx, by) => (ax - bx) * (ax - bx) + (ay - by) * (ay - by);
function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}
function sanitizeName(raw) {
  let s = String(raw == null ? '' : raw).replace(/[<>&"'`]/g, '').trim().slice(0, 12);
  if (!s) s = '冒険者';
  return s;
}
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function makeRoomCode() {
  let code = '';
  for (let i = 0; i < 6; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return code;
}
let nextId = 1;
const newId = () => nextId++;
const newToken = () => crypto.randomBytes(18).toString('hex');

// ---------- game data ----------
const CLASSES = {
  knight: { name: '騎士', hp: 150, speed: 3.5, atk: 15, atkCd: 0.4, range: 1.45, skillCd: 7 },
  mage:   { name: '魔法使い', hp: 85, speed: 3.35, atk: 19, atkCd: 0.8, range: 5.2, skillCd: 9 },
  archer: { name: '弓使い', hp: 100, speed: 3.7, atk: 13, atkCd: 0.45, range: 7.5, skillCd: 6 },
  healer: { name: '回復役', hp: 105, speed: 3.55, atk: 9, atkCd: 0.55, range: 5.5, skillCd: 9 },
};
const ENEMY_TYPES = {
  slime:    { hp: 34, speed: 1.15, atk: 8, range: 0.85, atkCd: 1.0, aggro: 6, gold: [4, 12], radius: 0.34 },
  skeleton: { hp: 58, speed: 1.75, atk: 13, range: 0.95, atkCd: 1.1, aggro: 6.5, gold: [8, 20], radius: 0.32 },
  bat:      { hp: 24, speed: 2.7, atk: 7, range: 0.8, atkCd: 0.8, aggro: 7, gold: [3, 10], radius: 0.28 },
  goblin:   { hp: 42, speed: 2.9, atk: 6, range: 0.85, atkCd: 1.2, aggro: 6, gold: [15, 35], radius: 0.3 },
  statue:   { hp: 190, speed: 1.05, atk: 24, range: 1.1, atkCd: 1.6, aggro: 2.4, gold: [30, 70], radius: 0.42, def: 4 },
  boss:     { hp: 950, speed: 1.55, atk: 26, range: 1.7, atkCd: 1.4, aggro: 99, gold: [400, 700], radius: 0.75, def: 2 },
};
const RARITIES = [
  { id: 'common', name: '通常', color: '#c8d2dc', mult: 1, weight: 55 },
  { id: 'rare', name: 'レア', color: '#55d6f5', mult: 1.5, weight: 28 },
  { id: 'epic', name: 'エピック', color: '#b78cff', mult: 2.2, weight: 12 },
  { id: 'legend', name: 'レジェンド', color: '#ffd166', mult: 3.2, weight: 5 },
];
const AFFIXES = [
  { id: 'fire', name: '炎の', atk: 3, def: 0 },
  { id: 'swift', name: '疾風の', atk: 2, def: 0 },
  { id: 'sturdy', name: '頑丈な', atk: 0, def: 2 },
  { id: 'holy', name: '聖なる', atk: 2, def: 1 },
  { id: 'dark', name: '闇の', atk: 4, def: 0 },
  { id: 'guard', name: '守護の', atk: 0, def: 3 },
];
const WEAPON_NAMES = ['短剣', 'ロングソード', '魔法の杖', '狩人の弓', '聖なるメイス', '戦斧', 'ルーンの剣'];
const ARMOR_NAMES = ['革の鎧', '鎖かたびら', '騎士の鎧', '魔法のローブ', 'ミスリルの鎧', '竜鱗の鎧'];

function rollRarity() {
  const total = RARITIES.reduce((s, r) => s + r.weight, 0);
  let v = Math.random() * total;
  for (const r of RARITIES) { v -= r.weight; if (v <= 0) return r; }
  return RARITIES[0];
}
function rollItem(floor, forceRarity) {
  const rarity = forceRarity || rollRarity();
  const affix = Math.random() < 0.75 ? choice(AFFIXES) : { id: 'none', name: '', atk: 0, def: 0 };
  const isWeapon = Math.random() < 0.55;
  const base = (4 + floor * 2) * rarity.mult;
  if (isWeapon) {
    return {
      id: newId(), kind: 'weapon', name: affix.name + choice(WEAPON_NAMES),
      rarity: rarity.id, rarityName: rarity.name, color: rarity.color,
      atk: Math.round(base + affix.atk), def: affix.def, affix: affix.id,
    };
  }
  return {
    id: newId(), kind: 'armor', name: affix.name + choice(ARMOR_NAMES),
    rarity: rarity.id, rarityName: rarity.name, color: rarity.color,
    atk: affix.atk, def: Math.round(base * 0.45 + affix.def), affix: affix.id,
  };
}
function sanitizeEquip(raw) {
  // Client-side save data is untrusted: clamp everything to sane caps.
  const out = { atk: 0, def: 0 };
  if (raw && typeof raw === 'object') {
    out.atk = Math.round(clamp(raw.atk, 0, 60));
    out.def = Math.round(clamp(raw.def, 0, 30));
  }
  return out;
}

// ---------- minimal WebSocket (RFC6455) ----------
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
class WSConnection {
  constructor(socket) {
    this.socket = socket;
    this.buffer = Buffer.alloc(0);
    this.fragments = [];
    this.alive = true;
    this.onMessage = null;
    this.onClose = null;
    socket.on('data', (chunk) => this._onData(chunk));
    socket.on('close', () => this._closed());
    socket.on('error', () => this._closed());
  }
  _closed() {
    if (!this.alive) return;
    this.alive = false;
    if (this.onClose) { try { this.onClose(); } catch (e) { /* ignore */ } }
  }
  _onData(chunk) {
    try {
      this.buffer = Buffer.concat([this.buffer, chunk]);
      if (this.buffer.length > MAX_MESSAGE_BYTES * 4) { this.close(); return; }
      for (;;) {
        const frame = this._parseFrame();
        if (!frame) break;
        if (frame.opcode === 0x8) { this.close(); return; }
        if (frame.opcode === 0x9) { this._sendFrame(0xA, frame.payload); continue; }
        if (frame.opcode === 0xA) continue;
        if (frame.opcode === 0x1 || frame.opcode === 0x2 || frame.opcode === 0x0) {
          this.fragments.push(frame.payload);
          const total = this.fragments.reduce((s, f) => s + f.length, 0);
          if (total > MAX_MESSAGE_BYTES) { this.fragments = []; this.close(); return; }
          if (frame.fin) {
            const payload = Buffer.concat(this.fragments);
            this.fragments = [];
            if (this.onMessage) {
              try { this.onMessage(payload.toString('utf8')); } catch (e) { console.error('ws message error', e); }
            }
          }
        }
      }
    } catch (e) {
      this.close();
    }
  }
  _parseFrame() {
    const buf = this.buffer;
    if (buf.length < 2) return null;
    const fin = (buf[0] & 0x80) !== 0;
    const opcode = buf[0] & 0x0f;
    const masked = (buf[1] & 0x80) !== 0;
    let len = buf[1] & 0x7f;
    let offset = 2;
    if (len === 126) {
      if (buf.length < offset + 2) return null;
      len = buf.readUInt16BE(offset); offset += 2;
    } else if (len === 127) {
      if (buf.length < offset + 8) return null;
      const big = buf.readBigUInt64BE(offset); offset += 8;
      if (big > BigInt(MAX_MESSAGE_BYTES)) { this.close(); return null; }
      len = Number(big);
    }
    let maskKey = null;
    if (masked) {
      if (buf.length < offset + 4) return null;
      maskKey = buf.subarray(offset, offset + 4); offset += 4;
    }
    if (buf.length < offset + len) return null;
    let payload = Buffer.from(buf.subarray(offset, offset + len));
    if (maskKey) for (let i = 0; i < payload.length; i++) payload[i] ^= maskKey[i % 4];
    this.buffer = buf.subarray(offset + len);
    return { fin, opcode, payload };
  }
  _sendFrame(opcode, payload) {
    if (!this.alive || this.socket.destroyed) return;
    const len = payload.length;
    let header;
    if (len < 126) {
      header = Buffer.from([0x80 | opcode, len]);
    } else if (len < 65536) {
      header = Buffer.alloc(4);
      header[0] = 0x80 | opcode; header[1] = 126; header.writeUInt16BE(len, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = 0x80 | opcode; header[1] = 127; header.writeBigUInt64BE(BigInt(len), 2);
    }
    try { this.socket.write(Buffer.concat([header, payload])); } catch (e) { this._closed(); }
  }
  send(obj) {
    if (!this.alive) return;
    try { this._sendFrame(0x1, Buffer.from(JSON.stringify(obj), 'utf8')); } catch (e) { /* ignore */ }
  }
  close() {
    if (!this.alive) return;
    try { this._sendFrame(0x8, Buffer.alloc(0)); } catch (e) { /* ignore */ }
    try { this.socket.destroy(); } catch (e) { /* ignore */ }
    this._closed();
  }
}

// ---------- HTTP ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const server = http.createServer((req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, game: 'dot-dungeon', rooms: rooms.size }));
      return;
    }
    let rel = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\/+/, '');
    const filePath = path.normalize(path.join(PUBLIC_DIR, rel));
    if (!filePath.startsWith(PUBLIC_DIR)) { res.writeHead(403); res.end('forbidden'); return; }
    fs.readFile(filePath, (err, data) => {
      if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('not found'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(data);
    });
  } catch (e) {
    try { res.writeHead(500); res.end('error'); } catch (_) { /* ignore */ }
  }
});
server.on('upgrade', (req, socket) => {
  try {
    const key = req.headers['sec-websocket-key'];
    if (!key || typeof key !== 'string') { socket.destroy(); return; }
    const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\nConnection: Upgrade\r\n' +
      'Sec-WebSocket-Accept: ' + accept + '\r\n\r\n'
    );
    socket.setNoDelay(true);
    const ws = new WSConnection(socket);
    handleConnection(ws);
  } catch (e) {
    try { socket.destroy(); } catch (_) { /* ignore */ }
  }
});

// ---------- rooms & players ----------
const rooms = new Map(); // code -> room

function createRoom() {
  let code = makeRoomCode();
  let guard = 0;
  while (rooms.has(code) && guard++ < 100) code = makeRoomCode();
  const room = {
    code, hostId: null, players: new Map(), state: 'lobby',
    floor: 0, map: null, enemies: [], projectiles: [], drops: [],
    chests: [], traps: [], stairs: null, portal: null, entrance: null,
    fountain: null, bossId: null, bossDefeated: false,
    loot: { gold: 0, items: [] }, events: [], timer: null,
    runId: 0, transitioning: false, ending: false, createdAt: Date.now(),
  };
  rooms.set(code, room);
  return room;
}
function makePlayer(ws, msg) {
  const cls = CLASSES[msg.cls] ? msg.cls : 'knight';
  const equip = sanitizeEquip(msg.equip);
  return {
    id: newId(), token: newToken(), ws, connected: true, disconnectAt: 0,
    name: sanitizeName(msg.name), cls, equipAtk: equip.atk, equipDef: equip.def,
    x: 0, y: 0, hp: CLASSES[cls].hp, maxHp: CLASSES[cls].hp,
    facing: 0, downed: false, dead: false, bleed: 0, rescue: 0,
    potions: 2, atkCd: 0, skillCd: 0, dodgeCd: 0, dodgeT: 0, dodgeDx: 0, dodgeDy: 0,
    shieldT: 0, hurtT: 0, input: { mx: 0, my: 0, aimx: 1, aimy: 0, attack: false, dodge: false, skill: false, interact: false, potion: false },
    prevInteract: false, prevPotion: false, moving: false,
  };
}
function roomPlayers(room) { return [...room.players.values()]; }
function alivePlayers(room) { return roomPlayers(room).filter((p) => !p.dead && !p.downed); }
function sendLobby(room) {
  const payload = {
    type: 'lobby', code: room.code, hostId: room.hostId, state: room.state,
    players: roomPlayers(room).map((p) => ({ id: p.id, name: p.name, cls: p.cls, connected: p.connected })),
  };
  for (const p of roomPlayers(room)) if (p.connected) p.ws.send(payload);
}
function pushEvent(room, ev) {
  room.events.push(ev);
  if (room.events.length > 200) room.events.splice(0, room.events.length - 200);
}
function roomMessage(room, text) { pushEvent(room, { kind: 'message', text }); }

// ---------- dungeon generation ----------
const MAP_W = 46, MAP_H = 46;
function idx(x, y) { return y * MAP_W + x; }
function inBounds(x, y) { return x >= 0 && y >= 0 && x < MAP_W && y < MAP_H; }
function tileAt(room, x, y) {
  if (!room.map || !inBounds(x, y)) return 0;
  return room.map.tiles[idx(x, y)];
}
function isWall(room, x, y) { return tileAt(room, Math.floor(x), Math.floor(y)) === 0; }
function canStand(room, x, y, r) {
  return !isWall(room, x - r, y - r) && !isWall(room, x + r, y - r) &&
         !isWall(room, x - r, y + r) && !isWall(room, x + r, y + r);
}
function moveEntity(room, e, dx, dy, r) {
  if (dx !== 0 && canStand(room, e.x + dx, e.y, r)) e.x += dx;
  if (dy !== 0 && canStand(room, e.x, e.y + dy, r)) e.y += dy;
}
function hasLOS(room, ax, ay, bx, by) {
  const steps = Math.max(2, Math.ceil(Math.hypot(bx - ax, by - ay) * 4));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (isWall(room, ax + (bx - ax) * t, ay + (by - ay) * t)) return false;
  }
  return true;
}
// BFS distances over floor tiles; used for reachability validation and enemy pathing.
function bfsDistances(tiles, sx, sy) {
  const distArr = new Int32Array(MAP_W * MAP_H).fill(-1);
  if (!inBounds(sx, sy) || tiles[idx(sx, sy)] === 0) return distArr;
  const queue = [idx(sx, sy)];
  distArr[idx(sx, sy)] = 0;
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    const cx = cur % MAP_W, cy = Math.floor(cur / MAP_W);
    const d = distArr[cur] + 1;
    const nb = [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]];
    for (const [nx, ny] of nb) {
      if (!inBounds(nx, ny)) continue;
      const ni = idx(nx, ny);
      if (tiles[ni] === 0 || distArr[ni] !== -1) continue;
      distArr[ni] = d;
      queue.push(ni);
    }
  }
  return distArr;
}

function generateDungeon(floor) {
  // Regenerate until spawn can reach stairs, every chest and every enemy spawn tile.
  for (let attempt = 0; attempt < 60; attempt++) {
    const gen = tryGenerateDungeon(floor);
    if (!gen) continue;
    const distArr = bfsDistances(gen.tiles, Math.floor(gen.spawn.x), Math.floor(gen.spawn.y));
    const reachable = (pt) => distArr[idx(Math.floor(pt.x), Math.floor(pt.y))] >= 0;
    if (gen.stairs && !reachable(gen.stairs)) continue;
    if (!gen.chests.every(reachable)) continue;
    if (!gen.enemySpawns.every(reachable)) continue;
    if (gen.fountain && !reachable(gen.fountain)) continue;
    return gen;
  }
  // Extremely defensive fallback: one open room. Should never happen.
  const tiles = new Uint8Array(MAP_W * MAP_H);
  for (let y = 8; y < 38; y++) for (let x = 8; x < 38; x++) tiles[idx(x, y)] = 1;
  return {
    tiles, spawn: { x: 12.5, y: 32.5 }, stairs: floor < 5 ? { x: 33.5, y: 12.5 } : null,
    chests: [{ x: 20.5, y: 20.5 }], enemySpawns: [{ x: 26.5, y: 18.5, type: 'slime' }],
    traps: [], fountain: null, bossSpawn: floor === 5 ? { x: 23.5, y: 14.5 } : null,
    entrance: { x: 11.5, y: 33.5 },
  };
}

function tryGenerateDungeon(floor) {
  const tiles = new Uint8Array(MAP_W * MAP_H);
  const carve = (x, y) => { if (inBounds(x, y)) tiles[idx(x, y)] = 1; };
  const roomsList = [];

  if (floor === 5) {
    // Boss arena: one large hall with pillars.
    const rx = 12, ry = 8, rw = 22, rh = 28;
    for (let y = ry; y < ry + rh; y++) for (let x = rx; x < rx + rw; x++) carve(x, y);
    // pillars (keep them away from spawn / boss lanes)
    const pillars = [[17, 15], [28, 15], [17, 24], [28, 24], [22, 19], [23, 19]];
    for (const [px, py] of pillars) tiles[idx(px, py)] = 0;
    roomsList.push({ x: rx, y: ry, w: rw, h: rh, cx: rx + rw / 2, cy: ry + rh / 2 });
    return {
      tiles,
      spawn: { x: 23.5, y: 33.5 },
      entrance: { x: 23.5, y: 34.5 },
      stairs: null,
      chests: [{ x: 14.5, y: 10.5 }, { x: 31.5, y: 10.5 }],
      enemySpawns: [],
      traps: [],
      fountain: { x: 14.5, y: 33.5 },
      bossSpawn: { x: 23.5, y: 12.5 },
    };
  }

  const targetRooms = randInt(8, 10);
  let guard = 0;
  while (roomsList.length < targetRooms && guard++ < 300) {
    const w = randInt(5, 9), h = randInt(5, 8);
    const x = randInt(2, MAP_W - w - 3), y = randInt(2, MAP_H - h - 3);
    const overlap = roomsList.some((r) => x < r.x + r.w + 2 && x + w + 2 > r.x && y < r.y + r.h + 2 && y + h + 2 > r.y);
    if (overlap) continue;
    roomsList.push({ x, y, w, h, cx: x + Math.floor(w / 2), cy: y + Math.floor(h / 2) });
  }
  if (roomsList.length < 5) return null;
  for (const r of roomsList) {
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) carve(x, y);
  }
  const corridor = (a, b) => {
    let x = a.cx, y = a.cy;
    const wide = Math.random() < 0.35;
    const step = () => { carve(x, y); if (wide) { carve(x + 1, y); carve(x, y + 1); } };
    while (x !== b.cx) { step(); x += Math.sign(b.cx - x); }
    while (y !== b.cy) { step(); y += Math.sign(b.cy - y); }
    step();
  };
  for (let i = 1; i < roomsList.length; i++) corridor(roomsList[i - 1], roomsList[i]);
  // a couple of loops so the map is not a single chain
  for (let i = 0; i < 2; i++) corridor(choice(roomsList), choice(roomsList));

  const spawnRoom = roomsList[0];
  const spawn = { x: spawnRoom.cx + 0.5, y: spawnRoom.cy + 0.5 };
  // stairs in the room farthest from spawn
  let stairsRoom = roomsList[1], best = -1;
  for (const r of roomsList.slice(1)) {
    const d = dist2(r.cx, r.cy, spawnRoom.cx, spawnRoom.cy);
    if (d > best) { best = d; stairsRoom = r; }
  }
  const stairs = { x: stairsRoom.cx + 0.5, y: stairsRoom.cy + 0.5 };

  const randomFloorTile = (minSpawnDist) => {
    for (let i = 0; i < 200; i++) {
      const r = choice(roomsList);
      const x = randInt(r.x, r.x + r.w - 1), y = randInt(r.y, r.y + r.h - 1);
      if (tiles[idx(x, y)] === 0) continue;
      if (dist2(x + 0.5, y + 0.5, spawn.x, spawn.y) < minSpawnDist * minSpawnDist) continue;
      return { x: x + 0.5, y: y + 0.5 };
    }
    return null;
  };

  const chests = [];
  const chestCount = randInt(2, 3);
  for (let i = 0; i < chestCount; i++) {
    const pt = randomFloorTile(6);
    if (pt && !chests.some((c) => dist(c, pt) < 3)) chests.push(pt);
  }
  // guarantee one chest reachable early for the loot loop
  if (chests.length === 0) {
    const pt = randomFloorTile(3);
    if (pt) chests.push(pt);
  }

  const traps = [];
  const trapCount = 3 + floor;
  for (let i = 0; i < trapCount; i++) {
    const pt = randomFloorTile(5);
    if (pt && dist(pt, stairs) > 1.5) {
      traps.push({ x: pt.x, y: pt.y, kind: Math.random() < 0.65 ? 'spike' : 'arrow' });
    }
  }

  const fountain = Math.random() < 0.55 ? randomFloorTile(8) : null;

  const enemySpawns = [];
  const typePool = floor === 1
    ? ['slime', 'slime', 'skeleton', 'bat']
    : floor === 2
      ? ['slime', 'skeleton', 'skeleton', 'bat', 'goblin']
      : ['skeleton', 'bat', 'goblin', 'statue', 'slime', 'skeleton'];
  const perRoom = floor >= 3 ? [1, 3] : [1, 2];
  for (const r of roomsList.slice(1)) {
    const n = randInt(perRoom[0], perRoom[1]);
    for (let i = 0; i < n; i++) {
      const x = randInt(r.x, r.x + r.w - 1) + 0.5;
      const y = randInt(r.y, r.y + r.h - 1) + 0.5;
      if (tiles[idx(Math.floor(x), Math.floor(y))] === 0) continue;
      if (dist2(x, y, spawn.x, spawn.y) < 36) continue;
      enemySpawns.push({ x, y, type: choice(typePool) });
    }
  }
  if (enemySpawns.length === 0) return null;

  return {
    tiles, spawn, stairs, chests, traps, fountain, enemySpawns,
    entrance: { x: spawn.x - 1, y: spawn.y + 1 },
    bossSpawn: null,
  };
}

// ---------- floor setup ----------
function playerCountScale(room) {
  const n = Math.max(1, roomPlayers(room).length);
  return { hp: 0.85 + 0.3 * (n - 1), atk: 0.9 + 0.12 * (n - 1), count: 0.8 + 0.35 * (n - 1) };
}
function spawnEnemy(room, type, x, y) {
  const base = ENEMY_TYPES[type];
  const scale = playerCountScale(room);
  const floorMult = 1 + (room.floor - 1) * 0.28;
  const hp = Math.round(base.hp * floorMult * scale.hp);
  const e = {
    id: newId(), type, x, y, hp, maxHp: hp,
    speed: base.speed * rand(0.92, 1.08),
    atk: Math.round(base.atk * (1 + (room.floor - 1) * 0.18) * scale.atk),
    range: base.range, atkCdMax: base.atkCd, atkCd: rand(0, 0.5),
    aggro: base.aggro, radius: base.radius, def: base.def || 0,
    awake: type === 'boss', targetId: null, pathT: 0, waypoint: null,
    stolen: 0, fleeing: false, hurtT: 0, phase: 0, specialCd: 4, summonStage: 0,
    wobble: rand(0, Math.PI * 2), facing: 0, dead: false,
  };
  room.enemies.push(e);
  return e;
}
function setupFloor(room, floor) {
  room.floor = floor;
  room.transitioning = true;
  const gen = generateDungeon(floor);
  room.map = { w: MAP_W, h: MAP_H, tiles: gen.tiles };
  room.stairs = gen.stairs;
  room.entrance = floor === 1 ? gen.entrance : null;
  room.portal = null;
  room.bossDefeated = false;
  room.bossId = null;
  room.fountain = gen.fountain ? { x: gen.fountain.x, y: gen.fountain.y, used: false } : null;
  room.chests = gen.chests.map((c) => ({ id: newId(), x: c.x, y: c.y, opened: false }));
  room.traps = gen.traps.map((t) => ({ id: newId(), x: t.x, y: t.y, kind: t.kind, revealed: false, cd: 0 }));
  room.enemies = [];
  room.projectiles = [];
  room.drops = [];
  const scale = playerCountScale(room);
  const spawns = gen.enemySpawns.slice();
  // scale enemy count by party size: trim or duplicate spawns
  const want = Math.max(3, Math.round(spawns.length * scale.count));
  while (spawns.length > want) spawns.splice(Math.floor(Math.random() * spawns.length), 1);
  let guard = 0;
  while (spawns.length < want && gen.enemySpawns.length && guard++ < 40) {
    const s = choice(gen.enemySpawns);
    spawns.push({ x: s.x + rand(-1, 1), y: s.y + rand(-1, 1), type: s.type });
  }
  for (const s of spawns) {
    if (canStand(room, s.x, s.y, 0.3)) spawnEnemy(room, s.type, s.x, s.y);
  }
  if (floor === 5 && gen.bossSpawn) {
    const boss = spawnEnemy(room, 'boss', gen.bossSpawn.x, gen.bossSpawn.y);
    room.bossId = boss.id;
    roomMessage(room, 'ボスが現れた！');
  }
  // place players around spawn; revive downed/dead at partial HP on floor change
  const players = roomPlayers(room);
  players.forEach((p, i) => {
    const ang = (i / Math.max(1, players.length)) * Math.PI * 2;
    let px = gen.spawn.x + Math.cos(ang) * 0.62;
    let py = gen.spawn.y + Math.sin(ang) * 0.62;
    if (!canStand(room, px, py, 0.28)) { px = gen.spawn.x; py = gen.spawn.y; }
    p.x = px; p.y = py;
    if (p.downed || p.dead) {
      p.downed = false; p.dead = false; p.bleed = 0; p.rescue = 0;
      p.hp = Math.max(p.hp, Math.round(p.maxHp * 0.4));
    }
    p.input = { mx: 0, my: 0, aimx: 1, aimy: 0, attack: false, dodge: false, skill: false, interact: false, potion: false };
    p.prevInteract = false;
  });
  const tilesStr = Array.from(gen.tiles).join('');
  for (const p of players) {
    if (!p.connected) continue;
    p.ws.send({
      type: 'map', floor, w: MAP_W, h: MAP_H, tiles: tilesStr,
      stairs: room.stairs, entrance: room.entrance, fountain: room.fountain,
      you: p.id,
    });
  }
  roomMessage(room, floor === 5 ? '最深部に到達した' : `地下${floor}階`);
  room.transitioning = false;
}
function startRun(room) {
  if (room.state === 'playing') return false; // double-start guard
  room.state = 'playing';
  room.ending = false;
  room.runId++;
  room.loot = { gold: 0, items: [] };
  for (const p of roomPlayers(room)) {
    const c = CLASSES[p.cls];
    p.maxHp = c.hp; p.hp = c.hp; p.downed = false; p.dead = false;
    p.bleed = 0; p.rescue = 0; p.potions = 2;
    p.atkCd = 0; p.skillCd = 0; p.dodgeCd = 0; p.shieldT = 0;
  }
  setupFloor(room, 1);
  if (room.timer) clearInterval(room.timer);
  room.timer = setInterval(() => {
    try { tick(room); } catch (e) { console.error('tick error', e); }
  }, TICK_MS);
  sendLobby(room);
  return true;
}
function endRun(room, success, reason) {
  if (room.ending || room.state !== 'playing') return; // wipe/return race guard
  room.ending = true;
  room.state = 'ended';
  if (room.timer) { clearInterval(room.timer); room.timer = null; }
  const loot = success ? room.loot : { gold: 0, items: [] };
  const payload = {
    type: 'result', success, reason, runId: room.runId, floor: room.floor,
    gold: Math.min(loot.gold, 999999999),
    items: loot.items.slice(0, 30),
  };
  for (const p of roomPlayers(room)) if (p.connected) p.ws.send(payload);
  room.loot = { gold: 0, items: [] };
  sendLobby(room);
}
function backToLobby(room) {
  if (room.state === 'playing') return;
  room.state = 'lobby';
  room.floor = 0;
  room.enemies = []; room.projectiles = []; room.drops = [];
  for (const p of roomPlayers(room)) {
    p.hp = CLASSES[p.cls].hp; p.maxHp = CLASSES[p.cls].hp;
    p.downed = false; p.dead = false;
  }
  sendLobby(room);
}

// ---------- combat ----------
function damageEnemy(room, e, rawDmg, source) {
  if (e.dead || room.transitioning) return;
  const dmg = Math.max(1, Math.round(rawDmg) - (e.def || 0));
  e.hp = Math.max(0, e.hp - dmg);
  e.hurtT = 0.15;
  e.awake = true;
  if (source && source.id) e.targetId = source.id;
  pushEvent(room, { kind: 'hit', x: e.x, y: e.y, dmg, target: 'enemy' });
  if (e.hp <= 0) killEnemy(room, e);
}
function killEnemy(room, e) {
  if (e.dead) return;
  e.dead = true;
  pushEvent(room, { kind: 'death', x: e.x, y: e.y, enemyType: e.type });
  const base = ENEMY_TYPES[e.type];
  let gold = randInt(base.gold[0], base.gold[1]) + room.floor * 2;
  if (e.type === 'goblin' && e.stolen > 0) {
    gold += e.stolen; // stolen gold comes back
    roomMessage(room, 'ゴブリンからお金を取り返した！');
  }
  room.drops.push({ id: newId(), kind: 'gold', x: e.x + rand(-0.3, 0.3), y: e.y + rand(-0.3, 0.3), amount: gold });
  if (Math.random() < 0.12) {
    room.drops.push({ id: newId(), kind: 'potion', x: e.x + rand(-0.4, 0.4), y: e.y + rand(-0.4, 0.4), amount: 1 });
  }
  if (Math.random() < 0.07 || e.type === 'statue' && Math.random() < 0.35) {
    room.drops.push({ id: newId(), kind: 'item', x: e.x, y: e.y, item: rollItem(room.floor) });
  }
  if (e.type === 'boss') {
    room.bossDefeated = true;
    room.portal = { x: e.x, y: e.y };
    room.drops.push({ id: newId(), kind: 'item', x: e.x + 0.8, y: e.y, item: rollItem(5, RARITIES[3]) });
    room.drops.push({ id: newId(), kind: 'item', x: e.x - 0.8, y: e.y, item: rollItem(5, RARITIES[2]) });
    roomMessage(room, 'ボスを倒した！帰還ポータルが開いた');
    pushEvent(room, { kind: 'bossdown', x: e.x, y: e.y });
  }
}
function damagePlayer(room, p, rawDmg) {
  if (p.dead || p.downed || room.transitioning || room.ending) return;
  if (p.dodgeT > 0) return; // i-frames
  let dmg = Math.max(1, Math.round(rawDmg) - p.equipDef);
  if (p.shieldT > 0) dmg = Math.max(1, Math.round(dmg * 0.3));
  p.hp = Math.max(0, p.hp - dmg);
  p.hurtT = 0.2;
  pushEvent(room, { kind: 'hit', x: p.x, y: p.y, dmg, target: 'player', id: p.id });
  if (p.hp <= 0) {
    p.downed = true;
    p.bleed = 30;
    p.rescue = 0;
    p.input.attack = false;
    roomMessage(room, `${p.name}が倒れた！助けてあげよう`);
    pushEvent(room, { kind: 'down', x: p.x, y: p.y, id: p.id });
    checkWipe(room);
  }
}
function checkWipe(room) {
  if (room.state !== 'playing' || room.ending) return;
  const players = roomPlayers(room);
  if (players.length === 0) return;
  // Disconnected players awaiting reconnect still count as party members;
  // wipe only when nobody is standing (alive players include disconnected ones
  // that are not downed, so a disconnect alone never wipes the party).
  const standing = players.some((p) => !p.dead && !p.downed);
  if (!standing) endRun(room, false, '全滅してしまった…');
}
function healPlayer(room, p, amount) {
  if (p.dead || p.downed) return;
  const before = p.hp;
  p.hp = Math.min(p.maxHp, p.hp + amount);
  if (p.hp > before) pushEvent(room, { kind: 'heal', x: p.x, y: p.y, amount: p.hp - before });
}
function nearestEnemy(room, x, y, maxDist) {
  let best = null, bestD = maxDist;
  for (const e of room.enemies) {
    if (e.dead) continue;
    const d = Math.hypot(e.x - x, e.y - y);
    if (d < bestD) { bestD = d; best = e; }
  }
  return best;
}
function playerAttack(room, p) {
  const c = CLASSES[p.cls];
  const atk = c.atk + p.equipAtk;
  let aimAng = Math.atan2(p.input.aimy, p.input.aimx);
  // gentle aim assist: snap toward an enemy already inside the facing cone,
  // so attacks land where the character is pointing without auto-aiming
  let best = null, bestScore = Infinity;
  for (const e of room.enemies) {
    if (e.dead) continue;
    const d = dist(p, e);
    if (d > c.range + 1.6) continue;
    const ang = Math.atan2(e.y - p.y, e.x - p.x);
    const diff = angleDiff(ang, aimAng);
    if (diff > 0.62) continue;
    const score = diff * 2 + d * 0.15;
    if (score < bestScore) { bestScore = score; best = { e, ang }; }
  }
  if (best) aimAng = best.ang;
  p.facing = aimAng;
  // small step into the attack so melee reach feels generous
  if (p.cls === 'knight') moveEntity(room, p, Math.cos(aimAng) * 0.16, Math.sin(aimAng) * 0.16, 0.28);
  if (p.cls === 'knight') {
    pushEvent(room, { kind: 'slash', x: p.x, y: p.y, ang: aimAng });
    for (const e of room.enemies) {
      if (e.dead) continue;
      const d = dist(p, e);
      if (d > c.range + e.radius) continue;
      const ang = Math.atan2(e.y - p.y, e.x - p.x);
      if ((d < 0.55 || angleDiff(ang, aimAng) < 1.25) && hasLOS(room, p.x, p.y, e.x, e.y)) {
        damageEnemy(room, e, atk * rand(0.9, 1.15), p);
        const kb = 0.22;
        moveEntity(room, e, Math.cos(ang) * kb, Math.sin(ang) * kb, e.radius);
      }
    }
  } else if (p.cls === 'mage') {
    let tx = p.x + Math.cos(aimAng) * Math.min(c.range, 3.2);
    let ty = p.y + Math.sin(aimAng) * Math.min(c.range, 3.2);
    const near = nearestEnemy(room, p.x, p.y, c.range);
    if (near && p.input.autoAim) { tx = near.x; ty = near.y; }
    pushEvent(room, { kind: 'explosion', x: tx, y: ty, r: 1.7 });
    for (const e of room.enemies.slice()) {
      if (!e.dead && Math.hypot(e.x - tx, e.y - ty) <= 1.7 + e.radius && hasLOS(room, p.x, p.y, e.x, e.y)) {
        damageEnemy(room, e, atk * rand(0.9, 1.2), p);
      }
    }
  } else {
    // archer / healer projectile
    const speed = p.cls === 'archer' ? 10.5 : 8.5;
    room.projectiles.push({
      id: newId(), x: p.x, y: p.y,
      vx: Math.cos(aimAng) * speed, vy: Math.sin(aimAng) * speed,
      dmg: atk, friendly: true, life: c.range / speed, kind: p.cls === 'archer' ? 'arrow' : 'light',
      ownerId: p.id,
    });
    pushEvent(room, { kind: 'shoot', x: p.x, y: p.y, ang: aimAng });
  }
}
function playerSkill(room, p) {
  const c = CLASSES[p.cls];
  const atk = c.atk + p.equipAtk;
  if (p.cls === 'knight') {
    p.shieldT = 2.5;
    // taunt: nearby enemies target the knight
    for (const e of room.enemies) if (!e.dead && dist(p, e) < 6) { e.targetId = p.id; e.awake = true; }
    pushEvent(room, { kind: 'shield', x: p.x, y: p.y });
  } else if (p.cls === 'mage') {
    const near = nearestEnemy(room, p.x, p.y, 6.5);
    const tx = near ? near.x : p.x + Math.cos(p.facing) * 3;
    const ty = near ? near.y : p.y + Math.sin(p.facing) * 3;
    pushEvent(room, { kind: 'meteor', x: tx, y: ty, r: 2.5 });
    for (const e of room.enemies.slice()) {
      if (!e.dead && Math.hypot(e.x - tx, e.y - ty) <= 2.5 + e.radius && hasLOS(room, p.x, p.y, e.x, e.y)) {
        damageEnemy(room, e, atk * 2.1, p);
      }
    }
  } else if (p.cls === 'archer') {
    for (const off of [-0.22, 0, 0.22]) {
      const ang = p.facing + off;
      room.projectiles.push({
        id: newId(), x: p.x, y: p.y, vx: Math.cos(ang) * 11, vy: Math.sin(ang) * 11,
        dmg: atk, friendly: true, life: 0.8, kind: 'arrow', ownerId: p.id,
      });
    }
    pushEvent(room, { kind: 'shoot', x: p.x, y: p.y, ang: p.facing });
  } else if (p.cls === 'healer') {
    for (const ally of roomPlayers(room)) {
      if (!ally.dead && !ally.downed && dist(p, ally) <= 3.4) healPlayer(room, ally, 38);
    }
    pushEvent(room, { kind: 'healwave', x: p.x, y: p.y, r: 3.4 });
  }
  p.skillCd = c.skillCd;
}

// ---------- interactions ----------
function tryInteract(room, p) {
  // rescue is handled continuously in tick; this handles one-shot interacts
  const near = (pt, r) => pt && Math.hypot(p.x - pt.x, p.y - pt.y) <= r;
  for (const chest of room.chests) {
    if (!chest.opened && near(chest, 1.5)) {
      chest.opened = true;
      const gold = randInt(30, 90) + room.floor * 25;
      room.loot.gold = Math.min(999999999, room.loot.gold + gold);
      let msg = `宝箱から${gold}ゴールド！`;
      if (Math.random() < 0.55) {
        const item = rollItem(room.floor);
        room.loot.items.push(item);
        msg += ` ${item.name}を手に入れた`;
        pushEvent(room, { kind: 'item', x: chest.x, y: chest.y, item });
      }
      if (Math.random() < 0.4) { p.potions = Math.min(9, p.potions + 1); msg += ' 回復薬+1'; }
      roomMessage(room, msg);
      pushEvent(room, { kind: 'chest', x: chest.x, y: chest.y });
      return;
    }
  }
  if (room.fountain && !room.fountain.used && near(room.fountain, 1.6)) {
    room.fountain.used = true;
    for (const ally of roomPlayers(room)) healPlayer(room, ally, 60);
    roomMessage(room, '回復の泉でみんな回復した');
    pushEvent(room, { kind: 'healwave', x: room.fountain.x, y: room.fountain.y, r: 2.5 });
    return;
  }
  if (room.portal && near(room.portal, 1.8)) {
    endRun(room, true, '宝を持ち帰った！');
    return;
  }
  tryGatherTransition(room, p, false);
}

// Stairs / entrance transitions require the whole standing party nearby
// (anti-troll). Disconnected players do not block the party; they are
// carried along. This is retried while interact is held (quietly), so a
// teammate arriving — or a disconnect being registered — a moment after
// the button press still completes the transition without a re-press.
function tryGatherTransition(room, p, quiet) {
  const near = (pt, r) => pt && Math.hypot(p.x - pt.x, p.y - pt.y) <= r;
  const standing = alivePlayers(room).filter((a) => a.connected);
  if (room.entrance && near(room.entrance, 1.8)) {
    const allNear = standing.every((a) => Math.hypot(a.x - room.entrance.x, a.y - room.entrance.y) <= 3.5);
    if (allNear) endRun(room, true, '入口から帰還した');
    else if (!quiet) roomMessage(room, '帰還するには全員が入口に集まろう');
    return;
  }
  if (room.stairs && near(room.stairs, 1.8)) {
    const allNear = standing.every((a) => Math.hypot(a.x - room.stairs.x, a.y - room.stairs.y) <= 3.5);
    if (!allNear) {
      if (!quiet) roomMessage(room, '階段を降りるには全員が集まろう');
      return;
    }
    if (room.transitioning) return;
    const next = Math.min(5, room.floor + 1);
    roomMessage(room, `地下${next}階へ降りた`);
    setupFloor(room, next);
  }
}

// ---------- tick ----------
function tick(room) {
  if (room.state !== 'playing') return;
  const dt = TICK_MS / 1000;
  const floorAtStart = room.floor;
  const players = roomPlayers(room);

  // ----- players -----
  for (const p of players) {
    p.atkCd = Math.max(0, p.atkCd - dt);
    p.skillCd = Math.max(0, p.skillCd - dt);
    p.dodgeCd = Math.max(0, p.dodgeCd - dt);
    p.shieldT = Math.max(0, p.shieldT - dt);
    p.hurtT = Math.max(0, p.hurtT - dt);
    if (p.dead) continue;
    if (p.downed) {
      p.bleed -= dt;
      p.moving = false;
      if (p.bleed <= 0) {
        p.downed = false; p.dead = true; p.hp = 0;
        roomMessage(room, `${p.name}は力尽きた…`);
        checkWipe(room);
        if (room.state !== 'playing') return;
      }
      continue;
    }
    if (!p.connected) { p.moving = false; continue; }
    const inp = p.input;
    // screen-space move vector -> world-space direction (iso inverse)
    let mx = clamp(inp.mx, -1, 1), my = clamp(inp.my, -1, 1);
    const mLen = Math.hypot(mx, my);
    if (mLen > 1) { mx /= mLen; my /= mLen; }
    let wx = (mx / 32 + my / 16) / 2;
    let wy = (my / 16 - mx / 32) / 2;
    const wLen = Math.hypot(wx, wy);
    if (wLen > 0.0001) { wx /= wLen; wy /= wLen; }
    const speed = CLASSES[p.cls].speed * (p.shieldT > 0 ? 0.55 : 1);
    p.moving = mLen > 0.12 || p.dodgeT > 0;
    if (p.dodgeT > 0) {
      p.dodgeT -= dt;
      moveEntity(room, p, p.dodgeDx * 9.5 * dt, p.dodgeDy * 9.5 * dt, 0.28);
    } else if (mLen > 0.12) {
      moveEntity(room, p, wx * speed * dt * Math.min(1, mLen), wy * speed * dt * Math.min(1, mLen), 0.28);
      if (!inp.attack) p.facing = Math.atan2(wy, wx);
    }
    // aim (world-space direction, sanitized)
    let ax = clamp(inp.aimx, -1, 1), ay = clamp(inp.aimy, -1, 1);
    if (Math.hypot(ax, ay) < 0.05) { ax = Math.cos(p.facing); ay = Math.sin(p.facing); }
    const aLen = Math.hypot(ax, ay); ax /= aLen; ay /= aLen;
    p.input.aimx = ax; p.input.aimy = ay;
    if (inp.attack) p.facing = Math.atan2(ay, ax);

    if (inp.dodge && p.dodgeCd <= 0 && p.dodgeT <= 0) {
      const dx = mLen > 0.12 ? wx : Math.cos(p.facing);
      const dy = mLen > 0.12 ? wy : Math.sin(p.facing);
      p.dodgeDx = dx; p.dodgeDy = dy; p.dodgeT = 0.18; p.dodgeCd = 1.15;
      pushEvent(room, { kind: 'dodge', x: p.x, y: p.y });
    }
    // attack buffering: a tap slightly before cooldown ends still attacks
    if (inp.attack && !p.prevAttack && p.atkCd > 0) p.attackBufferT = 0.28;
    p.attackBufferT = Math.max(0, (p.attackBufferT || 0) - dt);
    if ((inp.attack || p.attackBufferT > 0) && p.atkCd <= 0) {
      p.attackBufferT = 0;
      p.atkCd = CLASSES[p.cls].atkCd;
      playerAttack(room, p);
      if (room.state !== 'playing') return;
    }
    p.prevAttack = !!inp.attack;
    if (inp.skill && p.skillCd <= 0) {
      playerSkill(room, p);
      if (room.state !== 'playing') return;
    }
    if (inp.potion && !p.prevPotion && p.potions > 0 && p.hp < p.maxHp) {
      p.potions--;
      healPlayer(room, p, Math.round(p.maxHp * 0.45));
      pushEvent(room, { kind: 'potion', x: p.x, y: p.y });
    }
    p.prevPotion = !!inp.potion;
    if (inp.interact && !p.prevInteract) {
      tryInteract(room, p);
      if (room.state !== 'playing') return;
      if (room.floor !== floorAtStart) { sendSnapshots(room); return; }
    } else if (inp.interact && p.prevInteract) {
      // held: quietly retry gather transitions (stairs / entrance) so a
      // late-arriving teammate or a just-registered disconnect completes it
      tryGatherTransition(room, p, true);
      if (room.state !== 'playing') return;
      if (room.floor !== floorAtStart) { sendSnapshots(room); return; }
    }
    p.prevInteract = !!inp.interact;

    // rescue: hold interact near a downed ally
    if (inp.interact) {
      const downedAlly = players.find((a) => a !== p && a.downed && dist(p, a) <= 1.8);
      if (downedAlly) {
        const need = p.cls === 'healer' ? 1.4 : 2.8;
        downedAlly.rescue += dt / need;
        if (downedAlly.rescue >= 1 && downedAlly.downed) {
          downedAlly.downed = false;
          downedAlly.hp = Math.round(downedAlly.maxHp * 0.4);
          downedAlly.bleed = 0; downedAlly.rescue = 0;
          roomMessage(room, `${p.name}が${downedAlly.name}を助け起こした！`);
          pushEvent(room, { kind: 'revive', x: downedAlly.x, y: downedAlly.y });
        }
      }
    }
  }
  // rescue progress decays when nobody is helping
  for (const p of players) {
    if (!p.downed) continue;
    const helped = players.some((a) => a !== p && !a.dead && !a.downed && a.connected && a.input.interact && dist(a, p) <= 1.8);
    if (!helped) p.rescue = Math.max(0, p.rescue - dt * 0.25);
  }

  // ----- enemies -----
  const standing = alivePlayers(room);
  for (const e of room.enemies) {
    if (e.dead) continue;
    e.atkCd = Math.max(0, e.atkCd - dt);
    e.hurtT = Math.max(0, e.hurtT - dt);
    e.wobble += dt * 6;
    // pick target
    let target = players.find((p) => p.id === e.targetId && !p.dead && !p.downed) || null;
    if (!target) {
      let bestD = Infinity;
      for (const p of standing) {
        const d = dist(e, p);
        if (d < bestD) { bestD = d; target = p; }
      }
      if (target) e.targetId = target.id;
    }
    if (!target) continue;
    const dTarget = dist(e, target);
    if (!e.awake) {
      if (dTarget <= e.aggro && hasLOS(room, e.x, e.y, target.x, target.y)) {
        e.awake = true;
        if (e.type === 'statue') roomMessage(room, '石像が動き出した！');
      } else {
        continue;
      }
    }
    e.facing = Math.atan2(target.y - e.y, target.x - e.x);

    // goblin steals then flees
    if (e.type === 'goblin' && e.fleeing) {
      // flee toward stairs (or away from players); despawn at stairs with the loot
      const dest = room.stairs || { x: e.x + (e.x - target.x), y: e.y + (e.y - target.y) };
      moveToward(room, e, dest.x, dest.y, e.speed * dt);
      if (room.stairs && Math.hypot(e.x - room.stairs.x, e.y - room.stairs.y) < 0.7) {
        e.dead = true;
        roomMessage(room, `ゴブリンに${e.stolen}ゴールドを持ち逃げされた…`);
        pushEvent(room, { kind: 'escape', x: e.x, y: e.y });
      }
      continue;
    }

    // boss specials
    if (e.type === 'boss') {
      e.specialCd -= dt;
      const hpFrac = e.hp / e.maxHp;
      const stage = hpFrac < 0.33 ? 2 : hpFrac < 0.66 ? 1 : 0;
      if (stage > e.summonStage) {
        e.summonStage = stage;
        for (let i = 0; i < 3; i++) {
          const sx = e.x + rand(-2, 2), sy = e.y + rand(-2, 2);
          if (canStand(room, sx, sy, 0.3)) spawnEnemy(room, 'slime', sx, sy).awake = true;
        }
        roomMessage(room, 'ボスが仲間を呼んだ！');
      }
      if (e.specialCd <= 0 && dTarget < 6) {
        e.specialCd = rand(4.5, 6.5);
        pushEvent(room, { kind: 'slamwarn', x: e.x, y: e.y, r: 2.6 });
        // slam resolves after a short telegraph (dodge i-frames save you).
        // Guard with runId/floor so a stale timer cannot hit a later run.
        const slamRunId = room.runId;
        const slamFloor = room.floor;
        setTimeout(() => {
          if (room.state !== 'playing' || e.dead) return;
          if (room.runId !== slamRunId || room.floor !== slamFloor) return;
          if (!rooms.has(room.code)) return;
          pushEvent(room, { kind: 'slam', x: e.x, y: e.y, r: 2.6 });
          for (const p of alivePlayers(room)) {
            if (Math.hypot(p.x - e.x, p.y - e.y) <= 2.6) damagePlayer(room, p, e.atk + 8);
          }
        }, 650);
      }
    }

    if (dTarget <= e.range + 0.28) {
      if (e.atkCd <= 0) {
        e.atkCd = e.atkCdMax;
        pushEvent(room, { kind: 'eslash', x: e.x, y: e.y, ang: e.facing, enemyType: e.type });
        damagePlayer(room, target, e.atk * rand(0.85, 1.15));
        if (room.state !== 'playing') return;
        if (e.type === 'goblin' && !e.fleeing && room.loot.gold > 0) {
          const steal = Math.min(room.loot.gold, Math.max(10, Math.round(room.loot.gold * 0.25)));
          room.loot.gold -= steal;
          e.stolen += steal;
          e.fleeing = true;
          roomMessage(room, `ゴブリンが${steal}ゴールドを盗んで逃げた！`);
        }
      }
    } else if (dTarget <= Math.max(e.aggro * 2.2, 9) || e.type === 'boss') {
      let tx = target.x, ty = target.y;
      if (e.type === 'bat') {
        // erratic flight
        tx += Math.sin(e.wobble * 1.7) * 0.8;
        ty += Math.cos(e.wobble * 1.3) * 0.8;
      }
      if (hasLOS(room, e.x, e.y, tx, ty)) {
        moveToward(room, e, tx, ty, e.speed * dt);
      } else {
        e.pathT -= dt;
        if (e.pathT <= 0 || !e.waypoint) {
          e.pathT = 0.45;
          e.waypoint = bfsWaypoint(room, e, target);
        }
        if (e.waypoint) {
          moveToward(room, e, e.waypoint.x, e.waypoint.y, e.speed * dt);
          if (Math.hypot(e.x - e.waypoint.x, e.y - e.waypoint.y) < 0.25) e.waypoint = null;
        }
      }
    }
    // separation so enemies do not stack into one tile
    for (const other of room.enemies) {
      if (other === e || other.dead) continue;
      const dx = e.x - other.x, dy = e.y - other.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.001 && d < 0.55) moveEntity(room, e, (dx / d) * 0.6 * dt, (dy / d) * 0.6 * dt, e.radius);
    }
  }
  room.enemies = room.enemies.filter((e) => !e.dead);

  // ----- projectiles -----
  for (const pr of room.projectiles) {
    pr.life -= dt;
    pr.x += pr.vx * dt;
    pr.y += pr.vy * dt;
    if (isWall(room, pr.x, pr.y)) { pr.life = 0; pushEvent(room, { kind: 'spark', x: pr.x, y: pr.y }); continue; }
    if (pr.friendly) {
      const owner = players.find((p) => p.id === pr.ownerId) || null;
      for (const e of room.enemies) {
        if (e.dead) continue;
        if (Math.hypot(e.x - pr.x, e.y - pr.y) <= e.radius + 0.22) {
          damageEnemy(room, e, pr.dmg * rand(0.9, 1.15), owner);
          pr.life = 0;
          break;
        }
      }
    } else {
      for (const p of standing) {
        if (Math.hypot(p.x - pr.x, p.y - pr.y) <= 0.42) {
          damagePlayer(room, p, pr.dmg);
          pr.life = 0;
          break;
        }
      }
    }
  }
  room.projectiles = room.projectiles.filter((pr) => pr.life > 0);
  if (room.state !== 'playing') return;

  // ----- traps -----
  for (const trap of room.traps) {
    trap.cd = Math.max(0, trap.cd - dt);
    if (trap.cd > 0) continue;
    const victim = standing.find((p) => Math.hypot(p.x - trap.x, p.y - trap.y) < 0.45);
    if (!victim) continue;
    trap.revealed = true;
    trap.cd = 2.2;
    if (trap.kind === 'spike') {
      pushEvent(room, { kind: 'spike', x: trap.x, y: trap.y });
      damagePlayer(room, victim, 12 + room.floor * 3);
    } else {
      pushEvent(room, { kind: 'arrowtrap', x: trap.x, y: trap.y });
      const ang = Math.atan2(victim.y - trap.y, victim.x - trap.x);
      room.projectiles.push({
        id: newId(), x: trap.x, y: trap.y, vx: Math.cos(ang) * 9, vy: Math.sin(ang) * 9,
        dmg: 10 + room.floor * 3, friendly: false, life: 1.2, kind: 'arrow', ownerId: null,
      });
    }
    if (room.state !== 'playing') return;
  }

  // ----- pickups -----
  for (const drop of room.drops) {
    if (drop.taken) continue;
    const picker = standing.find((p) => Math.hypot(p.x - drop.x, p.y - drop.y) < 0.75);
    if (!picker) continue;
    drop.taken = true;
    if (drop.kind === 'gold') {
      room.loot.gold = Math.min(999999999, room.loot.gold + drop.amount);
      pushEvent(room, { kind: 'gold', x: drop.x, y: drop.y, amount: drop.amount });
    } else if (drop.kind === 'potion') {
      picker.potions = Math.min(9, picker.potions + 1);
      pushEvent(room, { kind: 'potionget', x: drop.x, y: drop.y });
    } else if (drop.kind === 'item' && drop.item) {
      room.loot.items.push(drop.item);
      roomMessage(room, `${drop.item.name}を手に入れた`);
      pushEvent(room, { kind: 'item', x: drop.x, y: drop.y, item: drop.item });
    }
  }
  room.drops = room.drops.filter((d) => !d.taken);

  sendSnapshots(room);
}
function moveToward(room, e, tx, ty, step) {
  const dx = tx - e.x, dy = ty - e.y;
  const d = Math.hypot(dx, dy);
  if (d < 0.001) return;
  const s = Math.min(step, d);
  moveEntity(room, e, (dx / d) * s, (dy / d) * s, e.radius);
}
function bfsWaypoint(room, e, target) {
  if (!room.map) return null;
  const sx = Math.floor(e.x), sy = Math.floor(e.y);
  const tx = Math.floor(target.x), ty = Math.floor(target.y);
  if (!inBounds(sx, sy) || !inBounds(tx, ty)) return null;
  const prev = new Int32Array(MAP_W * MAP_H).fill(-2);
  const queue = [idx(sx, sy)];
  prev[idx(sx, sy)] = -1;
  let head = 0, found = false;
  while (head < queue.length) {
    const cur = queue[head++];
    if (cur === idx(tx, ty)) { found = true; break; }
    const cx = cur % MAP_W, cy = Math.floor(cur / MAP_W);
    for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
      if (!inBounds(nx, ny)) continue;
      const ni = idx(nx, ny);
      if (room.map.tiles[ni] === 0 || prev[ni] !== -2) continue;
      prev[ni] = cur;
      queue.push(ni);
    }
    if (head > 4000) break; // safety bound
  }
  if (!found && prev[idx(tx, ty)] === -2) return null;
  // walk back to the step after start
  let cur = idx(tx, ty);
  if (cur === idx(sx, sy)) return { x: target.x, y: target.y };
  let guard = 0;
  while (prev[cur] !== -1 && prev[cur] !== idx(sx, sy) && guard++ < 5000) cur = prev[cur];
  return { x: (cur % MAP_W) + 0.5, y: Math.floor(cur / MAP_W) + 0.5 };
}
function sendSnapshots(room) {
  const events = room.events;
  room.events = [];
  const boss = room.enemies.find((e) => e.type === 'boss') || null;
  const base = {
    type: 'state', floor: room.floor, t: Date.now(),
    players: roomPlayers(room).map((p) => ({
      id: p.id, name: p.name, cls: p.cls, x: +p.x.toFixed(2), y: +p.y.toFixed(2),
      hp: Math.ceil(p.hp), maxHp: p.maxHp, facing: +p.facing.toFixed(2),
      downed: p.downed, dead: p.dead, bleed: Math.ceil(p.bleed), rescue: +p.rescue.toFixed(2),
      potions: p.potions, skillCd: +p.skillCd.toFixed(1), dodgeCd: +p.dodgeCd.toFixed(1),
      shield: p.shieldT > 0, moving: p.moving, connected: p.connected, hurt: p.hurtT > 0,
    })),
    enemies: room.enemies.map((e) => ({
      id: e.id, type: e.type, x: +e.x.toFixed(2), y: +e.y.toFixed(2),
      hp: Math.ceil(e.hp), maxHp: e.maxHp, facing: +e.facing.toFixed(2),
      awake: e.awake, hurt: e.hurtT > 0, fleeing: !!e.fleeing,
    })),
    projectiles: room.projectiles.map((pr) => ({ id: pr.id, x: +pr.x.toFixed(2), y: +pr.y.toFixed(2), vx: +pr.vx.toFixed(1), vy: +pr.vy.toFixed(1), kind: pr.kind, friendly: pr.friendly })),
    drops: room.drops.map((d) => ({ id: d.id, kind: d.kind, x: +d.x.toFixed(2), y: +d.y.toFixed(2), amount: d.amount || 0, item: d.item || null })),
    chests: room.chests.map((c) => ({ id: c.id, x: c.x, y: c.y, opened: c.opened })),
    stairs: room.stairs, portal: room.portal, entrance: room.entrance,
    fountain: room.fountain ? { x: room.fountain.x, y: room.fountain.y, used: room.fountain.used } : null,
    lootGold: room.loot.gold, lootItems: room.loot.items.length,
    boss: boss ? { hp: Math.ceil(boss.hp), maxHp: boss.maxHp } : null,
    events,
  };
  for (const p of roomPlayers(room)) {
    if (!p.connected) continue;
    // traps: only archers see unrevealed traps
    const seeTraps = p.cls === 'archer';
    const payload = Object.assign({}, base, {
      you: p.id,
      traps: room.traps
        .filter((t) => t.revealed || seeTraps)
        .map((t) => ({ id: t.id, x: t.x, y: t.y, kind: t.kind, revealed: t.revealed })),
    });
    p.ws.send(payload);
  }
}

// ---------- connection handling ----------
function handleConnection(ws) {
  let room = null;
  let player = null;
  const fail = (text) => ws.send({ type: 'error', text });

  ws.onMessage = (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch (e) { return; }
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;

    if (msg.type === 'create') {
      if (player) return;
      room = createRoom();
      player = makePlayer(ws, msg);
      room.players.set(player.id, player);
      room.hostId = player.id;
      ws.send({ type: 'joined', code: room.code, you: player.id, token: player.token, host: true });
      sendLobby(room);
      return;
    }
    if (msg.type === 'join') {
      if (player) return;
      const code = String(msg.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
      const target = rooms.get(code);
      if (!target) { fail('その部屋コードの部屋が見つからない'); return; }
      if (target.state === 'playing') { fail('その部屋は探索中だよ。終わるまで待ってね'); return; }
      if (target.players.size >= MAX_PLAYERS) { fail('部屋が満員だよ（最大4人）'); return; }
      room = target;
      player = makePlayer(ws, msg);
      room.players.set(player.id, player);
      if (!room.hostId) room.hostId = player.id;
      ws.send({ type: 'joined', code: room.code, you: player.id, token: player.token, host: room.hostId === player.id });
      sendLobby(room);
      return;
    }
    if (msg.type === 'reconnect') {
      if (player) return;
      const code = String(msg.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
      const token = String(msg.token || '').slice(0, 64);
      const target = rooms.get(code);
      if (!target || !token) { fail('再接続できる部屋が見つからない'); return; }
      const found = roomPlayers(target).find((p) => p.token === token);
      if (!found) { fail('再接続情報が一致しない'); return; }
      room = target;
      player = found;
      // if an old socket is somehow still open, replace it
      if (player.ws && player.ws !== ws && player.connected) {
        try { player.ws.close(); } catch (e) { /* ignore */ }
      }
      player.ws = ws;
      player.connected = true;
      player.disconnectAt = 0;
      ws.send({ type: 'joined', code: room.code, you: player.id, token: player.token, host: room.hostId === player.id, reconnected: true });
      sendLobby(room);
      if (room.state === 'playing' && room.map) {
        ws.send({
          type: 'map', floor: room.floor, w: MAP_W, h: MAP_H,
          tiles: Array.from(room.map.tiles).join(''),
          stairs: room.stairs, entrance: room.entrance, fountain: room.fountain, you: player.id,
        });
        sendSnapshots(room);
      }
      return;
    }

    if (!room || !player) return;

    switch (msg.type) {
      case 'class': {
        if (room.state !== 'lobby') return;
        if (CLASSES[msg.cls]) {
          player.cls = msg.cls;
          player.hp = CLASSES[msg.cls].hp;
          player.maxHp = CLASSES[msg.cls].hp;
          sendLobby(room);
        }
        break;
      }
      case 'equip': {
        if (room.state !== 'lobby') return;
        const equip = sanitizeEquip(msg.equip);
        player.equipAtk = equip.atk;
        player.equipDef = equip.def;
        break;
      }
      case 'start': {
        if (room.hostId !== player.id) { fail('開始できるのはホストだけだよ'); return; }
        if (room.state === 'playing') return; // double start
        if (room.state === 'ended') backToLobby(room);
        startRun(room);
        break;
      }
      case 'returnLobby': {
        if (room.state === 'ended') backToLobby(room);
        break;
      }
      case 'input': {
        if (room.state !== 'playing') return;
        const inp = player.input;
        inp.mx = clamp(msg.mx, -1, 1);
        inp.my = clamp(msg.my, -1, 1);
        inp.aimx = clamp(msg.aimx, -1, 1);
        inp.aimy = clamp(msg.aimy, -1, 1);
        inp.attack = msg.attack === true;
        inp.dodge = msg.dodge === true;
        inp.skill = msg.skill === true;
        inp.interact = msg.interact === true;
        inp.potion = msg.potion === true;
        inp.autoAim = msg.autoAim === true;
        break;
      }
      case 'leave': {
        removePlayer(room, player, true);
        room = null; player = null;
        ws.send({ type: 'left' });
        break;
      }
      case 'debug': {
        if (!TEST_MODE) return;
        handleDebug(room, player, msg);
        break;
      }
      default:
        break;
    }
  };

  ws.onClose = () => {
    if (!room || !player) return;
    // Only mark disconnected if this socket is still the player's socket
    // (a reconnect may have already replaced it).
    if (player.ws !== ws) return;
    player.connected = false;
    player.disconnectAt = Date.now();
    player.input = { mx: 0, my: 0, aimx: 1, aimy: 0, attack: false, dodge: false, skill: false, interact: false, potion: false };
    if (room.state === 'lobby') {
      // lobby disconnects leave immediately so the room does not fill with ghosts
      removePlayer(room, player, false);
    } else {
      sendLobby(room);
      // if everyone disconnected mid-run, keep the room for the reconnect window;
      // cleanup interval ends it after the window expires.
    }
    room = null; player = null;
  };
}
function removePlayer(room, player, voluntary) {
  if (!room.players.has(player.id)) return;
  room.players.delete(player.id);
  if (room.hostId === player.id) {
    const rest = roomPlayers(room);
    room.hostId = rest.length ? rest[0].id : null;
  }
  if (room.players.size === 0) {
    if (room.timer) { clearInterval(room.timer); room.timer = null; }
    rooms.delete(room.code);
    return;
  }
  if (room.state === 'playing') checkWipe(room);
  sendLobby(room);
}
// periodic cleanup: expired reconnects, empty/stale rooms
setInterval(() => {
  try {
    const now = Date.now();
    for (const room of [...rooms.values()]) {
      for (const p of [...room.players.values()]) {
        if (!p.connected && p.disconnectAt && now - p.disconnectAt > RECONNECT_MS) {
          removePlayer(room, p, false);
        }
      }
      if (!rooms.has(room.code)) continue;
      const anyoneConnected = roomPlayers(room).some((p) => p.connected);
      if (!anyoneConnected) {
        // Delete only after every member has been gone for the full
        // reconnect window (based on disconnect time, not room age).
        const lastGone = Math.max(0, ...roomPlayers(room).map((p) => p.disconnectAt || 0));
        const expired = room.players.size === 0 || (lastGone > 0 && now - lastGone > RECONNECT_MS);
        if (expired) {
          if (room.timer) { clearInterval(room.timer); room.timer = null; }
          rooms.delete(room.code);
        }
      }
    }
  } catch (e) { console.error('cleanup error', e); }
}, 5000);

// ---------- test-only debug hooks (enabled with DOT_DUNGEON_TEST=1) ----------
function handleDebug(room, player, msg) {
  if (room.state !== 'playing') return;
  switch (msg.action) {
    case 'gotoFloor': {
      const floor = Math.round(clamp(msg.floor, 1, 5));
      setupFloor(room, floor);
      break;
    }
    case 'teleportStairs':
      if (room.stairs) for (const p of roomPlayers(room)) { p.x = room.stairs.x; p.y = room.stairs.y; }
      break;
    case 'teleportChest': {
      const chest = room.chests.find((c) => !c.opened);
      if (chest) { player.x = chest.x; player.y = chest.y + 0.6; }
      break;
    }
    case 'teleportPortal':
      if (room.portal) { player.x = room.portal.x; player.y = room.portal.y; }
      break;
    case 'killBoss': {
      const boss = room.enemies.find((e) => e.type === 'boss');
      if (boss) damageEnemy(room, boss, 100000, player);
      break;
    }
    case 'hurtSelf':
      player.dodgeT = 0;
      damagePlayer(room, player, clamp(msg.amount, 0, 100000));
      break;
    case 'giveGold':
      room.loot.gold = Math.min(999999999, room.loot.gold + Math.round(clamp(msg.amount, 0, 1000000)));
      break;
    case 'spawnEnemy': {
      const type = ENEMY_TYPES[msg.enemyType] ? msg.enemyType : 'slime';
      const e = spawnEnemy(room, type, player.x + 0.4, player.y);
      e.awake = true;
      break;
    }
    case 'killAllEnemies':
      for (const e of room.enemies.slice()) if (!e.dead) damageEnemy(room, e, 100000, player);
      break;
    case 'teleportSelfStairs':
      if (room.stairs) { player.x = room.stairs.x; player.y = room.stairs.y; }
      break;
    case 'state':
      player.ws.send({ type: 'debugState', floor: room.floor, state: room.state, enemies: room.enemies.length, lootGold: room.loot.gold, portal: !!room.portal });
      break;
    default:
      break;
  }
}

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`dot-dungeon listening on http://localhost:${PORT}${TEST_MODE ? ' (TEST MODE)' : ''}`);
  });
}
module.exports = { server, rooms, generateDungeon, CLASSES };
