# Pixel Arcade

![Login](docs/screenshots/login.png)
![Game selection](docs/screenshots/game_selection.png)
![Blocks](docs/screenshots/blocks.png)
![Snake](docs/screenshots/snake.png)

A demo website with two browser games and leaderboards:

- **Snake** — the classic genre: collect berries (pink +10, golden +50); the snake grows and speeds up.
- **Blockfall** — a falling-blocks game: 7 pieces, ghost piece, next-piece preview, a new level every 10 lines.

> Built end-to-end with [Claude Code](https://claude.com/claude-code) (AI-assisted "vibe coding"): I set the requirements, reviewed the result, set up Google OAuth and published the project.

Both games are written from scratch with their own look. The second game is deliberately not called "Tetris": that is a registered trademark, so it has its own name and design.

Sign-in: register with email and password **or** "Sign in with Google" (no registration needed). Scores are saved only for signed-in users; each leaderboard shows the best result of each player (top 10 per game).

## Tech stack

- **Node.js 22.13+** and **Express** — server and API.
- **SQLite** via the built-in `node:sqlite` module — no external database and no native compilation.
- **Google Identity Services** — the "Sign in with Google" button; the server verifies the token signature with `google-auth-library`. Only the Client ID is needed; the client secret is not used.
- Frontend — plain HTML/CSS/JS and `<canvas>`, no build step.

## Getting started

```bash
npm install
cp .env.example .env    # then set your GOOGLE_CLIENT_ID
npm start
```

Open http://localhost:3000. The site also works without `GOOGLE_CLIENT_ID`: the Google button is hidden and email sign-in is available.

## Setting up "Sign in with Google"

1. Open the [Google Cloud Console](https://console.cloud.google.com/) and create a project (or select an existing one).
2. Go to **Google Auth Platform** (formerly "APIs & Services → OAuth consent screen") and fill in the consent screen: app name, support email, audience type **External**. While the app is in testing mode, add your Google account to the list of test users.
3. Open **Clients** (or "Credentials → Create credentials → OAuth client ID") and choose **Web application**.
4. Under **Authorized JavaScript origins**, add the site address. For local development you need both:
   - `http://localhost`
   - `http://localhost:3000`

   For a public site, use its `https://` address, e.g. `https://games.example.com`.
   The **Authorized redirect URIs** field can be left empty.
5. Copy the **Client ID** (looks like `1234-abc.apps.googleusercontent.com`) into `.env`:
   ```
   GOOGLE_CLIENT_ID=1234-abc.apps.googleusercontent.com
   ```
6. Restart the server (`npm start`). The Google button will appear on the sign-in page.

If the same verified email address is used for both email and Google sign-in, the accounts are merged and share their scores.

## Configuration (.env)

| Variable | Purpose | Default |
|---|---|---|
| `GOOGLE_CLIENT_ID` | Client ID for Google sign-in | empty (button hidden) |
| `PORT` | Server port | `3000` |
| `DB_PATH` | SQLite database file | `./data/games.db` |
| `COOKIE_SECURE` | `1` if the site is served over HTTPS | `0` |

## Project structure

```
server.js          API: registration, sign-in, Google, sessions, scores
public/index.html  UI (sign-in, menu, game, leaderboards)
public/app.js      routing, auth, score submission
public/snake.js    Snake
public/blocks.js   Blockfall
public/style.css   styles
```

API:

- `POST /api/register` `{name, email, password}`
- `POST /api/login` `{email, password}`
- `POST /api/auth/google` `{credential}` — Google ID token
- `POST /api/logout`, `GET /api/me`
- `POST /api/scores` `{game: "snake" | "blocks", score}` — signed-in users only
- `GET /api/leaderboard/:game` — top 10

## Demo limitations

- Scores are calculated in the browser, so a knowledgeable user could submit a fake result. A production site would need server-side validation (e.g. recording and replaying moves).
- No password reset or email verification.
