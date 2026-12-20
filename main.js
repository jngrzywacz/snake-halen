// Ties it together: menu, controls, saved settings and the main loop.

const $ = (selector) => document.querySelector(selector);
const canVibrate = 'vibrate' in navigator && window.matchMedia('(pointer: coarse)').matches;
const installed = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const onWeb = location.protocol.startsWith('http');

const Store = {
  read(key, fallback) {
    try {
      return { ...fallback, ...JSON.parse(localStorage.getItem(key)) };
    } catch {
      return { ...fallback };
    }
  },
  write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch { /* private mode: play on without saving */ }
  },
};

const options = Store.read('snake-halen-options', {
  level: 5, walls: true, look: 'nokia', frame: true, phone: '3310', sound: true, vibrate: true,
});
const scores = Store.read('snake-halen-scores', {});

const state = {
  screen: 'splash', // splash | menu | play | ready | dying | paused | over | help
  selected: 0, items: [], game: null, best: 0, isBest: false,
  t: 0, readyLeft: 0, dyingFor: 0, message: '', lockedUntil: 0,
};

let installPrompt = null;

// The old look on the 3210 is the first Snake; everything else is Snake II or neon.
const layout = () => ({ ...options, first: options.frame && options.look === 'nokia' && options.phone === '3210' });

// Walls on/off and every board size are different challenges, so each keeps its own best.
const scoreKey = () => `${layout().first ? 'first' : options.frame ? 'phone' : 'full'}-${options.walls ? 'walls' : 'open'}`;

function buzz(pattern) {
  if (canVibrate && options.vibrate) navigator.vibrate(pattern);
}

function say(text) {
  $('#status').textContent = text;
}

// --- Menus ------------------------------------------------------------------------

const onOff = (v) => (v ? 'On' : 'Off');

function setOption(name, value) {
  options[name] = value;
  Store.write('snake-halen-options', options);
  Sound.on = options.sound;
  applyLook();
  buildItems();
}

// 3310, 3210, no phone.
function changePhone(d) {
  const all = [...Object.keys(PHONES).reverse(), 'Off'];
  const next = all[(all.indexOf(options.frame ? options.phone : 'Off') + d + all.length) % all.length];
  if (next !== 'Off') options.phone = next;
  setOption('frame', next !== 'Off');
}

const toggle = (name) => () => setOption(name, !options[name]);

function buildItems() {
  if (state.screen === 'menu') {
    state.items = [
      { label: 'New game', run: startGame },
      { label: 'Level', value: String(options.level), change: (d) => setOption('level', ((options.level - 1 + d + 9) % 9) + 1) },
      { label: 'Walls', value: onOff(options.walls), change: toggle('walls') },
      { label: 'Look', value: options.look === 'nokia' ? 'Nokia' : 'Neon', change: () => setOption('look', options.look === 'nokia' ? 'neon' : 'nokia') },
      { label: 'Phone', value: options.frame ? options.phone : 'Off', change: changePhone },
      { label: 'Sound', value: onOff(options.sound), change: toggle('sound') },
    ];
    if (canVibrate) state.items.push({ label: 'Vibration', value: onOff(options.vibrate), change: toggle('vibrate') });
    if (onWeb && !installed()) state.items.push({ label: 'Install', run: install });
    state.items.push({ label: 'About', run: about });
  } else if (state.screen === 'paused') {
    state.items = [{ label: 'Continue', run: resume }, { label: 'New game', run: startGame }, { label: 'Main menu', run: () => show('menu') }];
  } else if (state.screen === 'over') {
    state.items = [{ label: 'New game', run: startGame }, { label: 'Main menu', run: () => show('menu') }];
  } else if (state.screen === 'help') {
    state.items = [{ label: 'OK', run: () => show('menu') }];
  } else state.items = [];
  state.selected = Math.min(state.selected, Math.max(0, state.items.length - 1));
}

function show(screen) {
  if (screen === 'menu') {
    Sound.stopSolo();
    Sound.hold(false);
    state.game = null;
  }
  state.screen = screen;
  state.selected = 0;
  buildItems();
  $('#okLabel').textContent = screen === 'play' ? 'PAUSE' : 'OK';
  if (screen === 'menu') applyLook();
  announce();
}

function announce() {
  const item = state.items[state.selected];
  if (item) say(`${item.label} ${item.value || ''}`);
}

async function install() {
  if (installPrompt) {
    const prompt = installPrompt;
    installPrompt = null;
    prompt.prompt();
    return;
  }
  const apple = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  state.message = apple
    ? "In Safari tap Share, then Add to Home Screen."
    : "Open the browser menu, then tap Install.";
  show('help');
  say(state.message);
}

// The licence of the 3310 photo asks for this credit.
function about() {
  state.message = '3310 photo: smial, Free Art License, changed. 3210: M. Brandtner';
  show('help');
  say(state.message);
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
});
window.addEventListener('appinstalled', buildItems);

// --- Playing ------------------------------------------------------------------------

function startGame() {
  Sound.stopSolo();
  Sound.hold(false);
  const board = measure();
  state.game = new SnakeGame({ ...board, level: options.level, walls: options.walls });
  state.best = scores[scoreKey()] || 0;
  state.isBest = false;
  Draw.resize(layout(), board, ...space());
  show('play');
  say('Go!');
}

function pause() {
  if (state.screen !== 'play' && state.screen !== 'ready') return;
  Sound.hold(true);
  show('paused');
}

// A short countdown, so you are not thrown straight back into a wall.
function resume() {
  state.readyLeft = 1350;
  show('ready');
}

function finish() {
  const { game } = state;
  state.isBest = game.score > state.best;
  if (state.isBest) {
    state.best = scores[scoreKey()] = game.score;
    Store.write('snake-halen-scores', scores);
  }
  state.lockedUntil = performance.now() + 350; // ignore the last panic swipes
  show('over');
  say(`Game over. Score ${game.score}. Best ${state.best}.`);
}

const REACTIONS = {
  eat() { Sound.eat(); buzz(15); },
  guitar() { Sound.guitarHere(); say('A guitar appeared'); },
  solo() { Sound.startSolo(); buzz([60, 40, 60, 40, 180]); say('Guitar solo! Double points'); },
  soloEnd() { Sound.stopSolo(1.2); },
  dead() { Sound.stopSolo(); Sound.dead(); buzz(250); },
  win() { Sound.stopSolo(); Sound.win(); buzz([100, 50, 100, 50, 300]); },
};

let before = 0;
let painted = 0;

function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(100, now - before);
  before = now;
  state.t += dt / 1000;
  if (state.screen === 'play') {
    state.game.advance(dt).forEach((e) => REACTIONS[e]());
    if (state.game.status !== 'play') {
      state.dyingFor = 0;
      show('dying');
    }
  } else if (state.screen === 'splash') {
    if (state.t > 2.5) show('menu');
  } else if (state.screen === 'ready') {
    state.readyLeft -= dt;
    if (state.readyLeft <= 0) {
      Sound.hold(false);
      show('play');
    }
  } else if (state.screen === 'dying') {
    state.dyingFor += dt;
    if (state.dyingFor > 1100) finish();
  }
  // The LCD look needs no more than 30 frames per second, which saves battery.
  if (options.look === 'nokia' && now - painted < 30) return;
  painted = now;
  Draw.render(state);
}

// --- Controls -------------------------------------------------------------------------

function act(name) {
  Sound.unlock();
  if (state.screen === 'splash') return show('menu');
  if (state.screen === 'play') {
    if (DIRS[name]) state.game.turn(name);
    else if (name === 'ok' || name === 'back') pause();
    return;
  }
  if (!state.items.length || performance.now() < state.lockedUntil) return;
  const count = state.items.length;
  const item = state.items[state.selected];
  if (name === 'up' || name === 'down') {
    state.selected = (state.selected + (name === 'up' ? count - 1 : 1)) % count;
    Sound.move();
    announce();
  } else if (name === 'left' || name === 'right') {
    if (!item.change) return;
    item.change(name === 'left' ? -1 : 1);
    Sound.select();
    announce();
  } else if (name === 'ok') {
    Sound.select();
    if (item.change) {
      item.change(1);
      announce();
    } else item.run();
  } else if (name === 'back' && state.screen !== 'menu') show('menu');
}

const KEYS = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  w: 'up', s: 'down', a: 'left', d: 'right',
  2: 'up', 8: 'down', 4: 'left', 6: 'right', 5: 'ok',
  Enter: 'ok', ' ': 'ok', p: 'ok', Escape: 'back', Backspace: 'back',
};

window.addEventListener('keydown', (e) => {
  const name = KEYS[e.key] || KEYS[e.key.toLowerCase()];
  if (!name || e.ctrlKey || e.metaKey || e.altKey) return;
  if (name === 'ok' && e.target.closest && e.target.closest('button')) return; // the focused button handles it
  e.preventDefault();
  if (!e.repeat || (name !== 'ok' && name !== 'back')) act(name);
});

// The two photographed phones, all in photo pixels: the display, the part that must stay
// visible upright (`fit`) and sideways (`side`) as width, height and centre, and the keys:
// action, name, centre, half size, tilt and half height of the touch area, which is
// taller than the printed key, so thumbs rarely miss.
const PHONES = {
  3310: {
    w: 948, h: 2160, lcd: [184, 596, 584, 406], fit: [880, 1660, 474, 1225], side: [690, 520, 476, 799], pad: 14,
    keys: [
      ['ok', 'Select or pause', 477, 1170, 180, 48, 0, 58], ['back', 'C, back or pause', 246, 1252, 88, 62, 38, 62],
      ['up', 'Menu up', 732, 1228, 78, 58, -32, 58], ['down', 'Menu down', 606, 1322, 70, 60, -20, 60],
      ['key', '1', 212, 1458, 88, 48, 20, 74], ['up', '2, up', 477, 1495, 94, 50, 0, 74], ['key', '3', 745, 1458, 88, 48, -20, 74],
      ['left', '4, left', 222, 1609, 88, 48, 20, 74], ['ok', '5, select', 477, 1647, 94, 50, 0, 74], ['right', '6, right', 733, 1610, 88, 48, -20, 74],
      ['key', '7', 231, 1761, 88, 48, 20, 74], ['down', '8, down', 477, 1799, 94, 50, 0, 74], ['key', '9', 723, 1762, 88, 48, -20, 74],
      ['key', '*', 242, 1914, 88, 48, 20, 74], ['key', '0', 477, 1950, 94, 50, 0, 74], ['key', '#', 712, 1912, 88, 48, -20, 74],
    ],
  },
  3210: {
    w: 1230, h: 3024, lcd: [262, 740, 744, 516], fit: [1180, 2240, 615, 1645], side: [990, 740, 626, 1000], pad: 20,
    keys: [
      ['ok', 'Select or pause', 620, 1538, 190, 80, 0, 92], ['back', 'C, back or pause', 260, 1562, 116, 78, 35, 100],
      ['up', 'Menu up', 990, 1548, 92, 76, -45, 80], ['down', 'Menu down', 868, 1708, 92, 76, -45, 80],
      ['key', '1', 294, 1953, 130, 76, 4, 110], ['up', '2, up', 615, 1972, 138, 76, 0, 110], ['key', '3', 936, 1953, 130, 76, -4, 110],
      ['left', '4, left', 294, 2178, 130, 76, 4, 110], ['ok', '5, select', 615, 2197, 138, 76, 0, 110], ['right', '6, right', 936, 2176, 130, 76, -4, 110],
      ['key', '7', 294, 2402, 130, 76, 4, 110], ['down', '8, down', 615, 2420, 138, 76, 0, 110], ['key', '9', 936, 2400, 130, 76, -4, 110],
      ['key', '*', 292, 2624, 130, 76, 4, 110], ['key', '0', 615, 2642, 138, 76, 0, 110], ['key', '#', 934, 2624, 130, 76, -4, 110],
    ],
  },
};

const pct = (v, of) => (v / of) * 100 + '%';
Object.entries(PHONES).forEach(([model, { w, h, pad, keys }]) => {
  keys.forEach(([name, label, x, y, rx, ry, tilt, half]) => {
    const key = document.createElement('button');
    key.type = 'button';
    key.dataset.act = name;
    key.dataset.phone = model;
    key.setAttribute('aria-label', label);
    if (name === 'key') key.tabIndex = -1;
    Object.assign(key.style, { left: pct(x - rx - pad, w), top: pct(y - half, h), width: pct((rx + pad) * 2, w), height: pct(half * 2, h) });
    const shade = document.createElement('i');
    Object.assign(shade.style, { height: pct(ry, half), transform: `rotate(${tilt}deg)` });
    key.append(shade);
    $('.phone').append(key);
  });
});

document.querySelectorAll('button').forEach((button) => {
  const press = () => {
    if (button.dataset.act === 'key') {
      Sound.unlock();
      Sound.move();
    } else act(button.dataset.act);
  };
  button.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    button.classList.add('down');
    press();
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((n) => button.addEventListener(n, () => button.classList.remove('down')));
  // Keyboard and screen reader presses arrive as a click without a pointer.
  button.addEventListener('click', (e) => { if (e.detail === 0) press(); });
});

// Swipe anywhere outside the buttons. A long curved swipe can make several turns.
const SWIPE = 18;
let touch = null;

window.addEventListener('pointerdown', (e) => {
  if (e.target.closest('button')) return;
  Sound.unlock();
  touch = { id: e.pointerId, x: e.clientX, y: e.clientY, swiped: false };
});

window.addEventListener('pointermove', (e) => {
  if (!touch || e.pointerId !== touch.id) return;
  const dx = e.clientX - touch.x;
  const dy = e.clientY - touch.y;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE) return;
  const name = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
  // In menus one swipe is one move.
  if (state.screen === 'play' || !touch.swiped) act(name);
  Object.assign(touch, { x: e.clientX, y: e.clientY, swiped: true });
});

window.addEventListener('pointerup', (e) => {
  // iPhones accept the end of a touch, not its start, as permission for sound.
  Sound.unlock();
  if (!touch || e.pointerId !== touch.id) return;
  const { swiped } = touch;
  touch = null;
  if (state.screen === 'splash') return show('menu');
  if (swiped || !state.items.length || !e.target.closest('canvas')) return;
  const row = Draw.rowAt(state, e.clientX, e.clientY);
  if (row < 0) return;
  state.selected = row;
  act('ok');
});
window.addEventListener('pointercancel', () => { touch = null; });
window.addEventListener('contextmenu', (e) => e.preventDefault());

document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
});

// --- Layout ------------------------------------------------------------------------------

// Places the photo so that display and keys are as big as the screen allows;
// the empty top and bottom of the phone may run off the edge.
function placePhone() {
  const phone = $('.phone').style;
  const screen = $('.screen').style;
  const { clientWidth: w, clientHeight: h } = $('.device');
  const side = options.frame && w > h && h < 540;
  document.body.dataset.side = side ? 'on' : 'off';
  if (!options.frame) {
    phone.cssText = screen.cssText = '';
    return;
  }
  const model = PHONES[options.phone];
  const free = side ? w - 236 : w; // the arrows need the rest
  const [needW, needH, midX, midY] = side ? model.side : model.fit;
  const scale = Math.min(free / needW, h / needH);
  let middle = midY;
  if (!side) {
    const half = h / 2 / scale;
    middle = half * 2 >= model.h ? model.h / 2 : Math.max(half, Math.min(model.h - half, midY));
  }
  const box = (x, y, bw, bh) => ({ left: x + 'px', top: y + 'px', width: bw * scale + 'px', height: bh * scale + 'px' });
  const [lx, ly, lw, lh] = model.lcd;
  Object.assign(phone, box(free / 2 - midX * scale, h / 2 - middle * scale, model.w, model.h));
  Object.assign(screen, box(lx * scale, ly * scale, lw, lh));
}

function space() {
  const box = $('.screen').getBoundingClientRect();
  return [box.width, box.height];
}

const measure = () => Draw.boardFor(layout(), ...space());

function applyLook() {
  document.body.dataset.look = options.look;
  document.body.dataset.frame = options.frame ? 'on' : 'off';
  document.body.dataset.phone = options.phone;
  placePhone();
  // A running game keeps its board when the phone is turned; only the scale changes.
  const { game } = state;
  Draw.resize(layout(), game ? { cols: game.cols, rows: game.rows } : measure(), ...space());
  Draw.render(state);
}

Draw.init($('#canvas'));
Sound.on = options.sound;
buildItems();
applyLook();
new ResizeObserver(applyLook).observe($('.device'));
requestAnimationFrame((now) => {
  before = now;
  loop(now);
});

if (onWeb && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
