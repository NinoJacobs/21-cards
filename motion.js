// Consume committed movement IDs, never infer private cards from counts.
export function createCardMotion({face,seat,onBusy}) {
  let queue=[],active=null,running=false,generation=0;
  const seen=new Set(),animations=new Set();
  const layer=document.createElement('div');layer.id='card-motion-layer';layer.setAttribute('aria-hidden','true');document.body.append(layer);
  const toast=document.createElement('div');toast.id='move-toast';toast.setAttribute('role','status');document.body.append(toast);
  const mark=event=>{seen.add(event.id);if(seen.size>512)seen.delete(seen.values().next().value);};
  const lastBack=actor=>document.querySelector(`[data-hand-anchor="${actor}"] .mini-card-back:last-child`);
  function source(event){
    if(event.kind==='draw')return document.querySelector('#draw-deck .deck-card');
    if(event.source?.type==='side')return document.querySelector(`[data-side="${event.actor}"]`);
    if(event.source?.type==='discard')return document.querySelector(`[data-discard-player="${event.actor}"][data-discard-pile="${event.source.pileIndex}"]`);
    const own=event.actor===seat()&&event.card?document.querySelector(`[data-card="${event.card.id}"]`):null;
    if(own){const r=own.getBoundingClientRect();if(r.top>=0&&r.bottom<=innerHeight)return own;}
    return lastBack(event.actor)||own||document.querySelector('.hand');
  }
  function target(event){
    if(event.kind==='draw')return event.actor===seat()&&event.card?(document.querySelector(`[data-card="${event.card.id}"]`)||lastBack(event.actor)):lastBack(event.actor);
    if(event.kind==='discard')return document.querySelector(`[data-discard-player="${event.actor}"][data-discard-pile="${event.slotIndex}"]`);
    return document.querySelector(`[data-table-slot="${event.slotIndex}"]`);
  }
  function rect(element){
    const r=element?.getBoundingClientRect();
    if(!r)return {left:innerWidth/2-32,top:innerHeight/2-45,width:64,height:90};
    const width=Math.max(12,Math.min(110,r.width)),height=width*1.4;
    const x=Math.max(10+width/2,Math.min(innerWidth-10-width/2,r.left+r.width/2));
    const y=Math.max(16+height/2,Math.min(innerHeight-16-height/2,r.top+r.height/2));
    return {left:x-width/2,top:y-height/2,width,height};
  }
  function refreshMasks(){
    document.querySelectorAll('.motion-hidden').forEach(el=>el.classList.remove('motion-hidden'));
    for(const item of [...(active?[active]:[]),...queue]){
      const e=item.event,el=target(e);if(!el)continue;
      if(e.kind==='draw'&&e.actor!==seat())el.classList.add('motion-hidden');
      else el.querySelectorAll('.card-face,.wild-as').forEach(node=>node.classList.add('motion-hidden'));
    }
  }
  function cancel(){
    generation++;queue=[];active=null;running=false;
    for(const animation of animations)animation.cancel();animations.clear();layer.replaceChildren();toast.classList.remove('visible');refreshMasks();onBusy(false);
  }
  function baseline(events=[]){cancel();seen.clear();events.forEach(mark);}
  function capture(events){return new Map(events.filter(event=>!seen.has(event.id)).map(event=>[event.id,rect(source(event))]));}
  const back='<div class="motion-card-back"><span>21</span><small>♠</small></div>';
  async function fly(event,from,to,backOnly=false){
    const card=document.createElement('div');card.className='flying-card';card.dataset.kind=backOnly?'recycle':event.kind;card.dataset.eventId=event.id;
    const privateFlip=event.kind==='draw'&&event.actor===seat()&&event.card&&!backOnly;
    card.innerHTML=backOnly?back:privateFlip?`<div class="motion-flipper"><div class="motion-back">${back}</div><div class="motion-front">${face(event.card)}</div></div>`:event.kind==='draw'||!event.card?back:face(event.card);
    layer.append(card);
    const w=72,h=101,startX=from.left+from.width/2-w/2,startY=from.top+from.height/2-h/2,endX=to.left+to.width/2-w/2,endY=to.top+to.height/2-h/2;
    const duration=backOnly?360:480;
    if(typeof card.animate!=='function'){card.remove();return;}
    const animation=card.animate([
      {transform:`translate(${startX}px,${startY}px) rotate(-9deg) scale(${from.width/w})`,opacity:.85},
      {offset:.5,transform:`translate(${(startX+endX)/2}px,${Math.max(10,(startY+endY)/2-35)}px) rotate(4deg) scale(1.07)`,opacity:1},
      {transform:`translate(${endX}px,${endY}px) rotate(0deg) scale(${to.width/w})`,opacity:1},
    ],{duration,easing:'cubic-bezier(.25,.7,.25,1)',fill:'forwards'});
    animations.add(animation);
    let flipTimer;if(privateFlip)flipTimer=setTimeout(()=>card.querySelector('.motion-flipper')?.classList.add('revealed'),duration*.6);
    try{await animation.finished;}catch{}finally{clearTimeout(flipTimer);animations.delete(animation);card.remove();}
  }
  async function run(){
    if(running)return;running=true;const ownGeneration=generation;onBusy(true);
    while(queue.length&&ownGeneration===generation){
      active=queue.shift();const {event,from,name}=active;refreshMasks();
      toast.textContent=event.kind==='draw'?`${name} drew a card`:event.kind==='discard'?`${name} discarded to pile ${event.slotIndex+1}`:`${name} played ${event.card?.rank==='JOKER'?'a Joker':event.card?.rank} → slot ${event.slotIndex+1}`;
      toast.classList.add('visible');
      await fly(event,from,rect(target(event)));
      if(ownGeneration!==generation)return;
      if(event.kind==='play'&&event.completed){toast.textContent='Queen closes the pack · cards returned to the draw deck';await fly(event,rect(target(event)),rect(document.querySelector('#draw-deck .deck-card')),true);}
      if(ownGeneration!==generation)return;
      active=null;refreshMasks();
    }
    if(ownGeneration===generation){running=false;active=null;toast.classList.remove('visible');refreshMasks();onBusy(false);}
  }
  function enqueue(events,origins,players){
    const fresh=events.filter(e=>!seen.has(e.id));fresh.forEach(mark);
    if(!fresh.length)return;
    if(document.hidden||fresh.length>16||matchMedia('(prefers-reduced-motion: reduce)').matches){refreshMasks();return;}
    fresh.forEach(event=>queue.push({event,from:origins.get(event.id)||rect(source(event)),name:players[event.actor]?.name||'A player'}));
    run().catch(()=>cancel());
  }
  return {baseline,capture,enqueue,refreshMasks,cancel,get busy(){return running||queue.length>0;}};
}
