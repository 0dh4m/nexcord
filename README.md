# NexCord

NexCord is a production-style, Discord-inspired community workspace built with **Vanilla JavaScript**, **Vite**, **Bootstrap 5.3**, and a design system written from scratch in CSS. It ships with a zero-setup mock realtime layer, an optional **Node.js + Express + Socket.IO** gateway, and real WebRTC voice, video, and screen-sharing signaling with graceful fallbacks.

The UI includes servers, categories and channels, direct and group messages, friends and message requests, optimistic chat with reactions and pins, member/presence views, a detail drawer, a voice dock, full settings flows, keyboard shortcuts, toasts, and responsive drawers for tablet and phone layouts.

**[Open the live demo](https://0dh4m.github.io/demos/nexcord/index.html)** and choose *Preview the demo workspace*. It runs entirely in your browser: replies, presence, and voice participants are simulated.

![The NexCord demo workspace, showing the design-lab channel with a shared moodboard and the member list](docs/screenshots/workspace.png)

| Create an account | Phone layout |
| --- | --- |
| <img src="docs/screenshots/auth.png" alt="NexCord account creation screen, with a button that opens the demo workspace" width="560"> | <img src="docs/screenshots/mobile.png" alt="NexCord on a phone-sized screen" width="230"> |

---

## Quick start

Requirements: **Node.js 20.19+** (tested on Node 24) and npm.

```bash
npm install
npm run dev
```

Open <http://localhost:5173>. On first load you can **create an account** (stored locally in this browser), sign back in, or open the seeded **demo workspace** as Aria Vale. The app starts in **mock realtime mode**, so every feature works without a backend. Mock replies, typing indicators, presence updates, and voice participants are simulated locally.

### Run with the Socket.IO gateway

```bash
npm run dev:full
```

This starts the gateway on port `3001` and Vite on `5173`, with `VITE_REALTIME=socket`. You can also force the gateway per browser tab with:

```text
http://localhost:5173/?realtime=socket
```

To run the processes separately:

```bash
npm run dev:server   # Express + Socket.IO gateway, port 3001
npm run dev          # Vite client, port 5173
```

If the gateway is unreachable, the client falls back to the mock layer and shows a toast instead of breaking the session.

### Production build

```bash
npm run build
npm start
```

The gateway serves the generated `dist/` folder when it exists, so <http://localhost:3001> hosts both the API and the static client. Set `CLIENT_ORIGIN` to a comma-separated list of allowed browser origins when deploying. The Express layer sets `Content-Security-Policy`, `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, and a `Permissions-Policy` limited to camera, microphone, and display capture. CORS echoes only configured or local development origins.

### Deploy to Render

The repository includes `render.yaml`, which provisions a free HTTPS web service in Frankfurt that serves the built client and the Socket.IO gateway from one origin.

1. Push this repository to GitHub on the `main` branch.
2. In Render, choose **New → Blueprint** and select the repository.
3. Apply the Blueprint. The build runs `npm ci --include=dev && npm run build`; the start command runs `npm start`.
4. Open the generated `https://<service>.onrender.com` URL.

Render injects `PORT` and `RENDER_EXTERNAL_URL` automatically. The Blueprint also sets `NODE_VERSION=22`, `NODE_ENV=production`, and `VITE_REALTIME=socket`, so the shipped client talks to the gateway over the same origin. Free instances sleep after inactivity, so the first request after a pause can take up to a minute, and in-memory gateway history resets on redeploy.

---

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Vite development server on port 5173 |
| `npm run dev:server` | Gateway with Node watch mode on port 3001 |
| `npm run dev:full` | Gateway + client together using `concurrently` |
| `npm run build` | Production client build into `dist/` |
| `npm run build:demo` | Browser-only build into `dist-demo/` that works from any sub-folder |
| `npm start` | Serve `dist/` and the realtime API from Express |
| `npm test` | Run the Node test suite (`node --test`) |
| `npm run preview` | Preview the built client with Vite |

---

## Environment variables

Copy `.env.example` to `.env` if you want to change defaults.

| Variable | Default | Description |
| --- | --- | --- |
| `VITE_REALTIME` | `mock` | Client default realtime mode: `mock` or `socket` |
| `VITE_SOCKET_URL` | empty | Explicit gateway origin. Leave empty to use the Vite proxy |
| `PORT` | `3001` | Express/Socket.IO port |
| `HOST` | `0.0.0.0` | Gateway bind address |
| `CLIENT_ORIGIN` | `http://localhost:5173` | Comma-separated allowed browser origins |

Local origins on `localhost` and `127.0.0.1` are always accepted by the development gateway, which keeps alternate Vite ports usable during development.

---

## Architecture

NexCord is a single-page application with a modular, one-way data flow:

```text
src/main.js
  └── src/ui/app.js ................. orchestrator, delegated events, shortcuts
        ├── src/core/store.js ....... single source of truth + actions
        ├── src/core/permissions.js . role hierarchy and capability checks
        ├── src/core/validation.js .. shared limits, color/URL/attachment sanitizers
        ├── src/core/search.js ...... message search parser and matcher
        ├── src/core/realtime.js .... mock adapter / Socket.IO adapter
        ├── src/core/webrtc.js ...... peer connections + media capture
        └── src/ui/components/* ..... render functions for each region
              src/ui/modals/* ....... Bootstrap modal workflows
              src/ui/Overlays.js .... popovers, emoji picker, message menu
```

### State and rendering

- `Store` owns `state.data` (users, servers, DMs, messages, friends) and `state.ui`/`state.runtime`/`state.voice`.
- Components call store actions; actions mutate state and call `store.notify(domains)`.
- `NexCordApp.scheduleRender()` coalesces notifications into one animation frame, with a timer fallback for background tabs and embedded webviews.
- DOM domains are rendered selectively (`rail`, `sidebar`, `header`, `main`, `messages`, `composer`, `typing`, `members`, `drawer`, `voice`, `toasts`), so typing in the composer does not rerender the message list.
- All user-generated content is escaped before it reaches `innerHTML`. Markdown renders a deliberately small, sanitized subset.
- `permissions.js` evaluates server roles/client permissions once and is reused by store mutations, sidebar visibility, message actions, and server settings.
- `validation.js` is the single source for text limits, hex colors, media URLs, attachments, and reaction snapshots. The same rules run in the client and gateway.
- `search.js` parses a small operator language (`from:`, `has:`, `pinned:`, `before:`, `after:`, `mentions:me`) and treats malformed operators as plain text.

### Realtime

`src/core/realtime.js` exposes one service with two adapters:

- **MockAdapter** — local simulation for messages, typing, presence, reactions, and voice peers. Enabled by default.
- **SocketAdapter** — connects to the gateway through `socket.io-client`, joins conversation rooms, forwards events, and falls back to mock mode on connection failure.

The gateway lives in `server/`:

- `server/index.js` — Express static hosting, health/stats/presence/history APIs, CORS, security headers, graceful shutdown.
- `server/realtime.js` — Socket.IO event handlers, validation, rate limits, conversation rooms, presence bookkeeping, voice rooms, and WebRTC signaling relay.

Messages are optimistic on the client. The client sends the full message object; the gateway validates and sanitizes it, stores a bounded history in memory, rebroadcasts to the conversation room, and acknowledges the sender. Incoming messages are deduplicated by ID.

Reliability rules:

- A local message stays `pending` until the adapter acknowledges it. There is no timer that fakes settlement.
- Socket sends made while disconnected enter a bounded 30-second outbox and flush on reconnect.
- If an acknowledgement does not arrive within 9 seconds, the message becomes `failed` with an inline Retry and Discard action.
- Retrying reuses the same message ID, so duplicate broadcasts collapse into one message on every client.
- The gateway only accepts author edits/deletes until authoritative account sessions are wired in; moderator deletes are blocked in socket mode with a clear notice.

### WebRTC

- `src/core/webrtc.js` captures microphone, camera, and display media where the browser allows it.
- Signaling travels over Socket.IO (`webrtc:offer`, `webrtc:answer`, `webrtc:ice-candidate`) and is only relayed between sockets in the same voice room.
- Peers are created deterministically so both sides agree on who offers.
- If media APIs or permissions are unavailable, the voice stage falls back to simulated participants and a clear status message. No feature crashes.

### Persistence

- Accounts: `localStorage["nexcord:accounts:v1"]` (PBKDF2-SHA-256 password hashes and salts)
- Session: `localStorage["nexcord:session:v1"]`
- Per-account snapshot: `localStorage["nexcord:data:v1:<accountId>"]`
- Per-account preferences: `localStorage["nexcord:preferences:v1:<accountId>"]`
- Demo snapshot and preferences stay unscoped so the seeded workspace can be reset independently.
- Writes are debounced; storage failures (private browsing, quota) are ignored so the in-memory app keeps working.
- Settings → My Account includes account details, password change, sign out, workspace reset, and account deletion. The demo workspace shows the same flow without account management.

---

## File tree

```text
.
├── index.html
├── package.json
├── vite.config.js
├── .env.example
├── public/
│   ├── favicon.svg
│   └── media/
│       ├── aurora.svg
│       ├── moodboard.svg
│       └── terminal.svg
├── server/
│   ├── index.js                 # Express + Socket.IO host, REST endpoints
│   └── realtime.js              # validation, rooms, presence, voice, signaling
├── src/
│   ├── main.js                  # Session gate, fonts, styles, app bootstrap
│   ├── core/
│   │   ├── auth.js              # local accounts, PBKDF2 hashing, sessions
│   │   ├── mockData.js          # seeded demo data + clean account workspace
│   │   ├── persistence.js       # guarded per-account snapshots/preferences
│   │   ├── permissions.js       # role hierarchy and capability checks
│   │   ├── search.js            # message search parser + matcher
│   │   ├── store.js             # application state and domain actions
│   │   ├── validation.js        # limits, colors, URLs, attachments
│   │   ├── realtime.js          # mock + Socket.IO realtime service
│   │   ├── webrtc.js            # media capture and peer connections
│   │   ├── markdown.js          # safe inline markdown renderer
│   │   └── utils.js             # formatting, escaping, ids, helpers
│   ├── styles/
│   │   ├── index.css            # ordered stylesheet entry
│   │   ├── theme.css            # tokens, themes, accents
│   │   ├── base.css             # reset, typography, utilities
│   │   ├── layout.css           # app shell and panel layout
│   │   ├── components.css       # chat, messages, friends, voice, members
│   │   ├── modals.css           # dialogs, settings, utility flows
│   │   ├── auth.css             # split auth screen and responsive rules
│   │   └── responsive.css       # drawers, compact layout, touch behavior
│   └── ui/
│       ├── app.js               # orchestration and delegated actions
│       ├── AuthScreen.js        # register, sign in, demo entry
│       ├── Overlays.js          # floating profile, emoji, message menus
│       ├── components/
│       │   ├── ServerRail.js
│       │   ├── Sidebar.js
│       │   ├── ChatHeader.js
│       │   ├── ChatStage.js
│       │   ├── FriendsHub.js
│       │   ├── MemberList.js
│       │   ├── DetailDrawer.js
│       │   ├── VoiceDock.js
│       │   ├── Toasts.js
│       │   └── common.js
│       └── modals/
│           ├── ModalManager.js
│           ├── ConfirmModal.js
│           ├── ServerModals.js
│           ├── ServerSettingsModal.js
│           ├── UserSettingsModal.js
│           └── UtilityModals.js
└── tests/
    ├── utils.test.js
    ├── markdown.test.js
    ├── auth.test.js
    ├── hardening.test.js
    ├── mockData.test.js
    └── store.test.js
```

---

## Feature map

### Accounts and onboarding
- Split auth screen with sign-in, registration, and a clearly labeled demo entry.
- Registration validates display name, username, email, and password; passwords use PBKDF2-SHA-256 with a random salt.
- Each registered account receives a clean personal workspace with only that member, two text channels, and one voice channel — no seeded strangers.
- Sessions persist across reloads; sign out, change password, reset workspace, and delete account live in Settings → My Account.
- The demo workspace remains available as Aria Vale with the full Neon Foundry seed data for feature exploration.

### Servers and channels
- Server rail with unread badges, mentions, add/explore actions, and home entry.
- Collapsible categories, text/announcement/voice/stage channels, unread state, slow-mode metadata.
- Server menu, invites, overview, roles, members, moderation, and deletion flows.
- Server creation with Community, Gaming, Study, and Product templates, previews, and accent selection.

### Permissions and moderation
- Role hierarchy is evaluated with an owner override and the `administrator` implication rule.
- `manage_server`, `manage_roles`, `manage_channels`, `manage_messages`, `kick_members`, `timeout_members`, `send_messages`, `add_reactions`, `attach_files`, and `mention_everyone` are enforced in store mutations.
- Channel/category creation, server settings, invites, role assignment, kicks, timeouts, pinning, deletion, reactions, attachments, and mass mentions return a predictable denial with a toast instead of failing silently.
- UI entry points (sidebar menus, add-channel buttons, member controls, message actions) hide or disable themselves when the current member lacks the capability.
- Protected default roles cannot be deleted, owners cannot be kicked or timed out, and members can only manage roles below their highest role.

### Search
- Debounced in-conversation search with no full-message-list rerender on each keystroke.
- Operators: `from:handle`, `has:link|file|image|video|audio|attachment`, `pinned:true`, `before:YYYY-MM-DD`, `after:YYYY-MM-DD`, `mentions:me`; quoted phrases are supported.
- Unknown operators fall back to plain text, so search never throws on pasted input.

### Messaging
- Optimistic send with pending, acknowledged, failed, retry, and discard states.
- Message grouping, date dividers, replies, edits, deletes, pins, reactions, attachments, and markdown.
- Mentions (`@user`, `@everyone`, `@here`), channel references, emoji-only messages, code blocks with copy.
- Typing indicators, in-conversation search, pinned list, threads overview, and details drawer.
- Jump-to-message, unread handling, and keyboard navigation for the quick switcher.

### Social
- Friends hub with online/all/pending tabs, presence, notes, and actions.
- Direct messages and group DMs, message requests, blocking/accepting flows.
- Profile popovers with roles, status, and shared servers.

### Voice, video, and screen share
- Voice dock with participant tiles, mute/deafen/camera/screen controls, latency and duration.
- Real WebRTC signaling and media capture with mock fallbacks.
- Voice channel participants reflected in the sidebar and member views.

### Appearance and accessibility
- Three themes (`midnight`, `obsidian`, `nebula`) and five accents (`violet`, `teal`, `rose`, `amber`, `blue`).
- Font scale, compact density, reduced motion, notification preferences, and custom keybinds.
- Focus-visible styles, skip link, ARIA labels and expanded states, keyboard-operable message actions, and touch-friendly controls.
- Off-canvas sidebar, member, and detail drawers become `visibility: hidden` when closed, so their links leave the tab order. Opening a drawer moves focus to its close control; closing returns focus to the trigger.
- `prefers-reduced-motion` and `prefers-contrast` support.

---

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl/Cmd + K` | Open quick switcher |
| `Ctrl/Cmd + ,` | Open user settings |
| `Ctrl/Cmd + Shift + C` | Focus the composer |
| `Ctrl/Cmd + Shift + M` | Toggle microphone |
| `Ctrl/Cmd + Shift + D` | Toggle deafen |
| `Ctrl/Cmd + Shift + Q` | Leave voice channel |
| `Shift + PageDown` | Jump to the newest message |
| `Enter` | Send message |
| `Shift + Enter` | New line |
| `Esc` | Close overlays, dialogs, drawers, or reply/edit state |
| `?` | Open the shortcuts dialog |

---

## Realtime protocol

Client → server:

| Event | Payload |
| --- | --- |
| `channel:subscribe` / `channel:unsubscribe` | `conversationId` |
| `message:send` | message fields, `conversationId`, `channelId` or `dmId` |
| `message:edit` | `conversationId`, `messageId`, `content` |
| `message:delete` | `conversationId`, `messageId` |
| `message:pin` | `conversationId`, `messageId`, `pinned` |
| `reaction:toggle` | `conversationId`, `messageId`, `emoji` |
| `typing:start` / `typing:stop` | `conversationId` |
| `presence:update` | `status`, `customStatus` |
| `voice:join` / `voice:leave` / `voice:state` | `channelId`, mute/deafen/camera/screen state |
| `webrtc:offer` / `webrtc:answer` / `webrtc:ice-candidate` | `targetSocketId`, `description` or `candidate` |

Server → client:

`connection:ready`, `channel:subscribed`, `presence:update`, `message:new`, `message:ack`, `message:edit`, `message:delete`, `message:pin`, `reaction:update`, `typing:start`, `typing:stop`, `voice:peers`, `voice:peer-joined`, `voice:peer-left`, `voice:state`, `webrtc:offer`, `webrtc:answer`, `webrtc:ice-candidate`, `system:notice`.

The gateway validates IDs and payload sizes, strips control characters, caps attachments and message length, limits stored history per conversation, rate-limits events per socket, and only allows signaling between sockets in the same voice room.

### Gateway REST endpoints

- `GET /api/health`
- `GET /api/gateway/stats`
- `GET /api/presence`
- `GET /api/conversations/:conversationId/messages?limit=50`
- `GET /api` — endpoint directory

---

## Testing

```bash
npm test
```

The suite uses Node's built-in test runner and covers:

- HTML escaping, formatting helpers, markdown sanitization, mentions, code blocks, emoji detection.
- Account lifecycle: registration validation, duplicate checks, sign-in by username/email, profile updates, password changes, account deletion, and demo sessions.
- Seed-data integrity: message authors, conversation references, unique IDs, server channels/roles, DMs, friends, and requests.
- New-account workspaces: isolated identity, membership, roles, channels, and empty message buckets.
- Store behavior: receiving and deduplicating messages, unread counts, edit/delete, reactions and snapshots, pins, typing state, search, and preference validation.
- Hardening suite: color and URL sanitization, attachment limits, reaction deduplication, search operators, role hierarchy and protected roles, permission-denied moderation, optimistic failure/retry transitions, and malformed remote payloads.

Validated during development:

- `npm run build` completes with Vite.
- `npm start` serves the built client and health/stats endpoints.
- Socket mode was exercised in a browser: connection ready, message send/ack, server-side history, reaction updates, settings, quick switcher, mobile drawers, and the responsive 390 px layout.
- `npm audit --omit=dev` reports zero vulnerabilities after the `ws` override.

### Manual smoke test

1. `npm run dev`, create an account, and confirm the new workspace contains only your member in `#general`.
2. Send a message in `#general`; watch it settle from pending, then reload and confirm it persists.
3. Open Settings → My Account, change the password, sign out, and sign back in with the new password.
4. Use **Preview the demo workspace** to open Neon Foundry as Aria Vale and explore the seeded community.
5. React to a message, edit your own message, pin it, then delete it.
6. Search `from:maya has:image` in `#general` and confirm the operator summary and filtered results.
7. Simulate a dropped connection, send a message, and confirm the failed state offers Retry and Discard; reconnect and confirm Retry settles. In socket mode, disconnecting before send queues the message for up to 30 seconds or fails it after the 9-second acknowledgement timeout.
8. Open the quick switcher (`Ctrl/Cmd + K`) and jump between channels and DMs.
9. Join a voice channel, toggle mute/deafen; if you grant camera access, test video and screen share.
10. Resize below 1180 px: member list becomes a drawer; below 1040 px the sidebar becomes a drawer; below 760 px the header switches to compact actions.
11. With `npm run dev:full`, repeat step 2 and check `GET /api/gateway/stats` for `messagesReceived`.

---

## Scaling and production notes

NexCord is intentionally small enough to read, but the boundaries are where a real deployment would grow:

1. **Identity and authorization** — the local demo hashes passwords in the browser and trusts the socket handshake. Production should issue short-lived JWTs from a real identity service, derive `userId` server-side, verify server/channel membership on every mutation, and enforce role permissions for edit/delete/pin/moderation. The client-side `permissions.js` model is intentionally pure so it can move behind an API or be mirrored server-side.
2. **Durable storage** — the gateway keeps bounded histories in memory. Replace it with PostgreSQL (messages, servers, memberships), Redis (presence, typing, unread counters, pub/sub), and object storage for attachments.
3. **Horizontal realtime scale** — run multiple gateway instances behind a load balancer with sticky sessions or WebSocket-aware routing, and add `@socket.io/redis-adapter` plus a Redis-backed room/presence model. Rate limits should move to Redis or a gateway layer.
4. **WebRTC at scale** — signaling already works peer-to-peer. Add a TURN service (coturn) for restrictive networks, and move to an SFU (LiveKit, mediasoup) for larger voice rooms.
5. **API and uploads** — put Express behind a reverse proxy, add multipart upload endpoints with malware scanning and signed URLs, and serve the static client from a CDN with immutable asset caching.
6. **Observability** — keep the health/stats endpoints, add structured logs, metrics (connections, message rate, voice rooms, signal failures), traces, and alerting.
7. **Security hardening** — the gateway ships a baseline CSP, strict framing and sniffing headers, payload validation, and output escaping. Extend this with nonce/hash-based `script-src`, CSP reporting, CSRF protection for REST mutations, per-IP and per-user abuse controls, audit logs, and secret management.
8. **Client quality** — add end-to-end tests (Playwright) for messaging, drawers, and settings; visual regression coverage; and a service worker/offline strategy if the product needs one.

### Known demo limits

- Accounts and workspaces are stored locally per browser profile. Each account has its own snapshot; the demo uses the unscoped seed. Clearing site data removes local accounts.
- Passwords are hashed with PBKDF2-SHA-256 before storage, but this is still a client-side demo identity layer, not a production auth service.
- Data is local to `localStorage`; clearing site data resets the workspace.
- The gateway stores history in memory, so a restart clears server-side messages (the client keeps its own snapshot).
- Voice/video requires `localhost` or HTTPS, browser permissions, and network reachability. Mock mode remains available when capture is blocked.
- There is no email verification, password reset, payment, or moderation backend; those are integration points, not hidden stubs.

---

## Design system

Tokens live in `src/styles/theme.css` under `:root` and per-theme selectors. The app sets `data-theme` and `data-accent` on `<html>`.

- Surfaces, borders, text, shadows, radii, spacing, and motion are tokenized.
- Themes: `midnight` (default), `obsidian`, `nebula`.
- Accents: `violet`, `teal`, `rose`, `amber`, `blue`.
- Components consume tokens only; there are no hard-coded brand colors in layout rules.
- Bootstrap provides the modal, dropdown, and grid primitives; NexCord overrides their visuals to match the design system without forking Bootstrap behavior.

To add a theme, define a `[data-theme="name"]` token block in `theme.css`, add the theme to `getThemeList()` and `THEMES` in `store.js`, then add the card preview in `UserSettingsModal.js`.

---

## License

Proprietary. See [LICENSE](LICENSE): personal, non-commercial evaluation and portfolio review only.
