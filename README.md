# 21 Cards

A frontend-only shared-table prototype for a three- or four-player card game. Plain HTML, CSS and JavaScript; no dependencies, backend, accounts or build step.

Two standard decks (104 cards, no jokers) are shuffled together. Each player gets exactly 21 cards: a personal pile of 16, with only its top card face up, and a face-up five-card hand. The reserve contains 41 cards with three players or 20 with four.

## Use

- The table opens with a shuffled three-player deal.
- Every player’s side deck and four discard piles are visible together on the common table. Only the top card of each occupied pile is face up.
- Switch player tabs to inspect each hand.
- Tap a hand card to select/deselect it, then choose one of that player’s four discard piles. This moves exactly one card from the hand and stacks it on that pile.
- The hand’s four discard buttons offer the same action without scrolling back to the common table. Only the selected player’s piles accept a discard.
- Piles may contain multiple cards; the four-pile limit is per player. Discarding does not automatically draw a card or advance a turn.
- Sort hand toggles between suit/rank order and original dealt order.
- Table settings changes player names and the three/four-player count, then deals again.
- Shuffle & deal starts a new random deal. Refresh resets the table.

This version implements dealing, a shared view of public piles, and hand-to-discard movement. Drawing, turns, scoring, win conditions and other card-playing rules have not been assumed. All state stays in one browser’s memory; there is no Neon connection or synchronization between devices. Refreshing or dealing again clears the table and all discard piles.

## Run and check

```sh
npm run dev
# Open http://127.0.0.1:5175
npm test
```

Node 20+ is needed only for tests; a Python installation is needed for the convenience dev command. The deployed website needs only a browser.

Publish the repository root on GitHub Pages. All application files use relative paths, so project URLs work directly. Fonts are optional Google Fonts with local system fallbacks. Card faces and patterned backs are made in CSS and text; no image downloads are required.

`game.js` holds deck construction, shuffle, dealing and sorting. `app.js` handles the table interface. Each physical card has a unique pack/suit/rank ID, even where the two packs have identical faces.
