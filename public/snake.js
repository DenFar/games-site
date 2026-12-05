'use strict';
/* Змейка. Своя реализация жанра: поле 20×20, ягоды, ускорение, проход сквозь стены запрещён. */
window.SnakeGame = (function () {
  const COLS = 20, ROWS = 20;
  const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

  function fitCell() {
    const avail = Math.min(window.innerWidth - 40, window.innerHeight - 260, 560);
    return Math.max(14, Math.floor(avail / COLS));
  }

  function create(canvas, hooks) {
    const ctx = canvas.getContext('2d');
    let cell = fitCell();
    let snake, dir, queue, food, score, berries, tickMs, acc, last, raf, state, particles;

    function resize() {
      cell = fitCell();
      canvas.width = COLS * cell;
      canvas.height = ROWS * cell;
      draw();
    }

    function reset() {
      snake = [{ x: 8, y: 10 }, { x: 7, y: 10 }, { x: 6, y: 10 }];
      dir = 'right';
      queue = [];
      score = 0; berries = 0; tickMs = 140; acc = 0;
      particles = [];
      placeFood();
      report();
    }

    function placeFood() {
      const free = [];
      for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
        if (!snake.some((s) => s.x === x && s.y === y)) free.push({ x, y });
      }
      food = free[Math.floor(Math.random() * free.length)];
      food.bonus = Math.random() < 0.15; // золотая ягода
    }

    function report() {
      hooks.onStats([
        ['Счёт', score],
        ['Длина', snake.length],
        ['Скорость', Math.round((140 - tickMs) / 8) + 1],
      ]);
    }

    function turn(d) {
      const lastDir = queue.length ? queue[queue.length - 1] : dir;
      const [lx, ly] = DIRS[lastDir], [nx, ny] = DIRS[d];
      if (lx + nx === 0 && ly + ny === 0) return; // разворот запрещён
      if (d === lastDir || queue.length > 2) return;
      queue.push(d);
    }

    function step() {
      if (queue.length) dir = queue.shift();
      const [dx, dy] = DIRS[dir];
      const head = { x: snake[0].x + dx, y: snake[0].y + dy };
      const willEat = head.x === food.x && head.y === food.y;
      const body = willEat ? snake : snake.slice(0, -1);
      if (head.x < 0 || head.y < 0 || head.x >= COLS || head.y >= ROWS ||
          body.some((s) => s.x === head.x && s.y === head.y)) {
        state = 'over';
        hooks.onGameOver(score);
        return;
      }
      snake.unshift(head);
      if (willEat) {
        berries++;
        score += food.bonus ? 50 : 10;
        burst(food.x, food.y, food.bonus ? '#fbbf24' : '#f472b6');
        tickMs = Math.max(55, 140 - berries * 3);
        placeFood();
      } else {
        snake.pop();
      }
      report();
    }

    function burst(x, y, color) {
      for (let i = 0; i < 14; i++) {
        const a = Math.random() * Math.PI * 2, v = 1 + Math.random() * 2.5;
        particles.push({ x: (x + .5) * cell, y: (y + .5) * cell, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, color });
      }
    }

    function roundRect(x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }

    function draw() {
      if (!snake) return;
      ctx.fillStyle = '#0b0b18';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      // шахматный фон
      ctx.fillStyle = '#10102a';
      for (let y = 0; y < ROWS; y++) for (let x = (y % 2); x < COLS; x += 2) ctx.fillRect(x * cell, y * cell, cell, cell);

      // ягода
      const t = performance.now() / 300;
      const pulse = 1 + Math.sin(t) * 0.08;
      const fx = (food.x + .5) * cell, fy = (food.y + .5) * cell;
      ctx.save();
      ctx.shadowColor = food.bonus ? '#fbbf24' : '#f472b6';
      ctx.shadowBlur = 14;
      ctx.fillStyle = food.bonus ? '#fbbf24' : '#f472b6';
      ctx.beginPath(); ctx.arc(fx, fy, cell * .34 * pulse, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(fx - 1, fy - cell * .45, 2, cell * .16);

      // змейка: градиент от головы к хвосту
      snake.forEach((s, i) => {
        const k = i / Math.max(1, snake.length - 1);
        const hue = 160 - k * 40, light = 58 - k * 18;
        ctx.fillStyle = `hsl(${hue} 70% ${light}%)`;
        const pad = i === 0 ? 1 : 2;
        roundRect(s.x * cell + pad, s.y * cell + pad, cell - pad * 2, cell - pad * 2, cell * .3);
        ctx.fill();
      });
      // глаза
      const h = snake[0], [dx, dy] = DIRS[dir];
      ctx.fillStyle = '#0b0b18';
      const cx = (h.x + .5) * cell, cy = (h.y + .5) * cell;
      const ox = dy !== 0 ? cell * .2 : 0, oy = dx !== 0 ? cell * .2 : 0;
      [[1], [-1]].forEach(([sgn]) => {
        ctx.beginPath();
        ctx.arc(cx + dx * cell * .15 + ox * sgn, cy + dy * cell * .15 + oy * sgn, cell * .09, 0, Math.PI * 2);
        ctx.fill();
      });

      // частицы
      particles.forEach((p) => {
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
      });
      ctx.globalAlpha = 1;
    }

    function loop(now) {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(100, now - (last || now));
      last = now;
      if (state === 'running') {
        acc += dt;
        while (acc >= tickMs && state === 'running') { acc -= tickMs; step(); }
      }
      particles.forEach((p) => { p.x += p.vx; p.y += p.vy; p.life -= dt / 600; });
      particles = particles.filter((p) => p.life > 0);
      draw();
    }

    const keyMap = {
      ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
      ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
    };

    // свайпы
    let touchStart = null;
    function onTouchStart(e) { const t = e.touches[0]; touchStart = { x: t.clientX, y: t.clientY }; }
    function onTouchEnd(e) {
      if (!touchStart || state !== 'running') return;
      const t = e.changedTouches[0];
      const dx = t.clientX - touchStart.x, dy = t.clientY - touchStart.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) > 20) {
        turn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
      }
      touchStart = null;
    }
    canvas.addEventListener('touchstart', onTouchStart, { passive: true });
    canvas.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('resize', resize);

    reset();
    resize();
    state = 'ready';
    raf = requestAnimationFrame(loop);

    return {
      title: 'Змейка',
      help: '<kbd>←</kbd><kbd>↑</kbd><kbd>↓</kbd><kbd>→</kbd> или <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> — поворот<br>' +
            '<kbd>Пробел</kbd> или <kbd>P</kbd> — пауза<br>На телефоне — свайпы или кнопки<br>' +
            'Розовая ягода: +10, золотая: +50',
      touch: [['◀', 'left'], ['▲', 'up'], ['▼', 'down'], ['▶', 'right']],
      start() { reset(); state = 'running'; acc = 0; },
      pause() { if (state === 'running') state = 'paused'; },
      resume() { if (state === 'paused') state = 'running'; },
      get state() { return state; },
      action(a) { if (state === 'running' && DIRS[a]) turn(a); },
      key(e) {
        const d = keyMap[e.code];
        if (d) { e.preventDefault(); if (state === 'running') turn(d); return true; }
        return false;
      },
      destroy() {
        cancelAnimationFrame(raf);
        window.removeEventListener('resize', resize);
        canvas.removeEventListener('touchstart', onTouchStart);
        canvas.removeEventListener('touchend', onTouchEnd);
      },
    };
  }

  // Картинка-превью для меню
  function preview(canvas) {
    const ctx = canvas.getContext('2d'), c = 16;
    ctx.fillStyle = '#0b0b18'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    const pts = [[3, 6], [4, 6], [5, 6], [6, 6], [7, 6], [7, 5], [7, 4], [8, 4], [9, 4], [10, 4], [11, 4]].reverse();
    pts.forEach(([x, y], i) => {
      const k = i / (pts.length - 1);
      ctx.fillStyle = `hsl(${160 - k * 40} 70% ${58 - k * 18}%)`;
      ctx.fillRect(x * c + 1, y * c + 1, c - 2, c - 2);
    });
    ctx.fillStyle = '#f472b6';
    ctx.beginPath(); ctx.arc(11 * c + 8, 7 * c + 8, 6, 0, Math.PI * 2); ctx.fill();
  }

  return { create, preview };
})();
