import { deal, sortHand, discardCard, placeOnTable } from './game.js?v=3';

const symbols = { spades: '♠', hearts: '♥', clubs: '♣', diamonds: '♦' };
const $ = selector => document.querySelector(selector);
const escape = text => String(text).replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]));
let names = ['Player 1', 'Player 2', 'Player 3'];
let active = 0;
let dealNumber = 0;
let table;
let sorted = false;
const selected = new Map();

function cardLabel(card) {
  const rank = ({ A: 'Ace', J: 'Jack', Q: 'Queen', K: 'King' })[card.rank] || card.rank;
  return `${rank} of ${card.suit}`;
}

function face(card, extra = '') {
  const symbol = symbols[card.suit];
  const red = ['hearts', 'diamonds'].includes(card.suit);
  const royal = ['J', 'Q', 'K'].includes(card.rank);
  const count = card.rank === 'A' ? 1 : royal ? 0 : Number(card.rank);
  const pips = royal ? `<span class="royal-letter">${card.rank}</span><span class="royal-suit">${symbol}</span>` : Array.from({ length: count }, (_, i) => `<span class="pip pip-${i + 1}">${symbol}</span>`).join('');
  return `<span class="card-face ${red ? 'red' : 'black'} ${extra}" data-rank="${card.rank}" data-suit="${card.suit}"><span class="corner top"><b>${card.rank}</b><span>${symbol}</span></span><span class="card-center pips-${count} ${royal ? 'royal' : ''}" aria-hidden="true">${pips}</span><span class="corner bottom"><b>${card.rank}</b><span>${symbol}</span></span></span>`;
}

function renderSeats() {
  $('#seats').innerHTML = table.players.map((player, index) => `<button class="seat ${index === active ? 'active' : ''}" id="seat-${index}" role="tab" aria-selected="${index === active}" aria-controls="player-table" tabindex="${index === active ? '0' : '-1'}" data-seat="${index}"><span class="seat-avatar">${String(index + 1).padStart(2, '0')}</span><span class="seat-name">${escape(player.name)}<small>${index === active ? 'Viewing this hand' : `${index === table.turn ? 'Their turn · ' : ''}${player.hand.length} in hand`}</small></span><span class="seat-symbol" aria-hidden="true">${symbols[['spades', 'hearts', 'clubs', 'diamonds'][index]]}</span></button>`).join('');
  $('#seats').querySelectorAll('button').forEach(button => {
    button.addEventListener('click', () => switchSeat(Number(button.dataset.seat)));
    button.addEventListener('keydown', event => {
      let next;
      if (event.key === 'ArrowRight') next = (active + 1) % table.players.length;
      if (event.key === 'ArrowLeft') next = (active + table.players.length - 1) % table.players.length;
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = table.players.length - 1;
      if (next !== undefined) { event.preventDefault(); switchSeat(next); $(`#seat-${next}`).focus(); }
    });
  });
}

function switchSeat(index) {
  if (index === active) return;
  active = index;
  renderSeats();
  renderShared();
  renderPlayer();
  announce(`Viewing ${table.players[active].name}'s cards.`);
}

function renderShared() {
  const current = table.players[table.turn];
  $('#turn-banner').innerHTML = `<span class="turn-dot"></span><strong>${escape(current.name)}’s turn</strong><span>TURN ${table.turnNumber}</span>${active !== table.turn ? '<button id="view-turn">View active hand ↗</button>' : '<small>Discard to end your turn</small>'}`;
  $('#view-turn')?.addEventListener('click', () => switchSeat(table.turn));
  const positions = ['south', 'west', 'north', 'east'];
  const canPlay = active === table.turn && selected.has(active);
  const players = table.players.map((player, index) => {
    const canDiscard = index === active && canPlay;
    return `<article class="public-player position-${positions[index]} ${index === active ? 'current-view' : ''} ${index === table.turn ? 'taking-turn' : ''}" data-player="${index}" aria-label="${escape(player.name)}’s public piles"><div class="public-player-heading"><h3><span>${String(index + 1).padStart(2, '0')}</span>${escape(player.name)}</h3><small>${index === table.turn ? 'CURRENT TURN' : `${player.hand.length} IN HAND`}</small></div><div class="public-piles"><div class="public-stock"><span class="public-pile-label">SIDE DECK</span><div class="public-stock-card" role="img" aria-label="${escape(player.name)}’s side deck: ${player.pile.length} cards, top ${cardLabel(player.pile.at(-1))}; ${player.pile.length - 1} face down">${face(player.pile.at(-1), 'compact')}<span class="public-count">${player.pile.length}</span></div></div>${player.discards.map((pile, pileIndex) => `<div class="public-discard"><span class="public-pile-label">PILE ${pileIndex + 1}</span><button class="discard-slot ${canDiscard ? 'can-discard' : ''} ${pile.length ? 'has-cards' : ''}" data-discard-player="${index}" data-discard-pile="${pileIndex}" aria-label="${escape(player.name)}’s discard pile ${pileIndex + 1}: ${pile.length ? `${pile.length} cards, top ${cardLabel(pile.at(-1))}` : 'empty'}${canDiscard ? '. Discard and end turn' : ''}" ${canDiscard ? '' : 'disabled'}>${pile.length ? `${face(pile.at(-1), 'compact')}<span class="public-count">${pile.length}</span>` : '<span class="empty-slot"><span>+</span>EMPTY</span>'}</button></div>`).join('')}</div></article>`;
  }).join('');
  const middle = `<section class="table-center" aria-label="Four shared table slots"><div class="center-label"><span>21</span><h3>THE MIDDLE</h3><p>Play here. Keep your turn.</p></div><div class="table-slots">${table.tablePiles.map((pile, index) => `<div><span class="public-pile-label">SLOT ${index + 1}</span><button class="table-slot ${pile.length ? 'has-cards' : ''}" data-table-slot="${index}" ${canPlay ? '' : 'disabled'} aria-label="Table slot ${index + 1}: ${pile.length ? `${pile.length} cards, top ${cardLabel(pile.at(-1))}` : 'empty'}${canPlay ? '. Place selected card' : ''}">${pile.length ? `${face(pile.at(-1), 'compact')}<span class="public-count">${pile.length}</span>` : `<span class="empty-slot"><span>+</span>PLAY HERE</span>`}</button></div>`).join('')}</div></section>`;
  $('#shared-players').innerHTML = players + middle + (table.players.length === 3 ? '<div class="empty-seat position-east" aria-label="Unoccupied fourth seat"><span>♧</span><p>Pull up a chair.</p><small>Fourth seat open</small></div>' : '');
  $('#shared-players').querySelectorAll('[data-discard-pile]').forEach(button => button.addEventListener('click', () => {
    if (Number(button.dataset.discardPlayer) === active) placeDiscard(Number(button.dataset.discardPile));
  }));
  $('#shared-players').querySelectorAll('[data-table-slot]').forEach(button => button.addEventListener('click', () => playToTable(Number(button.dataset.tableSlot))));
}

function renderDiscardControls() {
  const onTurn = active === table.turn;
  const chosen = onTurn && selected.has(active);
  $('#discard-controls').innerHTML = `<div class="table-play-controls"><span>PLACE ON TABLE · KEEP YOUR TURN</span><div>${[0, 1, 2, 3].map(index => `<button data-play="${index}" ${chosen ? '' : 'disabled'}>Slot ${index + 1} <span aria-hidden="true">↗</span></button>`).join('')}</div></div><span>${!onTurn ? 'WAIT FOR YOUR TURN' : chosen ? 'DISCARD SELECTED CARD · END YOUR TURN' : 'SELECT A HAND CARD TO DISCARD'}</span><div>${[0, 1, 2, 3].map(index => `<button data-place="${index}" ${chosen ? '' : 'disabled'}>Pile ${index + 1} <span aria-hidden="true">↗</span></button>`).join('')}</div>`;
  $('#discard-controls').querySelectorAll('[data-place]').forEach(button => button.addEventListener('click', () => placeDiscard(Number(button.dataset.place))));
  $('#discard-controls').querySelectorAll('[data-play]').forEach(button => button.addEventListener('click', () => playToTable(Number(button.dataset.play))));
}

function placeDiscard(pileIndex) {
  const id = selected.get(active);
  if (!id || active !== table.turn) return;
  const player = table.players[active];
  const card = discardCard(table, active, id, pileIndex);
  selected.clear();
  active = table.turn;
  renderSeats(); renderShared(); renderPlayer();
  announce(`${player.name} discarded ${cardLabel(card)} to pile ${pileIndex + 1} and ended their turn. It is now ${table.players[table.turn].name}’s turn.`);
}

function playToTable(slotIndex) {
  const id = selected.get(active);
  if (!id || active !== table.turn) return;
  const player = table.players[active];
  const card = placeOnTable(table, active, id, slotIndex);
  selected.delete(active);
  renderSeats(); renderShared(); renderPlayer();
  announce(`${player.name} placed ${cardLabel(card)} in table slot ${slotIndex + 1}. Their turn continues.`);
}

function renderPlayer() {
  const player = table.players[active];
  const hand = sorted ? sortHand(player.hand) : player.hand;
  const onTurn = active === table.turn;
  const currentSelection = onTurn ? selected.get(active) : undefined;
  $('#player-table').setAttribute('aria-labelledby', `seat-${active}`);
  $('#player-table').innerHTML = `<div class="hand-zone"><div class="zone-heading"><h2>${escape(player.name)}’s hand <span class="hand-size">${player.hand.length} cards</span></h2><button id="sort-hand" class="sort-button" aria-pressed="${sorted}">${sorted ? '↶ Dealt order' : '↕ Sort hand'}</button></div><div class="hand" aria-label="${player.hand.length} face-up hand cards">${hand.length ? hand.map((card, index) => `<button class="hand-card ${currentSelection === card.id ? 'selected' : ''}" style="--i:${index}" data-card="${card.id}" ${onTurn ? '' : 'disabled'} aria-label="${cardLabel(card)}" aria-pressed="${currentSelection === card.id}">${face(card)}<span class="card-selection" aria-hidden="true">✓</span></button>`).join('') : '<p class="empty-hand">Your hand is empty. No cards left to place or discard.</p>'}</div><div class="hand-caption"><span>${currentSelection ? `${escape(cardLabel(player.hand.find(card => card.id === currentSelection)))} selected` : !onTurn ? `Waiting for ${escape(table.players[table.turn].name)} to finish their turn.` : hand.length ? 'Choose a card from your hand.' : 'No cards left in hand.'}</span><small>${currentSelection ? 'Place on the table, or discard to end your turn' : !onTurn ? 'This hand is view-only until its turn' : hand.length ? 'Tap a card to select it' : 'Shuffle & deal for a fresh start'}</small></div><div id="discard-controls" class="discard-controls"></div><p class="discard-hint">Table placement keeps your turn. Discarding passes play clockwise. No replacement is drawn.</p></div>`;
  renderDiscardControls();
  $('#sort-hand').addEventListener('click', () => {
    sorted = !sorted;
    renderPlayer();
    $('#sort-hand').focus();
    announce(sorted ? 'Hand sorted by suit and rank.' : 'Hand restored to its dealt order.');
  });
  $('#player-table').querySelectorAll('.hand-card').forEach(button => button.addEventListener('click', () => {
    if (active !== table.turn) return;
    const id = button.dataset.card;
    if (selected.get(active) === id) selected.delete(active); else selected.set(active, id);
    // Keep the buttons in place so keyboard and touch focus survive selection.
    $('#player-table').querySelectorAll('.hand-card').forEach(card => {
      const isSelected = selected.get(active) === card.dataset.card;
      card.classList.toggle('selected', isSelected);
      card.setAttribute('aria-pressed', String(isSelected));
    });
    const chosen = player.hand.find(card => card.id === selected.get(active));
    $('.hand-caption span').textContent = chosen ? `${cardLabel(chosen)} selected` : 'Choose a card from your hand.';
    $('.hand-caption small').textContent = chosen ? 'Place on table or discard to end turn' : 'Tap a card to select it';
    renderShared();
    renderDiscardControls();
  }));
}

function announce(text) { $('#announcement').textContent = text; }

function newDeal() {
  table = deal(names);
  selected.clear();
  active = 0;
  dealNumber++;
  $('#deal-number').textContent = `DEAL ${String(dealNumber).padStart(2, '0')}`;
  $('#player-total').textContent = names.length;
  $('#reserve-total').textContent = table.reserve.length;
  renderSeats();
  renderShared();
  renderPlayer();
  $('.table-wrap').classList.remove('dealt');
  requestAnimationFrame(() => requestAnimationFrame(() => $('.table-wrap').classList.add('dealt')));
  announce(`Deal ${dealNumber}. ${names.length} players, each with a 16-card pile and a five-card hand. ${table.reserve.length} cards remain in reserve.`);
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
