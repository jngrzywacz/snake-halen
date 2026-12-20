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
  level: 5, walls: true, look: 'nokia', frame: true, sound: true, vibrate: true,
});
const scores = Store.read('snake-halen-scores', {});

const state = {
  screen: 'splash', // splash | menu | play | ready | dying | paused | over | help
  selected: 0, items: [], game: null, best: 0, isBest: false,
  t: 0, readyLeft: 0, dyingFor: 0, message: '', lockedUntil: 0,
};

let installPrompt = null;

// Walls on/off and phone/full screen are different challenges, so each keeps its own best.
const scoreKey = () => `${options.frame ? 'phone' : 'full'}-${options.walls ? 'walls' : 'open'}`;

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

const toggle = (name) => () => setOption(name, !options[name]);

function buildItems() {
  if (state.screen === 'menu') {
    state.items = [
      { label: 'New game', run: startGame },
      { label: 'Level', value: String(options.level), change: (d) => setOption('level', ((options.level - 1 + d + 9) % 9) + 1) },
      { label: 'Walls', value: onOff(options.walls), change: toggle('walls') },
      { label: 'Look', value: options.look === 'nokia' ? 'Nokia' : 'Neon', change: () => setOption('look', options.look === 'nokia' ? 'neon' : 'nokia') },
      { label: 'Phone', value: onOff(options.frame), change: toggle('frame') },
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

// The licence of the phone photo asks for this credit.
function about() {
  state.message = 'Photo: smial, Free Art License, changed';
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
  Draw.resize(options.look, options.frame, board, ...space());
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

// Keys of the photographed phone: action, name, centre and half size in photo pixels, tilt.
const PHONE_KEYS = [
  ['ok', 'Select or pause', 477, 1170, 180, 48, 0], ['back', 'C, back or pause', 246, 1252, 88, 62, 38],
  ['up', 'Menu up', 732, 1228, 78, 58, -32], ['down', 'Menu down', 606, 1322, 70, 60, -20],
  ['key', '1', 212, 1458, 88, 48, 20], ['up', '2, up', 477, 1495, 94, 50, 0], ['key', '3', 745, 1458, 88, 48, -20],
  ['left', '4, left', 222, 1609, 88, 48, 20], ['ok', '5, select', 477, 1647, 94, 50, 0], ['right', '6, right', 733, 1610, 88, 48, -20],
  ['key', '7', 231, 1761, 88, 48, 20], ['down', '8, down', 477, 1799, 94, 50, 0], ['key', '9', 723, 1762, 88, 48, -20],
  ['key', '*', 242, 1914, 88, 48, 20], ['key', '0', 477, 1950, 94, 50, 0], ['key', '#', 712, 1912, 88, 48, -20],
];

const pct = (v, of) => (v / of) * 100 + '%';
PHONE_KEYS.forEach(([name, label, x, y, rx, ry, tilt]) => {
  const key = document.createElement('button');
  key.type = 'button';
  key.dataset.act = name;
  key.setAttribute('aria-label', label);
  if (name === 'key') key.tabIndex = -1;
  // The touch area is taller than the printed key, so thumbs rarely miss.
  const half = Math.max(ry, y > 1400 ? 74 : 58);
  Object.assign(key.style, { left: pct(x - rx - 14, 948), top: pct(y - half, 2160), width: pct(rx * 2 + 28, 948), height: pct(half * 2, 2160) });
  const shade = document.createElement('i');
  Object.assign(shade.style, { height: pct(ry, half), transform: `rotate(${tilt}deg)` });
  key.append(shade);
  $('.phone').append(key);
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

// The display inside the photo, in photo pixels.
const LCD = { x: 184, y: 596, w: 584, h: 406 };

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
  let scale;
  let x;
  let y;
  if (side) {
    scale = Math.min((w - 236) / 690, h / 520);
    x = (w - 236) / 2 - 476 * scale;
    y = h / 2 - 799 * scale;
  } else {
    scale = Math.min(w / 880, h / 1660);
    const half = h / 2 / scale;
    const middle = half * 2 >= 2160 ? 1080 : Math.max(half, Math.min(2160 - half, 1225));
    x = w / 2 - 474 * scale;
    y = h / 2 - middle * scale;
  }
  Object.assign(phone, { left: x + 'px', top: y + 'px', width: 948 * scale + 'px', height: 2160 * scale + 'px' });
  Object.assign(screen, { left: LCD.x * scale + 'px', top: LCD.y * scale + 'px', width: LCD.w * scale + 'px', height: LCD.h * scale + 'px' });
}

function space() {
  const box = $('.screen').getBoundingClientRect();
  return [box.width, box.height];
}

const measure = () => Draw.boardFor(options.frame, ...space());

function applyLook() {
  document.body.dataset.look = options.look;
  document.body.dataset.frame = options.frame ? 'on' : 'off';
  placePhone();
  // A running game keeps its board when the phone is turned; only the scale changes.
  const { game } = state;
  Draw.resize(options.look, options.frame, game ? { cols: game.cols, rows: game.rows } : measure(), ...space());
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
