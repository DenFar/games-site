'use strict';
(function () {
  const $ = (s) => document.querySelector(s);
  const GAMES = { snake: window.SnakeGame, blocks: window.BlocksGame };
  let me = null;
  let config = { googleClientId: null };
  let game = null;
  let currentGameId = null;

  async function api(url, body) {
    const res = await fetch(url, body === undefined ? {} : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Ошибка сервера');
    return data;
  }

  function toast(text) {
    const t = $('#toast');
    t.textContent = text; t.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { t.hidden = true; }, 2600);
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // ---------- Авторизация ----------
  function setUser(user) {
    me = user;
    $('#nav').hidden = !me;
    $('#userbox').hidden = !me;
    if (me) {
      $('#user-name').textContent = me.name;
      const av = $('#user-avatar');
      av.hidden = !me.avatarUrl;
      if (me.avatarUrl) av.src = me.avatarUrl;
    }
    route();
  }

  function showAuthError(msg) {
    const el = $('#auth-error');
    el.textContent = msg || '';
    el.hidden = !msg;
  }

  document.querySelectorAll('.tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t === tab));
      $('#login-form').hidden = tab.dataset.tab !== 'login';
      $('#register-form').hidden = tab.dataset.tab !== 'register';
      showAuthError('');
    });
  });

  function bindForm(sel, url) {
    $(sel).addEventListener('submit', async (e) => {
      e.preventDefault();
      showAuthError('');
      const btn = e.target.querySelector('button');
      btn.disabled = true;
      try {
        const data = await api(url, Object.fromEntries(new FormData(e.target)));
        e.target.reset();
        setUser(data.user);
        toast(`Привет, ${data.user.name}!`);
      } catch (err) {
        showAuthError(err.message);
      } finally {
        btn.disabled = false;
      }
    });
  }
  bindForm('#login-form', '/api/login');
  bindForm('#register-form', '/api/register');

  $('#logout-btn').addEventListener('click', async () => {
    await api('/api/logout', {}).catch(() => {});
    if (window.google?.accounts?.id) google.accounts.id.disableAutoSelect();
    location.hash = '#/';
    setUser(null);
  });

  function initGoogle() {
    if (!config.googleClientId) {
      $('#google-block').hidden = true;
      $('#google-missing').hidden = false;
      return;
    }
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => {
      google.accounts.id.initialize({
        client_id: config.googleClientId,
        callback: async ({ credential }) => {
          showAuthError('');
          try {
            const data = await api('/api/auth/google', { credential });
            setUser(data.user);
            toast(`Привет, ${data.user.name}!`);
          } catch (err) {
            showAuthError(err.message);
          }
        },
      });
      google.accounts.id.renderButton($('#google-btn'), {
        theme: 'filled_black', size: 'large', shape: 'pill', text: 'signin_with', locale: 'ru', width: 300,
      });
    };
    s.onerror = () => showAuthError('Не удалось загрузить вход через Google');
    document.head.appendChild(s);
  }

  // ---------- Таблицы рекордов ----------
  function renderBoard(list, data) {
    if (!data.top.length) {
      list.innerHTML = '<li class="empty">Пока пусто — станьте первым!</li>';
      return;
    }
    list.innerHTML = data.top.map((r) => {
      const av = r.avatarUrl
        ? `<img src="${escapeHtml(r.avatarUrl)}" alt="" referrerpolicy="no-referrer">`
        : `<span class="av">${escapeHtml(r.name.slice(0, 1).toUpperCase())}</span>`;
      return `<li class="${me && r.userId === me.id ? 'me' : ''}">${av}<span class="nm">${escapeHtml(r.name)}</span><span class="sc">${r.score}</span></li>`;
    }).join('');
  }

  async function loadBoard(gameId, list) {
    try {
      const data = await api(`/api/leaderboard/${gameId}`);
      renderBoard(list, data);
      return data;
    } catch {
      list.innerHTML = '<li class="empty">Не удалось загрузить</li>';
      return null;
    }
  }

  // ---------- Игры ----------
  const overlay = {
    show(title, text, btn, onClick) {
      $('#overlay-title').textContent = title;
      $('#overlay-text').textContent = text;
      const b = $('#overlay-btn');
      b.textContent = btn;
      // Небольшая задержка, чтобы случайное нажатие (например, пробел в игре) не перезапустило её сразу
      const shownAt = performance.now();
      b.onclick = () => { if (performance.now() - shownAt > 600) onClick(); };
      $('#overlay').hidden = false;
      setTimeout(() => b.focus(), 0);
    },
    hide() { $('#overlay').hidden = true; },
  };

  function startGame(id) {
    stopGame();
    currentGameId = id;
    const G = GAMES[id];
    game = G.create($('#game-canvas'), {
      onStats(stats) {
        $('#game-stats').innerHTML = stats.map(([k, v]) => `<span>${k}<b>${v}</b></span>`).join('');
      },
      onGameOver: (score) => finishGame(id, score),
    }, $('#next-canvas'));
    $('#game-title').textContent = game.title;
    $('#help').innerHTML = game.help;
    $('#next-panel').hidden = !game.hasNext;
    $('#touch-controls').innerHTML = game.touch.map(([label, a]) => `<button data-a="${a}" aria-label="${a}">${label}</button>`).join('');
    $('#touch-controls').querySelectorAll('button').forEach((b) => {
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); game?.action(b.dataset.a); });
    });
    overlay.show(game.title, 'Готовы?', 'Играть', () => { overlay.hide(); game.start(); });
    loadBoard(id, $('#side-board'));
  }

  async function finishGame(id, score) {
    let text = `Счёт: ${score}`;
    try {
      const res = await api('/api/scores', { game: id, score });
      if (res.isNewBest) text += '\nНовый личный рекорд!';
      else text += `\nВаш рекорд: ${res.best}`;
      if (res.best > 0) text += `\nМесто в таблице: ${res.rank}`;
    } catch (err) {
      text += `\n(Счёт не сохранён: ${err.message})`;
    }
    if (currentGameId !== id) return;
    overlay.show('Игра окончена', text, 'Ещё раз', () => { overlay.hide(); game.start(); });
    loadBoard(id, $('#side-board'));
  }

  function stopGame() {
    if (game) game.destroy();
    game = null;
    currentGameId = null;
  }

  function togglePause() {
    if (!game) return;
    if (game.state === 'running') {
      game.pause();
      overlay.show('Пауза', '', 'Продолжить', () => { overlay.hide(); game.resume(); });
    } else if (game.state === 'paused') {
      overlay.hide();
      game.resume();
    }
  }

  document.addEventListener('keydown', (e) => {
    if (!game || e.target.matches('input')) return;
    if (game.key(e)) return;
    const pauseKeys = game.pauseKeys || ['Space', 'KeyP', 'Escape'];
    if (pauseKeys.includes(e.code) && (game.state === 'running' || game.state === 'paused')) {
      e.preventDefault();
      togglePause();
    } else if ((e.code === 'Enter' || e.code === 'Space') && !$('#overlay').hidden && document.activeElement !== $('#overlay-btn')) {
      e.preventDefault();
      $('#overlay-btn').click();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game?.state === 'running') togglePause();
  });

  // ---------- Роутинг ----------
  function show(view) {
    document.querySelectorAll('.view').forEach((v) => { v.hidden = v.id !== `view-${view}`; });
  }

  async function route() {
    const hash = location.hash.replace(/^#\/?/, '');
    document.querySelectorAll('nav a').forEach((a) => {
      a.classList.toggle('active', a.getAttribute('href') === `#/${hash === 'records' ? 'records' : ''}`);
    });
    if (!me) { stopGame(); show('auth'); return; }

    if (GAMES[hash]) {
      if (currentGameId !== hash) { show('game'); startGame(hash); }
      return;
    }
    stopGame();
    if (hash === 'records') {
      show('records');
      document.querySelectorAll('[data-board]').forEach((el) => loadBoard(el.dataset.board, el));
      return;
    }
    show('menu');
    Object.entries(GAMES).forEach(([id, G]) => G.preview($(`#preview-${id}`)));
    Object.keys(GAMES).forEach(async (id) => {
      const data = await api(`/api/leaderboard/${id}`).catch(() => null);
      $(`[data-best="${id}"]`).textContent = data?.me?.best ?? '—';
    });
  }
  window.addEventListener('hashchange', route);

  // ---------- Старт ----------
  (async function init() {
    try { config = await api('/api/config'); } catch { /* без Google */ }
    initGoogle();
    try { const { user } = await api('/api/me'); setUser(user); } catch { setUser(null); }
  })();
})();
