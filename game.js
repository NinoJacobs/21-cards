export const SUITS = ['spades', 'hearts', 'clubs', 'diamonds'];
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

export function createDeck() {
  return [0, 1].flatMap(pack => SUITS.flatMap(suit => RANKS.map(rank => ({
    id: `${pack}-${suit}-${rank}`, pack, suit, rank,
  }))));
}

function randomBelow(max) {
  const range = 0x100000000;
  const limit = Math.floor(range / max) * max;
  const value = new Uint32Array(1);
  do { globalThis.crypto.getRandomValues(value); } while (value[0] >= limit);
  return value[0] % max;
}

export function shuffle(cards, pick = randomBelow) {
  const shuffled = [...cards];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = pick(i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

export function deal(names, pick) {
  if (![3, 4].includes(names.length)) throw new Error('Choose three or four players.');
  const deck = shuffle(createDeck(), pick);
  const players = names.map((name, index) => ({
    id: index, name: String(name).trim().slice(0, 24) || `Player ${index + 1}`,
    pile: [], hand: [],
  }));
  // Deal around the table, rather than giving each player a contiguous block.
  for (let round = 0; round < 16; round++) {
    for (const player of players) player.pile.push(deck.pop());
  }
  for (let round = 0; round < 5; round++) {
    for (const player of players) player.hand.push(deck.pop());
  }
  return { players, reserve: deck };
}

export function sortHand(hand) {
  return [...hand].sort((a, b) => SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit) || RANKS.indexOf(a.rank) - RANKS.indexOf(b.rank));
}
