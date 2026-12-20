'use strict';
/* ドットダンジョン client: Canvas 2D isometric pixel-art rendering.
   All sprites are original pixel maps defined below. Server is authoritative. */

// ---------------- save data (robust against corrupted localStorage) ----------------
const SAVE_KEY = 'dot-dungeon-save-v1';
function defaultSave() { return { gold: 0, weapon: null, armor: null, inventory: [], appliedRuns: [] }; }
function sanitizeItem(it) {
  if (!it || typeof it !== 'object') return null;
  if (it.kind !== 'weapon' && it.kind !== 'armor') return null;
  const num = (v, hi) => { v = Number(v); return Number.isFinite(v) ? Math.max(0, Math.min(hi, Math.round(v))) : 0; };
  return {
    id: num(it.id, 1e12) || Math.floor(Math.random() * 1e9),
    kind: it.kind,
    name: String(it.name || '装備').replace(/[<>&"'`]/g, '').slice(0, 30) || '装備',
    rarity: String(it.rarity || 'common').slice(0, 12),
    rarityName: String(it.rarityName || '').slice(0, 12),
    color: /^#[0-9a-fA-F]{6}$/.test(it.color || '') ? it.color : '#c8d2dc',
    atk: num(it.atk, 60), def: num(it.def, 30),
  };
}
function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return defaultSave();
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return defaultSave();
    const gold = Number(data.gold);
    return {
      gold: Number.isFinite(gold) ? Math.max(0, Math.min(999999999, Math.floor(gold))) : 0,
      weapon: sanitizeItem(data.weapon),
      armor: sanitizeItem(data.armor),
      inventory: Array.isArray(data.inventory) ? data.inventory.map(sanitizeItem).filter(Boolean).slice(0, 40) : [],
      appliedRuns: Array.isArray(data.appliedRuns) ? data.appliedRuns.slice(-20).map(String) : [],
    };
  } catch (e) {
    return defaultSave();
  }
}
let save = loadSave();
function persistSave() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* storage full/blocked: keep playing */ }
}
function equipStats() {
  return {
    atk: (save.weapon ? save.weapon.atk : 0) + (save.armor ? save.armor.atk : 0),
    def: (save.weapon ? save.weapon.def : 0) + (save.armor ? save.armor.def : 0),
  };
}

// ---------------- pixel sprites (original) ----------------
const SPRITES = {
  knight: {
    palette: { h: '#c8d2dc', H: '#8fa3b5', s: '#f2c79b', e: '#22262e', a: '#3d6fb4', A: '#2c5288', g: '#ffd166', b: '#6b4a2f', l: '#39424f', r: '#c0392b' },
    map: [
      '.....rrrr.....',
      '....hhhhhh....',
      '...hhhhhhhh...',
      '...HssssssH...',
      '...sseesse....',
      '....ssssss....',
      '..aaaaaaaaaa..',
      '.aaaggggggaaa.',
      '.aAaggggggaAa.',
      '.aaabbbbbbaaa.',
      '..aall..llaa..',
      '....ll..ll....',
      '....ll..ll....',
      '...bbb..bbb...',
    ],
  },
  mage: {
    palette: { h: '#6c4ab0', H: '#52367f', s: '#f2c79b', e: '#22262e', a: '#7b5cc9', A: '#5b439c', g: '#ffd166', b: '#4a3566', l: '#39424f', w: '#e8e4f5' },
    map: [
      '......hh......',
      '.....hhhh.....',
      '....hhhhhh....',
      '..hhhhhhhhhh..',
      '...wwssssww...',
      '...wsseessw...',
      '....ssssss....',
      '..aaaaaaaaaa..',
      '.aaaggggggaaa.',
      '.aAaaaaaaaAa..',
      '..aaaaaaaaaa..',
      '..aaa....aaa..',
      '..aa......aa..',
      '.bbb......bbb.',
    ],
  },
  archer: {
    palette: { h: '#3e7d4e', H: '#2c5c39', s: '#e8b088', e: '#22262e', a: '#4e9a5f', A: '#38704a', g: '#c9a86a', b: '#6b4a2f', l: '#4a4038', r: '#a8542f' },
    map: [
      '....hhhhhh....',
      '...hhhhhhhh...',
      '...hrssssh....',
      '...sseesse....',
      '....ssssss....',
      '..aaaaaaaaaa..',
      '.aaaggggggaaa.',
      '.aAaggggggaAa.',
      '.aaabbbbbbaaa.',
      '..aall..llaa..',
      '....ll..ll....',
      '....ll..ll....',
      '...bbb..bbb...',
      '..............',
    ],
  },
  healer: {
    palette: { h: '#f5f0e6', H: '#d8cdb4', s: '#f2c79b', e: '#22262e', a: '#e8e0cc', A: '#c9bc9c', g: '#ffd166', b: '#8a7a5c', l: '#6b6250', p: '#f2a7c3', G: '#3ecf6e' },
    map: [
      '....hhhhhh....',
      '...hhhhhhhh...',
      '...hpssssh....',
      '...sseesse....',
      '....ssssss....',
      '..aaaaaaaaaa..',
      '.aaaaggGgaaaa.',
      '.aAaagGGgaAa..',
      '.aaabbbbbbaaa.',
      '..aaaaaaaaaa..',
      '..aaa....aaa..',
      '..aa......aa..',
      '.bbb......bbb.',
      '..............',
    ],
  },
  slime: {
    palette: { g: '#4ecb71', G: '#35a356', l: '#9be8b0', e: '#1d3325', w: '#ffffff' },
    map: [
      '..............',
      '..............',
      '..............',
      '.....gggg.....',
      '...gggggggg...',
      '..gglggggggg..',
      '..glgggggggg..',
      '.gggggggggggg.',
      '.ggeeeggeeeg..',
      '.gggggggggggg.',
      '.GGggggggggGG.',
      '..GGGGGGGGGG..',
      '..............',
      '..............',
    ],
  },
  skeleton: {
    palette: { w: '#e8e4d8', W: '#b8b2a2', e: '#1a1a22', r: '#e5484d', a: '#5a5f6e' },
    map: [
      '....wwwwww....',
      '...wwwwwwww...',
      '...weewweew...',
      '...wwwrrwww...',
      '....w.w.w.....',
      '.....wwww.....',
      '..w.wwwwww.w..',
      '.w..w.ww.w..w.',
      '....wwwwww....',
      '.....aaaa.....',
      '....ww..ww....',
      '....w....w....',
      '...ww....ww...',
      '..............',
    ],
  },
  bat: {
    palette: { p: '#7b5cc9', P: '#5b439c', e: '#ffd166', s: '#f2c79b' },
    map: [
      '..............',
      '.pp........pp.',
      '.ppp..pp..ppp.',
      '.pppppppppppp.',
      '..ppppeepppp..',
      '...pppppppp...',
      '....ppsspp....',
      '.....pppp.....',
      '......pp......',
      '..............',
      '..............',
      '..............',
      '..............',
      '..............',
    ],
  },
  goblin: {
    palette: { g: '#6aa84f', G: '#4e7d39', s: '#8fce6e', e: '#22262e', a: '#8a6a45', b: '#5c4630', y: '#ffd166' },
    map: [
      '.gg........gg.',
      '..gggggggggg..',
      '...ssssssss...',
      '...sseesse....',
      '....ssyyss....',
      '..aaaaaaaaaa..',
      '.aaabbbbbbaaa.',
      '.aAaaaaaaaaAa.',
      '..aall..llaa..',
      '....ll..ll....',
      '....ll..ll....',
      '...bbb..bbb...',
      '..............',
      '..............',
    ],
  },
  statue: {
    palette: { s: '#8fa3b5', S: '#67798c', d: '#4a5a6a', e: '#55d6f5', g: '#3e7d4e' },
    map: [
      '...ssssssss...',
      '..ssssssssss..',
      '..sseeessees..',
      '..ssssssssss..',
      '...ssddddss...',
      '.ssssssssssss.',
      '.sSssggggssSs.',
      '.sSssssssssSs.',
      '.ssddddddddss.',
      '..ssssssssss..',
      '..sss....sss..',
      '..ss......ss..',
      '.dddd....dddd.',
      '..............',
    ],
  },
  boss: {
    palette: { w: '#e8e4d8', W: '#b8b2a2', e: '#e5484d', g: '#ffd166', a: '#3a3f52', r: '#8e2f3c' },
    map: [
      '..g..gggg..g..',
      '..gggggggggg..',
      '...wwwwwwww...',
      '...weewweew...',
      '...wwwwwwww...',
      '....w.ww.w....',
      '..aaaaaaaaaa..',
      '.aarrgggggrraa',
      '.aarrrrrrrraa.',
      '.aabbbbbbbbaa.',
      '..aall..llaa..',
      '....ll..ll....',
      '....ll..ll....',
      '...bbb..bbb...',
    ],
  },
};
const spriteCache = new Map();
function getSprite(name) {
  if (spriteCache.has(name)) return spriteCache.get(name);
  const def = SPRITES[name] || SPRITES.slime;
  const rows = def.map;
  const w = Math.max(...rows.map((r) => r.length));
  const h = rows.length;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const col = def.palette[row[x]];
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.fillRect(x, y, 1, 1);
    }
  });
  spriteCache.set(name, c);
  return c;
}

// ---------------- state ----------------
const CLASSES = {
  knight: { name: '騎士', desc: '近接と盾。前衛で味方を守る。HP高い' },
  mage: { name: '魔法使い', desc: '範囲魔法でまとめて攻撃。HP低い' },
  archer: { name: '弓使い', desc: '遠距離攻撃。罠が見える' },
  healer: { name: '回復役', desc: '味方を回復。救助が速い' },
};
let ws = null;
let myId = null, roomCode = null, myToken = null, isHost = false;
let selectedClass = 'knight';
let lobbyPlayers = [];
let gameState = 'title'; // title | lobby | playing | result
let mapData = null; // {w,h,tiles:Uint8Array,floor}
let snapshot = null;
let lastSnapshotT = 0;
let explored = new Set();
let renderPos = new Map(); // id -> {x,y} smoothed
let particles = [];
let floaters = [];
let effects = [];
let camera = { x: 23, y: 23 };
let pendingSolo = false;
let reconnectTimer = null;
// declared early: showView('title') during init calls updateTouchUI()
const isTouchDevice = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
let muted = false;
let audioCtx = null;

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const ctx = canvas.getContext('2d');
const minimap = $('minimap');
const mmCtx = minimap.getContext('2d');
let viewW = 0, viewH = 0, dpr = 1;
function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  viewW = window.innerWidth; viewH = window.innerHeight;
  canvas.width = Math.round(viewW * dpr);
  canvas.height = Math.round(viewH * dpr);
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 120));
resize();

// ---------------- UI ----------------
function buildClassSelect(containerId) {
  const box = $(containerId);
  box.innerHTML = '';
  for (const [id, c] of Object.entries(CLASSES)) {
    const btn = document.createElement('button');
    btn.className = 'class-card' + (id === selectedClass ? ' selected' : '');
    btn.dataset.cls = id;
    btn.innerHTML = `<div class="cname">${c.name}</div><div class="cdesc">${c.desc}</div>`;
    btn.addEventListener('click', () => {
      selectedClass = id;
      document.querySelectorAll('.class-card').forEach((el) => {
        el.classList.toggle('selected', el.dataset.cls === id);
      });
      if (gameState === 'lobby') send({ type: 'class', cls: id });
      playTone(660, 0.06, 'sine', 0.04);
    });
    box.appendChild(btn);
  }
}
function itemLabel(it) {
  if (!it) return 'なし';
  const stats = [it.atk ? `攻撃+${it.atk}` : '', it.def ? `防御+${it.def}` : ''].filter(Boolean).join(' ');
  return `${it.name}（${stats}）`;
}
function refreshEquipUI() {
  $('equip-summary').innerHTML =
    `所持金 ${save.gold.toLocaleString()} ゴールド<br>` +
    `武器: <span style="color:${save.weapon ? save.weapon.color : '#9aaab8'}">${itemLabel(save.weapon)}</span><br>` +
    `防具: <span style="color:${save.armor ? save.armor.color : '#9aaab8'}">${itemLabel(save.armor)}</span>`;
  const inv = $('inventory');
  inv.innerHTML = '';
  for (const it of save.inventory) {
    const btn = document.createElement('button');
    const equipped = (it.kind === 'weapon' && save.weapon && save.weapon.id === it.id) ||
                     (it.kind === 'armor' && save.armor && save.armor.id === it.id);
    btn.className = 'inv-item' + (equipped ? ' equipped' : '');
    btn.style.color = it.color;
    btn.textContent = (equipped ? '装備中 ' : '') + itemLabel(it);
    btn.addEventListener('click', () => {
      if (it.kind === 'weapon') save.weapon = it; else save.armor = it;
      persistSave();
      refreshEquipUI();
      if (gameState === 'lobby') send({ type: 'equip', equip: equipStats() });
    });
    inv.appendChild(btn);
  }
}
function showView(name) {
  gameState = name;
  $('view-title').classList.toggle('hidden', name !== 'title');
  $('view-lobby').classList.toggle('hidden', name !== 'lobby');
  $('view-result').classList.toggle('hidden', name !== 'result');
  $('overlay').classList.toggle('hidden', name === 'playing');
  $('hud').classList.toggle('hidden', name !== 'playing');
  document.body.classList.toggle('playing', name === 'playing');
  updateTouchUI();
}
function toast(text) {
  const box = $('toast');
  const el = document.createElement('div');
  el.className = 'toast-item';
  el.textContent = text;
  box.appendChild(el);
  while (box.children.length > 3) box.removeChild(box.firstChild);
  setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 3600);
}
function renderLobby() {
  $('room-code').textContent = roomCode || '------';
  const list = $('member-list');
  list.innerHTML = '';
  for (const p of lobbyPlayers) {
    const li = document.createElement('li');
    const left = document.createElement('span');
    left.textContent = p.name + (p.id === myId ? '（あなた）' : '') + (p.connected ? '' : '（切断中）');
    const right = document.createElement('span');
    right.className = 'cls';
    right.textContent = (CLASSES[p.cls] ? CLASSES[p.cls].name : p.cls);
    li.appendChild(left); li.appendChild(right);
    list.appendChild(li);
  }
  $('btn-start').disabled = !isHost;
  $('lobby-note').textContent = isHost
    ? 'コードを友達に伝えて集まったら出発しよう（1人でもOK）'
    : 'ホストの開始を待っているよ';
}

// ---------------- sound (tiny synth) ----------------
function playTone(freq, dur, type, vol) {
  if (muted) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type || 'square';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol || 0.05, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + dur);
  } catch (e) { /* audio unavailable */ }
}
$('btn-mute').addEventListener('click', () => {
  muted = !muted;
  $('btn-mute').textContent = muted ? '🔇' : '🔊';
});

// ---------------- networking ----------------
function send(obj) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    try { ws.send(JSON.stringify(obj)); } catch (e) { /* ignore */ }
  }
}
function connect(onOpen) {
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
    if (onOpen && ws.readyState === WebSocket.OPEN) onOpen();
    else if (onOpen) ws.addEventListener('open', onOpen, { once: true });
    return;
  }
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${proto}//${location.host}`);
  ws.addEventListener('open', () => { if (onOpen) onOpen(); });
  ws.addEventListener('message', (ev) => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch (e) { return; }
    try { handleMessage(msg); } catch (e) { console.error('message handling error', e); }
  });
  ws.addEventListener('close', () => {
    if (gameState === 'playing') {
      toast('接続が切れた。再接続を試みている…');
      scheduleReconnect();
    } else if (gameState === 'lobby') {
      scheduleReconnect();
    }
  });
  ws.addEventListener('error', () => { /* close handler follows */ });
}
function scheduleReconnect() {
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    const code = sessionStorage.getItem('dd-code');
    const token = sessionStorage.getItem('dd-token');
    if (!code || !token) return;
    ws = null;
    connect(() => send({ type: 'reconnect', code, token }));
  }, 1200);
}
function handleMessage(msg) {
  if (!msg || typeof msg.type !== 'string') return;
  switch (msg.type) {
    case 'joined': {
      myId = msg.you; roomCode = msg.code; myToken = msg.token; isHost = !!msg.host;
      try {
        sessionStorage.setItem('dd-code', roomCode);
        sessionStorage.setItem('dd-token', myToken);
      } catch (e) { /* ignore */ }
      if (gameState !== 'playing') showView('lobby');
      renderLobby();
      if (pendingSolo && isHost) {
        pendingSolo = false;
        send({ type: 'start' });
      }
      break;
    }
    case 'lobby': {
      roomCode = msg.code;
      isHost = msg.hostId === myId;
      lobbyPlayers = Array.isArray(msg.players) ? msg.players : [];
      if (msg.state === 'lobby' && gameState !== 'title') showView('lobby');
      renderLobby();
      break;
    }
    case 'map': {
      const tiles = new Uint8Array(msg.w * msg.h);
      const str = String(msg.tiles || '');
      for (let i = 0; i < tiles.length && i < str.length; i++) tiles[i] = str[i] === '1' ? 1 : 0;
      mapData = { w: msg.w, h: msg.h, tiles, floor: msg.floor };
      predicted = null;
      visibleCache = { key: '', set: new Set() };
      explored = new Set();
      renderPos.clear();
      particles = []; floaters = []; effects = [];
      showView('playing');
      $('floor-label').textContent = msg.floor === 5 ? '最深部' : `地下${msg.floor}階`;
      playTone(392, 0.15, 'triangle', 0.06);
      break;
    }
    case 'state': {
      if (typeof msg.t === 'number' && msg.t < lastSnapshotT) return; // stale snapshot
      lastSnapshotT = msg.t || Date.now();
      snapshot = msg;
      if (gameState !== 'playing') showView('playing');
      processEvents(Array.isArray(msg.events) ? msg.events : []);
      updateHUD(msg);
      break;
    }
    case 'result': {
      applyResult(msg);
      break;
    }
    case 'error': {
      $('title-error').textContent = msg.text || 'エラーが起きた';
      if (gameState === 'lobby' || gameState === 'playing') toast(msg.text || 'エラー');
      // failed reconnect: forget stored session and return to title
      if (String(msg.text || '').includes('再接続')) {
        try { sessionStorage.removeItem('dd-code'); sessionStorage.removeItem('dd-token'); } catch (e) { /* ignore */ }
        if (gameState !== 'playing') {
          myId = null; roomCode = null; myToken = null;
          showView('title');
        }
      }
      break;
    }
    case 'left': {
      myId = null; roomCode = null; myToken = null; snapshot = null; mapData = null;
      try { sessionStorage.removeItem('dd-code'); sessionStorage.removeItem('dd-token'); } catch (e) { /* ignore */ }
      showView('title');
      refreshEquipUI();
      break;
    }
    default:
      break;
  }
}
function applyResult(msg) {
  const runKey = `${roomCode || 'room'}:${msg.runId}`;
  const already = save.appliedRuns.includes(runKey);
  let gainedGold = 0;
  const gainedItems = [];
  if (msg.success && !already) {
    gainedGold = Math.max(0, Math.min(999999999, Math.floor(Number(msg.gold) || 0)));
    save.gold = Math.min(999999999, save.gold + gainedGold);
    for (const raw of (Array.isArray(msg.items) ? msg.items : [])) {
      const it = sanitizeItem(raw);
      if (!it) continue;
      gainedItems.push(it);
      save.inventory.push(it);
      // auto-equip if clearly stronger
      if (it.kind === 'weapon' && (!save.weapon || it.atk > save.weapon.atk)) save.weapon = it;
      if (it.kind === 'armor' && (!save.armor || it.def > save.armor.def)) save.armor = it;
    }
    save.inventory = save.inventory.slice(-40);
    save.appliedRuns.push(runKey);
    save.appliedRuns = save.appliedRuns.slice(-20);
    persistSave();
  }
  $('result-title').textContent = msg.success ? '帰還した！' : '全滅…';
  $('result-reason').textContent = msg.reason || '';
  let html = '';
  if (msg.success) {
    html += `<div class="gold">+${gainedGold.toLocaleString()} ゴールド</div>`;
    if (gainedItems.length) {
      html += gainedItems.map((it) =>
        `<div style="color:${it.color}">${it.rarityName ? `[${it.rarityName}] ` : ''}${itemLabel(it)}</div>`).join('');
    } else {
      html += '<div>装備のドロップはなかった</div>';
    }
    html += `<div>所持金 ${save.gold.toLocaleString()} ゴールド</div>`;
  } else {
    html += '<div>この探索で集めた宝は失ってしまった。装備と所持金は残っているよ。</div>';
  }
  $('result-loot').innerHTML = html;
  snapshot = null;
  showView('result');
  playTone(msg.success ? 784 : 196, 0.35, 'triangle', 0.07);
  if (msg.success) setTimeout(() => playTone(988, 0.3, 'triangle', 0.06), 160);
}

// ---------------- title / lobby buttons ----------------
function playerName() {
  return ($('name-input').value || '').trim().slice(0, 12) || '冒険者';
}
$('btn-create').addEventListener('click', () => {
  $('title-error').textContent = '';
  pendingSolo = false;
  connect(() => send({ type: 'create', name: playerName(), cls: selectedClass, equip: equipStats() }));
});
$('btn-solo').addEventListener('click', () => {
  $('title-error').textContent = '';
  pendingSolo = true;
  connect(() => send({ type: 'create', name: playerName(), cls: selectedClass, equip: equipStats() }));
});
$('btn-join').addEventListener('click', () => {
  const code = ($('code-input').value || '').trim().toUpperCase();
  if (code.length !== 6) { $('title-error').textContent = '部屋コードは6文字だよ'; return; }
  $('title-error').textContent = '';
  pendingSolo = false;
  connect(() => send({ type: 'join', code, name: playerName(), cls: selectedClass, equip: equipStats() }));
});
$('code-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btn-join').click(); });
$('btn-start').addEventListener('click', () => send({ type: 'start' }));
$('btn-leave').addEventListener('click', () => send({ type: 'leave' }));
$('btn-result-lobby').addEventListener('click', () => {
  send({ type: 'returnLobby' });
  refreshEquipUI();
  showView('lobby');
});
$('btn-copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(roomCode || '');
    toast('部屋コードをコピーした');
  } catch (e) {
    toast(`部屋コード: ${roomCode}`);
  }
});
try {
  const savedName = localStorage.getItem('dd-name');
  if (savedName) $('name-input').value = savedName.slice(0, 12);
  $('name-input').addEventListener('change', () => {
    try { localStorage.setItem('dd-name', playerName()); } catch (e) { /* ignore */ }
  });
} catch (e) { /* ignore */ }
buildClassSelect('class-select');
buildClassSelect('class-select-lobby');
refreshEquipUI();
showView('title');
// auto-reconnect a stored session (e.g. after reload mid-run)
try {
  const code = sessionStorage.getItem('dd-code');
  const token = sessionStorage.getItem('dd-token');
  if (code && token) connect(() => send({ type: 'reconnect', code, token }));
} catch (e) { /* ignore */ }

// ---------------- input ----------------
const keys = new Set();
const input = { mx: 0, my: 0, aimx: 1, aimy: 0, attack: false, dodge: false, skill: false, interact: false, potion: false, autoAim: false };
let mouse = { x: 0, y: 0, down: false, seen: false };
let skillQueued = false;
let touchMove = { x: 0, y: 0, active: false };
const touchButtons = { attack: false, dodge: false, skill: false, act: false, potion: false };
function updateTouchUI() {
  $('touch-ui').classList.toggle('hidden', !(isTouchDevice && gameState === 'playing'));
}
window.addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  keys.add(e.code);
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => { keys.clear(); mouse.down = false; });
canvas.addEventListener('mousemove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.seen = true; });
canvas.addEventListener('mousedown', (e) => {
  if (gameState !== 'playing') return;
  if (e.button === 0) mouse.down = true;
  if (e.button === 2) skillQueued = true;
});
window.addEventListener('mouseup', (e) => { if (e.button === 0) mouse.down = false; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// virtual stick (registered once)
(function setupStick() {
  const base = $('stick-base');
  const knob = $('stick-knob');
  let stickId = null;
  let origin = null; // floating stick: origin follows where the thumb lands
  function setKnob(dx, dy) {
    knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  }
  function start(t) {
    stickId = t.identifier;
    origin = { x: t.clientX, y: t.clientY };
    const r = base.offsetWidth / 2;
    base.style.left = `${Math.max(4, Math.min(viewW - base.offsetWidth - 4, t.clientX - r))}px`;
    base.style.top = `${Math.max(4, Math.min(viewH - base.offsetHeight - 4, t.clientY - r))}px`;
    base.style.bottom = 'auto';
    move(t);
  }
  base.addEventListener('touchstart', (e) => {
    e.preventDefault();
    start(e.changedTouches[0]);
  }, { passive: false });
  // touching anywhere on the left side of the screen starts the stick there
  canvas.addEventListener('touchstart', (e) => {
    if (gameState !== 'playing' || stickId !== null) return;
    const t = e.changedTouches[0];
    if (t.clientX > viewW * 0.55) return;
    e.preventDefault();
    start(t);
  }, { passive: false });
  window.addEventListener('touchmove', (e) => {
    if (stickId === null) return;
    for (const t of e.changedTouches) if (t.identifier === stickId) { e.preventDefault(); move(t); }
  }, { passive: false });
  const end = (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === stickId) {
        stickId = null;
        origin = null;
        touchMove = { x: 0, y: 0, active: false };
        setKnob(0, 0);
        base.style.left = '';
        base.style.top = '';
        base.style.bottom = '';
      }
    }
  };
  window.addEventListener('touchend', end);
  window.addEventListener('touchcancel', end);
  function move(t) {
    const rect = base.getBoundingClientRect();
    const cx = origin ? origin.x : rect.left + rect.width / 2;
    const cy = origin ? origin.y : rect.top + rect.height / 2;
    let dx = t.clientX - cx;
    let dy = t.clientY - cy;
    const len = Math.hypot(dx, dy);
    const max = rect.width / 2 - 8;
    if (len > max) { dx = dx / len * max; dy = dy / len * max; }
    setKnob(dx, dy);
    // small deadzone + boosted magnitude so movement starts immediately
    const mag = Math.min(1, (len / max) * 1.35);
    const dlen = Math.hypot(dx, dy);
    const inv = dlen > 0.001 ? mag / dlen : 0;
    touchMove = { x: dx * inv, y: dy * inv, active: len > 3 };
  }
})();
function bindTouchButton(id, key) {
  const el = $(id);
  const on = (e) => { e.preventDefault(); touchButtons[key] = true; el.classList.add('pressed'); sendInputNow(); };
  const off = (e) => { e.preventDefault(); touchButtons[key] = false; el.classList.remove('pressed'); };
  el.addEventListener('touchstart', on, { passive: false });
  el.addEventListener('touchend', off, { passive: false });
  el.addEventListener('touchcancel', off, { passive: false });
  el.addEventListener('mousedown', on);
  el.addEventListener('mouseup', off);
  el.addEventListener('mouseleave', off);
}
bindTouchButton('btn-attack', 'attack');
bindTouchButton('btn-dodge', 'dodge');
bindTouchButton('btn-skill', 'skill');
bindTouchButton('btn-act', 'act');
bindTouchButton('btn-potion', 'potion');

function myPlayer() {
  if (!snapshot || !Array.isArray(snapshot.players)) return null;
  return snapshot.players.find((p) => p.id === myId) || null;
}
function computeInput() {
  let mx = 0, my = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) my -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) my += 1;
  if (touchMove.active) { mx = touchMove.x; my = touchMove.y; }
  input.mx = mx; input.my = my;
  input.attack = mouse.down || touchButtons.attack;
  input.dodge = keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('Space') || touchButtons.dodge;
  input.skill = keys.has('KeyF') || touchButtons.skill || skillQueued;
  skillQueued = false;
  input.interact = keys.has('KeyE') || touchButtons.act;
  input.potion = keys.has('KeyQ') || touchButtons.potion;

  const me = myPlayer();
  if (isTouchDevice && !mouse.seen) {
    // attack in the direction the character is facing (= last move dir);
    // no auto-aim override toward the nearest enemy
    input.autoAim = false;
    if (mx !== 0 || my !== 0) {
      // screen move dir -> world dir
      let wx = (mx / 32 + my / 16) / 2;
      let wy = (my / 16 - mx / 32) / 2;
      const l = Math.hypot(wx, wy) || 1;
      input.aimx = wx / l; input.aimy = wy / l;
    }
  } else {
    input.autoAim = false;
    // mouse offset from screen center -> world aim direction (iso inverse)
    const dx = mouse.x - viewW / 2;
    const dy = mouse.y - viewH / 2;
    if (Math.hypot(dx, dy) > 12) {
      let wx = (dx / 32 + dy / 16) / 2;
      let wy = (dy / 16 - dx / 32) / 2;
      const l = Math.hypot(wx, wy) || 1;
      input.aimx = wx / l; input.aimy = wy / l;
    }
  }
}
function sendInputNow() {
  if (gameState !== 'playing') return;
  try {
    computeInput();
    send({
      type: 'input', mx: input.mx, my: input.my, aimx: input.aimx, aimy: input.aimy,
      attack: input.attack, dodge: input.dodge, skill: input.skill,
      interact: input.interact, potion: input.potion, autoAim: input.autoAim,
    });
    input.skill = false;
  } catch (e) { console.error('input error', e); }
}
setInterval(sendInputNow, 33);

// ---------------- HUD & events ----------------
function updateHUD(msg) {
  try {
    $('loot-label').textContent = `💰 ${Number(msg.lootGold || 0).toLocaleString()}${msg.lootItems ? ` ・ 装備×${msg.lootItems}` : ''}`;
    $('floor-label').textContent = msg.floor === 5 ? '最深部' : `地下${msg.floor}階`;
    const me = myPlayer();
    if (me) {
      const frac = Math.max(0, Math.min(1, me.hp / Math.max(1, me.maxHp)));
      const bar = $('my-hp');
      bar.style.width = `${frac * 100}%`;
      bar.classList.toggle('low', frac < 0.3);
      $('my-hp-text').textContent = me.dead ? '力尽きた' : me.downed ? `救助待ち ${Math.max(0, me.bleed)}秒` : `${me.hp} / ${me.maxHp}`;
      $('potion-label').textContent = `🧪×${me.potions}`;
      const skill = $('skill-label');
      if (me.skillCd > 0) { skill.textContent = `スキル ${me.skillCd.toFixed(0)}`; skill.classList.remove('ready'); }
      else { skill.textContent = 'スキル OK'; skill.classList.add('ready'); }
      $('downed-banner').classList.toggle('hidden', !me.downed);
    }
    const party = $('party');
    const players = Array.isArray(msg.players) ? msg.players : [];
    party.innerHTML = players.map((p) => {
      const frac = Math.max(0, Math.min(1, p.hp / Math.max(1, p.maxHp))) * 100;
      const cls = p.dead ? 'dead' : p.downed ? 'downed' : '';
      const label = `${escapeHtml(p.name)}（${CLASSES[p.cls] ? CLASSES[p.cls].name : ''}）${p.connected ? '' : ' 切断中'}${p.downed ? ' 救助待ち' : ''}`;
      return `<div class="party-row ${cls}">${label}<div class="bar"><div style="width:${frac}%"></div></div></div>`;
    }).join('');
    if (msg.boss) {
      $('boss-bar').classList.remove('hidden');
      $('boss-hp').style.width = `${Math.max(0, Math.min(100, msg.boss.hp / Math.max(1, msg.boss.maxHp) * 100))}%`;
    } else {
      $('boss-bar').classList.add('hidden');
    }
    updateInteractPrompt(msg, me);
  } catch (e) { console.error('hud error', e); }
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function updateInteractPrompt(msg, me) {
  const el = $('interact-prompt');
  if (!me || me.dead || me.downed) { el.classList.add('hidden'); return; }
  const near = (pt, r) => pt && Math.hypot(me.x - pt.x, me.y - pt.y) <= r;
  let text = null;
  const downedAlly = (msg.players || []).find((p) => p.id !== myId && p.downed && Math.hypot(me.x - p.x, me.y - p.y) <= 1.5);
  if (downedAlly) text = isTouchDevice ? '「調べる」長押しで救助' : 'E長押しで救助';
  else if ((msg.chests || []).some((c) => !c.opened && near(c, 1.5))) text = isTouchDevice ? '「調べる」で宝箱を開ける' : 'Eで宝箱を開ける';
  else if (near(msg.portal, 1.8)) text = isTouchDevice ? '「調べる」で帰還する' : 'Eで帰還する';
  else if (near(msg.stairs, 1.8)) text = isTouchDevice ? '全員集まって「調べる」で階段を降りる' : '全員集まってEで階段を降りる';
  else if (near(msg.entrance, 1.8)) text = isTouchDevice ? '全員集まって「調べる」で帰還' : '全員集まってEで帰還';
  else if (msg.fountain && !msg.fountain.used && near(msg.fountain, 1.6)) text = isTouchDevice ? '「調べる」で泉の水を飲む' : 'Eで泉の水を飲む';
  if (text) { el.textContent = text; el.classList.remove('hidden'); }
  else el.classList.add('hidden');
}
function processEvents(events) {
  for (const ev of events) {
    if (!ev || typeof ev.kind !== 'string') continue;
    switch (ev.kind) {
      case 'message': toast(String(ev.text || '')); break;
      case 'hit':
        floaters.push({ x: ev.x, y: ev.y, text: String(ev.dmg), color: ev.target === 'player' ? '#ff8589' : '#ffe08a', t: 0 });
        spawnParticles(ev.x, ev.y, ev.target === 'player' ? '#ff6b6b' : '#ffd166', 5, 1.6);
        playTone(ev.target === 'player' ? 160 : 520, 0.05, 'square', 0.025);
        break;
      case 'slash': effects.push({ kind: 'slash', x: ev.x, y: ev.y, ang: ev.ang, t: 0 }); playTone(880, 0.06, 'sawtooth', 0.02); break;
      case 'eslash': effects.push({ kind: 'slash', x: ev.x, y: ev.y, ang: ev.ang, t: 0, enemy: true }); break;
      case 'explosion': effects.push({ kind: 'boom', x: ev.x, y: ev.y, r: ev.r || 1.7, t: 0 }); spawnParticles(ev.x, ev.y, '#ff9f43', 22, 3); playTone(120, 0.25, 'sawtooth', 0.06); break;
      case 'meteor': effects.push({ kind: 'boom', x: ev.x, y: ev.y, r: ev.r || 2.5, t: 0, big: true }); spawnParticles(ev.x, ev.y, '#b78cff', 34, 3.6); playTone(90, 0.4, 'sawtooth', 0.08); break;
      case 'slamwarn': effects.push({ kind: 'warn', x: ev.x, y: ev.y, r: ev.r || 2.6, t: 0 }); break;
      case 'slam': effects.push({ kind: 'boom', x: ev.x, y: ev.y, r: ev.r || 2.6, t: 0, big: true }); spawnParticles(ev.x, ev.y, '#c8d2dc', 26, 3); playTone(70, 0.35, 'square', 0.08); break;
      case 'heal': floaters.push({ x: ev.x, y: ev.y, text: `+${ev.amount}`, color: '#6ee7a0', t: 0 }); spawnParticles(ev.x, ev.y, '#6ee7a0', 8, 1.2); break;
      case 'healwave': effects.push({ kind: 'ring', x: ev.x, y: ev.y, r: ev.r || 3, t: 0, color: '#6ee7a0' }); playTone(990, 0.2, 'sine', 0.05); break;
      case 'shield': effects.push({ kind: 'ring', x: ev.x, y: ev.y, r: 1.1, t: 0, color: '#55d6f5' }); playTone(440, 0.15, 'triangle', 0.05); break;
      case 'death': spawnParticles(ev.x, ev.y, '#e8e4d8', 16, 2.4); playTone(240, 0.18, 'square', 0.04); break;
      case 'gold': floaters.push({ x: ev.x, y: ev.y, text: `+${ev.amount}G`, color: '#ffd166', t: 0 }); playTone(1320, 0.07, 'sine', 0.035); break;
      case 'chest': spawnParticles(ev.x, ev.y, '#ffd166', 24, 2.6); playTone(1046, 0.25, 'triangle', 0.06); break;
      case 'item': if (ev.item) toast(`${ev.item.name}を手に入れた`); break;
      case 'down': spawnParticles(ev.x, ev.y, '#ff6b6b', 18, 2.4); playTone(196, 0.4, 'sawtooth', 0.06); break;
      case 'revive': spawnParticles(ev.x, ev.y, '#6ee7a0', 20, 2.2); playTone(784, 0.25, 'sine', 0.06); break;
      case 'spike': effects.push({ kind: 'spike', x: ev.x, y: ev.y, t: 0 }); playTone(700, 0.08, 'square', 0.04); break;
      case 'bossdown': spawnParticles(ev.x, ev.y, '#ffd166', 60, 4); break;
      case 'dodge': spawnParticles(ev.x, ev.y, '#9aaab8', 6, 1.2); break;
      case 'shoot': playTone(1150, 0.05, 'sine', 0.02); break;
      default: break;
    }
  }
}
function spawnParticles(x, y, color, count, speed) {
  for (let i = 0; i < count; i++) {
    const ang = Math.random() * Math.PI * 2;
    const sp = (0.4 + Math.random() * 0.6) * speed;
    particles.push({
      x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
      z: Math.random() * 0.4, vz: 1 + Math.random() * 1.6,
      color, t: 0, life: 0.45 + Math.random() * 0.4, size: 2 + Math.random() * 3,
    });
  }
  if (particles.length > 500) particles.splice(0, particles.length - 500);
}

// ---------------- rendering ----------------
const TILE_W = 64, TILE_H = 32;
function zoomLevel() {
  // wider field of view, especially on portrait phones
  return Math.max(0.5, Math.min(1.0, Math.min(viewW / 1180, viewH / 820)));
}
function project(x, y, z) {
  const zoom = zoomLevel();
  return {
    x: viewW / 2 + ((x - y) - (camera.x - camera.y)) * (TILE_W / 2) * zoom,
    y: viewH / 2 + ((x + y) - (camera.x + camera.y)) * (TILE_H / 2) * zoom - (z || 0) * 34 * zoom,
  };
}
function tileHash(x, y) {
  let h = (x * 374761393 + y * 668265263) ^ 0x5bf03635;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}
const whiteSpriteCache = new Map();
function getWhiteSprite(name) {
  if (whiteSpriteCache.has(name)) return whiteSpriteCache.get(name);
  const src = getSprite(name);
  const c = document.createElement('canvas');
  c.width = src.width; c.height = src.height;
  const g = c.getContext('2d');
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, c.width, c.height);
  whiteSpriteCache.set(name, c);
  return c;
}
// local prediction for own character so movement reacts immediately
// instead of waiting for the server round-trip
let predicted = null;
const CLASS_SPEED = { knight: 3.5, mage: 3.35, archer: 3.7, healer: 3.55 };
function canStand(x, y) {
  if (!mapData) return true;
  const r = 0.26;
  for (const [ox, oy] of [[-r, -r], [r, -r], [-r, r], [r, r]]) {
    const tx = Math.floor(x + ox), ty = Math.floor(y + oy);
    if (tx < 0 || ty < 0 || tx >= mapData.w || ty >= mapData.h) return false;
    if (mapData.tiles[ty * mapData.w + tx] !== 1) return false;
  }
  return true;
}
function updatePrediction(dt) {
  const me = myPlayer();
  if (!me || me.dead || me.downed || gameState !== 'playing') { predicted = null; return; }
  if (!predicted || Math.hypot(me.x - predicted.x, me.y - predicted.y) > 2.5) {
    predicted = { x: me.x, y: me.y };
  }
  let mx = 0, my = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) my -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) my += 1;
  if (touchMove.active) { mx = touchMove.x; my = touchMove.y; }
  const mLen = Math.hypot(mx, my);
  if (mLen > 0.12) {
    let wx = (mx / 32 + my / 16) / 2;
    let wy = (my / 16 - mx / 32) / 2;
    const wLen = Math.hypot(wx, wy) || 1;
    wx /= wLen; wy /= wLen;
    const speed = (CLASS_SPEED[me.cls] || 3.15) * (me.shield ? 0.55 : 1) * Math.min(1, mLen);
    const nx = predicted.x + wx * speed * dt;
    const ny = predicted.y + wy * speed * dt;
    if (canStand(nx, predicted.y)) predicted.x = nx;
    if (canStand(predicted.x, ny)) predicted.y = ny;
    // gentle reconciliation toward the authoritative position
    const k = 1 - Math.exp(-dt * 1.2);
    predicted.x += (me.x - predicted.x) * k;
    predicted.y += (me.y - predicted.y) * k;
  } else {
    const k = 1 - Math.exp(-dt * 12);
    predicted.x += (me.x - predicted.x) * k;
    predicted.y += (me.y - predicted.y) * k;
  }
}
function smoothedPos(kind, id, x, y, dt) {
  const key = kind + ':' + id;
  let cur = renderPos.get(key);
  if (!cur) { cur = { x, y }; renderPos.set(key, cur); }
  const k = 1 - Math.exp(-dt * 20);
  cur.x += (x - cur.x) * k;
  cur.y += (y - cur.y) * k;
  if (Math.hypot(x - cur.x, y - cur.y) > 6) { cur.x = x; cur.y = y; }
  return cur;
}
function diamond(cx, cy, w, h) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - h / 2);
  ctx.lineTo(cx + w / 2, cy);
  ctx.lineTo(cx, cy + h / 2);
  ctx.lineTo(cx - w / 2, cy);
  ctx.closePath();
}
const darknessCanvas = document.createElement('canvas');
let lastFrame = performance.now();
let elapsed = 0;

// ?debug=1 shows an on-screen diagnostic overlay (render errors, state)
const DEBUG = /[?&]debug=1/.test(location.search || '');
let debugEl = null, frameCount = 0, drawOkCount = 0, lastRenderError = '';
if (DEBUG) {
  debugEl = document.createElement('div');
  debugEl.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99;background:rgba(0,0,0,.82);color:#9fe8ff;' +
    'font:11px monospace;padding:8px;border-radius:8px;max-width:92vw;white-space:pre-wrap;pointer-events:none';
  document.body.appendChild(debugEl);
  window.addEventListener('error', (e) => { lastRenderError = 'window: ' + (e.message || e.type); });
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
  lastFrame = now;
  elapsed += dt;
  frameCount++;
  try {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = false;
    if (gameState === 'playing' && mapData && snapshot) { updatePrediction(dt); drawGame(dt); drawOkCount++; }
    else drawBackdrop(dt);
  } catch (e) {
    // never let a render exception kill the loop
    lastRenderError = String(e && e.message || e);
    window.__ddRenderError = lastRenderError;
    console.error('render error', e);
  }
  if (DEBUG && debugEl && frameCount % 20 === 0) {
    debugEl.textContent =
      `state=${gameState} code=${roomCode} map=${!!mapData} snap=${!!snapshot} ` +
      `players=${snapshot && snapshot.players ? snapshot.players.length : '-'}\n` +
      `cam=${camera.x.toFixed(1)},${camera.y.toFixed(1)} view=${viewW}x${viewH} dpr=${dpr} ` +
      `canvas=${canvas.width}x${canvas.height}\n` +
      `frames=${frameCount} drawOk=${drawOkCount} explored=${explored.size}\n` +
      `err=${lastRenderError || 'none'}`;
  }
}
requestAnimationFrame(frame);

function drawBackdrop(dt) {
  const grad = ctx.createRadialGradient(viewW / 2, viewH * 0.35, 60, viewW / 2, viewH * 0.6, Math.max(viewW, viewH));
  grad.addColorStop(0, '#1c2942');
  grad.addColorStop(1, '#080b14');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, viewW, viewH);
  // faint iso floor pattern
  const zoom = zoomLevel();
  ctx.strokeStyle = 'rgba(85,214,245,0.07)';
  ctx.lineWidth = 1;
  for (let gy = -2; gy < 22; gy++) {
    for (let gx = -2; gx < 22; gx++) {
      const cx = viewW / 2 + (gx - gy) * 32 * zoom;
      const cy = viewH * 0.72 + (gx + gy) * 16 * zoom;
      if (cx < -70 || cx > viewW + 70 || cy < -40 || cy > viewH + 40) continue;
      diamond(cx, cy, TILE_W * zoom, TILE_H * zoom);
      ctx.stroke();
    }
  }
  if (Math.random() < dt * 6) {
    particles.push({
      x: 0, y: 0, sx: Math.random() * viewW, sy: viewH + 10,
      vx: 0, vy: 0, z: 0, vz: 0, color: '#ffb86b', t: 0, life: 3.2,
      size: 2 + Math.random() * 2.5, screen: true, rise: 22 + Math.random() * 26,
    });
  }
  updateParticles(dt, true);
}
function updateParticles(dt, screenSpace) {
  const zoom = zoomLevel();
  particles = particles.filter((pt) => (pt.t += dt) < pt.life);
  for (const pt of particles) {
    const alpha = Math.max(0, 1 - pt.t / pt.life);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = pt.color;
    if (pt.screen) {
      pt.sy -= (pt.rise || 24) * dt;
      pt.sx += Math.sin(elapsed * 2 + pt.sy * 0.02) * 12 * dt;
      ctx.fillRect(pt.sx, pt.sy, pt.size, pt.size);
    } else {
      pt.x += pt.vx * dt; pt.y += pt.vy * dt;
      pt.z += pt.vz * dt; pt.vz -= 4.5 * dt;
      if (pt.z < 0) { pt.z = 0; pt.vz = 0; }
      const s = project(pt.x, pt.y, pt.z);
      const size = pt.size * zoom;
      ctx.fillRect(s.x - size / 2, s.y - size / 2, size, size);
    }
  }
  ctx.globalAlpha = 1;
}

// ---- field of view: tiles visible from the character (walls block sight) ----
const VIEW_RADIUS = 9.5;
let visibleCache = { key: '', set: new Set() };
function hasLineOfSight(x0, y0, x1, y1) {
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(1, Math.ceil(dist / 0.22));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const tx = Math.floor(x0 + (x1 - x0) * t);
    const ty = Math.floor(y0 + (y1 - y0) * t);
    if (tx === Math.floor(x1) && ty === Math.floor(y1)) continue;
    if (!isFloorTile(tx, ty)) return false;
  }
  return true;
}
function computeVisible(px, py, floorNum) {
  const key = `${floorNum}:${Math.floor(px)},${Math.floor(py)}`;
  if (visibleCache.key === key) return visibleCache.set;
  const set = new Set();
  const cx = Math.floor(px), cy = Math.floor(py);
  const R = Math.ceil(VIEW_RADIUS);
  for (let ty = cy - R; ty <= cy + R; ty++) {
    for (let tx = cx - R; tx <= cx + R; tx++) {
      if (tx < 0 || ty < 0 || tx >= mapData.w || ty >= mapData.h) continue;
      if (Math.hypot(tx + 0.5 - px, ty + 0.5 - py) > VIEW_RADIUS) continue;
      if (hasLineOfSight(px, py, tx + 0.5, ty + 0.5)) set.add(ty * mapData.w + tx);
    }
  }
  visibleCache = { key, set };
  return set;
}

function drawGame(dt) {
  const zoom = zoomLevel();
  const players = Array.isArray(snapshot.players) ? snapshot.players : [];
  const enemies = Array.isArray(snapshot.enemies) ? snapshot.enemies : [];
  const me = myPlayer();
  // camera target: self, or a standing ally when dead
  let camTarget = me;
  if (me && me.dead) camTarget = players.find((p) => !p.dead && !p.downed) || me;
  if (camTarget) {
    const rp = (camTarget === me && predicted)
      ? predicted
      : smoothedPos('p', camTarget.id, camTarget.x, camTarget.y, dt);
    const k = 1 - Math.exp(-dt * 11);
    camera.x += (rp.x - camera.x) * k;
    camera.y += (rp.y - camera.y) * k;
    if (Math.hypot(rp.x - camera.x, rp.y - camera.y) > 8) { camera.x = rp.x; camera.y = rp.y; }
  }
  // field of view from own character (or spectated ally when dead)
  const viewSrc = (me && !me.dead && predicted) ? predicted : (camTarget || me || { x: camera.x, y: camera.y });
  const floorNum = snapshot.floor || mapData.floor || 1;
  const visible = computeVisible(viewSrc.x, viewSrc.y, floorNum);
  const isVisibleAt = (x, y) => visible.has(Math.floor(y) * mapData.w + Math.floor(x));
  for (const k of visible) explored.add(k);

  // background
  ctx.fillStyle = '#070a12';
  ctx.fillRect(0, 0, viewW, viewH);

  const floor = snapshot.floor || mapData.floor || 1;
  const drawables = [];
  const torches = [];
  const camTx = Math.floor(camera.x), camTy = Math.floor(camera.y);
  const R = 23;
  for (let ty = camTy - R; ty <= camTy + R; ty++) {
    for (let tx = camTx - R; tx <= camTx + R; tx++) {
      if (tx < 0 || ty < 0 || tx >= mapData.w || ty >= mapData.h) continue;
      const tile = mapData.tiles[ty * mapData.w + tx];
      const c = project(tx + 0.5, ty + 0.5, 0);
      if (c.x < -90 || c.x > viewW + 90 || c.y < -90 || c.y > viewH + 90) continue;
      // fog of war: unseen tiles are hidden; explored ones show dimmed
      const tKey = ty * mapData.w + tx;
      const vis = visible.has(tKey);
      if (!vis && !explored.has(tKey)) continue;
      const dim = !vis;
      if (tile === 1) {
        if (dim) ctx.globalAlpha = 0.3;
        drawFloorTile(tx, ty, c, zoom, floor);
        if (dim) ctx.globalAlpha = 1;
      } else {
        const floorSE = isFloorTile(tx + 1, ty) || isFloorTile(tx, ty + 1);
        const floorNW = isFloorTile(tx - 1, ty) || isFloorTile(tx, ty - 1);
        if (!floorSE && !floorNW) continue;
        // hide isolated wall fragments: a wall shows only next to seen floor
        if (vis) {
          const nearSeenFloor = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ox, oy]) =>
            isFloorTile(tx + ox, ty + oy) && visible.has((ty + oy) * mapData.w + (tx + ox)));
          if (!nearSeenFloor) continue;
        }
        const tall = floorSE && !floorNW;
        const medium = floorSE && floorNW;
        drawables.push({ sort: tx + ty, kind: 'wall', tx, ty, tall, medium, dim });
        if (vis && tall && tileHash(tx * 3 + 1, ty * 7 + 2) < 0.16) {
          torches.push({ x: tx + 0.5, y: ty + 0.5 });
        }
      }
    }
  }

  // objects & entities as sorted drawables
  const addObj = (kind, x, y, data) => drawables.push({ sort: x + y, kind, x, y, data });
  // things outside the field of view are not shown
  if (snapshot.stairs && isVisibleAt(snapshot.stairs.x, snapshot.stairs.y)) addObj('stairs', snapshot.stairs.x, snapshot.stairs.y, snapshot.stairs);
  if (snapshot.entrance && isVisibleAt(snapshot.entrance.x, snapshot.entrance.y)) addObj('portal', snapshot.entrance.x, snapshot.entrance.y, { entrance: true });
  if (snapshot.portal && isVisibleAt(snapshot.portal.x, snapshot.portal.y)) addObj('portal', snapshot.portal.x, snapshot.portal.y, {});
  if (snapshot.fountain && isVisibleAt(snapshot.fountain.x, snapshot.fountain.y)) addObj('fountain', snapshot.fountain.x, snapshot.fountain.y, snapshot.fountain);
  for (const t of (snapshot.traps || [])) if (isVisibleAt(t.x, t.y)) addObj('trap', t.x, t.y, t);
  for (const c of (snapshot.chests || [])) if (isVisibleAt(c.x, c.y)) addObj('chest', c.x, c.y, c);
  for (const d of (snapshot.drops || [])) if (isVisibleAt(d.x, d.y)) addObj('drop', d.x, d.y, d);
  for (const e of enemies) {
    if (!isVisibleAt(e.x, e.y)) continue;
    const rp = smoothedPos('e', e.id, e.x, e.y, dt);
    addObj('enemy', rp.x, rp.y, e);
  }
  for (const p of players) {
    const rp = (p.id === myId && predicted) ? predicted : smoothedPos('p', p.id, p.x, p.y, dt);
    addObj('player', rp.x, rp.y, p);
  }
  drawables.sort((a, b) => a.sort - b.sort);
  for (const d of drawables) {
    if (d.kind === 'wall') {
      if (d.dim) ctx.globalAlpha = 0.3;
      drawWall(d.tx, d.ty, d.tall, d.medium, zoom, floor);
      if (d.dim) ctx.globalAlpha = 1;
    }
    else if (d.kind === 'stairs') drawStairs(d.x, d.y, zoom);
    else if (d.kind === 'portal') drawPortal(d.x, d.y, zoom, d.data.entrance);
    else if (d.kind === 'fountain') drawFountain(d.x, d.y, zoom, d.data.used);
    else if (d.kind === 'trap') drawTrap(d.x, d.y, zoom, d.data);
    else if (d.kind === 'chest') drawChest(d.x, d.y, zoom, d.data.opened);
    else if (d.kind === 'drop') drawDrop(d.x, d.y, zoom, d.data);
    else if (d.kind === 'enemy') drawEnemy(d.x, d.y, zoom, d.data);
    else if (d.kind === 'player') drawPlayer(d.x, d.y, zoom, d.data);
  }
  for (const t of torches) drawTorch(t.x, t.y, zoom);

  // projectiles
  for (const pr of (snapshot.projectiles || [])) {
    if (!isVisibleAt(pr.x, pr.y)) continue;
    const s = project(pr.x, pr.y, 0.55);
    const ang = Math.atan2((pr.vx + pr.vy) * 0.5, (pr.vx - pr.vy));
    ctx.strokeStyle = pr.kind === 'light' ? '#ffe9a8' : '#e8e4d8';
    ctx.lineWidth = Math.max(2, 3 * zoom);
    ctx.beginPath();
    ctx.moveTo(s.x - Math.cos(ang) * 11 * zoom, s.y - Math.sin(ang) * 6 * zoom);
    ctx.lineTo(s.x, s.y);
    ctx.stroke();
    if (pr.kind === 'light') {
      ctx.fillStyle = 'rgba(255,233,168,0.85)';
      ctx.beginPath(); ctx.arc(s.x, s.y, 4.5 * zoom, 0, Math.PI * 2); ctx.fill();
    }
  }

  drawEffects(dt, zoom);
  updateParticles(dt, false);
  drawFloaters(dt, zoom);
  drawDarkness(players, torches, zoom);
  drawMinimap(players, enemies);
}
function isFloorTile(x, y) {
  if (!mapData || x < 0 || y < 0 || x >= mapData.w || y >= mapData.h) return false;
  return mapData.tiles[y * mapData.w + x] === 1;
}
function drawFloorTile(tx, ty, c, zoom, floor) {
  const h = tileHash(tx, ty);
  const checker = (tx + ty) % 2 === 0;
  let base;
  if (floor === 5) base = checker ? '#3a3348' : '#332c42';
  else base = checker ? '#39445a' : '#333e52';
  if (h < 0.08) base = floor === 5 ? '#443a52' : '#424f68';
  diamond(c.x, c.y, TILE_W * zoom, TILE_H * zoom);
  ctx.fillStyle = base;
  ctx.fill();
  ctx.strokeStyle = 'rgba(10,14,24,0.55)';
  ctx.lineWidth = 1;
  ctx.stroke();
  if (h > 0.86) { // pebbles / cracks
    ctx.fillStyle = 'rgba(160,175,195,0.35)';
    const px = c.x + (h - 0.93) * 220 * zoom;
    ctx.fillRect(px, c.y + (tileHash(ty, tx) - 0.5) * 12 * zoom, 3.5 * zoom, 2.5 * zoom);
  }
  if (h < 0.035) { // moss
    ctx.fillStyle = 'rgba(78,154,95,0.4)';
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, 9 * zoom, 4.5 * zoom, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}
function drawWall(tx, ty, tall, medium, zoom, floor) {
  const hgt = (tall ? 40 : medium ? 26 : 13) * zoom;
  const c = project(tx + 0.5, ty + 0.5, 0);
  const w = TILE_W * zoom, hh = TILE_H * zoom;
  const top = { x: c.x, y: c.y - hh / 2 - hgt };
  const right = { x: c.x + w / 2, y: c.y - hgt };
  const bottom = { x: c.x, y: c.y + hh / 2 - hgt };
  const left = { x: c.x - w / 2, y: c.y - hgt };
  const alpha = tall ? 1 : medium ? 0.92 : 0.5;
  ctx.globalAlpha = alpha;
  // left (southwest) face
  ctx.fillStyle = floor === 5 ? '#2c2438' : '#273146';
  ctx.beginPath();
  ctx.moveTo(left.x, left.y); ctx.lineTo(bottom.x, bottom.y);
  ctx.lineTo(bottom.x, bottom.y + hgt); ctx.lineTo(left.x, left.y + hgt);
  ctx.closePath(); ctx.fill();
  // right (southeast) face
  ctx.fillStyle = floor === 5 ? '#382e48' : '#323f58';
  ctx.beginPath();
  ctx.moveTo(bottom.x, bottom.y); ctx.lineTo(right.x, right.y);
  ctx.lineTo(right.x, right.y + hgt); ctx.lineTo(bottom.x, bottom.y + hgt);
  ctx.closePath(); ctx.fill();
  // brick lines
  if (tall || medium) {
    ctx.strokeStyle = 'rgba(10,14,24,0.4)';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 2; i++) {
      const yy = hgt * i / 3;
      ctx.beginPath();
      ctx.moveTo(left.x, left.y + yy); ctx.lineTo(bottom.x, bottom.y + yy); ctx.lineTo(right.x, right.y + yy);
      ctx.stroke();
    }
  }
  // top
  diamond(c.x, c.y - hgt, w, hh);
  ctx.fillStyle = floor === 5 ? '#4a3f5e' : '#46536e';
  ctx.fill();
  ctx.strokeStyle = 'rgba(10,14,24,0.6)';
  ctx.stroke();
  ctx.globalAlpha = 1;
}
function drawTorch(x, y, zoom) {
  const s = project(x, y, 0.95);
  const flicker = Math.sin(elapsed * 11 + x * 3.1 + y * 5.7) * 1.6;
  ctx.fillStyle = '#5c4630';
  ctx.fillRect(s.x - 2 * zoom, s.y, 4 * zoom, 9 * zoom);
  const flameH = (13 + flicker) * zoom;
  const grad = ctx.createRadialGradient(s.x, s.y - flameH * 0.4, 1, s.x, s.y - flameH * 0.4, 15 * zoom);
  grad.addColorStop(0, 'rgba(255,240,190,0.95)');
  grad.addColorStop(0.45, 'rgba(255,166,66,0.85)');
  grad.addColorStop(1, 'rgba(255,110,40,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(s.x, s.y - flameH * 0.4, 7.5 * zoom, flameH * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();
}
function drawStairs(x, y, zoom) {
  const c = project(x, y, 0);
  for (let i = 0; i < 4; i++) {
    const w = (44 - i * 8) * zoom;
    const yy = c.y - 8 * zoom + i * 5.5 * zoom;
    ctx.fillStyle = ['#5a6a86', '#4c5a74', '#3e4a61', '#2c3648'][i];
    ctx.beginPath();
    ctx.moveTo(c.x, yy - w / 4);
    ctx.lineTo(c.x + w / 2, yy);
    ctx.lineTo(c.x, yy + w / 4);
    ctx.lineTo(c.x - w / 2, yy);
    ctx.closePath(); ctx.fill();
  }
  const bob = Math.sin(elapsed * 3) * 3 * zoom;
  ctx.fillStyle = '#ffd166';
  ctx.font = `800 ${Math.round(17 * zoom)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('▼', c.x, c.y - 30 * zoom + bob);
}
function drawPortal(x, y, zoom, entrance) {
  const c = project(x, y, 0);
  const pulse = 1 + Math.sin(elapsed * 4) * 0.08;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 3; i++) {
    const r = (26 - i * 6) * zoom * pulse;
    ctx.strokeStyle = entrance ? `rgba(110,231,160,${0.75 - i * 0.18})` : `rgba(85,214,245,${0.8 - i * 0.18})`;
    ctx.lineWidth = 3.5 * zoom;
    ctx.beginPath();
    ctx.ellipse(c.x, c.y - 16 * zoom, r * 0.62, r, elapsed * (1.4 + i * 0.5), 0, Math.PI * 1.45);
    ctx.stroke();
  }
  const grad = ctx.createRadialGradient(c.x, c.y - 16 * zoom, 2, c.x, c.y - 16 * zoom, 34 * zoom);
  grad.addColorStop(0, entrance ? 'rgba(110,231,160,0.4)' : 'rgba(85,214,245,0.45)');
  grad.addColorStop(1, 'rgba(85,214,245,0)');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(c.x, c.y - 16 * zoom, 34 * zoom, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function drawFountain(x, y, zoom, used) {
  const c = project(x, y, 0);
  diamond(c.x, c.y, 52 * zoom, 26 * zoom);
  ctx.fillStyle = '#5a6a86'; ctx.fill();
  diamond(c.x, c.y - 3 * zoom, 42 * zoom, 21 * zoom);
  ctx.fillStyle = used ? '#33505e' : '#2e8fb5'; ctx.fill();
  if (!used) {
    ctx.fillStyle = 'rgba(190,240,255,0.8)';
    const bob = Math.sin(elapsed * 5) * 2 * zoom;
    ctx.fillRect(c.x - 2 * zoom, c.y - 22 * zoom + bob, 4 * zoom, 12 * zoom);
    ctx.beginPath(); ctx.arc(c.x, c.y - 24 * zoom + bob, 4 * zoom, 0, Math.PI * 2); ctx.fill();
  }
}
function drawTrap(x, y, zoom, trap) {
  const c = project(x, y, 0);
  diamond(c.x, c.y, 46 * zoom, 23 * zoom);
  ctx.fillStyle = trap.revealed ? 'rgba(120,60,60,0.75)' : 'rgba(90,70,50,0.55)';
  ctx.fill();
  ctx.strokeStyle = trap.revealed ? '#ff8589' : 'rgba(255,209,102,0.7)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  if (trap.kind === 'spike') {
    ctx.fillStyle = '#c8d2dc';
    for (const [ox, oy] of [[-11, 0], [0, -4], [11, 0], [0, 5]]) {
      ctx.beginPath();
      ctx.moveTo(c.x + (ox - 3.5) * zoom, c.y + oy * zoom);
      ctx.lineTo(c.x + ox * zoom, c.y + (oy - 11) * zoom);
      ctx.lineTo(c.x + (ox + 3.5) * zoom, c.y + oy * zoom);
      ctx.closePath(); ctx.fill();
    }
  } else {
    ctx.fillStyle = '#ffd166';
    ctx.font = `800 ${Math.round(15 * zoom)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('➶', c.x, c.y + 5 * zoom);
  }
}
function drawChest(x, y, zoom, opened) {
  const c = project(x, y, 0);
  const w = 38 * zoom, h = 26 * zoom;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(c.x, c.y + 4 * zoom, w * 0.55, 8 * zoom, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = opened ? '#6b4a2f' : '#8a5f36';
  ctx.fillRect(c.x - w / 2, c.y - h, w, h);
  ctx.fillStyle = opened ? '#54381f' : '#a8743f';
  const lidY = opened ? c.y - h - 10 * zoom : c.y - h - 7 * zoom;
  ctx.fillRect(c.x - w / 2, lidY, w, 9 * zoom);
  ctx.fillStyle = '#c8d2dc';
  ctx.fillRect(c.x - w / 2, c.y - h, 4 * zoom, h);
  ctx.fillRect(c.x + w / 2 - 4 * zoom, c.y - h, 4 * zoom, h);
  if (!opened) {
    const glow = 0.55 + Math.sin(elapsed * 4 + x) * 0.3;
    ctx.fillStyle = `rgba(255,209,102,${glow})`;
    ctx.fillRect(c.x - 4 * zoom, c.y - h + 4 * zoom, 8 * zoom, 10 * zoom);
  } else {
    ctx.fillStyle = 'rgba(255,209,102,0.25)';
    ctx.fillRect(c.x - w / 2 + 4 * zoom, c.y - h, w - 8 * zoom, 5 * zoom);
  }
}
function drawDrop(x, y, zoom, drop) {
  const bob = Math.sin(elapsed * 5 + drop.id) * 2.5 * zoom;
  const c = project(x, y, 0.18);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(c.x, c.y + 8 * zoom, 10 * zoom, 4 * zoom, 0, 0, Math.PI * 2); ctx.fill();
  if (drop.kind === 'gold') {
    ctx.fillStyle = '#ffd166';
    ctx.beginPath(); ctx.arc(c.x, c.y + bob, 7 * zoom, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8a93d';
    ctx.beginPath(); ctx.arc(c.x, c.y + bob, 4.5 * zoom, 0, Math.PI * 2); ctx.fill();
  } else if (drop.kind === 'potion') {
    ctx.fillStyle = '#e5484d';
    ctx.beginPath(); ctx.arc(c.x, c.y + bob, 7.5 * zoom, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c8d2dc';
    ctx.fillRect(c.x - 2.5 * zoom, c.y - 13 * zoom + bob, 5 * zoom, 6 * zoom);
  } else {
    const color = drop.item && drop.item.color ? drop.item.color : '#b78cff';
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const grad = ctx.createRadialGradient(c.x, c.y + bob, 1, c.x, c.y + bob, 20 * zoom);
    grad.addColorStop(0, color);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(c.x, c.y + bob, 20 * zoom, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.fillStyle = color;
    ctx.save();
    ctx.translate(c.x, c.y + bob);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-6 * zoom, -6 * zoom, 12 * zoom, 12 * zoom);
    ctx.restore();
  }
}
function drawSprite(name, x, y, zoom, opts) {
  const o = opts || {};
  const sprite = o.hurt ? getWhiteSprite(name) : getSprite(name);
  const h = (o.height || 56) * zoom;
  const w = h * (sprite.width / sprite.height);
  const c = project(x, y, 0);
  const bob = o.bob ? Math.abs(Math.sin(elapsed * 10 + (o.seed || 0))) * 3.5 * zoom : 0;
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath();
  ctx.ellipse(c.x, c.y + 3 * zoom, w * 0.34, 7 * zoom, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  if (o.alpha != null) ctx.globalAlpha = o.alpha;
  ctx.translate(c.x, c.y - bob);
  if (o.flip) ctx.scale(-1, 1);
  if (o.squash) ctx.scale(1.15, 0.62);
  ctx.drawImage(sprite, -w / 2, -h, w, h);
  ctx.restore();
  return { cx: c.x, cy: c.y, top: c.y - h - bob, w, h };
}
function facingFlip(facing) {
  // screen-space x component of world facing direction
  return (Math.cos(facing) - Math.sin(facing)) < 0;
}
function drawHpBar(cx, top, w, frac, color) {
  const bw = Math.max(30, w);
  ctx.fillStyle = 'rgba(0,0,0,0.65)';
  ctx.fillRect(cx - bw / 2 - 1, top - 9, bw + 2, 7);
  ctx.fillStyle = color;
  ctx.fillRect(cx - bw / 2, top - 8, bw * Math.max(0, Math.min(1, frac)), 5);
}
function drawPlayer(x, y, zoom, p) {
  // facing indicator for own character: shows where attacks will go
  if (p.id === myId && !p.dead && !p.downed) {
    const ang = Math.atan2(input.aimy, input.aimx);
    let sx = (Math.cos(ang) - Math.sin(ang)) * 32;
    let sy = (Math.cos(ang) + Math.sin(ang)) * 16;
    const sl = Math.hypot(sx, sy) || 1;
    sx /= sl; sy /= sl;
    const c = project(x, y, 0);
    const ax = c.x + sx * 30 * zoom, ay = c.y + sy * 30 * zoom;
    ctx.fillStyle = 'rgba(255,209,102,0.9)';
    ctx.beginPath();
    ctx.moveTo(ax + sx * 9 * zoom, ay + sy * 9 * zoom);
    ctx.lineTo(ax - sy * 6 * zoom, ay + sx * 6 * zoom);
    ctx.lineTo(ax + sy * 6 * zoom, ay - sx * 6 * zoom);
    ctx.closePath();
    ctx.fill();
  }
  const heights = { knight: 58, mage: 58, archer: 56, healer: 56 };
  const info = drawSprite(p.cls, x, y, zoom, {
    height: heights[p.cls] || 56,
    flip: facingFlip(p.facing || 0),
    bob: p.moving && !p.downed && !p.dead,
    seed: p.id * 1.7,
    hurt: p.hurt,
    alpha: p.dead ? 0.35 : p.connected ? 1 : 0.55,
    squash: p.downed,
  });
  if (p.shield) {
    ctx.strokeStyle = 'rgba(85,214,245,0.8)';
    ctx.lineWidth = 2.5 * zoom;
    ctx.beginPath();
    ctx.ellipse(info.cx, info.cy - 24 * zoom, 27 * zoom, 32 * zoom, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (p.id === myId && !p.dead) {
    ctx.fillStyle = '#55d6f5';
    ctx.beginPath();
    const yy = info.top - 20 * zoom + Math.sin(elapsed * 4) * 2.5 * zoom;
    ctx.moveTo(info.cx - 6 * zoom, yy);
    ctx.lineTo(info.cx + 6 * zoom, yy);
    ctx.lineTo(info.cx, yy + 8 * zoom);
    ctx.closePath(); ctx.fill();
  }
  ctx.font = `700 ${Math.round(12.5 * zoom + 2)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  const label = p.name + (p.connected ? '' : '（切断中）');
  ctx.fillText(label, info.cx + 1, info.top - 12 * zoom + 1);
  ctx.fillStyle = p.id === myId ? '#aee9fa' : '#ffffff';
  ctx.fillText(label, info.cx, info.top - 12 * zoom);
  if (!p.dead) drawHpBar(info.cx, info.top - 6 * zoom, 38 * zoom, p.hp / Math.max(1, p.maxHp), p.downed ? '#ff6b6b' : '#6ee7a0');
  if (p.downed) {
    // rescue progress ring
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 4 * zoom;
    ctx.beginPath(); ctx.arc(info.cx, info.cy - 18 * zoom, 24 * zoom, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#6ee7a0';
    ctx.beginPath();
    ctx.arc(info.cx, info.cy - 18 * zoom, 24 * zoom, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, p.rescue || 0));
    ctx.stroke();
    ctx.fillStyle = '#ffb3b3';
    ctx.font = `800 ${Math.round(13 * zoom + 2)}px sans-serif`;
    ctx.fillText(`救助待ち ${Math.max(0, p.bleed)}`, info.cx, info.top - 26 * zoom);
  }
}
function drawEnemy(x, y, zoom, e) {
  const heights = { slime: 42, skeleton: 56, bat: 40, goblin: 50, statue: 70, boss: 96 };
  const bob = e.type === 'bat'
    ? Math.sin(elapsed * 9 + e.id) * 6 * zoom
    : e.type === 'slime' && e.awake ? Math.abs(Math.sin(elapsed * 7 + e.id)) * 7 * zoom : 0;
  const c = project(x, y, e.type === 'bat' ? 0.55 : 0);
  const sprite = e.hurt ? getWhiteSprite(e.type) : getSprite(e.type);
  const h = (heights[e.type] || 52) * zoom;
  const w = h * (sprite.width / sprite.height);
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath(); ctx.ellipse(c.x, project(x, y, 0).y + 3 * zoom, w * 0.34, 7 * zoom, 0, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.translate(c.x, c.y - bob);
  if (facingFlip(e.facing || 0)) ctx.scale(-1, 1);
  if (!e.awake && e.type === 'statue') ctx.globalAlpha = 0.92;
  ctx.drawImage(sprite, -w / 2, -h, w, h);
  ctx.restore();
  if (e.fleeing) {
    ctx.font = `${Math.round(16 * zoom)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('💰', c.x, c.y - h - 16 * zoom + Math.sin(elapsed * 8) * 2);
  }
  if (e.hp < e.maxHp && e.type !== 'boss') {
    drawHpBar(c.x, c.y - h - 4 * zoom, 36 * zoom, e.hp / Math.max(1, e.maxHp), '#ff8589');
  }
}
function drawEffects(dt, zoom) {
  effects = effects.filter((ef) => (ef.t += dt) < (ef.kind === 'warn' ? 0.65 : 0.42));
  for (const ef of effects) {
    const c = project(ef.x, ef.y, 0.4);
    if (ef.kind === 'slash') {
      const progress = ef.t / 0.22;
      if (progress > 1) continue;
      const screenAng = Math.atan2((Math.cos(ef.ang) + Math.sin(ef.ang)) * 0.5, Math.cos(ef.ang) - Math.sin(ef.ang));
      ctx.strokeStyle = ef.enemy ? 'rgba(255,133,137,0.9)' : 'rgba(220,245,255,0.95)';
      ctx.lineWidth = 5 * zoom;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y - 12 * zoom, 34 * zoom, 20 * zoom, 0,
        screenAng - 1.1 + progress * 1.4, screenAng - 0.2 + progress * 1.4);
      ctx.stroke();
    } else if (ef.kind === 'boom') {
      const progress = ef.t / 0.42;
      const r = (ef.r || 1.7) * 32 * zoom * (0.35 + progress * 0.85);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.max(0, 1 - progress);
      const grad = ctx.createRadialGradient(c.x, c.y, 2, c.x, c.y, r);
      grad.addColorStop(0, ef.big ? 'rgba(220,190,255,0.95)' : 'rgba(255,240,190,0.95)');
      grad.addColorStop(0.5, ef.big ? 'rgba(150,100,255,0.65)' : 'rgba(255,150,60,0.65)');
      grad.addColorStop(1, 'rgba(255,90,40,0)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.ellipse(c.x, c.y, r, r * 0.55, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    } else if (ef.kind === 'warn') {
      const pulse = 0.35 + Math.sin(elapsed * 22) * 0.2;
      ctx.fillStyle = `rgba(229,72,77,${pulse})`;
      ctx.beginPath();
      ctx.ellipse(c.x, project(ef.x, ef.y, 0).y, (ef.r || 2.6) * 32 * zoom, (ef.r || 2.6) * 16 * zoom, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ff6b6b';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    } else if (ef.kind === 'ring') {
      const progress = ef.t / 0.42;
      ctx.strokeStyle = ef.color || '#6ee7a0';
      ctx.globalAlpha = Math.max(0, 1 - progress);
      ctx.lineWidth = 4 * zoom;
      ctx.beginPath();
      ctx.ellipse(c.x, project(ef.x, ef.y, 0).y, (ef.r || 2) * 32 * zoom * progress, (ef.r || 2) * 16 * zoom * progress, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else if (ef.kind === 'spike') {
      ctx.fillStyle = '#e8e4d8';
      for (const [ox, oy] of [[-13, 2], [0, -3], [13, 2], [-6, 7], [7, 7]]) {
        ctx.beginPath();
        ctx.moveTo(c.x + (ox - 4) * zoom, c.y + oy * zoom);
        ctx.lineTo(c.x + ox * zoom, c.y + (oy - 20) * zoom);
        ctx.lineTo(c.x + (ox + 4) * zoom, c.y + oy * zoom);
        ctx.closePath(); ctx.fill();
      }
    }
  }
}
function drawFloaters(dt, zoom) {
  floaters = floaters.filter((f) => (f.t += dt) < 0.85);
  ctx.textAlign = 'center';
  for (const f of floaters) {
    const c = project(f.x, f.y, 1.05 + f.t * 0.55);
    ctx.globalAlpha = Math.max(0, 1 - f.t / 0.85);
    ctx.font = `900 ${Math.round(16 * zoom + 3)}px sans-serif`;
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillText(f.text, c.x + 1.5, c.y + 1.5);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, c.x, c.y);
  }
  ctx.globalAlpha = 1;
}
function drawDarkness(players, torches, zoom) {
  if (darknessCanvas.width !== viewW || darknessCanvas.height !== viewH) {
    darknessCanvas.width = viewW;
    darknessCanvas.height = viewH;
  }
  const g = darknessCanvas.getContext('2d');
  g.clearRect(0, 0, viewW, viewH);
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = 'rgba(4,6,16,0.52)';
  g.fillRect(0, 0, viewW, viewH);
  g.globalCompositeOperation = 'destination-out';
  const hole = (sx, sy, r, strength) => {
    const grad = g.createRadialGradient(sx, sy, r * 0.15, sx, sy, r);
    grad.addColorStop(0, `rgba(0,0,0,${strength})`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.beginPath(); g.arc(sx, sy, r, 0, Math.PI * 2); g.fill();
  };
  for (const p of players) {
    const rp = renderPos.get('p:' + p.id) || p;
    const s = project(rp.x, rp.y, 0.5);
    hole(s.x, s.y, p.id === myId ? Math.max(300 * zoom, Math.min(viewW, viewH) * 0.62) : 215 * zoom, 0.96);
  }
  for (const t of torches) {
    const s = project(t.x, t.y, 0.9);
    hole(s.x, s.y, 150 * zoom, 0.8);
  }
  if (snapshot.portal) {
    const s = project(snapshot.portal.x, snapshot.portal.y, 0.5);
    hole(s.x, s.y, 190 * zoom, 0.9);
  }
  if (snapshot.fountain && !snapshot.fountain.used) {
    const s = project(snapshot.fountain.x, snapshot.fountain.y, 0.4);
    hole(s.x, s.y, 130 * zoom, 0.75);
  }
  ctx.drawImage(darknessCanvas, 0, 0, viewW, viewH);
  // warm glow pass
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const t of torches) {
    const s = project(t.x, t.y, 0.95);
    const flicker = 1 + Math.sin(elapsed * 9 + t.x * 4 + t.y * 6) * 0.09;
    const grad = ctx.createRadialGradient(s.x, s.y, 2, s.x, s.y, 105 * zoom * flicker);
    grad.addColorStop(0, 'rgba(255,170,80,0.20)');
    grad.addColorStop(1, 'rgba(255,140,50,0)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(s.x, s.y, 105 * zoom * flicker, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  // vignette
  const vg = ctx.createRadialGradient(viewW / 2, viewH / 2, Math.min(viewW, viewH) * 0.42, viewW / 2, viewH / 2, Math.max(viewW, viewH) * 0.78);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, viewW, viewH);
}
function drawMinimap(players, enemies) {
  if (!mapData) return;
  const size = minimap.width;
  const scale = size / mapData.w;
  mmCtx.clearRect(0, 0, size, size);
  mmCtx.fillStyle = 'rgba(8,11,20,0.9)';
  mmCtx.fillRect(0, 0, size, size);
  for (const key of explored) {
    const x = key % mapData.w, y = Math.floor(key / mapData.w);
    mmCtx.fillStyle = mapData.tiles[key] === 1 ? '#4a5a78' : '#232c3f';
    mmCtx.fillRect(x * scale, y * scale, Math.ceil(scale), Math.ceil(scale));
  }
  const dot = (x, y, color, r) => {
    mmCtx.fillStyle = color;
    mmCtx.beginPath(); mmCtx.arc(x * scale, y * scale, r, 0, Math.PI * 2); mmCtx.fill();
  };
  if (snapshot.stairs && explored.has(Math.floor(snapshot.stairs.y) * mapData.w + Math.floor(snapshot.stairs.x))) {
    dot(snapshot.stairs.x, snapshot.stairs.y, '#ffd166', 3.4);
  }
  if (snapshot.portal) dot(snapshot.portal.x, snapshot.portal.y, '#55d6f5', 3.6);
  for (const c of (snapshot.chests || [])) {
    if (!c.opened && explored.has(Math.floor(c.y) * mapData.w + Math.floor(c.x))) dot(c.x, c.y, '#ffb86b', 2.4);
  }
  for (const e of enemies) {
    if (e.type === 'boss') dot(e.x, e.y, '#ff6b6b', 4);
  }
  for (const p of players) {
    dot(p.x, p.y, p.id === myId ? '#55d6f5' : p.downed ? '#ff6b6b' : '#6ee7a0', p.id === myId ? 3.6 : 3);
  }
}
