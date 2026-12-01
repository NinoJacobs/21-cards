import { deal, sortHand, discardCard } from './game.js?v=2';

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
  $('#seats').innerHTML = table.players.map((player, index) => `<button class="seat ${index === active ? 'active' : ''}" id="seat-${index}" role="tab" aria-selected="${index === active}" aria-controls="player-table" tabindex="${index === active ? '0' : '-1'}" data-seat="${index}"><span class="seat-avatar">${String(index + 1).padStart(2, '0')}</span><span class="seat-name">${escape(player.name)}<small>${index === active ? 'Viewing this hand' : `${player.pile.length} in pile · ${player.hand.length} in hand`}</small></span><span class="seat-symbol" aria-hidden="true">${symbols[['spades', 'hearts', 'clubs', 'diamonds'][index]]}</span></button>`).join('');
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
  $('#shared-players').classList.toggle('four-players', table.players.length === 4);
  $('#shared-players').innerHTML = table.players.map((player, index) => {
    const canDiscard = index === active && selected.has(active);
    return `<article class="public-player ${index === active ? 'current-view' : ''}" data-player="${index}" aria-label="${escape(player.name)}’s public piles"><div class="public-player-heading"><h3><span>${String(index + 1).padStart(2, '0')}</span>${escape(player.name)}</h3><small>${index === active ? 'VIEWING HAND' : `${player.hand.length} IN HAND`}</small></div><div class="public-piles"><div class="public-stock"><span class="public-pile-label">SIDE DECK</span><div class="public-stock-card" role="img" aria-label="${escape(player.name)}’s side deck: ${player.pile.length} cards, top ${cardLabel(player.pile.at(-1))}; ${player.pile.length - 1} face down">${face(player.pile.at(-1), 'compact')}<span class="public-count">${player.pile.length}</span></div></div>${player.discards.map((pile, pileIndex) => `<div class="public-discard"><span class="public-pile-label">PILE ${pileIndex + 1}</span><button class="discard-slot ${canDiscard ? 'can-discard' : ''} ${pile.length ? 'has-cards' : ''}" data-discard-player="${index}" data-discard-pile="${pileIndex}" aria-label="${escape(player.name)}’s discard pile ${pileIndex + 1}: ${pile.length ? `${pile.length} card${pile.length === 1 ? '' : 's'}, top ${cardLabel(pile.at(-1))}` : 'empty'}${canDiscard ? '. Place selected card here' : ''}" ${canDiscard ? '' : 'disabled'}>${pile.length ? `${face(pile.at(-1), 'compact')}<span class="public-count">${pile.length}</span>` : '<span class="empty-slot"><span>+</span>EMPTY</span>'}</button></div>`).join('')}</div></article>`;
  }).join('');
  $('#shared-players').querySelectorAll('[data-discard-pile]').forEach(button => button.addEventListener('click', () => {
    if (Number(button.dataset.discardPlayer) !== active) return;
    placeDiscard(Number(button.dataset.discardPile));
  }));
}

function renderDiscardControls() {
  const chosen = selected.has(active);
  $('#discard-controls').innerHTML = `<span>${chosen ? 'DISCARD SELECTED CARD TO' : 'SELECT A HAND CARD TO DISCARD'}</span><div>${[0, 1, 2, 3].map(index => `<button data-place="${index}" ${chosen ? '' : 'disabled'}>Pile ${index + 1} <span aria-hidden="true">↗</span></button>`).join('')}</div>`;
  $('#discard-controls').querySelectorAll('[data-place]').forEach(button => button.addEventListener('click', () => placeDiscard(Number(button.dataset.place))));
}

function placeDiscard(pileIndex) {
  const id = selected.get(active);
  if (!id) return;
  const player = table.players[active];
  const card = discardCard(table, active, id, pileIndex);
  selected.delete(active);
  renderSeats();
  renderShared();
  renderPlayer();
  // Keep focus near the hand on long mobile tables.
  $(`[data-place="${pileIndex}"]`).focus({ preventScroll: true });
  announce(`${player.name} discarded ${cardLabel(card)} to pile ${pileIndex + 1}. ${player.hand.length} cards left in hand.`);
}

function renderPlayer() {
  const player = table.players[active];
  const hand = sorted ? sortHand(player.hand) : player.hand;
  const currentSelection = selected.get(active);
  $('#player-table').setAttribute('aria-labelledby', `seat-${active}`);
  $('#player-table').innerHTML = `<div class="hand-zone"><div class="zone-heading"><h2>${escape(player.name)}’s hand <span class="hand-size">${player.hand.length} cards</span></h2><button id="sort-hand" class="sort-button" aria-pressed="${sorted}">${sorted ? '↶ Dealt order' : '↕ Sort hand'}</button></div><div class="hand" aria-label="${player.hand.length} face-up hand cards">${hand.length ? hand.map((card, index) => `<button class="hand-card ${currentSelection === card.id ? 'selected' : ''}" style="--i:${index}" data-card="${card.id}" aria-label="${cardLabel(card)}" aria-pressed="${currentSelection === card.id}">${face(card)}<span class="card-selection" aria-hidden="true">✓</span></button>`).join('') : '<p class="empty-hand">Your hand is empty. All five cards are on your discard piles.</p>'}</div><div class="hand-caption"><span>${currentSelection ? `${escape(cardLabel(player.hand.find(card => card.id === currentSelection)))} selected` : hand.length ? 'Choose a card from your hand.' : 'No cards left in hand.'}</span><small>${currentSelection ? 'Choose a discard pile above' : hand.length ? 'Tap a card to select it' : 'Shuffle & deal for a fresh start'}</small></div><div id="discard-controls" class="discard-controls"></div><p class="discard-hint">Discarding moves the card out of your hand. No replacement is drawn.</p></div>`;
  renderDiscardControls();
  $('#sort-hand').addEventListener('click', () => {
    sorted = !sorted;
    renderPlayer();
    $('#sort-hand').focus();
    announce(sorted ? 'Hand sorted by suit and rank.' : 'Hand restored to its dealt order.');
  });
  $('#player-table').querySelectorAll('.hand-card').forEach(button => button.addEventListener('click', () => {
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
    $('.hand-caption small').textContent = chosen ? 'Choose a discard pile above or below' : 'Tap a card to select it';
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
