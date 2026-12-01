# 21 Cards API — two to four players

Guest bearer authentication is required for every room route. Anonymous sessions are isolated in card-game auth tables. Bodies are JSON objects, at most 4 KiB. Names have 1–24 characters. Room codes are six uppercase characters from an unambiguous alphabet. Rooms expire after 24 hours.

- `GET /health` — public readiness, no database work.
- `POST /session {}` — creates a guest; returns `{token,userId}`. Store the token only in this app’s browser storage.
- `POST /rooms {name,playerCount?:2|3|4}` — host takes seat 0; creates a waiting room with the chosen capacity (default 2), returns the caller’s view with status 201. Maximum five active rooms per host.
- `POST /rooms/:code/join {name}` — each guest claims the next empty seat. Play starts only when all 2–4 selected seats are filled. Rejoining restores the same seat. A guest beyond the chosen capacity receives 409.
- `GET /rooms/:code` — member-only snapshot of caller’s private hand and shared public information.
- `POST /rooms/:code/live {}` — member-only, short-lived encrypted query for that member’s pre-redacted view row. Never subscribes to full game state.
- `POST /rooms/:code/action {actionId, revision, action, cardId?, slotIndex?, source?}` — transactional, authenticated action. `action` is `play`, `discard`, `draw`, `pass` or `rematch`; source is `{type:'hand'|'side'|'discard',pileIndex?}`. The server validates ownership, turn, visible source top, sequence, wilds and closing Queen. Only discard ends a normal turn. `pass` is restricted to an empty hand and empty draw deck. `rematch` requests a new deal; all players must vote, starting seat rotates.

Every accepted action uses a UUID idempotency key. Replays return the current caller view without applying the move again. A stale revision receives 409 and must refresh before another action. Room mutations use a database row lock, update all seated players’ redacted view rows, and commit together. Responses include `{view,txid}`; `.revision` prevents old realtime snapshots overwriting newer responses. No automatic retry under a new action ID.

A view includes code, seat, playerCount, joinedCount, status, revision, round, expiry, turn, drawPending, events, counts, public pile tops, public middle stacks, the caller’s hand and the complete contents of their own discard piles. It never includes the draw deck, covered side cards, the opponent’s covered discard cards, the opponent’s hand, authentication IDs or random seed. Game state and per-player view rows live in separate tables. Sealed queries filter on both verified user ID and validated room code.

Errors use `{error}` with 400 invalid input/rules, 401 expired session, 403 non-member/wrong turn, 404 missing/expired room, 409 full room/stale action, 413 oversized body, 429 quota, or 503 temporary unavailability. No game actions are accepted while waiting for all selected players. Refresh recovers the seat; disconnecting does not vacate it.

## Manual drawing and shared motion

After the opening deal, refills are explicit `action:'draw'` requests. Each accepted request draws exactly one card. `drawPending` is the number still owed at turn start or after an empty hand; other card actions are blocked until that draw phase is complete. No draw occurs on discard or middle placement. A player cannot draw in the middle of an ordinary non-empty-hand turn, out of turn, beyond five, or from an empty deck. Existing rooms without this field default to no pending draw until their next turn.

Views include a bounded `events` list of committed card movements, identified by server-issued event UUID so clients deduplicate API responses and realtime snapshots. Play events show their committed card. Discard event faces are visible to the owner and to opponents only while that card is still the exposed pile top. Draw events expose actor and count to everyone, with the card object only in the drawing player's view. No draw identifiers or faces are exposed to other players. Clients baseline existing events on room entry and fast-forward on foreground/recovery rather than replaying old moves.

The movement journal retains public middle plays for delivery of batched moves. When another card covers a discarded card, its face is removed from opponents’ event projections too; delayed clients can animate a card back for that older event. Draw identities remain private.
