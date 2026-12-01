# 21 Cards

A frontend-only turn-based table prototype for a three- or four-player card game. Plain HTML, CSS and JavaScript; no dependencies, backend, accounts or build step.

Two standard decks (104 cards, no jokers) are shuffled together. Each player gets exactly 21 cards: a personal pile of 16, with only its top card face up, and a face-up five-card hand. The reserve contains 41 cards with three players or 20 with four.

## Use

- The table opens with a shuffled three-player deal.
- Players sit on four sides of the table: Player 1 south, Player 2 west, Player 3 north, Player 4 east. With three players, the east seat stays open. Side decks and four personal discard piles per player remain visible.
- Player 1 starts. Switch tabs to inspect any hand, but only the player whose turn it is can select and move cards.
- Tap a hand card to select/deselect it, then choose one of that player’s four discard piles. This moves exactly one card from the hand and stacks it on that pile, then ends the turn and automatically opens the next player’s hand. Play passes clockwise.
- Four common table slots sit in the centre. A hand card placed there stacks on that slot and keeps the same turn. Rank and suit restrictions are not defined in this prototype.
- Buttons under the hand duplicate table placement and discard actions for easier use on a phone.
- Piles may contain multiple cards; the four-pile limit is per player. Discarding does not draw a replacement card.
- Sort hand toggles between suit/rank order and original dealt order.
- Table settings changes player names and the three/four-player count, then deals again.
- Shuffle & deal starts a new random deal. Refresh resets the table.

This version implements dealing, a table with seats around its edges, four shared play slots, turn enforcement, and discarding to end a turn. Drawing, scoring, win conditions and rank/suit placement restrictions have not been assumed. All state stays in one browser’s memory; there is no Neon connection or synchronization between devices. Refreshing or dealing again clears the table and all discard piles.

## Run and check

```sh
npm run dev
# Open http://127.0.0.1:5175
npm test
```

Node 20+ is needed only for tests; a Python installation is needed for the convenience dev command. The deployed website needs only a browser.

Publish the repository root on GitHub Pages. All application files use relative paths, so project URLs work directly. Fonts are optional Google Fonts with local system fallbacks. Card faces and patterned backs are made in CSS and text; no image downloads are required.

`game.js` holds deck construction, shuffle, dealing and sorting. `app.js` handles the table interface. Each physical card has a unique pack/suit/rank ID, even where the two packs have identical faces.
