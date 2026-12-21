# 21 Cards — online for two to four

A two- to four-player card game with private hands and a shared table. The frontend runs on [GitHub Pages](https://ninojacobs.github.io/21-cards/); Neon hosts the authoritative game API, Postgres and private realtime view subscriptions. Guests need no password.

## Play

Enter your name, choose **2, 3 or 4 players**, create a room, and send **Copy invite** to your friends. They can find the room under **Existing rooms**, use its code, or open the invite. Each guest requests a seat; the creator approves or denies requests above their table. Waiting guests enter automatically after approval and cannot see cards beforehand. Denied requests stay declined for that room; they can choose another table. Play starts when every selected seat is filled. Your hand is private; the side-deck tops, discard tops and four middle piles are shared. Each player sees their own seat at the bottom. With two players, the opponent sits opposite; three- and four-player tables place the other seats around the edges.

The host starts. Only the current player can select and move cards. Play as many legal cards as you want, then discard one hand card to end your turn. A new deal needs every player’s approval and rotates the starting seat. Refreshing the same browser restores your seat. Rooms last 24 hours. **End game** is a separate host-only control with confirmation. It closes the room for everyone immediately and frees its room slot. Hosts can close older rooms from **Existing rooms** too. Leaving keeps anyone’s seat and hand reserved until the host ends the room or it expires. Peers see Left after the explicit Leave action or Offline after about 30 seconds without a heartbeat. Open the invite again with the same browser to rejoin. Clearing browser storage loses that guest identity.

## Rules

- Two 54-card packs: 108 cards, including four Jokers.
- Each player gets a 16-card side deck, top card visible, and five hand cards. The draw deck starts with 66 cards for two players, 45 for three, or 24 for four. Each player has four personal discard piles.
- Four middle slots build Ace, 2–10, Jack, Queen. Suits do not matter.
- Kings and Jokers can represent 2 through Jack. Every pile must start with a real Ace and close with a real Queen.
- A completed pile’s 12 physical cards are shuffled into the remaining draw deck and its slot resets to Ace.
- Legal sources are hand cards, the side-deck top and your own discard-pile tops. Covered cards cannot be played. Use **View discards** beside your hand to inspect every card in your own four discard piles, newest first; only the top remains playable.
- Discard a hand card to end the turn. The incoming player must tap the shared draw deck once per card to get back to five. If you play your entire hand, refill the same way and continue. Refills never happen automatically. Drawing is required before the next play or discard, and cannot be used to top up a non-empty hand in the middle of a turn.
- If the draw deck is short, draw only what is available. With both hand and draw deck empty, an explicit end-turn action prevents the table getting stuck.

Scoring and a win condition have not been defined yet.

## Architecture and privacy

The API owns dealing, shuffle randomness, card transfers, rank rules, turns and draws. Browser requests provide card IDs and intended actions; they cannot submit game state. Database row locks serialize moves. A revision guards stale actions and UUID idempotency keys prevent repeated requests duplicating a move. All state changes and all seated players’ view rows commit together.

`cards_rooms` stores full state and is never subscribed to by browsers. `cards_views` contains a separate redacted snapshot per player: their own hand and full discard piles, public tops, counts and public middle stacks. Covered side-deck cards, the opponent’s covered discard cards, and the opponent’s hand are omitted before data reaches the API or realtime boundary. Authenticated sealed queries filter the redacted table by both verified user and room code. A six-second snapshot refresh covers socket interruptions; the connection indicator distinguishes Live, Syncing and Offline.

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
API_URL=https://YOUR-FUNCTION-HOST node scripts/check-party.mjs
npm run build
```

The API check creates temporary guest sessions and rooms. Rule tests cover 108-card accounting, sequences, wilds, Queen-only closure, recycling, top-only sources, refills and repeated actions. View tests check hidden-card redaction. Browser verification covers two, three and four independent phone sessions, live plays, discards, refills, private hands, refresh, full rooms, unanimous new deals, discard inspection, reconnect and 320–1280px layouts.

The contract is in `api/CONTRACT.md`. `game.js` is the server-used rule engine and shared rule display helpers; `server/views.js` is the privacy boundary. `network.js` manages sessions, subscriptions and recovery. `app.js` renders the responsive multiplayer table.

Existing two-player rooms are preserved by the additive seat migration in `migrations/002-room-seats.sql`. New rooms can choose 2–4 seats; capacity cannot change after dealing.


## Shared card motion

Every committed play, discard or one-card draw adds a server-issued movement UUID to a bounded event journal. Each player receives public moves and only their own drawn card faces. Covered opponent discard faces are redacted from older events too, so a delayed old discard may animate as a card back. Other draws animate card backs. Browser animation queues deduplicate API and realtime delivery, track the right source/target for each seat, and baseline existing events on entry, foreground recovery and new deals. Motion never performs game mutations; the server has already committed each accepted action. Rejected/replayed requests cannot create duplicate movements. Reduced-motion preferences skip flying cards.

## Room presence

Room members refresh an authenticated per-tab lease every eight seconds. A recent tab keeps that seat online; a late request from a departed tab cannot override its Leave event. Presence uses separate storage and does not change the game revision or reveal hands. Deploy migration 005 before deploying the updated Cards function. Run `API_URL=https://YOUR-FUNCTION node scripts/check-presence.mjs` to verify the lifecycle. Set `VITE_CARDS_API_URL` to a development Function URL when testing the frontend locally.
