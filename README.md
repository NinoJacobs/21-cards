# 21 Cards

A frontend-only card game for three or four players. Plain HTML, CSS and JavaScript; no dependencies, accounts, backend or build step. Live on [GitHub Pages](https://ninojacobs.github.io/21-cards/).

## Rules implemented

- Two 54-card packs: 52 standard cards and two Jokers each, 108 physical cards total.
- Each player starts with a 16-card side deck (top card visible), five hand cards, and four empty personal discard piles. The draw deck starts with 45 cards for three players or 24 for four.
- Players sit south, west, north and east around four shared table slots. With three players, the east seat stays empty. All public pile tops remain visible.
- Every middle pile builds in order: Ace, 2–10, Jack, Queen. Suits do not matter.
- Kings and Jokers are wild for Ace through Jack. A natural Queen must close the pile; a King or Joker cannot represent the closing Queen.
- Closing a pile immediately returns all 12 of its physical cards to the remaining draw deck, shuffles the combined deck, and clears that slot to start at Ace again.
- Only the current player can move cards. They may play as many legal cards as they want, from their hand, the visible top of their side deck, or the visible top of their own discard piles.
- Discarding one hand card to one of the player’s four discard piles ends the turn and passes play clockwise. A player who cannot play must discard.
- At the start of a turn, draw enough cards to bring the incoming player’s hand up to five. A hand shrinks during play; if it becomes empty, draw up to five more and continue the turn.
- If the draw deck has fewer cards than needed, draw only those available. If both hand and draw deck are empty, a clearly labelled end-turn action prevents the table getting stuck. Completed middle piles replenish the draw deck as usual.

The visible top card on a side or discard pile becomes selectable only for its owner during their turn. Playing it uncovers the next card. Only hand cards may be discarded to end a turn. Legal middle destinations are highlighted; wild cards show the rank they are standing for.

## Controls

Select a hand card or a top pile card, then choose a legal middle slot. To finish, select a hand card and choose a personal discard pile. Buttons under the hand duplicate both actions for phone use. Switch player tabs to inspect hands; inactive hands cannot play. Sorting changes only the displayed hand order.

Table settings changes names and player count, then deals again. Shuffle & deal starts a fresh game; refresh also resets it. There is no automatic scoring or win condition yet. All state stays in one browser’s memory, with no Neon connection or synchronization between devices.

## Run and check

```sh
npm run dev
# Open http://127.0.0.1:5175
npm test
```

Node 20+ is needed only for tests; Python is needed for the convenience dev command. The deployed game needs only a browser. Tests cover physical card accounting, 3/4-player deals, legal sequences, wilds, Queen closure and recycling, invalid-action immutability, top-only sources, turn locks, refills and scarce draw decks.

Publish the repository root on GitHub Pages. Application files use relative paths and versioned asset queries. Fonts are optional Google Fonts with system fallbacks. Card faces and backs use CSS and text.

`game.js` holds the deck, rules and transfers. `app.js` handles the interface. Every physical card has a unique ID, including the four Jokers. Completed packs recycle those same card objects; they do not create copies.
