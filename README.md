# 21 Cards — online for two

A two-player card game with private hands and a shared table. The frontend runs on [GitHub Pages](https://ninojacobs.github.io/21-cards/); Neon hosts the authoritative game API, Postgres and private realtime view subscriptions. Guests need no password.

## Play

Enter your name, create a room, and send **Copy invite** to a friend. They join in their own browser or on their phone. Exactly two people can occupy a room. Your hand is private; the side-deck tops, discard tops and four middle piles are shared. Each player sees the opponent opposite them.

The host starts. Only the current player can select and move cards. Play as many legal cards as you want, then discard one hand card to end your turn. A new deal needs both players’ approval and alternates the starting seat. Refreshing the same browser restores your seat. Rooms last 24 hours; leaving keeps your seat reserved for that browser until the room expires. Clearing browser storage loses that guest identity.

## Rules

- Two 54-card packs: 108 cards, including four Jokers.
- Each player gets a 16-card side deck, top card visible, and five hand cards. The draw deck starts with 66 cards. Each player has four personal discard piles.
- Four middle slots build Ace, 2–10, Jack, Queen. Suits do not matter.
- Kings and Jokers can represent Ace through Jack. Only a natural Queen can close a pile.
- A completed pile’s 12 physical cards are shuffled into the remaining draw deck and its slot resets to Ace.
- Legal sources are hand cards, the side-deck top and your own discard-pile tops. Covered cards cannot be played.
- Discard a hand card to end the turn. The incoming player draws back to five. If you play your entire hand, draw up to five more and continue.
- If the draw deck is short, draw only what is available. With both hand and draw deck empty, an explicit end-turn action prevents the table getting stuck.

Scoring and a win condition have not been defined yet.

## Architecture and privacy

The API owns dealing, shuffle randomness, card transfers, rank rules, turns and draws. Browser requests provide card IDs and intended actions; they cannot submit game state. Database row locks serialize moves. A revision guards stale actions and UUID idempotency keys prevent repeated requests duplicating a move. All state changes and both players’ view rows commit together.

`cards_rooms` stores full state and is never subscribed to by browsers. `cards_views` contains a separate redacted snapshot per player: their own hand, public tops, counts and public middle stacks. Hidden cards and the opponent’s hand are omitted before data reaches the API or realtime boundary. Authenticated sealed queries filter the redacted table by both verified user and room code. A six-second snapshot refresh covers socket interruptions; the connection indicator distinguishes Live, Syncing and Offline.

The card game uses its own `cards_*` tables, anonymous Better Auth models and Function slug `cards`. It shares the existing Neon project with X O without modifying X O’s tables or API. No server secrets are bundled into the frontend. Browser storage contains only this game’s guest token and display name; sealed live queries stay in memory.

## Development

Requires Node 24, npm and an authenticated Neon CLI. Keep a separate ignored environment file per branch.

```sh
npm ci
neon env pull --project-id YOUR_PROJECT --branch dev --file .env.local -s postgres -s realtime
# Add a generated random BETTER_AUTH_SECRET to .env.local.
npm run migrate
neon deploy --project-id YOUR_PROJECT --branch dev --env .env.local --no-env-pull
# Set config.js API_URL to the returned dev Function URL, without trailing slash.
npm run dev
```

For production, pull main variables into `.env.main`, supply a separate random secret, migrate that branch and deploy it. Set the public URL in `config.js` to the actual returned Function URL, build and commit `docs/`. GitHub Pages publishes the main branch’s `/docs` folder. Vite uses relative paths; room URLs use hashes. Never commit `.env*` secrets or `.neon`.

```sh
npm test
npx tsc
API_URL=https://YOUR-FUNCTION-HOST node scripts/check-api.mjs
npm run build
```

The API check creates temporary guest sessions and rooms. Rule tests cover 108-card accounting, sequences, wilds, Queen-only closure, recycling, top-only sources, refills and repeated actions. View tests check hidden-card redaction. Browser verification covers two independent phone sessions, live plays, discards, refills, private hands, refresh, full rooms, mutual new deals, reconnect and 320–1280px layouts.

The contract is in `api/CONTRACT.md`. `game.js` is the server-used rule engine and shared rule display helpers; `server/views.js` is the privacy boundary. `network.js` manages sessions, subscriptions and recovery. `app.js` renders the two-seat interface.
