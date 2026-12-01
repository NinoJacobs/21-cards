// Only this projection may cross the API / realtime boundary.
export function viewFor(room, seat) {
  if(room.closed_at)return {code:room.code,seat,revision:room.revision,status:'closed',message:'The host closed this room.'};
  const game=room.game;
  return {
    isHost:seat===0,joinRequests:seat===0?(room.join_requests||[]).filter(r=>r.status==='pending').map(r=>({id:r.id,name:r.name,createdAt:r.createdAt})):[],
    code:room.code,seat,playerCount:game.players.length,joinedCount:room.seats?.filter(Boolean).length??(room.status==='playing'?game.players.length:1),status:room.status,revision:room.revision,round:room.round,
    expiresAt:new Date(room.expires_at).toISOString(),rematch:room.rematch,
    drawPending:game.drawPending||0,events:(game.events||[]).map(event=>{
      const showCard=event.actor===seat||event.kind==='play'||(event.kind==='discard'&&game.players[event.actor]?.discards[event.slotIndex]?.at(-1)?.id===event.card?.id);
      return {id:event.id,kind:event.kind,actor:event.actor,source:event.source,slotIndex:event.slotIndex,rank:event.rank,completed:event.completed,count:event.count,at:event.at,...(showCard?{card:event.card}:{})};
    }),
    turn:game.turn,turnNumber:game.turnNumber,completed:game.completed,lastDraw:game.lastDraw,
    reserveCount:game.reserve.length,tablePiles:game.tablePiles,message:room.message,
    players:game.players.map((player,index)=>({
      name:player.name,hand:index===seat?player.hand:[],handCount:player.hand.length,
      pile:player.pile.length?[player.pile.at(-1)]:[],pileCount:player.pile.length,
      discards:player.discards.map(pile=>index===seat?pile:(pile.length?[pile.at(-1)]:[])),
      discardCounts:player.discards.map(pile=>pile.length),
    })),
  };
}
