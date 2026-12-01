export const SUITS = ['spades', 'hearts', 'clubs', 'diamonds'];
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const SEQUENCE = RANKS.slice(0, 12);
export const isWild = card => Boolean(card && ['K', 'JOKER'].includes(card.rank));

export function createDeck() {
  return [0, 1].flatMap(pack => [
    ...SUITS.flatMap(suit => RANKS.map(rank => ({ id: `${pack}-${suit}-${rank}`, pack, suit, rank }))),
    ...[0, 1].map(index => ({ id: `${pack}-joker-${index}`, pack, suit: 'joker', rank: 'JOKER' })),
  ]);
}

function randomBelow(max) {
  const range = 0x100000000, limit = Math.floor(range / max) * max, value = new Uint32Array(1);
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
  if (![2, 3, 4].includes(names.length)) throw new Error('Choose two, three or four players.');
  const deck = shuffle(createDeck(), pick);
  const players = names.map((name, index) => ({
    id: index, name: String(name).trim().slice(0, 24) || `Player ${index + 1}`,
    pile: [], hand: [], discards: Array.from({ length: 4 }, () => []),
  }));
  for (let round = 0; round < 16; round++) for (const player of players) player.pile.push(deck.pop());
  for (let round = 0; round < 5; round++) for (const player of players) player.hand.push(deck.pop());
  return { players, reserve: deck, turn: 0, turnNumber: 1, tablePiles: Array.from({ length: 4 }, () => []), completed: 0, lastDraw: 0, drawPending: 0, events: [] };
}

export function sortHand(hand) {
  const order = card => card.rank === 'JOKER' ? 100 : SUITS.indexOf(card.suit) * 13 + RANKS.indexOf(card.rank);
  return [...hand].sort((a, b) => order(a) - order(b));
}

function currentPlayer(table, playerIndex) {
  const player = table.players[playerIndex];
  if (!player) throw new Error('Choose a player.');
  if (table.turn !== playerIndex) throw new Error('Only the current player can play.');
  return player;
}
function checkSlot(index, label) {
  if (!Number.isInteger(index) || index < 0 || index > 3) throw new Error(`Choose one of the four ${label}.`);
}
export function nextRank(pile) { return SEQUENCE[pile.length] || null; }
export function canPlace(card, pile) {
  const expected = nextRank(pile);
  return Boolean(card && expected && (card.rank === expected || (isWild(card) && expected !== 'A' && expected !== 'Q')));
}
function advanceTurn(table) {
  table.turn = (table.turn + 1) % table.players.length;
  table.turnNumber++;
  table.lastDraw = 0;
  table.drawPending = Math.min(5 - table.players[table.turn].hand.length, table.reserve.length);
}

function requireReady(table) {
  if ((table.drawPending || 0) > 0 && table.reserve.length) throw new Error('Tap the draw deck to finish drawing before playing or discarding.');
}
export function drawCard(table, playerIndex) {
  const player = currentPlayer(table, playerIndex);
  if (!table.reserve.length) throw new Error('The draw deck is empty.');
  if (!(table.drawPending > 0) || player.hand.length >= 5) throw new Error('Draw only at turn start or when your hand is empty.');
  const card = table.reserve.pop();
  player.hand.push(card);
  table.drawPending = Math.max(0, Math.min(table.drawPending - 1, 5 - player.hand.length, table.reserve.length));
  table.lastDraw = (table.lastDraw || 0) + 1;
  return card;
}

export function discardCard(table, playerIndex, cardId, pileIndex) {
  const player = currentPlayer(table, playerIndex);
  requireReady(table);
  checkSlot(pileIndex, 'discard piles');
  const index = player.hand.findIndex(card => card.id === cardId);
  if (index < 0) throw new Error('Discard a card from your hand to end your turn.');
  const [card] = player.hand.splice(index, 1);
  player.discards[pileIndex].push(card);
  advanceTurn(table);
  return card;
}

export function sourceCards(player, source = { type: 'hand' }) {
  if (source.type === 'hand') return player.hand;
  if (source.type === 'side') return player.pile;
  if (source.type === 'discard') { checkSlot(source.pileIndex, 'discard piles'); return player.discards[source.pileIndex]; }
  throw new Error('Choose a hand card or a visible top card.');
}

export function placeOnTable(table, playerIndex, cardId, slotIndex, source = { type: 'hand' }) {
  const player = currentPlayer(table, playerIndex);
  requireReady(table);
  checkSlot(slotIndex, 'table slots');
  const cards = sourceCards(player, source);
  const index = cards.findIndex(card => card.id === cardId);
  if (index < 0 || (source.type !== 'hand' && index !== cards.length - 1)) {
    throw new Error('Only your hand cards and the top card of your own piles can be played.');
  }
  const card = cards[index], pile = table.tablePiles[slotIndex], expected = nextRank(pile);
  if (!canPlace(card, pile)) throw new Error(expected === 'Q' ? 'This pile needs a real Queen. A King or Joker cannot close it.' : expected === 'A' ? 'Start this pile with a real Ace. A King or Joker cannot start it.' : `This pile needs ${expected}. Kings and Jokers can fill that rank.`);
  cards.splice(index, 1);
  pile.push(card);
  const completed = pile.length === 12;
  if (completed) {
    table.reserve = shuffle([...table.reserve, ...pile]);
    table.tablePiles[slotIndex] = [];
    table.completed++;
  }
  // Refills are now a phase: the player must tap the deck for each card.
  if (player.hand.length === 0) table.drawPending = Math.min(5, table.reserve.length);
  return { card, rank: expected, completed, drawn: 0 };
}

// With no draw cards and no hand cards, discarding is physically impossible.
// This explicit action prevents the table getting stuck while packs await recycling.
export function passEmptyHand(table, playerIndex) {
  const player = currentPlayer(table, playerIndex);
  if (player.hand.length || table.reserve.length) throw new Error('Discard a hand card to end your turn.');
  advanceTurn(table);
}
