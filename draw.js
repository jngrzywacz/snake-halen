// Everything on the screen. Both looks share one layout measured in LCD pixels:
// "nokia" is drawn at that tiny size and scaled up, "neon" is drawn sharp on top of it.

const CELL = 4;
const HUD = 8; // rows above the board frame; the first Snake had none

const LCD_INK = [27, 31, 14];
const NEON = {
  back: '#14110f', board: '#1c1815', dot: '#2b2520', text: '#fff3dc', quiet: '#9a8c7c',
  lime: '#c6ff3d', limeDark: '#6fae12', orange: '#ff8a1f', pink: '#ff2e7e',
};

const FONT = {
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110',
  E: '111100110100111', F: '111100110100100', G: '011100101101011', H: '101101111101101',
  I: '111010010010111', J: '001001001101010', K: '101101110101101', L: '100100100100111',
  M: '1000111011101011000110001', N: '10011101101110011001', O: '010101101101010',
  P: '110101110100100', Q: '010101101111011', R: '110101110101101',
  S: '011100010001110', T: '111010010010010', U: '101101101101111', V: '101101101101010',
  W: '1000110001101011101110001', X: '101101010101101', Y: '101101010010010', Z: '111001010100111',
  0: '111101101101111', 1: '010110010010010', 2: '111001111100111', 3: '111001111001111',
  4: '101101111001001', 5: '111100111001111', 6: '111100111101111', 7: '111001001001001',
  8: '111101111101111', 9: '111101111001111', '!': '11101', ':': '01010', '.': '00001', ',': '0000000110',
  "'": '11000', '-': '000000111000000', ' ': '0000000000',
};

function textWidth(text, k = 1) {
  let w = -1;
  for (const ch of text) w += (FONT[ch] || FONT[' ']).length / 5 + 1;
  return Math.max(0, w) * k;
}

function wrapText(text, width, measure) {
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? line + ' ' + word : word;
    if (measure(next) > width && line) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  return lines.concat(line);
}

// --- Vector art, shared by both looks -----------------------------------------

function stroke(g, color, width, path, gap) {
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  path(g);
  if (gap) {
    g.globalCompositeOperation = 'destination-out';
    g.lineWidth = width + gap * 2;
    g.stroke();
    g.globalCompositeOperation = 'source-over';
  }
  g.strokeStyle = color;
  g.lineWidth = width;
  g.stroke();
}

function shape(g, color, path, gap) {
  g.beginPath();
  path(g);
  g.lineJoin = 'round';
  if (gap) {
    g.globalCompositeOperation = 'destination-out';
    g.lineWidth = gap * 2;
    g.stroke();
    g.fill();
    g.globalCompositeOperation = 'source-over';
  }
  if (!color) g.globalCompositeOperation = 'destination-out';
  else g.fillStyle = color;
  g.fill();
  g.globalCompositeOperation = 'source-over';
}

// Electric guitar: body around 0,0 and neck pointing right, about 75 units long.
function drawGuitar(g, c, gap) {
  shape(g, c.neck, (p) => p.rect(8, -2.6, 42, 5.2), gap);
  shape(g, c.guitar, (p) => {
    p.moveTo(49, -4);
    p.lineTo(63, -8);
    p.lineTo(60, 4);
    p.lineTo(49, 4);
    p.closePath();
  }, gap);
  shape(g, c.guitar, (p) => {
    p.moveTo(20, -13);
    p.quadraticCurveTo(10, -9, 2, -11);
    p.quadraticCurveTo(-17, -17, -18, 0);
    p.quadraticCurveTo(-18, 17, 1, 13);
    p.quadraticCurveTo(10, 9, 17, 12);
    p.quadraticCurveTo(13, 5, 13, 0);
    p.quadraticCurveTo(13, -6, 20, -13);
    p.closePath();
  }, gap);
  shape(g, c.detail, (p) => p.rect(-8, -4.5, 4.5, 9));
  shape(g, c.detail, (p) => p.rect(2, -4.5, 3.5, 9));
}

// The star of the show, in a 100 x 100 box. `t` is seconds, `go` = playing hard.
function drawRocker(g, t, c, go) {
  const beat = t / 0.5;
  const bang = go ? Math.abs(Math.sin(beat * Math.PI)) : 0.25 + 0.2 * Math.sin(t * 2);
  const strum = go ? Math.sin(beat * Math.PI * 6) * 4 : Math.sin(t * 3) * 1.5;
  const gap = 2.2;

  // Coils and body.
  stroke(g, c.body, 12, (p) => p.ellipse(48, 89, 34, 5, 0, 0, Math.PI * 2), 0);
  stroke(g, c.body, 11, (p) => p.ellipse(50, 77, 23, 4, 0, 0, Math.PI * 2), gap);
  const hx = 50 + bang * 7;
  const hy = 21 + bang * 7;
  stroke(g, c.body, 13, (p) => {
    p.moveTo(64, 74);
    p.bezierCurveTo(60, 62, 34, 62, 34, 46);
    p.bezierCurveTo(34, 34, 42, 32, hx - 4, hy + 4);
  }, gap);

  // Hair flying behind the head.
  const swing = go ? Math.cos(beat * Math.PI * 2) * 5 : Math.sin(t * 2) * 1.5;
  const locks = [[-12, -9, 9], [-3, -13, 9], [6, -11, 6], [-17, 1, 8], [-20, 11, 7], [-22, 20, 5.5], [-14, 14, 6]];
  locks.forEach(([x, y, r], i) => {
    const loose = Math.max(0, y + 4) / 20;
    shape(g, c.hair, (p) => p.arc(hx + x + swing * loose * (1 + i * 0.05), hy + y - Math.abs(swing) * loose, r, 0, 7));
  });

  // Head with an open, singing mouth.
  g.save();
  g.translate(hx, hy);
  g.rotate(bang * 0.45 - 0.15);
  const jaw = go ? 3 + bang * 4 : 1.5;
  shape(g, c.body, (p) => {
    p.moveTo(-9, -8);
    p.quadraticCurveTo(8, -13, 22, -2);
    p.lineTo(6, 2);
    p.lineTo(19, 2 + jaw);
    p.quadraticCurveTo(6, 14, -8, 8);
    p.quadraticCurveTo(-13, 0, -9, -8);
  }, gap * 0.8);
  shape(g, c.shades, (p) => p.rect(1, -7, 11, 4.5));
  g.restore();

  // Guitar across the body, the tail does the strumming.
  g.save();
  g.translate(42, 57);
  g.rotate(-0.5);
  drawGuitar(g, c, gap);
  g.restore();
  stroke(g, c.body, 7, (p) => {
    p.moveTo(16, 88);
    p.bezierCurveTo(-2, 76, 6, 56, 22, 60);
    p.quadraticCurveTo(32, 62, 40, 57 + strum);
  }, gap);
}

const INK = { body: '#000', hair: '#000', guitar: '#000', neck: '#000', detail: null, shades: null };
const STAGE = {
  body: NEON.lime, hair: NEON.orange, guitar: NEON.pink, neck: '#e8d2ae', detail: '#fff3dc', shades: '#14110f',
};

// --- Renderer --------------------------------------------------------------------

const Draw = {
  init(canvas) {
    this.canvas = canvas;
    this.main = canvas.getContext('2d');
    this.lcd = document.createElement('canvas');
    this.lcdCtx = this.lcd.getContext('2d', { willReadFrequently: true });
    this.extra = document.createElement('canvas');
    this.extraCtx = this.extra.getContext('2d', { willReadFrequently: true });
    this.calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  },

  // Both phones have their original board; full screen gets as many cells as fit.
  boardFor({ frame, first }, w, h) {
    if (frame) return { cols: 20, rows: first ? 11 : 9 };
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.floor(v)));
    if (w > h) {
      const px = h / 68;
      return { cols: clamp((w / px - 4) / CELL, 17, 30), rows: 14 };
    }
    const px = w / 72;
    return { cols: 17, rows: clamp((h / px - 12) / CELL, 13, 28) };
  },

  // `first` is the Snake of the 3210: bigger board, thin frame, no score line.
  resize({ look, frame, first }, board, w, h) {
    this.look = look;
    this.frame = frame;
    this.first = first;
    this.hud = first ? 0 : HUD;
    this.W = board.cols * CELL + 4;
    this.H = board.rows * CELL + 4 + this.hud;
    const ratio = window.devicePixelRatio || 1;
    const fx = (w * ratio) / this.W;
    const fy = (h * ratio) / this.H;
    if (frame) {
      // Fill the photo's display exactly; like the real one, pixels are a little taller than wide.
      this.Sx = Math.min(14, Math.max(4, Math.ceil(fx)));
      this.Sy = Math.min(17, Math.max(5, Math.ceil(fy)));
    } else this.Sx = this.Sy = Math.max(1, Math.floor(Math.min(fx, fy)));
    this.canvas.width = this.W * this.Sx;
    this.canvas.height = this.H * this.Sy;
    this.canvas.style.width = (frame ? w : this.canvas.width / ratio) + 'px';
    this.canvas.style.height = (frame ? h : this.canvas.height / ratio) + 'px';
    this.lcd.width = this.W;
    this.lcd.height = this.H;
    this.makeGrid();
  },

  // The thin gaps between LCD pixels.
  makeGrid() {
    const { Sx, Sy } = this;
    const tile = document.createElement('canvas');
    tile.width = Sx;
    tile.height = Sy;
    const g = tile.getContext('2d');
    const line = Math.max(1, Math.round(Sx / 11));
    g.fillStyle = 'rgba(0,0,0,0.42)';
    g.fillRect(0, Sy - line, Sx, line);
    g.fillRect(Sx - line, 0, line, Sy - line);
    this.grid = Sx >= 4 ? this.main.createPattern(tile, 'repeat') : null;
  },

  get nokia() { return this.look === 'nokia'; },

  // --- Small helpers: `tone` is ink, faint, clear (nokia) or any colour (neon) ---

  tone(g, nokiaTone, neonColor) {
    g.globalCompositeOperation = 'source-over';
    if (!this.nokia) g.fillStyle = neonColor;
    else if (nokiaTone === 'clear') {
      g.globalCompositeOperation = 'destination-out';
      g.fillStyle = '#000';
    } else g.fillStyle = nokiaTone === 'faint' ? 'rgba(0,0,0,0.4)' : '#000';
  },

  rect(x, y, w, h, nokiaTone = 'ink', neonColor = NEON.text) {
    this.tone(this.g, nokiaTone, neonColor);
    this.g.fillRect(x, y, w, h);
    this.g.globalCompositeOperation = 'source-over';
  },

  // Small block letters: score, logo and everything in the neon look.
  text(str, x, y, { k = 1, align = 'left', tone = 'ink', color = NEON.text } = {}) {
    const width = textWidth(str, k);
    if (align === 'right') x -= width;
    if (align === 'center') x = Math.round(x - width / 2);
    this.tone(this.g, tone, color);
    for (const ch of str) {
      const bits = FONT[ch] || FONT[' '];
      const cols = bits.length / 5;
      for (let i = 0; i < bits.length; i++) {
        if (bits[i] === '1') this.g.fillRect(x + (i % cols) * k, y + Math.floor(i / cols) * k, k, k);
      }
      x += (cols + 1) * k;
    }
    this.g.globalCompositeOperation = 'source-over';
  },

  // Menu words: the phone's own mixed-case font in the old look, block letters in neon.
  label(str, x, y, opts = {}) {
    if (!this.nokia) return this.text(str.toUpperCase(), x, y + 1, opts);
    const { align = 'left', tone = 'ink', bold = false } = opts;
    if (align === 'right') x -= phoneWidth(str, bold);
    if (align === 'center') x = Math.round(x - phoneWidth(str, bold) / 2);
    this.tone(this.g, tone);
    for (const ch of str) {
      const glyph = PHONE_FONT[ch] || PHONE_FONT[' '];
      glyph.forEach((row, j) => {
        for (let i = 0; i < row.length; i++) if (row[i] === '#') this.g.fillRect(x + i, y + j, bold ? 2 : 1, 1);
      });
      x += glyphWidth(glyph, bold) + 1;
    }
    this.g.globalCompositeOperation = 'source-over';
  },

  rocker(x, y, size, t, go, alpha = 1) {
    const w = this.nokia ? size : Math.round(size * this.Sx);
    const h = this.nokia ? size : Math.round(size * this.Sy);
    if (this.extra.width !== w || this.extra.height !== h) {
      this.extra.width = w;
      this.extra.height = h;
    }
    const e = this.extraCtx;
    e.setTransform(1, 0, 0, 1, 0, 0);
    e.clearRect(0, 0, w, h);
    e.setTransform(w / 100, 0, 0, h / 100, 0, 0);
    drawRocker(e, this.calm.matches ? 0.1 : t, this.nokia ? INK : STAGE, go);
    if (this.nokia) this.harden(e, w, h, 120);
    this.g.globalAlpha = alpha;
    this.g.drawImage(this.extra, x, y, size, size);
    this.g.globalAlpha = 1;
  },

  // Turns soft edges into pure on/off pixels.
  harden(ctx, w, h, limit) {
    const img = ctx.getImageData(0, 0, w, h);
    for (let i = 3; i < img.data.length; i += 4) img.data[i] = img.data[i] > limit ? 255 : 0;
    ctx.putImageData(img, 0, 0);
  },

  // --- Screens -------------------------------------------------------------------

  render(state) {
    const m = this.main;
    m.setTransform(1, 0, 0, 1, 0, 0);
    if (this.nokia) {
      this.g = this.lcdCtx;
      this.g.clearRect(0, 0, this.W, this.H);
    } else {
      this.g = m;
      m.fillStyle = NEON.back;
      m.fillRect(0, 0, this.canvas.width, this.canvas.height);
      m.setTransform(this.Sx, 0, 0, this.Sy, 0, 0);
    }
    const { screen } = state;
    if (screen === 'play' || screen === 'ready' || screen === 'dying') this.drawGame(state);
    else if (screen === 'splash') this.drawSplash(state);
    else if (screen === 'menu') this.drawMenu(state);
    else this.drawPanel(state);
    if (this.nokia) this.showLcd(state);
  },

  // Only the dark pixels are painted; the glass behind them is the photo (or the page).
  showLcd(state) {
    const { W, H, main: m } = this;
    const img = this.lcdCtx.getImageData(0, 0, W, H);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3];
      [d[i], d[i + 1], d[i + 2]] = LCD_INK;
      // Two faint layers on top of each other stay faint.
      d[i + 3] = a > 210 ? 238 : a > 50 ? 62 : 0;
    }
    this.lcdCtx.putImageData(img, 0, 0);
    const { width, height } = this.canvas;
    m.clearRect(0, 0, width, height);
    m.imageSmoothingEnabled = false;
    m.drawImage(this.lcd, 0, 0, width, height);
    if (this.grid) {
      m.globalCompositeOperation = 'destination-out';
      m.fillStyle = this.grid;
      m.fillRect(0, 0, width, height);
      m.globalCompositeOperation = 'source-over';
    }
    // The backlight breathes with the beat during a solo.
    const { game } = state;
    if (game && game.soloLeft > 0 && state.screen === 'play' && !this.calm.matches) {
      const glow = 0.16 * Math.max(0, Math.cos(this.soloTime(game) * Math.PI * 4));
      m.globalCompositeOperation = 'destination-over';
      m.fillStyle = `rgba(214,255,150,${glow})`;
      m.fillRect(0, 0, width, height);
      m.globalCompositeOperation = 'source-over';
    }
  },

  soloTime(game) {
    return (SOLO_MS - game.soloLeft) / 1000;
  },

  // Where the list of choices sits; also used to find which row was touched.
  // On the old phone: three lines, a scroll bar and the "Select" key below them.
  listBox(screen, count) {
    const { W, H, frame, nokia } = this;
    if (screen === 'menu' || (nokia && frame && screen === 'paused')) {
      if (frame && nokia) return { x: 0, y: 6, w: 79, rowH: 10, visible: Math.min(count, 3), bar: 82 };
      const top = frame ? 0 : 33;
      const rowH = frame ? 8 : Math.max(nokia ? 10 : 8, Math.min(11, Math.floor((H - top) / count)));
      const visible = Math.min(count, Math.floor((H - top + 1) / rowH));
      const w = frame ? 51 : W - 4;
      return { x: frame ? 0 : 2, y: top, w: count > visible ? w - 3 : w, rowH, visible, bar: (frame ? 0 : 2) + w - 1 };
    }
    const rowH = frame ? (nokia ? 10 : 8) : 11;
    const w = 52;
    const bottom = frame ? H : Math.min(H, Math.round(H / 2) + 36);
    return { x: Math.round((W - w) / 2), y: bottom - rowH * count, w, rowH, visible: count };
  },

  firstRow(box, count, selected) {
    return Math.max(0, Math.min(count - box.visible, selected - Math.floor(box.visible / 2)));
  },

  rowAt(state, clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    const x = ((clientX - r.left) / r.width) * this.W;
    const y = ((clientY - r.top) / r.height) * this.H;
    const box = this.listBox(state.screen, state.items.length);
    if (x < box.x || x > box.x + box.w || y < box.y) return -1;
    const row = Math.floor((y - box.y) / box.rowH);
    return row < box.visible ? row + this.firstRow(box, state.items.length, state.selected) : -1;
  },

  drawList(state) {
    const { items, selected } = state;
    const box = this.listBox(state.screen, items.length);
    const first = this.firstRow(box, items.length, selected);
    for (let i = 0; i < box.visible; i++) {
      const item = items[first + i];
      const y = box.y + i * box.rowH;
      const on = first + i === selected;
      const high = this.nokia ? box.rowH : box.rowH - 1;
      if (on) this.rect(box.x, y, box.w, high, 'ink', NEON.lime);
      const ty = y + (this.nokia ? Math.floor((high - 8) / 2) : Math.floor((high - 5) / 2) - 1);
      const tone = on ? 'clear' : 'ink';
      this.label(item.label, box.x + 2, ty, { tone, color: on ? NEON.back : NEON.text });
      if (item.value) this.label(item.value, box.x + box.w - 2, ty, { align: 'right', tone, color: on ? NEON.back : NEON.orange });
    }
    if (items.length > box.visible) {
      const h = box.visible * box.rowH - 1;
      if (this.nokia) {
        // A thin line with a small block that slides along it.
        this.rect(box.bar, box.y, 1, h);
        const at = box.y + Math.round(((h - 5) * selected) / (items.length - 1));
        this.rect(box.bar - 1, at, 3, 5);
      } else {
        const bar = Math.round((h * box.visible) / items.length);
        this.rect(box.bar, box.y + Math.round(((h - bar) * first) / (items.length - box.visible)), 1, bar, 'ink', NEON.quiet);
      }
    }
    if (this.nokia && this.frame && box.bar) {
      this.text(String(selected + 1), 83, 0, { align: 'right' });
      this.label('Select', 42, 39, { align: 'center', bold: true });
    }
  },

  drawSplash(state) {
    const { W, H, frame } = this;
    if (frame) {
      this.text('SNAKE', 1, 2, { k: 2, color: NEON.lime });
      this.text('HALEN', 1, 15, { k: 2, color: NEON.pink });
      this.rocker(W - 46, 1, 46, state.t, true);
    } else {
      const top = Math.round(H / 2) - 48;
      this.text('SNAKE', Math.round(W / 2), top, { k: 3, align: 'center', color: NEON.lime });
      this.text('HALEN', Math.round(W / 2), top + 18, { k: 3, align: 'center', color: NEON.pink });
      this.rocker(Math.round(W / 2) - 30, top + 36, 60, state.t, true);
    }
  },

  drawMenu(state) {
    const { W, H, frame } = this;
    if (!frame) {
      this.text('SNAKE', 2, 4, { k: 2, color: NEON.lime });
      this.text('HALEN', 2, 17, { k: 2, color: NEON.pink });
      this.rocker(W - 29, 2, 29, state.t, true);
    } else if (!this.nokia) this.rocker(W - 32, H - 40, 32, state.t, true);
    this.drawList(state);
  },

  drawPanel(state) {
    const { W, H, frame, nokia } = this;
    const mid = Math.round(W / 2);
    const top = frame ? 0 : Math.max(2, Math.round(H / 2) - 40);
    const line = nokia ? 9 : 8;
    if (state.screen === 'help') {
      wrapText(nokia ? state.message : state.message.toUpperCase(), W - 4, nokia ? phoneWidth : textWidth)
        .forEach((text, i) => this.label(text, mid, top + i * line, { align: 'center' }));
    } else if (state.screen === 'paused') {
      if (!(nokia && frame)) this.label('Paused', mid, top + 6, { k: 2, align: 'center', color: NEON.lime });
    } else {
      const { game, best, isBest } = state;
      const title = game.status === 'win' ? 'You win!' : 'Game over!';
      const color = game.status === 'win' ? NEON.lime : NEON.pink;
      if (nokia || frame) this.label(title, mid, top, { align: 'center', color, k: nokia ? 1 : 2 });
      else title.split(' ').forEach((w, i) => this.label(w, mid, top + i * 12, { k: 2, align: 'center', color }));
      const y = top + (nokia ? 10 : frame ? 13 : 28);
      this.label('Score: ' + game.score, mid, y, { align: 'center' });
      const blink = isBest && Math.floor(state.t * 2) % 2;
      const bestY = y + (nokia && !frame ? 10 : nokia ? 0 : 7);
      if (nokia && frame) {
        // Only room for one line: swap between this score and the best one.
        if (Math.floor(state.t / 1.5) % 2) {
          this.rect(0, y, W, 9, 'clear');
          this.label(isBest ? 'New top score!' : 'Top score: ' + best, mid, y, { align: 'center' });
        }
      } else if (!blink) this.label(isBest ? 'New best!' : 'Best: ' + best, mid, bestY, { align: 'center', color: NEON.orange });
    }
    this.drawList(state);
  },

  drawGame(state) {
    const { game, screen } = state;
    const { W, H, hud } = this;
    const solo = game.soloLeft > 0;
    const t = this.soloTime(game);

    if (!this.first) this.drawHud(game, state);
    this.drawFrame(game.walls);

    const g = this.g;
    g.save();
    g.beginPath();
    g.rect(1, hud + 1, W - 3, H - hud - 2);
    g.clip();
    if (!this.nokia) this.drawFloor(game);
    if (solo) {
      const size = Math.min(W - 4, H - hud - 2);
      if (!this.nokia) this.drawBeams(t);
      this.rocker(Math.round((W - size) / 2), H - 1 - size, size, t, true, this.nokia ? 0.4 : 0.3);
      this.drawNotes(t);
    }
    if (game.food) this.drawFood(game.food, state.t);
    if (game.guitar) this.drawBonus(game.guitar, state.t);
    const hide = screen === 'dying' && Math.floor(state.dyingFor / 150) % 2;
    const snake = this.first ? this.snakeFirst : this.nokia ? this.snakeNokia : this.snakeNeon;
    if (!hide) snake.call(this, game, t, screen);
    g.restore();

    if (screen === 'ready') {
      const n = String(Math.ceil(state.readyLeft / 450));
      const x = Math.round(W / 2);
      const y = Math.round((H + hud) / 2) - 8;
      this.rect(x - 8, y - 4, 16, 23, 'clear', NEON.back);
      this.text(n, x, y, { k: 3, align: 'center', color: NEON.lime });
    }
  },

  drawHud(game, state) {
    const right = this.W - 1;
    this.text(String(game.score).padStart(4, '0'), 1, 0, { color: NEON.text });
    if (game.soloLeft > 0) {
      this.text('X2', right - 29, 0, { color: NEON.pink });
      const full = 20;
      this.rect(right - full, 2, full, 1, 'faint', NEON.dot);
      this.rect(right - full, 1, Math.ceil((full * game.soloLeft) / SOLO_MS), 3, 'ink', NEON.pink);
    } else if (game.guitar) {
      const left = String(game.guitar.left);
      this.text(left, right, 0, { align: 'right', color: NEON.pink });
      const x = right - textWidth(left) - 10;
      if (this.nokia) this.sprite(SPRITES.guitar, x, 0);
      else this.neonGuitar(x + 2.6, 2.5, 0);
    } else if (!this.nokia) {
      this.text('BEST ' + state.best, right, 0, { align: 'right', color: NEON.quiet });
    }
  },

  // A frame means walls. Without walls the original showed only the line under the score.
  drawFrame(walls) {
    const { W, H, hud } = this;
    if (this.first) return this.drawFirstFrame(walls);
    const right = W - 2;
    const draw = (x, y, w, h) => this.rect(x, y, w, h, 'ink', walls ? NEON.orange : NEON.quiet);
    if (this.nokia) draw(0, 6, right + 1, 1);
    if (walls) {
      draw(0, hud, right + 1, 1);
      draw(0, H - 1, right + 1, 1);
      draw(0, hud, 1, H - hud);
      draw(right, hud, 1, H - hud);
    } else if (!this.nokia) {
      for (let x = 0; x <= right; x += 3) {
        draw(x, HUD, 1, 1);
        draw(x, H - 1, 1, 1);
      }
      for (let y = HUD; y < H; y += 3) {
        draw(0, y, 1, 1);
        draw(right, y, 1, 1);
      }
    }
  },

  // One thin box around everything. Open edges did not exist back then: ours are dotted.
  drawFirstFrame(walls) {
    const [right, bottom] = [this.W - 2, this.H - 2];
    const gap = walls ? 1 : 3;
    for (let x = 0; x <= right; x += gap) [0, bottom].forEach((y) => this.rect(x, y, 1, 1));
    for (let y = 0; y <= bottom; y += gap) [0, right].forEach((x) => this.rect(x, y, 1, 1));
  },

  // Top left pixel of a cell. Neon centres its shapes, so it starts one pixel earlier.
  cellX(c) { return (this.nokia ? 2 : 1.5) + c * CELL; },
  cellY(c) { return (this.first ? 2 : this.nokia ? HUD + 3 : HUD + 2) + c * CELL; },

  sprite(rows, x, y) {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) if (row[i] === '#') this.rect(x + i, y + j, 1, 1);
    });
  },

  drawFood(f, t) {
    const x = this.cellX(f.x);
    const y = this.cellY(f.y);
    if (this.nokia) return this.sprite(this.first ? SPRITES.firstFood : SPRITES.food, x, y);
    const g = this.g;
    const r = 1.25 + 0.12 * Math.sin(t * 5);
    g.fillStyle = 'rgba(255,138,31,0.22)';
    g.beginPath();
    g.arc(x + 2, y + 2, r + 0.9, 0, 7);
    g.fill();
    g.fillStyle = NEON.orange;
    g.beginPath();
    g.arc(x + 2, y + 2, r, 0, 7);
    g.fill();
  },

  drawBonus(b, t) {
    if (b.left < 10 && Math.floor(t * 5) % 2) return;
    const x = this.cellX(b.x);
    const y = this.cellY(b.y);
    if (this.nokia) return this.sprite(SPRITES.guitar, x, y);
    const g = this.g;
    g.fillStyle = 'rgba(255,46,126,0.22)';
    g.beginPath();
    g.ellipse(x + 4, y + 2, 5 + 0.4 * Math.sin(t * 6), 3.2, 0, 0, 7);
    g.fill();
    this.neonGuitar(x + 1.9, y + 2, 0.1 * Math.sin(t * 6));
  },

  neonGuitar(x, y, tilt) {
    const g = this.g;
    g.save();
    g.translate(x, y);
    g.rotate(tilt);
    g.scale(0.1, 0.12);
    drawGuitar(g, STAGE, 0);
    g.restore();
  },

  // Plain blocks joined into one solid line; the head looks like the rest.
  snakeFirst(game, t) {
    const join = { right: [3, 0, 1, 3], left: [-1, 0, 1, 3], down: [0, 3, 3, 1], up: [0, -1, 3, 1] };
    game.snake.forEach((c, i) => {
      const x = this.cellX(c.x);
      const y = this.cellY(c.y);
      this.rect(x, y, 3, 3);
      [game.snake[i - 1], game.snake[i + 1]].forEach((next) => {
        if (!next) return;
        const [dx, dy, w, h] = join[stepDir(c, next)];
        this.rect(x + dx, y + dy, w, h);
      });
    });
    if (game.soloLeft > 0) this.wildHair(game, t);
  },

  snakeNokia(game, t) {
    const s = game.snake;
    const X = (c) => this.cellX(c.x);
    const Y = (c) => this.cellY(c.y);
    for (let i = s.length - 1; i > 0; i--) {
      const c = s[i];
      const ahead = stepDir(c, s[i - 1]);
      if (i === s.length - 1) {
        this.sprite(SPRITES.tail[ahead], X(c), Y(c));
        continue;
      }
      const behind = stepDir(c, s[i + 1]);
      const straight = ahead === OPPOSITE[behind];
      this.sprite(straight ? SPRITES.straight[ahead] : SPRITES.corner[[ahead, behind].sort().join(' ')], X(c), Y(c));
      if (c.fat) {
        // Food that was eaten here still bulges until the tail has passed.
        const upright = straight && (ahead === 'up' || ahead === 'down');
        const lumps = upright ? [[0, 0], [3, 0], [0, 1], [3, 1]] : [[1, -1], [2, -1], [1, 2], [2, 2]];
        lumps.forEach(([x, y]) => this.rect(X(c) + x, Y(c) + y, 1, 1));
      }
    }

    const h = s[0];
    const d = DIRS[game.dir];
    const f = game.food;
    const nx = (h.x + d.x + game.cols) % game.cols;
    const ny = (h.y + d.y + game.rows) % game.rows;
    const hungry = f && f.x === nx && f.y === ny;
    this.sprite((hungry ? SPRITES.headOpen : SPRITES.head)[game.dir], X(h), Y(h) - 1);
    if (game.soloLeft > 0) this.wildHair(game, t);
  },

  // Loose pixels thrown backwards, swapping on every beat.
  wildHair(game, t) {
    const d = DIRS[game.dir];
    const [h] = game.snake;
    const flip = Math.floor(t * 4) % 2;
    [[-1, -2], [0, -3], [-2, -3], [-3, -2], [-1, 3], [0, 4], [-2, 4], [-3, 3], [1, -3], [1, 4]].forEach(([back, side], i) => {
      if ((i + flip) % 3 === 0) return;
      const x = d.x ? 1 + back * d.x : side;
      const y = d.x ? side : 1 + back * d.y;
      this.rect(this.cellX(h.x) + x, this.cellY(h.y) + y, 1, 1);
    });
  },

  snakeNeon(game, t, screen) {
    const g = this.g;
    const s = game.snake;
    const p = screen === 'dying' ? 1 : Math.min(1, game.acc / game.stepMs);
    const d = DIRS[game.dir];
    const at = (c) => ({ x: this.cellX(c.x) + 2, y: this.cellY(c.y) + 2 });
    const back = CELL * (1 - p);

    // The body is one line through the cells; it is cut where it passes an edge.
    const runs = [[]];
    const head = at(s[0]);
    head.x -= d.x * back;
    head.y -= d.y * back;
    runs[0].push(head);
    const path = s.slice(1);
    let prev = s[0];
    const join = (c, part) => {
      const dx = c.x - prev.x;
      const dy = c.y - prev.y;
      const q = at(c);
      const a = at(prev);
      const run = runs[runs.length - 1];
      if (Math.abs(dx) + Math.abs(dy) <= 1) {
        run.push({ x: a.x + (q.x - a.x) * part, y: a.y + (q.y - a.y) * part });
      } else {
        const ox = -Math.sign(dx) * CELL;
        const oy = -Math.sign(dy) * CELL;
        run.push({ x: a.x + ox * part, y: a.y + oy * part });
        runs.push([{ x: q.x - ox, y: q.y - oy }, { x: q.x - ox * (1 - part), y: q.y - oy * (1 - part) }]);
      }
      prev = c;
    };
    path.forEach((c) => join(c, 1));
    const last = s[s.length - 1];
    if (game.prevTail.x !== last.x || game.prevTail.y !== last.y) join(game.prevTail, 1 - p);

    const solo = game.soloLeft > 0;
    const trace = (color, width, dash, offset = 0) => {
      g.strokeStyle = color;
      g.lineWidth = width;
      g.lineCap = g.lineJoin = 'round';
      g.setLineDash(dash || []);
      g.lineDashOffset = offset;
      runs.forEach((run) => {
        g.beginPath();
        run.forEach((q, i) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)));
        g.stroke();
      });
      g.setLineDash([]);
    };
    trace(solo ? 'rgba(255,46,126,0.28)' : 'rgba(198,255,61,0.16)', 5);
    trace(NEON.lime, 3);
    if (solo) trace(NEON.pink, 1.2, [2, 3], -t * 20);
    else trace(NEON.limeDark, 0.7, [0.1, 3.9]);

    // When the snake leaves through an edge its head is drawn on both sides.
    const heads = [head];
    const second = s[1];
    if (Math.abs(s[0].x - second.x) + Math.abs(s[0].y - second.y) > 1) {
      const from = at(second);
      heads.push({ x: from.x + d.x * CELL * p, y: from.y + d.y * CELL * p });
    }
    heads.forEach((q) => {
      g.save();
      g.translate(q.x, q.y);
      g.rotate(Math.atan2(d.y, d.x));
      if (solo) {
        const wave = Math.sin(t * Math.PI * 4);
        g.fillStyle = NEON.orange;
        [[-1, -2, 1.5], [-2.8, -1.7, 1.5], [-4.4, -1.2, 1.2], [-1, 2, 1.5], [-2.8, 1.7, 1.5], [-4.4, 1.2, 1.2], [-2, 0, 2]].forEach(([x, y, r]) => {
          g.beginPath();
          g.arc(x, y - wave * x * 0.25, r, 0, 7);
          g.fill();
        });
      }
      g.fillStyle = NEON.lime;
      g.beginPath();
      g.ellipse(0.3, 0, 2.3, 1.95, 0, 0, 7);
      g.fill();
      g.fillStyle = NEON.back;
      if (solo) g.fillRect(0.3, -1.6, 1, 3.2); // sunglasses
      else {
        [-0.95, 0.95].forEach((y) => {
          g.beginPath();
          g.arc(0.9, y, 0.45, 0, 7);
          g.fill();
        });
      }
      g.restore();
    });
  },

  // --- Stage ------------------------------------------------------------------------

  drawFloor(game) {
    const g = this.g;
    g.fillStyle = NEON.board;
    g.fillRect(1, HUD + 1, this.W - 3, this.H - HUD - 2);
    g.fillStyle = NEON.dot;
    for (let y = 1; y < game.rows; y++) {
      for (let x = 1; x < game.cols; x++) g.fillRect(this.cellX(x) - 0.2, this.cellY(y) - 0.2, 0.4, 0.4);
    }
  },

  drawBeams(t) {
    const { g, W, H } = this;
    const sway = this.calm.matches ? 0 : t;
    [[0.15, '255,46,126', 0], [0.5, '255,138,31', 2], [0.85, '198,255,61', 4]].forEach(([at, rgb, phase]) => {
      const x = W * at;
      const aim = x + Math.sin(sway * 1.6 + phase) * W * 0.45;
      const fade = g.createLinearGradient(0, HUD, 0, H);
      fade.addColorStop(0, `rgba(${rgb},0.34)`);
      fade.addColorStop(1, `rgba(${rgb},0.02)`);
      g.fillStyle = fade;
      g.beginPath();
      g.moveTo(x - 1, HUD);
      g.lineTo(x + 1, HUD);
      g.lineTo(aim + W * 0.16, H);
      g.lineTo(aim - W * 0.16, H);
      g.fill();
    });
  },

  drawNotes(t) {
    if (this.calm.matches) return;
    const { W, H } = this;
    const tall = H - this.hud - 8;
    for (let i = 0; i < 5; i++) {
      const p = (t * 0.45 + i * 0.2) % 1;
      const x = Math.round(W * (0.08 + 0.21 * i) + Math.sin(t * 3 + i) * 2);
      const y = Math.round(H - 8 - p * tall);
      const color = i % 2 ? 'rgba(255,138,31,0.55)' : 'rgba(255,46,126,0.55)';
      this.rect(x + 2, y, 1, 5, 'faint', color);
      this.rect(x + 3, y, 2, 1, 'faint', color);
      this.rect(x, y + 4, 2, 2, 'faint', color);
    }
  },
};
