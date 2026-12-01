import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDeck,deal,shuffle,sortHand,discardCard,placeOnTable,canPlace,nextRank,drawCard,passEmptyHand} from '../game.js';
const card=(rank,id=rank)=>({rank,id,suit:rank==='JOKER'?'joker':'spades',pack:0});
function fixture(){return {players:Array.from({length:3},(_,i)=>({name:`Player ${i+1}`,pile:[],hand:[],discards:[[],[],[],[]]})),reserve:[],turn:0,turnNumber:1,tablePiles:[[],[],[],[]],completed:0,lastDraw:0};}
function allCards(t){return [...t.reserve,...t.tablePiles.flat(),...t.players.flatMap(p=>[...p.pile,...p.hand,...p.discards.flat()])];}

test('two 54-card packs include four distinct Jokers and two of every normal card',()=>{
 const deck=createDeck();assert.equal(deck.length,108);assert.equal(new Set(deck.map(c=>c.id)).size,108);
 assert.equal(deck.filter(c=>c.rank==='JOKER').length,4);
 for(let pack=0;pack<2;pack++)assert.equal(deck.filter(c=>c.pack===pack&&c.rank==='JOKER').length,2);
 const normal=deck.filter(c=>c.rank!=='JOKER'),faces=new Map();for(const c of normal)faces.set(c.suit+c.rank,(faces.get(c.suit+c.rank)||0)+1);
 assert.equal(faces.size,52);assert([...faces.values()].every(n=>n===2));
});
for(const count of [2,3,4])test(`${count} players: exact deal and card conservation`,()=>{
 for(let i=0;i<20;i++){const t=deal(Array.from({length:count},(_,j)=>`Player ${j+1}`));assert.equal(t.reserve.length,108-count*21);for(const p of t.players){assert.equal(p.hand.length,5);assert.equal(p.pile.length,16);assert.equal(p.discards.length,4);}assert.equal(new Set(allCards(t).map(c=>c.id)).size,108);}
});
test('each of four middle slots enforces Ace through Queen without suit restrictions',()=>{
 const t=fixture();const sequence=['A','2','3','4','5','6','7','8','9','10','J','Q'];
 for(let slot=0;slot<4;slot++){
  for(const [i,rank] of sequence.entries()){
   const c=card(rank,`${slot}-${rank}`);c.suit=i%2?'hearts':'clubs';t.players[0].hand=[c,card('8','filler')];
   assert.equal(nextRank(t.tablePiles[slot]),rank);const result=placeOnTable(t,0,c.id,slot);assert.equal(result.rank,rank);assert.equal(result.completed,rank==='Q');assert.equal(t.turn,0);
  }
  assert.equal(t.tablePiles[slot].length,0);assert.equal(t.completed,slot+1);
 }
 assert.equal(t.reserve.length,48);assert.equal(new Set(t.reserve.map(c=>c.id)).size,48);
});
test('Kings and Jokers may replace 2 through Jack; only real Aces start and real Queens close',()=>{
 for(let value=0;value<12;value++)for(const wild of ['K','JOKER']){const pile=Array.from({length:value},(_,i)=>card('A',String(i)));assert.equal(canPlace(card(wild),pile),value>0&&value<11);}
 const t=fixture();t.players[0].hand=[card('A'),card('K'),card('JOKER'),card('Q')];
 placeOnTable(t,0,'A',0);placeOnTable(t,0,'K',0);placeOnTable(t,0,'JOKER',0);assert.equal(t.tablePiles[0].length,3);
 t.tablePiles[0]=Array.from({length:11},(_,i)=>card('A',`old-${i}`));t.players[0].hand=[card('K'),card('JOKER'),card('Q')];
 const before=JSON.stringify(t);for(const wild of ['K','JOKER'])assert.throws(()=>placeOnTable(t,0,wild,0),/real Queen/);assert.equal(JSON.stringify(t),before);
 const result=placeOnTable(t,0,'Q',0);assert.equal(result.completed,true);assert.equal(t.reserve.length,12);assert.equal(t.tablePiles[0].length,0);
});
test('invalid rank, slot, player, source and repeated action never mutate state',()=>{
 const t=fixture();t.players[0].hand=[card('3'),card('A')];t.players[1].hand=[card('A','other')];
 const before=JSON.stringify(t);assert.throws(()=>placeOnTable(t,0,'3',0));assert.throws(()=>placeOnTable(t,1,'other',0));for(const s of [-1,4,1.5])assert.throws(()=>placeOnTable(t,0,'A',s));assert.throws(()=>discardCard(t,1,'other',0));assert.equal(JSON.stringify(t),before);
 placeOnTable(t,0,'A',0);const after=JSON.stringify(t);assert.throws(()=>placeOnTable(t,0,'A',1));assert.throws(()=>discardCard(t,0,'A',0));assert.equal(JSON.stringify(t),after);
});
test('side and discard sources expose only their top and cannot discard to end turn',()=>{
 const t=fixture();t.players[0].hand=[card('9')];t.players[0].pile=[card('A','buried'),card('A','top')];
 assert.throws(()=>placeOnTable(t,0,'buried',0,{type:'side'}));placeOnTable(t,0,'top',0,{type:'side'});assert.equal(t.players[0].pile.at(-1).id,'buried');
 t.players[0].discards[2]=[card('5','hidden-discard'),card('2','visible-discard')];assert.throws(()=>placeOnTable(t,0,'hidden-discard',0,{type:'discard',pileIndex:2}));
 placeOnTable(t,0,'visible-discard',0,{type:'discard',pileIndex:2});assert.equal(t.players[0].discards[2].at(-1).id,'hidden-discard');assert.throws(()=>discardCard(t,0,'buried',0));assert.equal(t.turn,0);
});
for(const count of [2,3,4])test(`discard passes clockwise without drawing, then manual refill wraps ${count} seats`,()=>{
 const t=deal(Array.from({length:count},(_,i)=>`Player ${i+1}`));const startReserve=t.reserve.length;
 for(let i=0;i<count;i++){discardCard(t,i,t.players[i].hand[0].id,i%4);assert.equal(t.turn,(i+1)%count);if(t.drawPending){assert.equal(t.players[t.turn].hand.length,4);assert.equal(t.reserve.length,startReserve);drawCard(t,t.turn);}assert.equal(t.players[t.turn].hand.length,5);}
 assert.equal(t.turnNumber,count+1);assert.equal(t.reserve.length,startReserve-1);assert.equal(allCards(t).length,108);assert.equal(new Set(allCards(t).map(c=>c.id)).size,108);
});
test('playing multiple hand cards retains turn; no top-up until empty or next turn',()=>{
 const t=fixture();t.players[0].hand=['A','2','3','4','5'].map(r=>card(r));t.reserve=['6','7','8','9','10','J'].map(r=>card(r,'draw-'+r));
 for(const r of ['A','2','3','4'])placeOnTable(t,0,r,0);
 assert.equal(t.players[0].hand.length,1);assert.equal(t.reserve.length,6);assert.equal(t.turn,0);
 const result=placeOnTable(t,0,'5',0);assert.equal(result.drawn,0);assert.equal(t.players[0].hand.length,0);assert.equal(t.reserve.length,6);assert.equal(t.drawPending,5);assert.throws(()=>discardCard(t,0,'missing',0),/draw deck/);for(let i=0;i<5;i++)drawCard(t,0);assert.equal(t.players[0].hand.length,5);assert.equal(t.reserve.length,1);assert.equal(t.turnNumber,1);
});
test('Queen recycle returns exact cards, and drawing from a scarce deck never invents cards',()=>{
 const t=fixture();t.tablePiles[0]=['A','2','3','4','5','6','7','8','9','10','J'].map(r=>card(r));t.players[0].hand=[card('Q')];
 const result=placeOnTable(t,0,'Q',0);assert.equal(result.completed,true);assert.equal(result.drawn,0);assert.equal(t.reserve.length,12);assert.equal(t.players[0].hand.length,0);for(let i=0;i<5;i++)drawCard(t,0);assert.equal(t.reserve.length,7);assert.equal(t.players[0].hand.length,5);assert.equal(allCards(t).length,12);assert.equal(new Set(allCards(t).map(c=>c.id)).size,12);
 const limited=fixture();limited.reserve=[card('A'),card('2')];limited.drawPending=2;drawCard(limited,0);drawCard(limited,0);assert.equal(limited.players[0].hand.length,2);assert.equal(limited.reserve.length,0);assert.throws(()=>passEmptyHand(limited,0));
 limited.players[0].hand=[];passEmptyHand(limited,0);assert.equal(limited.turn,1);
});
test('shuffle and sort preserve physical cards and input order; Jokers sort last',()=>{
 const deck=createDeck(),ids=deck.map(c=>c.id);assert.notDeepEqual(shuffle(deck,()=>0).map(c=>c.id),ids);assert.deepEqual(deck.map(c=>c.id),ids);
 const hand=[card('JOKER'),card('Q'),card('A')],copy=[...hand];assert.equal(sortHand(hand).at(-1).rank,'JOKER');assert.deepEqual(hand,copy);
});
test('long mixed-source games conserve all 108 physical cards through plays, draws and recycling',()=>{
 for(const count of [2,3,4]){
  const t=deal(Array.from({length:count},(_,i)=>`Player ${i+1}`));
  for(let move=0;move<750;move++){
   const p=t.players[t.turn],candidates=[...p.hand.map(c=>({card:c,source:{type:'hand'}})),...(p.pile.length?[{card:p.pile.at(-1),source:{type:'side'}}]:[]),...p.discards.flatMap((pile,i)=>pile.length?[{card:pile.at(-1),source:{type:'discard',pileIndex:i}}]:[])];
   const moves=candidates.flatMap(c=>t.tablePiles.flatMap((pile,slot)=>canPlace(c.card,pile)?[{...c,slot}]:[]));
   if(t.drawPending>0)drawCard(t,t.turn);
   else if(moves.length&&move%7!==6){const m=moves[move%moves.length];placeOnTable(t,t.turn,m.card.id,m.slot,m.source);}
   else if(p.hand.length)discardCard(t,t.turn,p.hand[0].id,move%4);
   else passEmptyHand(t,t.turn);
   const cards=allCards(t);assert.equal(cards.length,108);assert.equal(new Set(cards.map(c=>c.id)).size,108);assert(t.players.every(player=>player.hand.length<=5));assert(t.tablePiles.every(pile=>pile.length<12));
  }
 }
});

test('manual draws are one card each, blocked out of turn or outside a refill phase',()=>{
 const t=deal(['A','B']);
 const initial=JSON.stringify(t);assert.throws(()=>drawCard(t,0));assert.throws(()=>drawCard(t,1));assert.equal(JSON.stringify(t),initial);
 discardCard(t,0,t.players[0].hand[0].id,0);discardCard(t,1,t.players[1].hand[0].id,0);
 assert.equal(t.players[0].hand.length,4);assert.equal(t.drawPending,1);assert.equal(t.reserve.length,66);
 const pending=JSON.stringify(t);assert.throws(()=>placeOnTable(t,0,t.players[0].hand[0].id,0));assert.throws(()=>discardCard(t,0,t.players[0].hand[0].id,0));assert.throws(()=>drawCard(t,1));assert.equal(JSON.stringify(t),pending);
 const card=drawCard(t,0);assert.equal(t.players[0].hand.at(-1).id,card.id);assert.equal(t.players[0].hand.length,5);assert.equal(t.drawPending,0);assert.equal(t.reserve.length,65);
 const ready=JSON.stringify(t);assert.throws(()=>drawCard(t,0));assert.equal(JSON.stringify(t),ready);
});
test('an ordinary mid-turn play does not permit topping up a non-empty hand',()=>{
 const t=fixture();t.players[0].hand=[card('A'),card('2')];t.reserve=[card('9')];placeOnTable(t,0,'A',0);
 assert.equal(t.drawPending||0,0);assert.throws(()=>drawCard(t,0));assert.equal(t.reserve.length,1);assert.equal(t.players[0].hand.length,1);
});


test('wilds cannot start piles from any source and rejected plays leave state unchanged',()=>{
 for(const rank of ['K','JOKER'])for(const source of [{type:'hand'},{type:'side'},{type:'discard',pileIndex:2}]){
  const t=fixture(),p=t.players[0],wild=card(rank);
  p.hand=[card('9','filler')];
  if(source.type==='hand')p.hand.push(wild);else if(source.type==='side')p.pile.push(wild);else p.discards[2].push(wild);
  const before=JSON.stringify(t);
  assert.throws(()=>placeOnTable(t,0,wild.id,0,source),/real Ace/);
  assert.equal(JSON.stringify(t),before);
  assert(canPlace(card('A'),[]));
 }
});
