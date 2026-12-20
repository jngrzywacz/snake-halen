// All sound is made in code: Nokia-style beeps and a plucked-string guitar model.
// Every solo is composed on the spot from original phrases, so no two are the same.

const BPM = 120;
const BEAT = 60 / BPM;
const SOLO_BEATS = 16;
const hz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

// --- Composing ---------------------------------------------------------------

const CHORDS = {
  A: { root: 45, tones: [0, 3, 7] },
  F: { root: 41, tones: [0, 4, 7] },
  G: { root: 43, tones: [0, 4, 7] },
  C: { root: 48, tones: [0, 4, 7] },
  D: { root: 50, tones: [0, 3, 7] },
  E: { root: 40, tones: [0, 4, 7] },
};

const PROGRESSIONS = [
  ['A', 'F', 'G', 'A'],
  ['A', 'C', 'D', 'A'],
  ['A', 'G', 'F', 'E'],
];

const PENTA = [0, 3, 5, 7, 10];
const pentaNote = (i) => 57 + 12 * Math.floor(i / 5) + PENTA[((i % 5) + 5) % 5];

function chordNotes(name) {
  const { root, tones } = CHORDS[name];
  const all = [];
  for (let oct = 0; oct < 6; oct++) tones.forEach((t) => all.push(root + t + 12 * oct));
  return all.filter((n) => n >= 62 && n <= 91);
}

// Note: t and d in beats, n = midi, tap = hammered instead of picked,
// bend = semitones the note starts away from its target, dive = semitones it drops.
function composeSolo() {
  const chords = pick(PROGRESSIONS);
  const notes = [];
  const add = (t, d, n, extra) => notes.push({ t, d, n, ...extra });

  // Bar 1: a screaming bend, then a fast run down.
  const top = pick([76, 79, 81]);
  add(0, 1.9, top, { bend: -2, vib: 0.5 });
  let i = pick([13, 14, 15]);
  for (let k = 0; k < 12; k++) {
    add(2 + k / 6, 1 / 6, pentaNote(i), { tap: k % 3 !== 0 });
    i += k % 3 === 2 ? 1 : -1;
  }

  // Bars 2 and 3: two-handed tapping through the chords.
  for (let bar = 1; bar <= 2; bar++) {
    const tones = chordNotes(chords[bar]);
    const shape = pick([[0, 1, 3, 1, 3, 0], [3, 0, 1, 3, 1, 0], [0, 2, 3, 2, 1, 3]]);
    for (let b = 0; b < 4; b++) {
      const base = Math.min(bar === 1 ? b : 3 - (b % 3), tones.length - 4);
      shape.forEach((s, k) => add(bar * 4 + b + k / 6, 1 / 6, tones[base + s], { tap: b + k > 0 }));
    }
  }

  // Bar 4: climb to the top, hold it, then dive bomb.
  for (let k = 0; k < 9; k++) add(12 + k / 6, 1 / 6, pentaNote(7 + k), { tap: k % 2 === 1 });
  add(13.5, 2.5, pick([81, 84, 88]), { bend: -2, vib: 0.8, dive: 30 });
  return { chords, notes };
}

// --- Playing the string ------------------------------------------------------

// One vibrating string: a delay line whose length is the pitch. Changing the
// length while it rings gives real hammer-ons, bends and whammy dives.
function renderString(rate, seconds, notes, { bright = 0.75, tapForce = 0.5, gap = 0 } = {}) {
  const out = new Float32Array(Math.ceil(rate * seconds));
  const size = 4096;
  const line = new Float32Array(size);
  let w = 0;
  let last = 0;
  let idx = -1;
  let note = null;
  let burst = 0;
  let burstLen = 1;
  let force = 0;
  let soft = 0;
  let drift = 0;
  for (let s = 0; s < out.length; s++) {
    const time = s / rate;
    while (idx + 1 < notes.length && notes[idx + 1].t * BEAT <= time) {
      note = notes[++idx];
      burstLen = burst = Math.round(rate / hz(note.n));
      force = note.tap ? tapForce : 1;
    }
    if (!note) continue;
    const age = time - note.t * BEAT;
    const len = note.d * BEAT;
    let n = note.n;
    if (note.bend) n += note.bend * Math.max(0, 1 - age / 0.16);
    if (note.vib && age > 0.3) n += note.vib * Math.sin((age - 0.3) * 2 * Math.PI * 6) * Math.min(1, (age - 0.3) * 3);
    if (note.dive) {
      const p = Math.min(1, Math.max(0, (age - len * 0.45) / (len * 0.55)));
      n -= note.dive * p * p;
    }
    // The loop filter itself delays the sound a little; take that off the length.
    const delay = Math.min(size - 2, rate / hz(n) - (1 - bright) / bright);
    const whole = Math.floor(delay);
    const frac = delay - whole;
    const a = line[(w - whole + size) % size];
    const b = line[(w - whole - 1 + size) % size];
    const x = a + (b - a) * frac;
    last = bright * x + (1 - bright) * last;
    const ringing = age < len - gap;
    let v = last * (ringing ? 0.9985 : 0.93);
    // Long notes feed back from the amp and keep singing at a steady loudness.
    if (note.vib && ringing) {
      drift += 0.002 * (last - drift); // without this the string slowly wanders off centre
      v = (last - drift) * (1.015 - 0.15 * Math.min(1, last * last));
    }
    if (burst > 0) {
      soft = 0.5 * soft + 0.5 * (Math.random() * 2 - 1);
      // A new pick stops the old vibration; a tap keeps most of it.
      v = v * (force === 1 ? 0.3 : 0.75) + soft * force;
      burst--;
    }
    line[w] = v;
    out[s] = v;
    w = (w + 1) % size;
  }
  return out;
}

function renderRhythm(rate, seconds, chords) {
  const hits = [0, 1.5, 2, 3.5];
  const voice = (shift) => {
    const notes = [];
    chords.forEach((c, bar) =>
      hits.forEach((h, i) => {
        const end = i + 1 < hits.length ? hits[i + 1] : 4;
        notes.push({ t: bar * 4 + h, d: end - h, n: CHORDS[c].root + shift });
      })
    );
    return renderString(rate, seconds, notes, { bright: 0.6, gap: 0.05 });
  };
  const low = voice(0);
  const fifth = voice(7);
  for (let i = 0; i < low.length; i++) low[i] += fifth[i];
  return low;
}

function renderBand(rate, seconds, chords) {
  const out = new Float32Array(Math.ceil(rate * seconds));
  const hit = (beat, dur, fn) => {
    const from = Math.floor(beat * BEAT * rate);
    const count = Math.min(Math.floor(dur * rate), out.length - from);
    for (let i = 0; i < count; i++) out[from + i] += fn(i / rate);
  };
  const noise = () => Math.random() * 2 - 1;
  const hiss = (gain, decay) => {
    let prev = 0;
    return (t) => {
      const n = noise();
      const high = n - prev;
      prev = n;
      return high * gain * Math.exp(-t * decay);
    };
  };
  const kick = (t) => Math.sin(2 * Math.PI * (48 * t + 5 * (1 - Math.exp(-t * 30)))) * Math.exp(-t * 11) * 0.9;
  const snare = (t) => (noise() * 0.5 + Math.sin(2 * Math.PI * 190 * t) * 0.5) * Math.exp(-t * 17) * 0.7;

  hit(0, 1.6, hiss(0.22, 3));
  for (let bar = 0; bar < 4; bar++) {
    const b = bar * 4;
    [0, 1.5, 2].forEach((h) => hit(b + h, 0.35, kick));
    [1, 3].forEach((h) => hit(b + h, 0.25, snare));
    for (let h = 0; h < 8; h++) hit(b + h / 2, 0.06, hiss(h % 2 ? 0.07 : 0.12, 60));
  }
  [15.25, 15.5, 15.75].forEach((h) => hit(h, 0.2, snare));

  const bassNotes = [];
  chords.forEach((c, bar) => {
    for (let h = 0; h < 8; h++) bassNotes.push({ t: bar * 4 + h / 2, d: 0.5, n: CHORDS[c].root - 12 });
  });
  const bass = renderString(rate, seconds, bassNotes, { bright: 0.35, gap: 0.03 });
  for (let i = 0; i < out.length; i++) out[i] += bass[i] * 0.9;
  return out;
}

// --- Amp ----------------------------------------------------------------------

function driveCurve(amount) {
  const n = 2048;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) curve[i] = Math.tanh(((i / (n - 1)) * 2 - 1) * amount);
  return curve;
}

function chain(ctx, ...nodes) {
  for (let i = 0; i + 1 < nodes.length; i++) nodes[i].connect(nodes[i + 1]);
  return nodes[nodes.length - 1];
}

function filter(ctx, type, frequency, Q = 0.7, gain = 0) {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = frequency;
  f.Q.value = Q;
  f.gain.value = gain;
  return f;
}

function level(ctx, value) {
  const g = ctx.createGain();
  g.gain.value = value;
  return g;
}

function source(ctx, data, rate) {
  const buffer = ctx.createBuffer(1, data.length, rate);
  buffer.copyToChannel(data, 0);
  const node = ctx.createBufferSource();
  node.buffer = buffer;
  return node;
}

function amp(ctx, input, { drive, volume, output }) {
  const shaper = ctx.createWaveShaper();
  shaper.curve = driveCurve(drive);
  shaper.oversample = '4x';
  return chain(
    ctx, input,
    filter(ctx, 'highpass', 110), shaper,
    filter(ctx, 'highpass', 90), filter(ctx, 'peaking', 1300, 0.8, 4),
    filter(ctx, 'lowpass', 4600), filter(ctx, 'lowpass', 5200),
    level(ctx, volume), output
  );
}

// Connects a whole solo to `output` and starts it. Also used by offline tests.
function playSoloInto(ctx, output, song) {
  const rate = ctx.sampleRate;
  const when = ctx.currentTime + 0.02;
  const lead = source(ctx, song.lead, rate);
  const rhythm = source(ctx, song.rhythm, rate);
  const band = source(ctx, song.band, rate);

  const leadBus = level(ctx, 1);
  amp(ctx, lead, { drive: 14, volume: 0.36, output: leadBus });
  amp(ctx, rhythm, { drive: 9, volume: 0.13, output });
  chain(ctx, band, level(ctx, 0.42), output);

  // Slow phaser on the lead.
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.45;
  const depth = level(ctx, 500);
  lfo.connect(depth);
  let node = leadBus;
  for (let i = 0; i < 4; i++) {
    const stage = filter(ctx, 'allpass', 900, 0.6);
    depth.connect(stage.frequency);
    node.connect(stage);
    node = stage;
  }
  chain(ctx, node, level(ctx, 0.5), output);
  leadBus.connect(output);

  // Echo.
  const echo = ctx.createDelay(1);
  echo.delayTime.value = BEAT * 0.75;
  const again = level(ctx, 0.3);
  chain(ctx, leadBus, echo, level(ctx, 0.25), output);
  chain(ctx, echo, again, echo);

  const all = [lead, rhythm, band, lfo];
  all.forEach((n) => n.start(when));
  lfo.stop(when + song.seconds + 1);
  return all;
}

function renderSong(rate) {
  const { chords, notes } = composeSolo();
  const seconds = SOLO_BEATS * BEAT + 0.4;
  return {
    seconds,
    lead: renderString(rate, seconds, notes, { bright: 0.82, tapForce: 0.55 }),
    rhythm: renderRhythm(rate, seconds, chords),
    band: renderBand(rate, seconds, chords),
  };
}

if (typeof document === 'undefined') {
  self.onmessage = (e) => {
    const song = renderSong(e.data);
    self.postMessage(song, [song.lead.buffer, song.rhythm.buffer, song.band.buffer]);
  };
}

// --- What the game uses --------------------------------------------------------

const Sound = {
  on: true,
  ctx: null,
  song: null,
  solo: null,

  // Browsers only allow sound after a touch or key press, so call this from one.
  unlock() {
    if (!this.on) return;
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      this.master = this.ctx.createDynamicsCompressor();
      this.master.threshold.value = -10;
      this.master.ratio.value = 8;
      chain(this.ctx, this.master, level(this.ctx, 0.6), this.ctx.destination);
    }
    if (this.ctx.state !== 'running' && !this.held) this.ctx.resume().catch(() => {});
    this.prepare();
  },

  // Solos are rendered ahead of time so that eating the guitar never stutters.
  prepare() {
    if (!this.ctx || this.song || this.preparing) return;
    this.preparing = true;
    const rate = this.ctx.sampleRate;
    const done = (song) => {
      this.song = song;
      this.preparing = false;
    };
    const here = () => setTimeout(() => done(renderSong(rate)), 50);
    try {
      // This same file runs again as a background worker, so the game never freezes.
      const worker = new Worker('audio.js');
      worker.onmessage = (e) => {
        done(e.data);
        worker.terminate();
      };
      worker.onerror = () => {
        worker.terminate();
        here();
      };
      worker.postMessage(rate);
    } catch {
      here(); // opened as a plain file: workers are not allowed there
    }
  },

  // Pausing freezes the solo exactly where it is.
  hold(held) {
    this.held = held;
    if (!this.ctx) return;
    (held ? this.ctx.suspend() : this.ctx.resume()).catch(() => {});
  },

  beep(freq, ms, at = 0, volume = 0.07) {
    if (!this.on || !this.ctx || this.held) return;
    const t = this.ctx.currentTime + at / 1000;
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = freq;
    const g = level(this.ctx, volume);
    g.gain.setValueAtTime(volume, t + ms / 1000 - 0.005);
    g.gain.linearRampToValueAtTime(0, t + ms / 1000);
    chain(this.ctx, osc, g, this.master);
    osc.start(t);
    osc.stop(t + ms / 1000);
  },

  move() { this.beep(1200, 18, 0, 0.035); },
  select() { this.beep(1500, 45); },
  eat() { this.beep(this.solo ? 2100 : 1050, 55); },
  guitarHere() { [880, 1175, 1760].forEach((f, i) => this.beep(f, 60, i * 75)); },
  dead() { [440, 330, 247, 165].forEach((f, i) => this.beep(f, 110, i * 130)); },
  win() { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.beep(f, 100, i * 120)); },

  startSolo() {
    if (!this.on || !this.ctx) return;
    this.stopSolo();
    const song = this.song || renderSong(this.ctx.sampleRate);
    this.song = null;
    const bus = level(this.ctx, 1);
    bus.connect(this.master);
    this.solo = { bus, nodes: playSoloInto(this.ctx, bus, song) };
  },

  // The band stops by itself at the end; this cuts it early, or lets the echo fade.
  stopSolo(fade = 0.12) {
    if (!this.solo) return;
    const { bus, nodes } = this.solo;
    this.solo = null;
    const t = this.ctx.currentTime;
    bus.gain.setValueAtTime(1, t);
    bus.gain.linearRampToValueAtTime(0, t + fade);
    nodes.forEach((n) => n.stop(t + fade));
    setTimeout(() => bus.disconnect(), fade * 1000 + 3000);
    this.prepare();
  },
};
