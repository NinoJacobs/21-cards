import {Hono} from 'hono';
import {cors} from 'hono/cors';
import {bodyLimit} from 'hono/body-limit';
import {randomInt,randomUUID} from 'node:crypto';
import {attachDatabasePool} from '@neon/functions';
import {createRealtime,rawSql} from '@neon/realtime/server';
import {authFor,pool,origins} from './auth.js';
import {deal,discardCard,placeOnTable,passEmptyHand,drawCard} from '../game.js';
import {viewFor} from './views.js';
import {AdmissionError,requestSeat,decideSeat,admissionFor} from './admission.js';
attachDatabasePool(pool);
const live=createRealtime({secret:process.env.LIVE_SECRET||process.env.NEON_REALTIME_SECRET!,db:'neondb'});
class ApiError extends Error{constructor(public status:number,message:string){super(message);}}
const app=new Hono<{Variables:{uid:string}}>();
app.use('*',async(c,next)=>{const origin=c.req.header('Origin');if(origin&&!origins.includes(origin))return c.json({error:'Origin not allowed.'},403);c.header('Cache-Control','no-store');await next();});
app.use('*',cors({origin:origins,allowHeaders:['Content-Type','Authorization'],allowMethods:['GET','POST','OPTIONS'],maxAge:3600}));
app.use('*',bodyLimit({maxSize:4096,onError:c=>c.json({error:'Request too large.'},413)}));
app.onError((error,c)=>{if(error instanceof ApiError||error instanceof AdmissionError)return c.json({error:error.message},error.status as any);console.error('Cards API failure',error.name);return c.json({error:'The game server is temporarily unavailable. Please try again.'},503);});
app.get('/health',c=>c.json({ok:true,game:'21 Cards',players:[2,3,4],protocol:6}));
async function body(c:any){try{const data=await c.req.json();if(!data||typeof data!=='object'||Array.isArray(data))throw Error();return data;}catch{throw new ApiError(400,'Send a valid JSON object.');}}
function nameOf(value:unknown){if(typeof value!=='string'||!value.trim()||value.trim().length>24)throw new ApiError(400,'Enter a name with 1–24 characters.');return value.trim();}
function codeOf(value:string){if(!/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/.test(value))throw new ApiError(400,'Enter the six-character room code.');return value;}
async function limit(principal:string,bucket:string,max:number){const result=await pool.query(`INSERT INTO cards_limits(principal,bucket,count,expires_at) VALUES($1,$2,1,now()+interval '2 hours') ON CONFLICT(principal,bucket) DO UPDATE SET count=cards_limits.count+1 RETURNING count`,[principal,bucket]);if(result.rows[0].count>max)throw new ApiError(429,'Too many requests. Please wait a minute and try again.');}
app.post('/session',async c=>{await body(c);await limit('signup',String(Math.floor(Date.now()/3600000)),500);const response=await authFor(new URL(c.req.url).origin).api.signInAnonymous({asResponse:true,headers:new Headers({'Content-Type':'application/json'})});if(!response.ok)throw new ApiError(503,'Could not start your guest session. Please try again.');const data=await response.json();return c.json({token:response.headers.get('set-auth-token')||data.token,userId:data.user.id});});
app.use('/rooms*',async(c,next)=>{const session=await authFor(new URL(c.req.url).origin).api.getSession({headers:c.req.raw.headers});if(!session)throw new ApiError(401,'Your session expired. Reopen the game to start a new session.');c.set('uid',session.user.id);await limit(session.user.id,String(Math.floor(Date.now()/60000)),180);await next();});
async function writeViews(db:any,room:any){
 for(const [seat,uid] of room.seats.entries())if(uid)await db.query('INSERT INTO cards_views(room_id,user_id,room_code,state) VALUES($1,$2,$3,$4) ON CONFLICT(room_id,user_id) DO UPDATE SET state=EXCLUDED.state',[room.id,uid,room.code,viewFor(room,seat)]);
}
app.get('/rooms',async c=>{
 const uid=c.get('uid');
 const result=await pool.query(`SELECT code,game->'players'->0->>'name' AS host_name,status,expires_at,seats,host_id,join_requests FROM cards_rooms WHERE expires_at>now() AND closed_at IS NULL ORDER BY (seats ? $1) DESC,(status='waiting') DESC,created_at DESC LIMIT 50`,[uid]);
 return c.json({rooms:result.rows.map(r=>({code:r.code,hostName:r.host_name,status:r.status,expiresAt:r.expires_at,playerCount:r.seats.length,joinedCount:r.seats.filter(Boolean).length,isMember:r.seats.includes(uid),isHost:r.host_id===uid,requestStatus:r.join_requests.find((e:any)=>e.userId===uid)?.status||'none'}))});
});
app.post('/rooms',async c=>{const input=await body(c),name=nameOf(input.name),playerCount=input.playerCount??2;if(![2,3,4].includes(playerCount))throw new ApiError(400,'Choose 2, 3 or 4 players.');const uid=c.get('uid'),db=await pool.connect();try{await db.query('BEGIN');await db.query('SELECT pg_advisory_xact_lock(hashtext($1))',[uid]);await db.query('DELETE FROM cards_rooms WHERE expires_at<now()');await db.query('DELETE FROM cards_limits WHERE expires_at<now()');const count=await db.query('SELECT count(*) FROM cards_rooms WHERE host_id=$1 AND closed_at IS NULL',[uid]);if(Number(count.rows[0].count)>=5)throw new ApiError(429,'You have five open rooms. Close one of your rooms in Existing rooms to create a new table.');let code='';const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';for(let i=0;i<6;i++)code+=alphabet[randomInt(alphabet.length)];const game=deal(Array.from({length:playerCount},(_,i)=>i?`Open seat ${i+1}`:name)),seats=Array(playerCount).fill(null);seats[0]=uid;const result=await db.query('INSERT INTO cards_rooms(id,code,host_id,game,message,seats,rematch) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *',[randomUUID(),code,uid,game,'Copy the invite and send it to your friends.',JSON.stringify(seats),JSON.stringify(Array(playerCount).fill(false))]);const room=result.rows[0];await writeViews(db,room);await db.query('COMMIT');return c.json({view:viewFor(room,0)},201);}catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}});
async function roomAction(c:any,action:string){
 const code=codeOf(c.req.param('code')),uid=c.get('uid'),input=['get','admission'].includes(action)?{}:await body(c),db=await pool.connect();
 try{await db.query('BEGIN');const result=await db.query('SELECT * FROM cards_rooms WHERE code=$1 AND expires_at>now() FOR UPDATE',[code]);if(!result.rows.length)throw new ApiError(404,'Room not found or expired. Check the code or create a new room.');const room=result.rows[0];if(!room.seats?.length)room.seats=[room.host_id,room.guest_id];if(room.seats.length===2&&!room.seats[1]&&room.guest_id)room.seats[1]=room.guest_id;let seat=room.seats.indexOf(uid);let changed=false,replayed=false;
 if(action==='close'){
  if(uid!==room.host_id)throw new ApiError(403,'Only the host can close this room.');
  if(!room.closed_at){room.closed_at=new Date();room.revision++;await db.query('UPDATE cards_rooms SET closed_at=$1,revision=$2 WHERE id=$3',[room.closed_at,room.revision,room.id]);await writeViews(db,room);}
  await db.query('COMMIT');return c.json({closed:true,code});
 }
 if(room.closed_at){
  if(seat<0)throw new ApiError(410,'The host closed this room.');
  if(action!=='get')throw new ApiError(410,'The host closed this room.');
  await db.query('COMMIT');return c.json({view:viewFor(room,seat)});
 }
 room.join_requests ||= [];
 if(action==='join'&&seat<0){changed=requestSeat(room,uid,nameOf(input.name));}
 if(action==='decide'){changed=decideSeat(room,uid,input.requestId,input.decision);}
 if(seat<0&&!['join','admission'].includes(action))throw new ApiError(403,'This room belongs to its players. Request to join first.');
 if(action==='presence'){
  if(typeof input.clientId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.clientId)||!Number.isSafeInteger(input.sequence)||input.sequence<1||!['online','left'].includes(input.status))throw new ApiError(400,'Invalid presence update.');
  await db.query("INSERT INTO cards_presence(room_id,user_id,client_id,sequence,status,expires_at) VALUES($1,$2,$3,$4,$5,now()+interval '30 seconds') ON CONFLICT(room_id,user_id,client_id) DO UPDATE SET sequence=EXCLUDED.sequence,status=EXCLUDED.status,seen_at=now(),expires_at=EXCLUDED.expires_at WHERE cards_presence.sequence<EXCLUDED.sequence",[room.id,uid,input.clientId,input.sequence,input.status]);
  const peers=await db.query("SELECT DISTINCT ON (user_id) user_id,CASE WHEN status='left' THEN 'left' WHEN expires_at>now() THEN 'online' ELSE 'offline' END AS status FROM cards_presence WHERE room_id=$1 ORDER BY user_id,(status='online' AND expires_at>now()) DESC,seen_at DESC",[room.id]);
  const byUser=new Map(peers.rows.map((p:any)=>[p.user_id,p.status]));
  await db.query('COMMIT');
  return c.json({presence:room.seats.map((id:string|null)=>id?(byUser.get(id)||'offline'):'open')});
 }
 if(action==='action'){
  if(typeof input.actionId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.actionId))throw new ApiError(400,'Provide a valid action ID.');
  const receipt=await db.query('SELECT 1 FROM cards_actions WHERE room_id=$1 AND user_id=$2 AND action_id=$3',[room.id,uid,input.actionId]);
  if(receipt.rows.length)replayed=true;
  else{
   if(input.revision!==room.revision)throw new ApiError(409,'The table changed. Your view has been refreshed; choose your move again.');
   if(room.status!=='playing')throw new ApiError(409,'Wait for all players to join before playing.');
   const game=room.game,player=game.players[seat];
   if(input.action==='rematch'){
    room.rematch[seat]=true;room.message=`${player.name} requested a new deal.`;
    if(room.rematch.every(Boolean)){room.starts=(room.starts+1)%game.players.length;room.round++;room.game=deal(game.players.map((p:any)=>p.name));room.game.turn=room.starts;room.rematch=Array(game.players.length).fill(false);room.message=`New deal. ${room.game.players[room.starts].name} starts.`;}
   }else{
    if(game.turn!==seat)throw new ApiError(403,'It is the other player’s turn.');
    try{
     let movement:any;
     if(input.action==='play'){
      if(!input.source||!['hand','side','discard'].includes(input.source.type))throw new ApiError(400,'Choose a valid card source.');
      const source={type:input.source.type,...(input.source.type==='discard'?{pileIndex:input.source.pileIndex}:{})};const played=placeOnTable(game,seat,input.cardId,input.slotIndex,source);room.message=played.completed?'Queen closes the pack! All 12 cards were shuffled into the draw deck.':`${player.name} played ${played.card.rank==='JOKER'?'a Joker':played.card.rank}${['K','JOKER'].includes(played.card.rank)?` as ${played.rank}`:''}. Keep playing or discard to end your turn.`;if(game.drawPending)room.message+=` Tap the draw deck for ${game.drawPending} cards.`;movement={kind:'play',actor:seat,card:played.card,source,slotIndex:input.slotIndex,rank:played.rank,completed:played.completed};
     }else if(input.action==='discard'){
      const card=discardCard(game,seat,input.cardId,input.slotIndex);movement={kind:'discard',actor:seat,card,source:{type:'hand'},slotIndex:input.slotIndex};room.message=`${player.name} discarded. ${game.players[game.turn].name}’s turn${game.drawPending?` · tap the draw deck for ${game.drawPending} cards`:''}.`;
     }else if(input.action==='draw'){const card=drawCard(game,seat);movement={kind:'draw',actor:seat,card,count:1};room.message=`${player.name} drew a card.${game.drawPending?` ${game.drawPending} more to draw.`:' Hand ready.'}`;}else if(input.action==='pass'){passEmptyHand(game,seat);room.message=`No hand or draw cards available. ${game.players[game.turn].name}’s turn.`;}
     else throw new ApiError(400,'Choose a valid game action.');
     if(movement)game.events=[...(game.events||[]),{...movement,id:randomUUID(),at:new Date().toISOString()}].slice(-64);
    }catch(error){if(error instanceof ApiError)throw error;throw new ApiError(400,(error as Error).message);}
   }
   await db.query('INSERT INTO cards_actions(room_id,user_id,action_id) VALUES($1,$2,$3)',[room.id,uid,input.actionId]);changed=true;
  }
 }
 if(changed){room.revision++;await db.query('UPDATE cards_rooms SET guest_id=$1,game=$2,revision=$3,status=$4,round=$5,starts=$6,rematch=$7,message=$8,seats=$9,join_requests=$10 WHERE id=$11',[room.guest_id,room.game,room.revision,room.status,room.round,room.starts,JSON.stringify(room.rematch),room.message,JSON.stringify(room.seats),JSON.stringify(room.join_requests),room.id]);await writeViews(db,room);}
 let query;if(action==='live')query=await live.seal({query:rawSql('SELECT room_id, user_id, state FROM cards_views WHERE user_id=$1 AND room_code=$2',[uid,code])});
 const tx=await db.query('SELECT pg_current_xact_id()::text AS txid');await db.query('COMMIT');return c.json(action==='live'?{query,url:process.env.LIVE_URL||process.env.NEON_REALTIME_URL}:{...(seat<0?{admission:admissionFor(room,uid)}:{view:viewFor(room,seat)}),txid:tx.rows[0].txid,replayed});
 }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
}
app.get('/rooms/:code',c=>roomAction(c,'get'));
app.get('/rooms/:code/admission',c=>roomAction(c,'admission'));
for(const action of ['join','action','live','decide','close','presence'])app.post(`/rooms/:code/${action}`,c=>roomAction(c,action));
app.notFound(c=>c.json({error:'Route not found.'},404));
export default app;
