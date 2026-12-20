// Snake rules only: no drawing, no sound, no DOM.
const DIRS = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

// Milliseconds per step for levels 1-9.
const LEVEL_MS = [420, 340, 280, 230, 190, 155, 125, 100, 80];
const SOLO_MS = 8000;
const FOODS_PER_GUITAR = 5;

class SnakeGame {
  constructor({ cols, rows, level = 5, walls = true, random = Math.random }) {
    Object.assign(this, { cols, rows, level, walls, random });
    const y = Math.floor(rows / 2);
    const x = Math.floor(cols / 2) - 2;
    this.snake = [0, 1, 2, 3].map((i) => ({ x: x - i, y }));
    this.prevTail = { ...this.snake[3] };
    this.dir = 'right';
    this.queue = [];
    this.grow = 0;
    this.score = 0;
    this.eaten = 0;
    this.guitar = null; // covers 2 cells side by side, {x, y, left, total}
    this.soloLeft = 0;
    this.status = 'play'; // play | dead | win
    this.acc = 0;
    this.food = null;
    this.placeFood();
  }

  get stepMs() {
    return LEVEL_MS[this.level - 1];
  }

  // Up to two turns are remembered, so quick corner moves are never lost.
  turn(name) {
    const last = this.queue.length ? this.queue[this.queue.length - 1] : this.dir;
    const a = DIRS[last];
    const b = DIRS[name];
    if (this.queue.length >= 2 || a.x * b.x + a.y * b.y !== 0) return;
    this.queue.push(name);
  }

  onSnake(x, y) {
    return this.snake.some((s) => s.x === x && s.y === y);
  }

  onGuitar(x, y) {
    const g = this.guitar;
    return !!g && x >= g.x && x < g.x + 2 && y === g.y;
  }

  placeFood() {
    const free = [];
    for (let y = 0; y < this.rows; y++) {
      for (let x = 0; x < this.cols; x++) {
        if (!this.onSnake(x, y) && !this.onGuitar(x, y)) free.push({ x, y });
      }
    }
    if (!free.length && this.guitar) {
      this.guitar = null;
      return this.placeFood();
    }
    this.food = free.length ? free[Math.floor(this.random() * free.length)] : null;
    return !!this.food;
  }

  placeGuitar() {
    const spots = [];
    const f = this.food;
    for (let y = 0; y < this.rows; y++) {
      for (let x = 0; x < this.cols - 1; x++) {
        let ok = true;
        for (let cx = x; cx < x + 2 && ok; cx++) {
          ok = !this.onSnake(cx, y) && !(f && f.x === cx && f.y === y);
        }
        if (ok) spots.push({ x, y });
      }
    }
    if (!spots.length) return false;
    const total = this.cols + this.rows + 6;
    this.guitar = { ...spots[Math.floor(this.random() * spots.length)], left: total, total };
    return true;
  }

  // Moves time forward and returns what happened: eat, guitar, solo, soloEnd, dead, win.
  advance(dt) {
    const events = [];
    if (this.status !== 'play') return events;
    if (this.soloLeft > 0) {
      this.soloLeft = Math.max(0, this.soloLeft - dt);
      if (this.soloLeft === 0) events.push('soloEnd');
    }
    this.acc += dt;
    while (this.acc >= this.stepMs && this.status === 'play') {
      this.acc -= this.stepMs;
      this.step(events);
    }
    return events;
  }

  step(events) {
    if (this.queue.length) this.dir = this.queue.shift();
    const d = DIRS[this.dir];
    let x = this.snake[0].x + d.x;
    let y = this.snake[0].y + d.y;
    if (x < 0 || y < 0 || x >= this.cols || y >= this.rows) {
      if (this.walls) return this.end('dead', events);
      x = (x + this.cols) % this.cols;
      y = (y + this.rows) % this.rows;
    }
    // The tail moves away this step, so following it closely is allowed.
    const body = this.grow ? this.snake : this.snake.slice(0, -1);
    if (body.some((s) => s.x === x && s.y === y)) return this.end('dead', events);

    this.prevTail = { ...this.snake[this.snake.length - 1] };
    this.snake.unshift({ x, y });
    if (this.grow) this.grow--;
    else this.snake.pop();

    if (this.guitar) {
      if (this.onGuitar(x, y)) {
        this.guitar = null;
        this.score += this.level * 5;
        this.soloLeft = SOLO_MS;
        events.push('solo');
      } else if (--this.guitar.left <= 0) {
        this.guitar = null;
      }
    }

    if (this.food && this.food.x === x && this.food.y === y) {
      this.score += this.level * (this.soloLeft > 0 ? 2 : 1);
      this.grow++;
      this.snake[0].fat = true;
      this.eaten++;
      events.push('eat');
      if (!this.placeFood()) return this.end('win', events);
      if (this.eaten % FOODS_PER_GUITAR === 0 && !this.guitar && this.soloLeft === 0 && this.placeGuitar()) {
        events.push('guitar');
      }
    }
  }

  end(status, events) {
    this.status = status;
    this.soloLeft = 0;
    events.push(status);
  }
}
