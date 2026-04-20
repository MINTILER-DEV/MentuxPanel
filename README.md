# Mentux Panel

Mentux Panel is a small web-based server controller built with Node.js, Express, Socket.io, xterm.js, and node-pty.

## Features

- Username/password authentication backed by an HTTP-only session cookie.
- PTY-driven terminal access with tmux persistence when `tmux` is available.
- Browser-aware `Ctrl+C` and `Ctrl+V` handling, with a toggle to disable the custom behavior.
- Multi-line paste confirmation before sending text to the shell.
- Live CPU, memory, and disk I/O charts.
- Process table with per-process `SIGTERM`.
- UI alerts when CPU usage exceeds 90%.

## Setup

1. Install dependencies:

```bash
npm install
```

2. Configure environment:

```bash
cp .env.example .env
```

3. Edit `.env` and set at least:

- `SESSION_SECRET`
- `AUTH_USERNAME`
- `AUTH_PASSWORD` or `AUTH_PASSWORD_HASH`

4. Start the server:

```bash
npm start
```

5. Open `http://localhost:3000`.

## Security notes

- Terminal sessions are scoped to the authenticated HTTP session and checked again on each Socket.io event.
- Session persistence uses Express' in-memory store in this scaffold. For production, replace it with Redis or another shared store.
- Process killing is host-level. Restrict deployment to trusted administrators on machines where this is acceptable.
