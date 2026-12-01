# Two-player 21 Cards API

Guest bearer authentication is required for every room route. Anonymous sessions are isolated in card-game auth tables. Bodies are JSON objects, at most 4 KiB. Names have 1–24 characters. Room codes are six uppercase characters from an unambiguous alphabet. Rooms expire after 24 hours.

- `GET /health` — public readiness, no database work.
- `POST /session {}` — creates a guest; returns `{token,userId}`. Store the token only in this app’s browser storage.
- `POST /rooms {name}` — host takes seat 0; creates a waiting two-seat room, returns the caller’s view with status 201. Maximum five active rooms per host.
- `POST /rooms/:code/join {name}` — the second guest takes seat 1 and play starts. Rejoining restores the same seat. A third guest receives 409.
- `GET /rooms/:code` — member-only snapshot of caller’s private hand and shared public information.
- `POST /rooms/:code/live {}` — member-only, short-lived encrypted query for that member’s pre-redacted view row. Never subscribes to full game state.
- `POST /rooms/:code/action {actionId, revision, action, cardId?, slotIndex?, source?}` — transactional, authenticated action. `action` is `play`, `discard`, `pass` or `rematch`; source is `{type:'hand'|'side'|'discard',pileIndex?}`. The server validates ownership, turn, visible source top, sequence, wilds and closing Queen. Only discard ends a normal turn. `pass` is restricted to an empty hand and empty draw deck. `rematch` requests a new deal; both players must vote, starting seats alternate.

Every accepted action uses a UUID idempotency key. Replays return the current caller view without applying the move again. A stale revision receives 409 and must refresh before another action. Room mutations use a database row lock, update both redacted view rows, and commit together. Responses include `{view,txid}`; `.revision` prevents old realtime snapshots overwriting newer responses. No automatic retry under a new action ID.

A view includes code, seat, status, revision, round, expiry, turn, counts, public pile tops, public middle stacks and the caller’s hand only. It never includes the draw deck, covered side cards, covered discard cards, the opponent’s hand, authentication IDs or random seed. Game state and per-player view rows live in separate tables. Sealed queries filter on both verified user ID and validated room code.

Errors use `{error}` with 400 invalid input/rules, 401 expired session, 403 non-member/wrong turn, 404 missing/expired room, 409 full room/stale action, 413 oversized body, 429 quota, or 503 temporary unavailability. No game actions are accepted while waiting for the second player. Refresh recovers the seat; disconnecting does not vacate it.
