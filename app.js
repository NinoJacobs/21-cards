import { deal, sortHand, discardCard, placeOnTable, canPlace, nextRank, isWild, sourceCards, passEmptyHand } from './game.js?v=4';

const symbols = { spades: '♠', hearts: '♥', clubs: '♣', diamonds: '♦', joker: '✦' };
const $ = selector => document.querySelector(selector);
const escape = text => String(text).replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]));
let names = ['Player 1', 'Player 2', 'Player 3'];
let active = 0, dealNumber = 0, table, sorted = false, feedback = '';
const selected = new Map();

function cardLabel(card) {
  if (!card) return 'empty';
  if (card.rank === 'JOKER') return 'Joker (wild)';
  const rank = ({ A: 'Ace', J: 'Jack', Q: 'Queen', K: 'King' })[card.rank] || card.rank;
  return `${rank} of ${card.suit}${card.rank === 'K' ? ' (wild)' : ''}`;
}
function rankLabel(rank) { return ({ A: 'Ace', J: 'Jack', Q: 'Queen' })[rank] || rank; }
function face(card, extra = '') {
  const symbol = symbols[card.suit], red = ['hearts', 'diamonds'].includes(card.suit);
  if (card.rank === 'JOKER') return `<span class="card-face joker ${extra}" data-rank="JOKER" data-suit="joker"><span class="corner top"><b>★</b></span><span class="joker-center" aria-hidden="true"><span>✦</span><b>JOKER</b><small>WILD CARD</small></span><span class="corner bottom"><b>★</b></span></span>`;
  const royal = ['J', 'Q', 'K'].includes(card.rank);
  const count = card.rank === 'A' ? 1 : royal ? 0 : Number(card.rank);
  const pips = royal ? `<span class="royal-letter">${card.rank}</span><span class="royal-suit">${symbol}</span>` : Array.from({ length: count }, (_, i) => `<span class="pip pip-${i + 1}">${symbol}</span>`).join('');
  return `<span class="card-face ${red ? 'red' : 'black'} ${extra}" data-rank="${card.rank}" data-suit="${card.suit}"><span class="corner top"><b>${card.rank}</b><span>${symbol}</span></span><span class="card-center pips-${count} ${royal ? 'royal' : ''}" aria-hidden="true">${pips}</span><span class="corner bottom"><b>${card.rank}</b><span>${symbol}</span></span></span>`;
}
function selection() {
  const choice = active === table.turn ? selected.get(active) : undefined;
  if (!choice) return null;
  const card = sourceCards(table.players[active], choice.source).find(c => c.id === choice.id);
  return card ? { ...choice, card } : null;
}
function sourceLabel(source) { return source.type === 'side' ? 'side deck' : source.type === 'discard' ? `discard pile ${source.pileIndex + 1}` : 'hand'; }
function isSelected(card, source) { const choice = selection(); return Boolean(choice && choice.id === card?.id && choice.source.type === source.type); }
function hasLegalPlay(player) {
  return [...player.hand, player.pile.at(-1), ...player.discards.map(p => p.at(-1))].filter(Boolean).some(card => table.tablePiles.some(pile => canPlace(card, pile)));
}
function announce(text) { $('#announcement').textContent = text; }
function renderAll() {
  $('#reserve-total').textContent = table.reserve.length;
  renderSeats(); renderShared(); renderPlayer();
}
function chooseCard(id, source) {
  if (active !== table.turn) return;
  const old = selected.get(active);
  if (old?.id === id) selected.delete(active); else selected.set(active, { id, source });
  feedback = '';
  renderAll();
  const choice = selection();
  if (choice) {
    const legal = table.tablePiles.filter(pile => canPlace(choice.card, pile)).length;
    announce(`${cardLabel(choice.card)} selected from ${sourceLabel(source)}. ${legal ? `${legal} legal table slots.` : 'No legal table slots for this card.'}`);
  }
}
function renderSeats() {
  $('#seats').innerHTML = table.players.map((player, index) => `<button class="seat ${index === active ? 'active' : ''}" id="seat-${index}" role="tab" aria-selected="${index === active}" aria-controls="player-table" tabindex="${index === active ? '0' : '-1'}" data-seat="${index}"><span class="seat-avatar">${String(index + 1).padStart(2, '0')}</span><span class="seat-name">${escape(player.name)}<small>${index === active ? 'Viewing this hand' : `${index === table.turn ? 'Their turn · ' : ''}${player.hand.length} in hand`}</small></span><span class="seat-symbol" aria-hidden="true">${symbols[['spades', 'hearts', 'clubs', 'diamonds'][index]]}</span></button>`).join('');
  $('#seats').querySelectorAll('button').forEach(button => {
    button.addEventListener('click', () => switchSeat(Number(button.dataset.seat)));
    button.addEventListener('keydown', event => {
      const moves = { ArrowRight: (active + 1) % table.players.length, ArrowLeft: (active + table.players.length - 1) % table.players.length, Home: 0, End: table.players.length - 1 };
      if (event.key in moves) { event.preventDefault(); switchSeat(moves[event.key]); $(`#seat-${active}`).focus(); }
    });
  });
}
function switchSeat(index) {
  if (index === active) return;
  active = index; feedback = ''; renderAll(); announce(`Viewing ${table.players[active].name}'s cards.`);
}
function renderShared() {
  const current = table.players[table.turn], choice = selection();
  $('#turn-banner').innerHTML = `<span class="turn-dot"></span><strong>${escape(current.name)}’s turn</strong><span>TURN ${table.turnNumber}</span>${active !== table.turn ? '<button id="view-turn">View active hand ↗</button>' : `<small>${table.lastDraw ? `Drew ${table.lastDraw} · ` : ''}Discard to end your turn</small>`}`;
  $('#view-turn')?.addEventListener('click', () => switchSeat(table.turn));
  const positions = ['south', 'west', 'north', 'east'];
  const players = table.players.map((player, index) => {
    const onTurn = index === active && active === table.turn;
    const discardTarget = onTurn && choice?.source.type === 'hand';
    const top = player.pile.at(-1);
    return `<article class="public-player position-${positions[index]} ${index === active ? 'current-view' : ''} ${index === table.turn ? 'taking-turn' : ''}" data-player="${index}" aria-label="${escape(player.name)}’s public piles"><div class="public-player-heading"><h3><span>${String(index + 1).padStart(2, '0')}</span>${escape(player.name)}</h3><small>${index === table.turn ? 'CURRENT TURN' : `${player.hand.length} IN HAND`}</small></div><div class="public-piles"><div class="public-stock"><span class="public-pile-label">SIDE DECK</span><button class="public-stock-card source-card ${isSelected(top, {type:'side'}) && onTurn ? 'source-selected' : ''}" data-side="${index}" ${onTurn && top ? '' : 'disabled'} aria-pressed="${onTurn && isSelected(top, {type:'side'})}" aria-label="${escape(player.name)}’s side deck: ${player.pile.length} cards${top ? `, top ${cardLabel(top)}, ${player.pile.length - 1} face down${onTurn ? '. Select top card to play' : ''}` : ', empty'}">${top ? `${face(top, 'compact')}<span class="public-count">${player.pile.length}</span>` : '<span class="empty-slot">EMPTY</span>'}</button></div>${player.discards.map((pile, pileIndex) => {
      const card = pile.at(-1), enabled = discardTarget || (onTurn && card);
      return `<div class="public-discard"><span class="public-pile-label">PILE ${pileIndex + 1}</span><button class="discard-slot ${discardTarget ? 'can-discard' : ''} ${pile.length ? 'has-cards' : ''} ${onTurn && isSelected(card, {type:'discard'}) ? 'source-selected' : ''}" data-discard-player="${index}" data-discard-pile="${pileIndex}" aria-label="${escape(player.name)}’s discard pile ${pileIndex + 1}: ${card ? `${pile.length} cards, top ${cardLabel(card)}` : 'empty'}${discardTarget ? '. Discard selected hand card and end turn' : onTurn && card ? '. Select top card to play' : ''}" ${enabled ? '' : 'disabled'}>${card ? `${face(card, 'compact')}<span class="public-count">${pile.length}</span>` : '<span class="empty-slot"><span>+</span>EMPTY</span>'}</button></div>`;
    }).join('')}</div></article>`;
  }).join('');
  const middle = `<section class="table-center" aria-label="Four shared table slots"><div class="center-label"><span>21</span><h3>ACE TO QUEEN</h3><p>${table.completed} ${table.completed === 1 ? 'pack' : 'packs'} completed · recycled</p></div><div class="table-slots">${table.tablePiles.map((pile, index) => {
    const legal = choice && canPlace(choice.card, pile), rank = nextRank(pile), top = pile.at(-1);
    return `<div><span class="public-pile-label">${index + 1} · NEEDS ${rank}</span><button class="table-slot ${pile.length ? 'has-cards' : ''} ${legal ? 'legal-slot' : ''}" data-table-slot="${index}" data-needs="${rank}" ${legal ? '' : 'disabled'} aria-label="Table slot ${index + 1}: ${pile.length ? `${pile.length} cards, top ${cardLabel(top)}${isWild(top) ? ` as ${rankLabel(['A','2','3','4','5','6','7','8','9','10','J'][pile.length-1])}` : ''}` : 'empty'}. Needs ${rank === 'Q' ? 'a real Queen' : rankLabel(rank)}${legal ? '. Place selected card' : ''}">${top ? `${face(top, 'compact')}${isWild(top) ? `<span class="wild-as">AS ${pile.length === 1 ? 'A' : pile.length === 11 ? 'J' : pile.length}</span>` : ''}<span class="public-count">${pile.length}</span>` : '<span class="empty-slot"><span>A</span>START WITH ACE</span>'}</button></div>`;
  }).join('')}</div></section>`;
  $('#shared-players').innerHTML = players + middle + (table.players.length === 3 ? '<div class="empty-seat position-east"><span>♧</span><p>Pull up a chair.</p><small>Fourth seat open</small></div>' : '');
  $('#shared-players').querySelectorAll('[data-side]').forEach(button => button.addEventListener('click', () => {
    if (Number(button.dataset.side) === active && active === table.turn) chooseCard(table.players[active].pile.at(-1).id, { type: 'side' });
  }));
  $('#shared-players').querySelectorAll('[data-discard-pile]').forEach(button => button.addEventListener('click', () => {
    if (Number(button.dataset.discardPlayer) !== active || active !== table.turn) return;
    const index = Number(button.dataset.discardPile), chosen = selection();
    if (chosen?.source.type === 'hand') placeDiscard(index);
    else { const top = table.players[active].discards[index].at(-1); if (top) chooseCard(top.id, { type: 'discard', pileIndex: index }); }
  }));
  $('#shared-players').querySelectorAll('[data-table-slot]').forEach(button => button.addEventListener('click', () => playToTable(Number(button.dataset.tableSlot))));
}
function renderDiscardControls() {
  const onTurn = active === table.turn, choice = selection();
  $('#discard-controls').innerHTML = `<div class="table-play-controls"><span>PLAY IN ORDER · KEEP YOUR TURN</span><div>${table.tablePiles.map((pile, index) => `<button data-play="${index}" ${choice && canPlace(choice.card, pile) ? '' : 'disabled'}>Slot ${index + 1}<small>Needs ${nextRank(pile)}</small></button>`).join('')}</div></div><span>${!onTurn ? 'WAIT FOR YOUR TURN' : choice?.source.type === 'hand' ? 'DISCARD HAND CARD · END YOUR TURN' : 'SELECT A HAND CARD TO DISCARD'}</span><div>${[0,1,2,3].map(index => `<button data-place="${index}" ${choice?.source.type === 'hand' ? '' : 'disabled'}>Pile ${index + 1} <span aria-hidden="true">↗</span></button>`).join('')}</div>${onTurn && !table.players[active].hand.length && !table.reserve.length ? '<button id="pass-empty" class="empty-pass">Draw deck and hand empty · end turn ↗</button>' : ''}`;
  $('#discard-controls').querySelectorAll('[data-place]').forEach(button => button.addEventListener('click', () => placeDiscard(Number(button.dataset.place))));
  $('#discard-controls').querySelectorAll('[data-play]').forEach(button => button.addEventListener('click', () => playToTable(Number(button.dataset.play))));
  $('#pass-empty')?.addEventListener('click', () => { passEmptyHand(table, active); selected.clear(); active = table.turn; feedback = 'No hand card was available to discard. Play passed clockwise.'; renderAll(); announce(feedback); });
}
function placeDiscard(pileIndex) {
  const choice = selection();
  if (!choice || choice.source.type !== 'hand') return;
  const player = table.players[active];
  try {
    const card = discardCard(table, active, choice.id, pileIndex);
    selected.clear(); active = table.turn;
    feedback = `${player.name} discarded ${cardLabel(card)}. ${table.players[active].name}’s turn${table.lastDraw ? ` · drew ${table.lastDraw} to refill the hand` : ''}.`;
    renderAll(); announce(feedback);
  } catch (error) { feedback = error.message; renderAll(); announce(feedback); }
}
function playToTable(slotIndex) {
  const choice = selection(); if (!choice) return;
  const player = table.players[active];
  try {
    const result = placeOnTable(table, active, choice.id, slotIndex, choice.source);
    selected.delete(active);
    feedback = result.completed ? `Queen closes slot ${slotIndex + 1}! All 12 cards were shuffled back into the draw deck.` : `${player.name} played ${cardLabel(result.card)}${isWild(result.card) ? ` as ${rankLabel(result.rank)}` : ''} from ${sourceLabel(choice.source)}. Keep playing or discard to end your turn.`;
    if (result.drawn) feedback += ` Drew ${result.drawn} cards to refill the empty hand.`;
    renderAll(); announce(feedback);
  } catch (error) { feedback = error.message; renderAll(); announce(feedback); }
}
function renderPlayer() {
  const player = table.players[active], onTurn = active === table.turn, choice = selection();
  const hand = sorted ? sortHand(player.hand) : player.hand;
  const noPlay = onTurn && !hasLegalPlay(player);
  const legalCount = choice ? table.tablePiles.filter(p => canPlace(choice.card, p)).length : 0;
  const caption = choice ? `${cardLabel(choice.card)} · ${sourceLabel(choice.source)} selected` : !onTurn ? `Waiting for ${table.players[table.turn].name} to finish their turn.` : noPlay ? 'No legal plays. Discard a hand card to end your turn.' : 'Select a hand card or the top of your own piles.';
  $('#player-table').setAttribute('aria-labelledby', `seat-${active}`);
  $('#player-table').innerHTML = `<div class="hand-zone"><div class="zone-heading"><h2>${escape(player.name)}’s hand <span class="hand-size">${player.hand.length} cards</span></h2><button id="sort-hand" class="sort-button" aria-pressed="${sorted}">${sorted ? '↶ Dealt order' : '↕ Sort hand'}</button></div><div class="hand" aria-label="${player.hand.length} face-up hand cards">${hand.length ? hand.map((card, index) => `<button class="hand-card ${choice?.id === card.id ? 'selected' : ''}" style="--i:${index}" data-card="${card.id}" ${onTurn ? '' : 'disabled'} aria-label="${cardLabel(card)}" aria-pressed="${choice?.id === card.id}">${face(card)}<span class="card-selection" aria-hidden="true">✓</span></button>`).join('') : '<p class="empty-hand">Hand and draw deck empty. Play a visible pile card, or end your turn below.</p>'}</div><div class="hand-caption"><span>${escape(caption)}</span><small>${choice ? legalCount ? `${legalCount} legal table ${legalCount === 1 ? 'slot' : 'slots'} highlighted` : 'No legal slot · choose another card or discard' : onTurn ? 'Kings & Jokers are wild · a real Queen closes' : 'View only until this player’s turn'}</small></div><p class="move-feedback" role="status">${escape(feedback)}</p><div id="discard-controls" class="discard-controls"></div><p class="discard-hint">Refill to 5 at turn start. An empty hand refills during your turn. Play as many cards as you can; discard to finish.</p></div>`;
  renderDiscardControls();
  $('#sort-hand').addEventListener('click', () => { sorted = !sorted; renderPlayer(); $('#sort-hand').focus(); });
  $('#player-table').querySelectorAll('.hand-card').forEach(button => button.addEventListener('click', () => {
    chooseCard(button.dataset.card, { type: 'hand' });
    // Selection re-renders legal destinations; restore keyboard focus to the card.
    $(`[data-card="${button.dataset.card}"]`)?.focus({ preventScroll: true });
  }));
}
function newDeal() {
  table = deal(names); selected.clear(); active = 0; feedback = ''; dealNumber++;
  $('#deal-number').textContent = `DEAL ${String(dealNumber).padStart(2, '0')}`;
  $('#player-total').textContent = names.length;
  renderAll(); announce(`Deal ${dealNumber}. ${names.length} players. ${table.reserve.length} cards in the draw deck. Player 1 starts.`);
}
function renderNameFields(count, values = names) {
  $('#name-fields').innerHTML = Array.from({ length: count }, (_, index) => `<label class="name-label" for="name-${index}">Player ${index + 1}<input id="name-${index}" name="player-${index}" maxlength="24" autocomplete="off" placeholder="Player ${index + 1}" value="${escape(values[index] || `Player ${index + 1}`)}"></label>`).join('');
}

$('#new-deal').addEventListener('click', newDeal);
$('#settings-open').addEventListener('click', () => {
  $(`input[name="count"][value="${names.length}"]`).checked = true;
  renderNameFields(names.length);
  $('#settings-dialog').showModal();
});
$('#settings-form').addEventListener('change', event => {
  if (event.target.name !== 'count') return;
  const values = [...$('#name-fields').querySelectorAll('input')].map(input => input.value);
  renderNameFields(Number(event.target.value), values);
});
$('#settings-form').addEventListener('submit', event => {
  event.preventDefault();
  names = [...$('#name-fields').querySelectorAll('input')].map((input, index) => input.value.trim() || `Player ${index + 1}`);
  $('#settings-dialog').close();
  newDeal();
});
for (const button of [$('#help-open'), $('#help-footer')]) button.addEventListener('click', () => $('#help-dialog').showModal());
for (const button of document.querySelectorAll('.close-dialog')) button.addEventListener('click', () => button.closest('dialog').close());
for (const dialog of document.querySelectorAll('dialog')) dialog.addEventListener('click', event => {
  if (event.target !== dialog) return;
  const bounds = dialog.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
});
newDeal();
