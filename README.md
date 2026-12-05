# Пиксельная аркада
![Логин](D:\Projects\00001\games-site\games-site\docs\screenshots\login.png)
![Выбор](D:\Projects\00001\games-site\games-site\docs\screenshots\game_selection.png)
![Блоки](D:\Projects\00001\games-site\games-site\docs\screenshots\blocks.png)
![Змейка](D:\Projects\00001\games-site\games-site\docs\screenshots\snake.png)
Демо-сайт с двумя браузерными играми и таблицами рекордов:

- **Змейка** — классический жанр: собирайте ягоды (розовая +10, золотая +50), змейка растёт и ускоряется.
- **Блокопад** — игра с падающими блоками: 7 фигур, тень фигуры, превью следующей, уровни каждые 10 рядов.

Обе игры написаны с нуля, со своим оформлением. Вторая игра намеренно называется не «Тетрис»: это зарегистрированная торговая марка, поэтому у нас своё название и свой внешний вид.

Вход: регистрация по email и паролю **или** «Войти через Google» (без регистрации). Счёт сохраняется только для вошедших пользователей; в таблице рекордов показывается лучший результат каждого игрока (топ-10 для каждой игры).

## Технологии

- **Node.js 22.13+** и **Express** — сервер и API.
- **SQLite** через встроенный модуль `node:sqlite` — без внешней базы и без компиляции.
- **Google Identity Services** — кнопка «Войти через Google»; сервер проверяет подпись токена через `google-auth-library`. Нужен только Client ID, секрет клиента не используется.
- Фронтенд — обычный HTML/CSS/JS и `<canvas>`, без сборки.

## Запуск

```bash
npm install
cp .env.example .env    # затем впишите свой GOOGLE_CLIENT_ID
npm start
```

Откройте http://localhost:3000. Без `GOOGLE_CLIENT_ID` сайт тоже работает: кнопка Google скрыта, а вход по email доступен.

## Настройка «Войти через Google»

1. Откройте [Google Cloud Console](https://console.cloud.google.com/) и создайте проект (или выберите существующий).
2. Перейдите в **Google Auth Platform** (раньше «APIs & Services → OAuth consent screen») и заполните экран согласия: название приложения, email поддержки, тип аудитории **External**. Пока приложение в режиме тестирования, добавьте свой Google-аккаунт в список тестовых пользователей.
3. Откройте **Clients** (или «Credentials → Create credentials → OAuth client ID»), выберите тип **Web application**.
4. В **Authorized JavaScript origins** добавьте адрес сайта. Для локального запуска нужны оба:
   - `http://localhost`
   - `http://localhost:3000`
   
   Для сайта в интернете — его адрес с `https://`, например `https://games.example.com`.
   Поле **Authorized redirect URIs** заполнять не нужно.
5. Скопируйте **Client ID** (вида `1234-abc.apps.googleusercontent.com`) в файл `.env`:
   ```
   GOOGLE_CLIENT_ID=1234-abc.apps.googleusercontent.com
   ```
6. Перезапустите сервер (`npm start`). На странице входа появится кнопка Google.

Если при входе по email и через Google указан один и тот же подтверждённый адрес, аккаунты объединяются, и рекорды остаются общими.

## Настройки (.env)

| Переменная | Назначение | По умолчанию |
|---|---|---|
| `GOOGLE_CLIENT_ID` | Client ID для входа через Google | пусто (кнопка скрыта) |
| `PORT` | Порт сервера | `3000` |
| `DB_PATH` | Файл базы SQLite | `./data/games.db` |
| `COOKIE_SECURE` | `1`, если сайт работает по HTTPS | `0` |

## Устройство

```
server.js          API: регистрация, вход, Google, сессии, рекорды
public/index.html  интерфейс (вход, меню, игра, рекорды)
public/app.js      роутинг, авторизация, отправка счёта
public/snake.js    Змейка
public/blocks.js   Блокопад
public/style.css   оформление
```

API:

- `POST /api/register` `{name, email, password}`
- `POST /api/login` `{email, password}`
- `POST /api/auth/google` `{credential}` — ID-токен от Google
- `POST /api/logout`, `GET /api/me`
- `POST /api/scores` `{game: "snake" | "blocks", score}` — только для вошедших
- `GET /api/leaderboard/:game` — топ-10

## Ограничения демо-версии

- Счёт считается в браузере, поэтому знающий человек может отправить поддельный результат. Для настоящего сайта нужна проверка на сервере (например, запись ходов и их повтор).
- Нет восстановления пароля и подтверждения email.
