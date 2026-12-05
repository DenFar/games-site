'use strict';
/* Блокопад: своя реализация жанра «падающие блоки». Поле 10×20, 7 фигур, «мешок» случайных фигур, тень фигуры. */
window.BlocksGame = (function () {
  const COLS = 10, ROWS = 20;
  const SHAPES = {
    I: { m: [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], c: '#22d3ee' },
    O: { m: [[1,1],[1,1]], c: '#fbbf24' },
    T: { m: [[0,1,0],[1,1,1],[0,0,0]], c: '#a78bfa' },
    S: { m: [[0,1,1],[1,1,0],[0,0,0]], c: '#34d399' },
    Z: { m: [[1,1,0],[0,1,1],[0,0,0]], c: '#f87171' },
    J: { m: [[1,0,0],[1,1,1],[0,0,0]], c: '#60a5fa' },
    L: { m: [[0,0,1],[1,1,1],[0,0,0]], c: '#fb923c' },
  };
  const LINE_POINTS = [0, 100, 300, 500, 800];

  function fitCell() {
    const avail = Math.min(window.innerHeight - 230, 640);
    const byWidth = Math.floor((window.innerWidth - 40) / COLS);
    return Math.max(14, Math.min(Math.floor(avail / ROWS), byWidth, 32));
  }

  function rotate(m, dir) {
    const n = m.length, r = m.map((row) => row.slice());
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      r[y][x] = dir > 0 ? m[n - 1 - x][y] : m[x][n - 1 - y];
    }
    return r;
  }

  function drawTile(ctx, x, y, s, color, alpha) {
    ctx.globalAlpha = alpha ?? 1;
    ctx.fillStyle = color;
    ctx.fillRect(x + 1, y + 1, s - 2, s - 2);
    ctx.fillStyle = 'rgba(255,255,255,.28)';
    ctx.fillRect(x + 1, y + 1, s - 2, Math.max(2, s * .18));
    ctx.fillStyle = 'rgba(0,0,0,.22)';
    ctx.fillRect(x + 1, y + s - 1 - Math.max(2, s * .14), s - 2, Math.max(2, s * .14));
    ctx.globalAlpha = 1;
  }

  function create(canvas, hooks, nextCanvas) {
    const ctx = canvas.getContext('2d');
    const nctx = nextCanvas.getContext('2d');
    let cell = fitCell();
    let grid, cur, bag, next, score, lines, level, dropAcc, lockAcc, last, raf, state, flash, softDrop;

    function resize() {
      cell = fitCell();
      canvas.width = COLS * cell;
      canvas.height = ROWS * cell;
      draw();
    }

    function takeFromBag() {
      if (!bag.length) {
        bag = Object.keys(SHAPES);
        for (let i = bag.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [bag[i], bag[j]] = [bag[j], bag[i]];
        }
      }
      return bag.pop();
    }

    function spawn() {
      const type = next || takeFromBag();
      next = takeFromBag();
      const m = SHAPES[type].m.map((r) => r.slice());
      cur = { type, m, x: Math.floor((COLS - m.length) / 2), y: type === 'I' ? -1 : 0 };
      lockAcc = 0;
      if (collides(cur.m, cur.x, cur.y)) {
        state = 'over';
        hooks.onGameOver(score);
      }
      drawNext();
    }

    function reset() {
      grid = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
      bag = []; next = null;
      score = 0; lines = 0; level = 1; dropAcc = 0; flash = null; softDrop = false;
      spawn();
      report();
    }

    function collides(m, ox, oy) {
      for (let y = 0; y < m.length; y++) for (let x = 0; x < m.length; x++) {
        if (!m[y][x]) continue;
        const gx = ox + x, gy = oy + y;
        if (gx < 0 || gx >= COLS || gy >= ROWS) return true;
        if (gy >= 0 && grid[gy][gx]) return true;
      }
      return false;
    }

    function speed() { return Math.max(60, 800 * Math.pow(0.82, level - 1)); }

    function report() {
      hooks.onStats([['Счёт', score], ['Ряды', lines], ['Уровень', level]]);
    }

    function move(dx) {
      if (!collides(cur.m, cur.x + dx, cur.y)) { cur.x += dx; lockAcc = 0; }
    }

    function turn(dir) {
      const r = rotate(cur.m, dir);
      for (const k of [0, -1, 1, -2, 2]) {
        for (const ky of [0, -1]) {
          if (!collides(r, cur.x + k, cur.y + ky)) {
            cur.m = r; cur.x += k; cur.y += ky; lockAcc = 0;
            return;
          }
        }
      }
    }

    function ghostY() {
      let y = cur.y;
      while (!collides(cur.m, cur.x, y + 1)) y++;
      return y;
    }

    function hardDrop() {
      const gy = ghostY();
      score += (gy - cur.y) * 2;
      cur.y = gy;
      lock();
    }

    function lock() {
      const color = SHAPES[cur.type].c;
      cur.m.forEach((row, y) => row.forEach((v, x) => {
        if (v && cur.y + y >= 0) grid[cur.y + y][cur.x + x] = color;
      }));
      const full = [];
      grid.forEach((row, y) => { if (row.every(Boolean)) full.push(y); });
      if (full.length) {
        flash = { rows: full, t: 0 };
        full.forEach((y) => { grid.splice(y, 1); grid.unshift(Array(COLS).fill(null)); });
        lines += full.length;
        score += LINE_POINTS[full.length] * level;
        level = Math.floor(lines / 10) + 1;
      }
      report();
      spawn();
    }

    function tick(dt) {
      dropAcc += dt;
      const interval = softDrop ? Math.min(45, speed()) : speed();
      while (dropAcc >= interval && state === 'running') {
        dropAcc -= interval;
        if (!collides(cur.m, cur.x, cur.y + 1)) {
          cur.y++;
          if (softDrop) { score += 1; report(); }
        }
      }
      if (collides(cur.m, cur.x, cur.y + 1)) {
        lockAcc += dt;
        if (lockAcc > 450) lock();
      } else {
        lockAcc = 0;
      }
    }

    function draw() {
      if (!grid) return;
      ctx.fillStyle = '#0b0b18';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = '#17172f';
      ctx.lineWidth = 1;
      for (let x = 1; x < COLS; x++) { ctx.beginPath(); ctx.moveTo(x * cell + .5, 0); ctx.lineTo(x * cell + .5, canvas.height); ctx.stroke(); }
      for (let y = 1; y < ROWS; y++) { ctx.beginPath(); ctx.moveTo(0, y * cell + .5); ctx.lineTo(canvas.width, y * cell + .5); ctx.stroke(); }

      grid.forEach((row, y) => row.forEach((c, x) => { if (c) drawTile(ctx, x * cell, y * cell, cell, c); }));

      if (cur && state !== 'over') {
        const color = SHAPES[cur.type].c;
        const gy = ghostY();
        cur.m.forEach((row, y) => row.forEach((v, x) => {
          if (!v) return;
          if (gy + y >= 0) {
            ctx.strokeStyle = color; ctx.globalAlpha = .45; ctx.lineWidth = 2;
            ctx.strokeRect((cur.x + x) * cell + 2, (gy + y) * cell + 2, cell - 4, cell - 4);
            ctx.globalAlpha = 1;
          }
          if (cur.y + y >= 0) drawTile(ctx, (cur.x + x) * cell, (cur.y + y) * cell, cell, color);
        }));
      }

      if (flash) {
        ctx.fillStyle = `rgba(255,255,255,${0.5 * (1 - flash.t / 250)})`;
        flash.rows.forEach((y) => ctx.fillRect(0, y * cell, canvas.width, cell));
      }
    }

    function drawNext() {
      nctx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
      if (!next) return;
      const m = SHAPES[next].m, s = 22;
      const cells = [];
      m.forEach((row, y) => row.forEach((v, x) => v && cells.push([x, y])));
      const minX = Math.min(...cells.map((c) => c[0])), maxX = Math.max(...cells.map((c) => c[0]));
      const minY = Math.min(...cells.map((c) => c[1])), maxY = Math.max(...cells.map((c) => c[1]));
      const ox = (nextCanvas.width - (maxX - minX + 1) * s) / 2, oy = (nextCanvas.height - (maxY - minY + 1) * s) / 2;
      cells.forEach(([x, y]) => drawTile(nctx, ox + (x - minX) * s, oy + (y - minY) * s, s, SHAPES[next].c));
    }

    function loop(now) {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(100, now - (last || now));
      last = now;
      if (state === 'running') tick(dt);
      if (flash) { flash.t += dt; if (flash.t > 250) flash = null; }
      draw();
    }

    // Повтор при удержании клавиш влево/вправо
    let repeat = null;
    function startRepeat(fn) {
      stopRepeat();
      fn();
      repeat = { t: setTimeout(function rep() { fn(); repeat.t = setTimeout(rep, 50); }, 170) };
    }
    function stopRepeat() { if (repeat) clearTimeout(repeat.t); repeat = null; }
    function onKeyUp(e) {
      if (['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD'].includes(e.code)) stopRepeat();
      if (['ArrowDown', 'KeyS'].includes(e.code)) softDrop = false;
    }
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('resize', resize);

    reset();
    resize();
    state = 'ready';
    raf = requestAnimationFrame(loop);

    function act(a) {
      if (state !== 'running') return;
      if (a === 'left') move(-1);
      else if (a === 'right') move(1);
      else if (a === 'rotate') turn(1);
      else if (a === 'drop') hardDrop();
      else if (a === 'down') { if (!collides(cur.m, cur.x, cur.y + 1)) { cur.y++; score += 1; report(); } }
    }

    return {
      title: 'Блокопад',
      hasNext: true,
      help: '<kbd>←</kbd><kbd>→</kbd> — сдвиг<br><kbd>↑</kbd> или <kbd>X</kbd> — поворот, <kbd>Z</kbd> — обратно<br>' +
            '<kbd>↓</kbd> — ускорить, <kbd>Пробел</kbd> — сбросить<br><kbd>P</kbd> или <kbd>Esc</kbd> — пауза<br>' +
            'Каждые 10 рядов — новый уровень',
      touch: [['◀', 'left'], ['⟳', 'rotate'], ['▼', 'down'], ['⤓', 'drop'], ['▶', 'right']],
      pauseKeys: ['KeyP', 'Escape'],
      start() { reset(); state = 'running'; },
      pause() { if (state === 'running') { state = 'paused'; stopRepeat(); softDrop = false; } },
      resume() { if (state === 'paused') state = 'running'; },
      get state() { return state; },
      action: act,
      key(e) {
        if (state !== 'running') return false;
        const c = e.code;
        if (c === 'ArrowLeft' || c === 'KeyA') { e.preventDefault(); if (!e.repeat) startRepeat(() => move(-1)); return true; }
        if (c === 'ArrowRight' || c === 'KeyD') { e.preventDefault(); if (!e.repeat) startRepeat(() => move(1)); return true; }
        if (c === 'ArrowUp' || c === 'KeyX' || c === 'KeyW') { e.preventDefault(); if (!e.repeat) turn(1); return true; }
        if (c === 'KeyZ') { e.preventDefault(); if (!e.repeat) turn(-1); return true; }
        if (c === 'ArrowDown' || c === 'KeyS') { e.preventDefault(); softDrop = true; return true; }
        if (c === 'Space') { e.preventDefault(); if (!e.repeat) hardDrop(); return true; }
        return false;
      },
      destroy() {
        cancelAnimationFrame(raf);
        stopRepeat();
        window.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('resize', resize);
      },
    };
  }

  function preview(canvas) {
    const ctx = canvas.getContext('2d'), s = 16;
    ctx.fillStyle = '#0b0b18'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    const ox = (canvas.width - 10 * s) / 2;
    const rows = [
      [0, '#60a5fa', 0, 0, '#a78bfa', 0, 0, 0, 0, 0],
      ['#60a5fa', '#60a5fa', '#60a5fa', '#a78bfa', '#a78bfa', '#a78bfa', 0, '#fbbf24', '#fbbf24', 0],
      ['#34d399', '#34d399', '#f87171', '#f87171', '#22d3ee', '#22d3ee', '#22d3ee', '#fbbf24', '#fbbf24', '#fb923c'],
    ];
    rows.forEach((row, y) => row.forEach((c, x) => { if (c) drawTile(ctx, ox + x * s, canvas.height - (3 - y) * s - 8, s, c); }));
    [[4, 2], [5, 2], [5, 3], [6, 3]].forEach(([x, y]) => drawTile(ctx, ox + x * s, y * s, s, '#f87171'));
  }

  return { create, preview };
})();
