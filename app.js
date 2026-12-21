import { sortHand, canPlace, nextRank, isWild, sourceCards } from './game.js';
import {createCardMotion} from './motion.js';
import {request,ensureSession,hasSession,resetSession,startLive,stopLive} from './network.js';

const symbols = { spades: '♠', hearts: '♥', clubs: '♣', diamonds: '♦', joker: '✦' };
const $ = selector => document.querySelector(selector);
const escape = text => String(text).replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]));
let names = [], connection = 'Connecting', pending = false;
let presence=[],presenceRoom,heartbeatTimer;
const presenceLabels={online:'Online',left:'Left',offline:'Offline',open:'Open seat'};
let active = 0, table, sorted = false, feedback = '';
const selected = new Map();
let inspectedPile = 0, skipMotionOnce = false;
let lobbyEpoch=0,roomTimer,admissionTimer,admissionCode="",decisionBusy=false;
const motion=createCardMotion({face,seat:()=>active,onBusy:()=>{if(table)renderAll();}});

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
  const cards = sourceCards(table.players[active], choice.source);
  const card = choice.source.type === 'hand' ? cards.find(c=>c.id===choice.id) : cards.at(-1)?.id===choice.id ? cards.at(-1) : null;
  return card ? { ...choice, card } : null;
}
function sourceLabel(source) { return source.type === 'side' ? 'side deck' : source.type === 'discard' ? `discard pile ${source.pileIndex + 1}` : 'hand'; }
function isSelected(card, source) { const choice = selection(); return Boolean(choice && choice.id === card?.id && choice.source.type === source.type); }
function hasLegalPlay(player) {
  return [...player.hand, player.pile.at(-1), ...player.discards.map(p => p.at(-1))].filter(Boolean).some(card => table.tablePiles.some(pile => canPlace(card, pile)));
}
function announce(text) { $('#announcement').textContent = text; }
function renderAll() {
  if (!table) return;
  $('#reserve-total').textContent = table.reserve.length;
  renderShared(); renderPlayer(); renderRoom();
  if ($('#discard-dialog').open) renderDiscardInspector();
  motion.refreshMasks();
}
function chooseCard(id, source) {
  if (!canAct()) return;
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
function renderShared() {
  const current = table.players[table.turn], choice = selection();
  $('#turn-banner').innerHTML = `<span class="turn-dot"></span><strong>${table.status === 'waiting' ? `Waiting for players · ${table.joinedCount}/${table.playerCount}` : active === table.turn ? 'Your turn' : `${escape(current.name)}’s turn`}</strong><span>TURN ${table.turnNumber}</span><small>${table.status === 'waiting' ? 'Invite the remaining players' : active === table.turn ? 'Your turn · discard to finish' : 'Waiting for their move'}</small>`;
  const positions = table.players.map((_,index)=>table.players.length===2?(index===active?'south':'north'):['south','west','north','east'][(index-active+table.players.length)%table.players.length]);
  $('#shared-players').classList.toggle('two-player',table.players.length===2);
  const players = table.players.map((player, index) => {
    const onTurn = index === active && canAct();
    const discardTarget = onTurn && choice?.source.type === 'hand';
    const top = player.pile.at(-1);
    return `<article class="public-player position-${positions[index]} ${index === active ? 'current-view' : ''} ${index === table.turn ? 'taking-turn' : ''}" data-player="${index}" aria-label="${escape(player.name)}’s public piles"><div class="public-player-heading"><h3><span>${String(index + 1).padStart(2, '0')}</span>${escape(player.name)}</h3><div class="player-heading-status"><small>${index === table.turn ? 'CURRENT TURN' : `${player.handCount} IN HAND`}</small><span class="seat-presence" data-presence-seat="${index}"></span></div></div><div class="public-piles"><div class="public-stock"><span class="public-pile-label">SIDE DECK</span><button class="public-stock-card source-card ${isSelected(top, {type:'side'}) && onTurn ? 'source-selected' : ''}" data-side="${index}" ${onTurn && top ? '' : 'disabled'} aria-pressed="${onTurn && isSelected(top, {type:'side'})}" aria-label="${escape(player.name)}’s side deck: ${player.pileCount} cards${top ? `, top ${cardLabel(top)}, ${Math.max(0,player.pileCount - 1)} face down${onTurn ? '. Select top card to play' : ''}` : ', empty'}">${top ? `${face(top, 'compact')}<span class="public-count">${player.pileCount}</span>` : '<span class="empty-slot">EMPTY</span>'}</button></div>${player.discards.map((pile, pileIndex) => {
      const card = pile.at(-1), enabled = discardTarget || (onTurn && card);
      return `<div class="public-discard"><span class="public-pile-label">PILE ${pileIndex + 1}</span><button class="discard-slot ${discardTarget ? 'can-discard' : ''} ${pile.length ? 'has-cards' : ''} ${onTurn && isSelected(card, {type:'discard'}) ? 'source-selected' : ''}" data-discard-player="${index}" data-discard-pile="${pileIndex}" aria-label="${escape(player.name)}’s discard pile ${pileIndex + 1}: ${card ? `${player.discardCounts[pileIndex]} cards, top ${cardLabel(card)}` : 'empty'}${discardTarget ? '. Discard selected hand card and end turn' : onTurn && card ? '. Select top card to play' : ''}" ${enabled ? '' : 'disabled'}>${card ? `${face(card, 'compact')}<span class="public-count">${player.discardCounts[pileIndex]}</span>` : '<span class="empty-slot"><span>+</span>EMPTY</span>'}</button></div>`;
    }).join('')}</div><div class="public-hand" data-hand-anchor="${index}" aria-label="${player.handCount} cards in ${escape(player.name)}’s hand"><span>${Array.from({length:Math.min(5,player.handCount)},()=>'<i class="mini-card-back"></i>').join('')}</span><small>${player.handCount} IN HAND</small></div></article>`;
  }).join('');
  const drawAllowed=canInteract()&&table.drawPending>0&&table.reserve.length;
  const drawHelp=table.status==='waiting'?'Play starts when all seats are filled.':active!==table.turn?(table.drawPending?`${escape(current.name)} is drawing`:'Draw on your turn'):table.drawPending?`Tap to draw ${table.drawPending} more ${table.drawPending===1?'card':'cards'}`:table.reserve.length?'Draw at turn start or when your hand is empty.':'Draw deck empty · completed packs return here.';
  const middle = `<section class="table-center" aria-label="Four shared table slots"><div class="center-heading"><div class="center-label"><span>21</span><h3>ACE TO QUEEN</h3><p>${table.completed} ${table.completed === 1 ? 'pack' : 'packs'} completed · recycled</p></div><button id="draw-deck" class="draw-deck ${drawAllowed?'draw-ready':''} ${table.reserve.length?'':'deck-empty'}" ${drawAllowed?'':'disabled'} aria-label="Draw one card. ${table.reserve.length} cards in draw deck. ${table.drawPending||0} left to draw."><span class="deck-card"><span>21</span><small>♠</small></span><b>${table.reserve.length}</b><span class="draw-caption">${drawAllowed?'DRAW 1':'DRAW DECK'}</span></button></div><p class="draw-help">${drawHelp}</p><div class="table-slots">${table.tablePiles.map((pile, index) => {
    const legal = canAct() && choice && canPlace(choice.card, pile), rank = nextRank(pile), top = pile.at(-1);
    return `<div><span class="public-pile-label">${index + 1} · NEEDS ${rank}</span><button class="table-slot ${pile.length ? 'has-cards' : ''} ${legal ? 'legal-slot' : ''}" data-table-slot="${index}" data-needs="${rank}" ${legal ? '' : 'disabled'} aria-label="Table slot ${index + 1}: ${pile.length ? `${pile.length} cards, top ${cardLabel(top)}${isWild(top) ? ` as ${rankLabel(['A','2','3','4','5','6','7','8','9','10','J'][pile.length-1])}` : ''}` : 'empty'}. Needs ${rank === 'Q' ? 'a real Queen' : rankLabel(rank)}${legal ? '. Place selected card' : ''}">${top ? `${face(top, 'compact')}${isWild(top) ? `<span class="wild-as">AS ${pile.length === 1 ? 'A' : pile.length === 11 ? 'J' : pile.length}</span>` : ''}<span class="public-count">${pile.length}</span>` : '<span class="empty-slot"><span>A</span>START WITH ACE</span>'}</button></div>`;
  }).join('')}</div></section>`;
  $('#shared-players').innerHTML = players + middle + (table.players.length === 3 ? '<div class="empty-seat position-east"><span>♧</span><p>Pull up a chair.</p><small>Fourth seat open</small></div>' : '');
  renderPresence();
  $('#draw-deck').addEventListener('click',drawOne);
  $('#shared-players').querySelectorAll('[data-side]').forEach(button => button.addEventListener('click', () => {
    if (Number(button.dataset.side) === active && canAct()) chooseCard(table.players[active].pile.at(-1).id, { type: 'side' });
  }));
  $('#shared-players').querySelectorAll('[data-discard-pile]').forEach(button => button.addEventListener('click', () => {
    if (Number(button.dataset.discardPlayer) !== active || !canAct()) return;
    const index = Number(button.dataset.discardPile), chosen = selection();
    if (chosen?.source.type === 'hand') placeDiscard(index);
    else { const top = table.players[active].discards[index].at(-1); if (top) chooseCard(top.id, { type: 'discard', pileIndex: index }); }
  }));
  $('#shared-players').querySelectorAll('[data-table-slot]').forEach(button => button.addEventListener('click', () => playToTable(Number(button.dataset.tableSlot))));
}
function renderDiscardControls() {
  const onTurn = canAct(), choice = selection();
  $('#discard-controls').innerHTML = `<div class="table-play-controls"><span>PLAY IN ORDER · KEEP YOUR TURN</span><div>${table.tablePiles.map((pile, index) => `<button data-play="${index}" ${onTurn && choice && canPlace(choice.card, pile) ? '' : 'disabled'}>Slot ${index + 1}<small>Needs ${nextRank(pile)}</small></button>`).join('')}</div></div><span>${!onTurn ? 'WAIT FOR YOUR TURN' : choice?.source.type === 'hand' ? 'DISCARD HAND CARD · END YOUR TURN' : 'SELECT A HAND CARD TO DISCARD'}</span><div>${[0,1,2,3].map(index => `<button data-place="${index}" ${onTurn && choice?.source.type === 'hand' ? '' : 'disabled'}>Pile ${index + 1} <span aria-hidden="true">↗</span></button>`).join('')}</div>${onTurn && !table.players[active].hand.length && !table.reserve.length ? '<button id="pass-empty" class="empty-pass">Draw deck and hand empty · end turn ↗</button>' : ''}`;
  $('#discard-controls').querySelectorAll('[data-place]').forEach(button => button.addEventListener('click', () => placeDiscard(Number(button.dataset.place))));
  $('#discard-controls').querySelectorAll('[data-play]').forEach(button => button.addEventListener('click', () => playToTable(Number(button.dataset.play))));
  $('#pass-empty')?.addEventListener('click', () => sendAction({action:'pass'}));
}
function renderPlayer() {
  const player = table.players[active], onTurn = canAct(), choice = selection();
  const hand = sorted ? sortHand(player.hand) : player.hand;
  const noPlay = onTurn && !hasLegalPlay(player);
  const legalCount = choice ? table.tablePiles.filter(p => canPlace(choice.card, p)).length : 0;
  const caption = choice ? `${cardLabel(choice.card)} · ${sourceLabel(choice.source)} selected` : table.status === 'waiting' ? 'Waiting for all players to join.' : table.drawPending&&active===table.turn ? `Tap the draw deck to pick up ${table.drawPending} ${table.drawPending===1?'card':'cards'}.` : pending ? 'Confirming your move…' : !['Live','Syncing'].includes(connection) ? 'Reconnecting to the table…' : !onTurn ? `Waiting for ${table.players[table.turn].name} to finish their turn.` : noPlay ? 'No legal plays. Discard a hand card to end your turn.' : 'Select a hand card or the top of your own piles.';
  $('#player-table').setAttribute('aria-label', 'Your private hand');
  $('#player-table').innerHTML = `<div class="hand-zone"><div class="zone-heading"><h2>Your private hand <span class="hand-size">${player.hand.length} cards</span></h2><div class="hand-tools"><button id="view-discards" class="sort-button">View discards</button><button id="sort-hand" class="sort-button" aria-pressed="${sorted}">${sorted ? '↶ Dealt order' : '↕ Sort hand'}</button></div></div>${table.drawPending&&active===table.turn?`<button id="draw-near-hand" class="draw-near-hand" ${canInteract()?'':'disabled'}><span class="pickup-icon" aria-hidden="true">♠</span><span>Draw 1 card from deck<small>${table.drawPending} ${table.drawPending===1?'card':'cards'} left to pick up</small></span><b>↓</b></button>`:''}<div class="hand" aria-label="${player.hand.length} face-up hand cards">${hand.length ? hand.map((card, index) => `<button class="hand-card ${choice?.id === card.id ? 'selected' : ''}" style="--i:${index}" data-card="${card.id}" ${onTurn ? '' : 'disabled'} aria-label="${cardLabel(card)}" aria-pressed="${choice?.id === card.id}">${face(card)}<span class="card-selection" aria-hidden="true">✓</span></button>`).join('') : `<p class="empty-hand">${table.drawPending?'Your hand is empty. Tap the draw deck to pick up your cards.':'Hand and draw deck empty. Play a visible pile card, or end your turn below.'}</p>`}</div><div class="hand-caption"><span>${escape(caption)}</span><small>${choice ? legalCount ? `${legalCount} legal table ${legalCount === 1 ? 'slot' : 'slots'} highlighted` : 'No legal slot · choose another card or discard' : onTurn ? 'Wilds: 2–Jack · real Ace starts, real Queen closes' : 'View only until this player’s turn'}</small></div><p class="move-feedback" role="status">${escape(feedback)}</p><div id="discard-controls" class="discard-controls"></div><p class="discard-hint">Tap the deck to draw one card at a time when refilling. Play as many cards as you can; discard to finish.</p></div>`;
  renderDiscardControls();
  $('#draw-near-hand')?.addEventListener('click',drawOne);
  $('#view-discards').addEventListener('click', openDiscardInspector);
  $('#sort-hand').addEventListener('click', () => { sorted = !sorted; renderPlayer(); $('#sort-hand').focus(); });
  $('#player-table').querySelectorAll('.hand-card').forEach(button => button.addEventListener('click', () => {
    chooseCard(button.dataset.card, { type: 'hand' });
    // Selection re-renders legal destinations; restore keyboard focus to the card.
    $(`[data-card="${button.dataset.card}"]`)?.focus({ preventScroll: true });
  }));
}
function openDiscardInspector() {
  if (!table) return;
  const piles = table.players[active].discards;
  if (!piles[inspectedPile].length) inspectedPile = Math.max(0, piles.findIndex(pile => pile.length));
  renderDiscardInspector();
  $('#discard-dialog').showModal();
}
function renderDiscardInspector() {
  const piles = table.players[active].discards;
  $('#discard-tabs').innerHTML = piles.map((pile,index)=>`<button id="discard-tab-${index}" role="tab" aria-controls="discard-cards" aria-selected="${index===inspectedPile}" tabindex="${index===inspectedPile?0:-1}" data-inspect="${index}">Pile ${index+1}<span>${pile.length}</span></button>`).join('');
  const cards = [...piles[inspectedPile]].reverse();
  $('#discard-cards').setAttribute('aria-labelledby',`discard-tab-${inspectedPile}`);
  $('#discard-cards').innerHTML = cards.length ? cards.map((card,index)=>`<figure class="inspected-card" data-inspected-card="${card.id}"><div role="img" aria-label="${cardLabel(card)}${index===0?', top card':', covered card'}">${face(card)}</div><figcaption>${index===0?'TOP CARD':`${index+1} FROM TOP`}</figcaption></figure>`).join('') : '<p class="inspector-empty">This pile is empty.</p>';
  $('#discard-tabs').querySelectorAll('button').forEach(button=>{
    button.addEventListener('click',()=>{inspectedPile=Number(button.dataset.inspect);renderDiscardInspector();$(`#discard-tab-${inspectedPile}`).focus();});
    button.addEventListener('keydown',event=>{
      const next={ArrowRight:(inspectedPile+1)%4,ArrowLeft:(inspectedPile+3)%4,Home:0,End:3}[event.key];
      if(next!==undefined){event.preventDefault();inspectedPile=next;renderDiscardInspector();$(`#discard-tab-${next}`).focus();}
    });
  });
}
$('#discard-close').addEventListener('click',()=>$('#discard-dialog').close());
$('#discard-dialog').addEventListener('close',()=>$('#view-discards')?.focus({preventScroll:true}));

function canInteract(){return Boolean(table && !pending && !motion.busy && table.status==='playing' && active===table.turn && ['Live','Syncing'].includes(connection));}
function canAct(){return canInteract()&&!(table.drawPending>0);}
function drawOne(){if(canInteract()&&table.drawPending>0&&table.reserve.length)sendAction({action:'draw'});}
function renderHostRequests(){
 const panel=$('#host-requests'),requests=table.joinRequests||[];
 panel.hidden=!table.isHost||!requests.length;
 panel.innerHTML=requests.length?`<span class="eyebrow">YOU HOST THIS TABLE</span><h2>Join requests <span>${requests.length}</span></h2>${requests.map(r=>`<div class="join-request"><strong>${escape(r.name)}</strong><div><button data-approve="${escape(r.id)}" ${decisionBusy?'disabled':''}>Approve</button><button data-deny="${escape(r.id)}" ${decisionBusy?'disabled':''}>Deny</button></div></div>`).join('')}<p id="decision-error" role="alert"></p>`:'';
 panel.querySelectorAll('[data-approve],[data-deny]').forEach(button=>button.addEventListener('click',()=>decideRequest(button.dataset.approve||button.dataset.deny,button.dataset.approve?'approve':'deny')));
}
async function decideRequest(requestId,decision){
 if(decisionBusy||!table?.isHost)return;
 const code=table.code;decisionBusy=true;renderHostRequests();
 try{const result=await request(`/rooms/${code}/decide`,{requestId,decision});if(table?.code===code)applyView(result.view);}
 catch(error){if(table?.code===code){$('#decision-error').textContent=error.message;announce(error.message);}}
 finally{decisionBusy=false;if(table?.code===code){const message=$('#decision-error')?.textContent;renderHostRequests();if(message&&$('#decision-error'))$('#decision-error').textContent=message;}}
}
function renderRoom(){
 renderHostRequests();
 $('#room-label').textContent=table.code;
 $('#end-room').hidden=!table.isHost;
 $('#end-room').disabled=pending;
 $('#leave-room').disabled=pending;
 $('#round-label').textContent=`DEAL ${table.round}`;
 $('#connection').innerHTML=`<span></span> ${escape(connection.toUpperCase())}`;
 const mine=table.rematch[active],other=table.rematch.some((vote,index)=>index!==active&&vote);
 $('#new-deal').textContent=mine?'Deal requested…':other?'Accept new deal':'New deal';
 $('#new-deal').disabled=pending||table.status!=='playing'||mine;
 $('#room-notice').textContent=table.status==='waiting'?(table.isHost?'Approve your friends’ join requests above. Play starts when all seats are filled.':'Waiting for the creator to approve the remaining players.'):other&&!mine?'A player requested a new deal. Everyone must accept to reset together.':mine?'Waiting for all players to accept a new deal.':'';
}
function renderPresence(){
 for(const el of document.querySelectorAll('[data-presence-seat]')){
  const seat=Number(el.dataset.presenceSeat),status=presence[seat];
  el.textContent=presenceLabels[status]||'';
  el.dataset.status=status||'';
 }
 const hint=$('#turn-banner small');
 if(hint&&table.status!=='waiting'&&active!==table.turn)hint.textContent=['left','offline'].includes(presence[table.turn])?'Waiting for this player to rejoin':'Waiting for their move';
}
function stopPresence(){
 clearTimeout(heartbeatTimer);
 const previous=presenceRoom;presenceRoom=undefined;presence=[];return previous;
}
async function heartbeat(){
 const room=presenceRoom;if(!room||room.pending)return;
 clearTimeout(heartbeatTimer);room.pending=true;
 try{
  const data=await request(`/rooms/${room.code}/presence`,{clientId:room.id,sequence:++room.sequence,status:'online'});
  if(presenceRoom!==room||table?.code!==room.code)return;
  const previous=presence;presence=data.presence;renderPresence();
  if(previous.length)presence.forEach((status,i)=>{
   if(i!==active&&previous[i]&&previous[i]!==status&&status!=='open')announce(table.players[i].name+(status==='online'?' is back.':status==='left'?' left the table.':' is offline.'));
  });
 }catch(error){if(presenceRoom===room&&table?.code===room.code&&[404,410].includes(error.status))roomClosed(error.message);}
 finally{room.pending=false;if(presenceRoom===room)heartbeatTimer=setTimeout(heartbeat,8000);}
}
function beginPresence(code){
 stopPresence();presenceRoom={code,id:crypto.randomUUID(),sequence:0,pending:false};heartbeat();
}
async function markLeft(room){
 if(!room)return;
 try{await request(`/rooms/${room.code}/presence`,{clientId:room.id,sequence:++room.sequence,status:'left'},true,{keepalive:true,timeout:5000});}
 catch{/* A lost connection is reflected when the presence lease expires. */}
}
function roomClosed(message='The host closed this room.'){history.replaceState(null,'',location.pathname);showLobby(message);announce(message);}
function applyView(view){
 if(table&&(view.code!==table.code||view.revision<table.revision))return;
 if(view.status==='closed'){roomClosed(view.message);return;}
 if(table&&view.revision===table.revision){if(skipMotionOnce){motion.baseline(view.events||[]);skipMotionOnce=false;}return;}
 const baseline=!table||view.round!==table.round||document.hidden||skipMotionOnce;
 const events=view.events||[],origins=baseline?new Map():motion.capture(events);
 if(baseline){motion.baseline(events);skipMotionOnce=false;}
 if(table&&view.round!==table.round)selected.clear();
 table={...view,reserve:{length:view.reserveCount}};active=view.seat;names=view.players.map(p=>p.name);
 const chosen=selected.get(active);if(chosen&&!sourceCards(table.players[active],chosen.source).some(c=>c.id===chosen.id))selected.delete(active);
 feedback=view.message||'';
 renderAll();
 if(!baseline)motion.enqueue(events,origins,view.players);
}
function placeDiscard(slotIndex){const choice=selection();if(!canAct()||choice?.source.type!=='hand')return;sendAction({action:'discard',cardId:choice.id,slotIndex});}
function playToTable(slotIndex){const choice=selection();if(!canAct()||!choice||!canPlace(choice.card,table.tablePiles[slotIndex]))return;sendAction({action:'play',cardId:choice.id,source:choice.source,slotIndex});}
async function sendAction(payload){
 if(!table||pending)return;
 const code=table.code,revision=table.revision;
 pending=true;renderAll();
 try{const data=await request(`/rooms/${code}/action`,{...payload,revision,actionId:crypto.randomUUID()});if(table?.code!==code)return;selected.clear();applyView(data.view);}
 catch(error){if(table?.code!==code)return;if([404,410].includes(error.status)){roomClosed(error.message);return;}const message=error.message||'Connection interrupted. Refreshing the table…';try{const data=await request(`/rooms/${code}`);applyView(data.view);}catch{}feedback=message;announce(feedback);}
 finally{pending=false;if(table?.code===code)renderAll();}
}
function codeFromLink(){return location.hash.slice(1).split('/')[0].toUpperCase();}
function stopLobby(){lobbyEpoch++;clearTimeout(roomTimer);clearTimeout(admissionTimer);admissionCode='';}
function showLobby(message=''){
 stopLobby();$('#admission-panel').hidden=true;$('#lobby-form').hidden=false;
 stopPresence();stopLive();motion.baseline([]);$('#discard-dialog').close();table=undefined;selected.clear();pending=false;
 document.body.classList.remove('in-room');$('#lobby').hidden=false;$('#game-view').hidden=true;
 $('#room-code').value=codeFromLink();$('#lobby-error').textContent=message;
 $('#connection').innerHTML='<span></span> ONLINE TABLE';
 loadRooms();
}
function enterRoom(view){
 stopLobby();
 table=undefined;motion.baseline([]);skipMotionOnce=false;connection='Syncing';selected.clear();
 $('#lobby').hidden=true;$('#game-view').hidden=false;document.body.classList.add('in-room');
 history.replaceState(null,'',`#${view.code}`);applyView(view);if(table){beginPresence(view.code);connectRoom();}
}
function connectRoom(){
 if(!table)return;const code=table.code;
 startLive(code,view=>{if(table?.code===code)applyView(view);},status=>{if(table?.code===code&&connection!==status){connection=status;renderAll();}},error=>{if(table?.code!==code)return;if([404,410].includes(error.status)){roomClosed(error.message);return;}if(error.status===401){feedback=error.message;renderAll();}});
}
async function restoreRoom(){
 const code=codeFromLink();if(!code||!hasSession())return;
 try{const data=await request(`/rooms/${code}`);if(codeFromLink()===code)enterRoom(data.view);}
 catch(error){if(error.status===401)resetSession();if(error.status===403)watchAdmission(code);else $('#lobby-error').textContent=error.message;}
}
async function openRoom(create){
 if(pending)return;const form=$('#lobby-form');if(!form.reportValidity())return;
 const name=$('#player-name').value.trim(),code=$('#room-code').value.trim().toUpperCase();
 if(!name){$('#lobby-error').textContent='Enter your name.';return;}
 if(!create&&!/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/.test(code)){$('#lobby-error').textContent='Enter the six-character room code.';return;}
 pending=true;form.querySelectorAll('button').forEach(b=>b.disabled=true);$('#lobby-error').textContent='Opening your table…';
 try{await ensureSession();localStorage.setItem('21-cards-name',name);const playerCount=Number($('input[name=player-count]:checked').value);localStorage.setItem('21-cards-player-count',String(playerCount));const data=await request(create?'/rooms':`/rooms/${code}/join`,create?{name,playerCount}:{name});pending=false;if(data.view)enterRoom(data.view);else watchAdmission(code,data.admission);}
 catch(error){if(error.status===401)resetSession();$('#lobby-error').textContent=error.message||'Could not connect. Please try again.';}
 finally{pending=false;form.querySelectorAll('button').forEach(b=>b.disabled=false);}
}
async function loadRooms(){
 const epoch=lobbyEpoch;clearTimeout(roomTimer);$('#refresh-rooms').disabled=true;
 try{await ensureSession();const data=await request('/rooms');if(epoch!==lobbyEpoch||table)return;
  $('#rooms-status').textContent=data.rooms.length?'':'No rooms yet. Create the first table.';
  $('#room-list').innerHTML=data.rooms.map(r=>{
   const full=r.joinedCount>=r.playerCount,blocked=!r.isMember&&(full||['denied','full'].includes(r.requestStatus));
   const label=r.isMember?'Return to room':r.requestStatus==='pending'?'View request':r.requestStatus==='denied'?'Request denied':full?'Full':'Request to join';
   return `<article class="room-summary"><div><h3>${escape(r.hostName)}’s table</h3><p><b>${escape(r.code)}</b> · ${r.joinedCount}/${r.playerCount} players · ${r.status==='playing'?'Playing':'Waiting'}</p></div><div class="room-summary-actions"><button data-room="${escape(r.code)}" data-member="${r.isMember}" data-request="${r.requestStatus}" ${blocked?'disabled':''}>${label}</button>${r.isHost?`<button class="close-owned-room" data-close-room="${escape(r.code)}">Close room</button>`:''}</div></article>`;
  }).join('');
  $('#room-list').querySelectorAll('[data-close-room]').forEach(button=>button.addEventListener('click',async()=>{
   if(!confirm('End this game for everyone? This room cannot be reopened.'))return;
   button.disabled=true;button.textContent='Closing…';
   try{await request(`/rooms/${button.dataset.closeRoom}/close`,{});if(epoch===lobbyEpoch){$('#lobby-error').textContent='Room closed. You can create a new table.';await loadRooms();}}
   catch(error){if(epoch===lobbyEpoch){$('#lobby-error').textContent=error.message;button.disabled=false;button.textContent='Close room';}}
  }));
  $('#room-list').querySelectorAll('[data-room]').forEach(button=>button.addEventListener('click',async()=>{
   const code=button.dataset.room;$('#room-code').value=code;
   if(button.dataset.member==='true'){try{const result=await request(`/rooms/${code}`);if(epoch===lobbyEpoch)enterRoom(result.view);}catch(error){$('#lobby-error').textContent=error.message;}return;}
   if(button.dataset.request==='pending'){watchAdmission(code);return;}
   if(!$('#player-name').value.trim()){$('#player-name').focus();$('#lobby-error').textContent='Enter your name to request a seat.';return;}
   openRoom(false);
  }));
 }catch(error){if(epoch===lobbyEpoch){if(error.status===401)resetSession();$('#rooms-status').textContent=error.message;}}
 finally{if(epoch===lobbyEpoch&&!table){$('#refresh-rooms').disabled=false;roomTimer=setTimeout(loadRooms,12000);}}
}
function watchAdmission(code,initial){
 clearTimeout(admissionTimer);admissionCode=code;history.replaceState(null,'',`#${code}`);$('#lobby-form').hidden=true;$('#admission-panel').hidden=false;
 $('#lobby-error').textContent='';
 const epoch=lobbyEpoch;
 function display(a){
  const pending=a.status==='pending';
  $('#admission-heading').textContent=pending?'Waiting for approval':a.status==='denied'?'Request declined':a.status==='full'?'This table filled up':'Request a seat';
  $('#admission-message').textContent=pending?`${a.hostName} will approve or deny your request for room ${code}. You’ll join automatically once approved.`:a.status==='denied'?`The creator declined your request for ${code}. You can choose another table.`:a.status==='full'?'The remaining seats were approved for other players. Choose another table.':'Go back to rooms and request to join.';
 }
 if(initial)display(initial);else $('#admission-message').textContent='Checking your request…';
 const poll=async()=>{
  if(epoch!==lobbyEpoch||admissionCode!==code||table)return;
  try{const data=await request(`/rooms/${code}/admission`);if(epoch!==lobbyEpoch||admissionCode!==code)return;if(data.view){enterRoom(data.view);return;}display(data.admission);if(data.admission.status!=='pending')return;}
  catch(error){if(epoch!==lobbyEpoch)return;$('#admission-message').textContent=error.message;if([401,404,410].includes(error.status)){$('#admission-heading').textContent=error.status===410?'Room closed':'Request unavailable';return;}}
  admissionTimer=setTimeout(poll,3000);
 };poll();
}
$('#refresh-rooms').addEventListener('click',loadRooms);
$('#back-to-rooms').addEventListener('click',()=>{history.replaceState(null,'',location.pathname);showLobby();});
const preferredCount=localStorage.getItem('21-cards-player-count')||'2';
if(['2','3','4'].includes(preferredCount))$(`input[name=player-count][value="${preferredCount}"]`).checked=true;
$('#player-name').value=localStorage.getItem('21-cards-name')||'';
$('#lobby-form').addEventListener('submit',event=>{event.preventDefault();openRoom(false);});
$('#create-room').addEventListener('click',()=>openRoom(true));
$('#new-deal').addEventListener('click',()=>sendAction({action:'rematch'}));
$('#copy-invite').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(location.href);$('#copy-invite').textContent='✓ Link copied';setTimeout(()=>$('#copy-invite').textContent='Copy invite ↗',2200);}catch{feedback=`Invite link: ${location.href}`;renderAll();}});
async function leaveRoom(){
 if(!table||pending)return;
 const room=stopPresence();roomClosed('You left the table. Return to the room to take your seat again.');await markLeft(room);
}
async function endRoom(){
 if(!table?.isHost||pending||!confirm('End this game for everyone? This room cannot be reopened.'))return;
 const code=table.code;pending=true;renderAll();
 try{await request(`/rooms/${code}/close`,{});if(table?.code===code)roomClosed('You ended the game for everyone.');}
 catch(error){if(table?.code===code){if([404,410].includes(error.status))roomClosed(error.message);else{feedback=error.message;announce(feedback);}}}
 finally{pending=false;if(table?.code===code)renderAll();}
}
$('#leave-room').addEventListener('click',leaveRoom);
$('#end-room').addEventListener('click',endRoom);
$('.brand').addEventListener('click',event=>{if(table){event.preventDefault();leaveRoom();}});
for(const button of [$('#help-open'),$('#help-footer')])button.addEventListener('click',()=>$('#help-dialog').showModal());
$('.close-dialog').addEventListener('click',()=>$('#help-dialog').close());
window.addEventListener('online',()=>{if(table){skipMotionOnce=true;motion.cancel();connectRoom();heartbeat();}});
document.addEventListener('visibilitychange',()=>{if(table){skipMotionOnce=true;motion.cancel();if(!document.hidden){connectRoom();heartbeat();}}});
window.addEventListener('resize',()=>motion.cancel());
window.addEventListener('hashchange',async()=>{
 const previous=table,destination=location.hash;
 if(previous&&codeFromLink()===previous.code)return;
 const room=stopPresence();if(room)void markLeft(room);
 history.replaceState(null,'',location.pathname+location.search+destination);
 showLobby();restoreRoom();
});
window.addEventListener('pagehide',()=>{clearTimeout(heartbeatTimer);stopLive();});
window.addEventListener('pageshow',event=>{if(event.persisted&&table){heartbeat();connectRoom();}});
showLobby();restoreRoom();
