import {ensureDistrictFacilities,profileSummary,freeSlot,profileEligible,validProfile} from './street-rules.js';

const owner='tiandi_zhang';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const unavailable=reason=>({failed:true,reason});
const byId=(db,id)=>db.prepare('SELECT * FROM places WHERE id=?').bind(id).first();
function resident(row){
  const user=JSON.parse(row.profile);
  if(row.updated)user.updated=row.updated;
  return user;
}
async function state(db){
  const places=await db.prepare('SELECT plot,profile,updated FROM places ORDER BY rowid').all();
  const data={following:[]},plots=[];
  for(const row of places.results){
    const p=JSON.parse(row.plot);
    plots.push(p);
    if(!row.profile)continue;
    if(p.owner)data.me=resident(row);
    else data.following.push(resident(row));
  }
  return [data,plots];
}
async function storedPortrait(db,raw){
  let src;
  try{src=new URL(raw)}catch{return}
  const pbs=src.origin==='https://pbs.twimg.com'&&src.pathname.startsWith('/profile_images/');
  const board=src.origin==='https://xbangdan.com'&&src.pathname.startsWith('/avatars/');
  if(!pbs&&!board)return;
  const row=await db.prepare('SELECT image FROM portraits WHERE url=?').bind(raw).first();
  return row?.image;
}
function checkedProfile(u,id){
  const eligible=profileEligible(u,id,owner);
  if(eligible===false)return {ineligible:true,reason:'昵称和简介均无汉字'};
  const user={handle:u.screen_name,name:u.name,followers:u.followers,avatar_url:u.avatar_url};
  if(!eligible||!validProfile(user,id))return unavailable('资料不完整');
  return user;
}
// Only read the profile's own server-rendered record, never counters in posts.
function readXProfile(html,id){
  const head=html.split('</head>',1)[0];
  const handle=head.match(/<meta property="profile:username" content="(\w{1,15})"/i)?.[1];
  if(handle?.toLowerCase()!==id.toLowerCase())return null;
  const avatar_url=head.match(/<meta property="og:image" content="(https:\/\/pbs\.twimg\.com\/profile_images\/[^"<>\s]+)"/i)?.[1];
  const marker='#$username#_profile#'+id.toLowerCase()+'{}';
  const match=/#\$username#_profile#\w{1,15}\{\}/i.exec(html);
  if(match?.[0].toLowerCase()!==marker)return null;
  const start=match.index;
  // Do not evaluate X's script. Skip quoted strings so bio text cannot supply fields.
  const block=html.slice(start+marker.length, start+32768).split('userByScreenNameQuery:',1)[0];
  const offset=block.indexOf('avatarUrl:');
  if(offset<0)return null;
  const record=block.slice(offset);
  const fields={};
  for(const m of record.matchAll(/"(?:[^"\\]|\\.)*"|\b(description|followers|name|profileStatus|screenName):("(?:[^"\\]|\\.)*"|\d+)(?=[,}])/g)){
    if(m[1])fields[m[1]]=JSON.parse(m[2]);
    if(m[1]==='screenName')break;
  }
  if(fields.profileStatus!=='Available'||fields.screenName?.toLowerCase()!==id.toLowerCase()||
     typeof fields.description!=='string'||!Number.isSafeInteger(fields.followers))return null;
  return {screen_name:handle,name:fields.name,description:fields.description,followers:fields.followers,avatar_url};
}
async function xProfile(id,source){
  try{
    const r=await fetch(source.path,{headers:{Accept:'text/html','User-Agent':'facebookexternalhit/1.1'},credentials:'omit',redirect:'manual',
      signal:AbortSignal.timeout(9000),cache:'no-store'});
    source.status=r.status;
    if(!r.ok||!r.headers.get('content-type')?.includes('text/html'))throw Error();
    const u=readXProfile(await r.text(),id);
    if(!u)throw Error();
    Object.assign(source,profileSummary(u));
    return checkedProfile(u,id);
  }catch(err){
    source.failure=err.name==='TimeoutError'?'主页请求超时':'主页资料读取失败';
    return unavailable('资料读取失败');
  }
}
async function profile(id,source){
  try{
    const r=await fetch(source.path,{headers:{'User-Agent':'x-street-2/1.0 (+https://x-street-2.tiandi-zhang.workers.dev/)'},signal:AbortSignal.timeout(12000),cache:'no-store'});
    source.status=r.status;
    if(!r.ok)return unavailable('资料读取失败');
    const body=await r.json(),u=body.user;
    Object.assign(source,profileSummary(u));
    if(body.reason==='suspended'||u?.screen_name?.toLowerCase()!==id.toLowerCase())return unavailable('账号不可用');
    return checkedProfile(u,id);
  }catch(err){source.failure=err.name==='TimeoutError'?'请求超时':source.status?'响应解析失败':'网络请求失败';return unavailable('资料读取失败')}
}
async function portrait(db,url){
  const cached=await db.prepare('SELECT image FROM portraits WHERE url=?').bind(url).first();
  if(cached)return cached.image;
  try{
    const src=new URL(url);
    if(src.origin!=='https://pbs.twimg.com'||!src.pathname.startsWith('/profile_images/'))return;
    src.pathname=src.pathname.replace(/_400x400\./,'_bigger.');
    const r=await fetch(src,{redirect:'manual',signal:AbortSignal.timeout(5000)});
    const mime=r.headers.get('Content-Type')?.split(';')[0];
    if(!r.ok||!/^image\/(webp|png|jpeg|gif)$/.test(mime))return;
    const bytes=new Uint8Array(await r.arrayBuffer());
    if(!bytes.length||bytes.length>65536)return;
    let binary='';
    for(let i=0;i<bytes.length;i+=4096)binary+=String.fromCharCode(...bytes.subarray(i,i+4096));
    return 'data:'+mime+';base64,'+btoa(binary);
  }catch{return}
}
async function existing(db,row){
  if(!row?.profile)return unavailable('街区没有这位住户');
  const u=resident(row);
  const pic=await db.prepare('SELECT image FROM portraits WHERE url=?').bind(u.avatar_url).first();
  return {...u,existing:true,saved:true,lot:JSON.parse(row.plot),image:pic?.image};
}
async function change(db,id,action,source){
  const initial=await byId(db,id);
  if(action==='add'&&initial)return existing(db,initial);
  if(action==='refresh'){
    if(!initial?.profile)return unavailable('街区没有这位住户');
    if(Date.now()<=initial.updated+3600000)return existing(db,initial);
  }
  source.path='https://api.fxtwitter.com/2/profile/'+id;
  let user=await profile(id,source);
  if(user.failed){
    source.homepage={path:'https://x.com/'+encodeURIComponent(id)};
    user=await xProfile(id,source.homepage);
  }
  if(user.failed){
    if(!initial)return user;
    // Change only the flag. A newer success must win over a late failure.
    const result=await db.prepare("UPDATE places SET profile=json_set(profile,'$.question',json('true')) WHERE id=? AND updated=? AND profile IS NOT NULL")
      .bind(id,initial.updated).run();
    return result.meta.changes?{...user,question:true}:existing(db,await byId(db,id));
  }
  if(user.ineligible){
    if(!initial)return user;
    if(JSON.parse(initial.plot).owner)return existing(db,initial);
    const result=await db.prepare("DELETE FROM places WHERE id=? AND updated=? AND profile IS NOT NULL AND json_extract(plot,'$.owner')=0")
      .bind(id,initial.updated).run();
    return result.meta.changes?user:existing(db,await byId(db,id));
  }
  const image=await portrait(db,user.avatar_url);
  const updated=Date.now();
  for(let attempt=0;attempt<6;attempt++){
    let lot,write,facilities=[];
    if(initial){
      lot=JSON.parse(initial.plot);
      user.handle=initial.id;
      const prior=JSON.parse(initial.profile);
      delete prior.question;
      if([500,1000,3000,8000,20000,50000,100000,300000].some(n=>(prior.followers<n)!==(user.followers<n)))lot.autoFit=true;
      write=db.prepare('UPDATE places SET profile=?,plot=?,updated=? WHERE id=? AND updated=?')
        .bind(JSON.stringify({...prior,...user}),JSON.stringify(lot),updated,id,initial.updated);
    }else{
      const {results}=await db.prepare('SELECT id,plot,profile IS NOT NULL AS home FROM places').all();
      const people=new Set(results.filter(x=>x.home).map(x=>x.id));
      const lots=results.map(x=>JSON.parse(x.plot));
      // Reserve vacancies in completed groups before assigning a new home.
      facilities=ensureDistrictFacilities(lots).added;
      lot={...freeSlot(lots,people),id:user.handle,autoFit:true};
      lots.push(lot);
      facilities.push(...ensureDistrictFacilities(lots).added);
      write=db.prepare('INSERT OR IGNORE INTO places(id,x,z,plot,profile,updated) VALUES(?,?,?,?,?,?)')
        .bind(user.handle,lot.x,lot.z,JSON.stringify(lot),JSON.stringify(user),updated);
    }
    const batch=[write];
    // Only commit amenities alongside a confirmed home at this location.
    for(const f of facilities){
      batch.push(db.prepare(`INSERT OR IGNORE INTO places(id,x,z,plot)
        SELECT ?,?,?,? WHERE EXISTS (SELECT 1 FROM places WHERE id=? AND x=? AND z=? AND profile IS NOT NULL)`)
        .bind(f.id,f.x,f.z,JSON.stringify(f),user.handle,lot.x,lot.z));
    }
    if(image)batch.push(db.prepare('INSERT OR IGNORE INTO portraits(url,image) VALUES(?,?)').bind(user.avatar_url,image));
    // Read the exact row in the same ordered D1 batch as the insert.
    // A write count alone is not a receipt for a house at these coordinates.
    if(!initial)batch.push(db.prepare('SELECT * FROM places WHERE id=?').bind(id));
    const results=await db.batch(batch);
    if(results.some(r=>r.success===false))throw Error('数据库操作失败');
    if(initial&&results[0].meta.changes)return {...user,updated,image,lot};
    const current=initial?await byId(db,id):results.at(-1).results[0];
    if(!initial&&results[0].meta.changes){
      if(!current?.profile||current.id!==user.handle||current.updated!==updated||
         current.x!==lot.x||current.z!==lot.z||current.plot!==JSON.stringify(lot)||
         current.profile!==JSON.stringify(user))throw Error('住户写入未确认');
      return {...resident(current),saved:true,image,lot:JSON.parse(current.plot)};
    }
    if(initial||current)return existing(db,current);
  }
  throw Error('地块繁忙');
}
const PREVIEW_BOTS=/Twitterbot|Slackbot|facebookexternalhit|LinkedInBot|Discordbot/i;
const PREVIEW_HEADERS={
  'content-type':'text/html; charset=utf-8',
  'cache-control':'no-store, no-cache, must-revalidate',
};
function cardHtml(origin,pagePath='/'){
  const image='https://x-street-2.tiandi-zhang.workers.dev/share-invite-square.jpg';
  const page=`${origin}${pagePath}`;
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="theme-color" content="#f4f1ea" />
  <title>X中文街区2</title>
  <meta name="description" content="在三维街区里逛自己的 X 中文粉丝邻居。" />
  <meta name="twitter:card" content="summary" />
  <meta name="twitter:title" content="X中文街区2" />
  <meta name="twitter:description" content="在三维街区里逛自己的 X 中文粉丝邻居。" />
  <meta name="twitter:image" content="${image}" />
  <meta property="og:type" content="website" />
  <meta property="og:locale" content="zh_CN" />
  <meta property="og:site_name" content="X中文街区2" />
  <meta property="og:url" content="${page}" />
  <meta property="og:title" content="X中文街区2" />
  <meta property="og:description" content="在三维街区里逛自己的 X 中文粉丝邻居。" />
  <meta property="og:image" content="${image}" />
  <meta property="og:image:type" content="image/jpeg" />
  <meta property="og:image:width" content="600" />
  <meta property="og:image:height" content="600" />
  <meta property="og:image:alt" content="X中文街区2" />
  <link rel="canonical" href="${page}" />
</head>
<body>
  <p>在三维街区里逛自己的 X 中文粉丝邻居。</p>
</body>
</html>`;
}
async function serveCardAsset(req,env){
  const asset=await env.ASSETS.fetch(new URL('/card.html',req.url));
  const headers=new Headers(asset.headers);
  headers.set('cache-control','no-store, no-cache, must-revalidate');
  headers.set('content-type','text/html; charset=utf-8');
  return new Response(asset.body,{status:asset.status,headers});
}
async function rogueLeaders(db){
  const {results}=await db.prepare(`SELECT p.profile,s.score,s.won,s.stars,COALESCE(s.wave,CASE WHEN s.won THEN 5 ELSE s.stars END) AS wave,s.kills,s.rams,s.elapsed_ms AS elapsedMs,s.grade
    FROM rogue_scores s LEFT JOIN places p ON p.id=s.handle
    ORDER BY s.won DESC,wave DESC,s.score DESC,s.elapsed_ms,s.rowid LIMIT 10`).all();
  return results.map(({profile,...stats})=>{
    if(!profile)return {...stats,handle:'',name:'游客',avatar_url:'',guest:true};
    const {handle,name,avatar_url}=JSON.parse(profile);
    return {...stats,handle,name,avatar_url};
  });
}

async function rogueResult(db,body,identified){
  const {browser,score,won,stars,kills,rams,elapsedMs,grade}=body;
  if(!identified||typeof won!=='boolean'||![score,stars,kills,rams,elapsedMs].every(n=>Number.isSafeInteger(n)&&n>=0)
    ||stars<1||stars>5||!elapsedMs||!['S','A','B'].includes(grade))return reply({},400);
  const wave=body.wave===undefined?(won?5:stars):body.wave;
  if(!Number.isSafeInteger(wave)||wave<1||(won&&wave<5))return reply({},400);
  // Reaching endless proves the campaign was cleared, even on a later defeat.
  const write=await db.prepare(`INSERT INTO rogue_scores(browser,handle,score,won,stars,kills,rams,elapsed_ms,grade,wave)
    VALUES (?,(SELECT h.handle FROM battle_homes h JOIN places p ON p.id=h.handle
      WHERE h.browser=? AND p.profile IS NOT NULL),?,?,?,?,?,?,?,?)
    ON CONFLICT(browser) DO UPDATE SET handle=excluded.handle,score=excluded.score,won=excluded.won,
      stars=excluded.stars,kills=excluded.kills,rams=excluded.rams,elapsed_ms=excluded.elapsed_ms,grade=excluded.grade,wave=excluded.wave
    WHERE (excluded.won,excluded.wave,excluded.score,-excluded.elapsed_ms)>
      (rogue_scores.won,COALESCE(rogue_scores.wave,CASE WHEN rogue_scores.won THEN 5 ELSE rogue_scores.stars END),
       rogue_scores.score,-rogue_scores.elapsed_ms)`)
    .bind(browser,browser,score,Number(won||wave>5),stars,kills,rams,elapsedMs,grade,wave).run();
  return reply({recorded:write.meta.changes>0,leaders:await rogueLeaders(db)});
}

async function battleRequest(req,db,action){
  const body=await req.json().catch(()=>null);
  if(!body)return reply({},400);
  const {browser,x,z,won,placement,elapsedMs}=body;
  const identified=typeof browser==='string'&&/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(browser);
  if(action==='rogue')return rogueResult(db,body,identified);
  if(action==='home'){
    if(!identified||!Number.isFinite(x)||!Number.isFinite(z))return reply({},400);
    // Match startLabel's six-unit doorstep radius, including its tie order.
    const {results}=await db.prepare(`SELECT id,x,z,json_extract(plot,'$.turn') AS turn FROM places
      WHERE profile IS NOT NULL AND abs(x-?)<=18 AND abs(z-?)<=18 ORDER BY rowid`).bind(x,z).all();
    let handle=null,range=6;
    for(const p of results){
      const a=p.turn*Math.PI/2;
      const d=Math.hypot(p.x+12*Math.round(Math.sin(a))-x,p.z+12*Math.round(Math.cos(a))-z);
      if(d<=range){handle=p.id;range=d}
    }
    if(handle){
      await db.prepare(`INSERT INTO battle_homes VALUES(?,?)
        ON CONFLICT(browser) DO UPDATE SET handle=excluded.handle`).bind(browser,handle).run();
    }else await db.prepare('DELETE FROM battle_homes WHERE browser=?').bind(browser).run();
    return reply({handle});
  }
  // One player and up to nine bots.
  if(!Number.isInteger(placement)||placement<1||placement>10||won!==(placement===1)||
     !Number.isSafeInteger(elapsedMs)||elapsedMs<=0)return reply({},400);
  let recorded=false;
  if(identified){
    const write=await db.prepare(`INSERT INTO battle_wins(browser,handle,elapsed_ms,placement)
      VALUES (?,(SELECT h.handle FROM battle_homes h JOIN places p ON p.id=h.handle
        WHERE h.browser=? AND p.profile IS NOT NULL),?,?)
      ON CONFLICT(browser) DO UPDATE SET placement=excluded.placement,
        elapsed_ms=excluded.elapsed_ms,handle=excluded.handle
      WHERE excluded.placement<battle_wins.placement
         OR (excluded.placement=battle_wins.placement AND
             CASE WHEN excluded.placement=1 THEN excluded.elapsed_ms<battle_wins.elapsed_ms
                  ELSE excluded.elapsed_ms>battle_wins.elapsed_ms END)`).bind(browser,browser,elapsedMs,placement).run();
    recorded=write.meta.changes>0;
  }
  return reply({recorded,leaders:await battleLeaders(db)});
}

async function battleLeaders(db){
  const {results}=await db.prepare(`SELECT p.profile,w.placement,w.elapsed_ms AS elapsedMs FROM battle_wins w
    LEFT JOIN places p ON p.id=w.handle
    ORDER BY w.placement,CASE WHEN w.placement=1 THEN w.elapsed_ms ELSE -w.elapsed_ms END,w.rowid LIMIT 10`).all();
  return results.map(({profile,placement,elapsedMs})=>{
    if(!profile)return {handle:'',name:'游客',avatar_url:'',placement,elapsedMs,guest:true};
    const {handle,name,avatar_url}=JSON.parse(profile);
    return {handle,name,avatar_url,placement,elapsedMs};
  });
}

export default {
  async fetch(req,env){
    const url=new URL(req.url);
    const {pathname,origin}=url;
    const ua=req.headers.get('user-agent')||'';
    if(pathname==='/card'||pathname==='/card/')return serveCardAsset(req,env);
    if((pathname==='/'||pathname==='')&&PREVIEW_BOTS.test(ua)){
      return new Response(cardHtml(origin,'/'),{headers:PREVIEW_HEADERS});
    }
    if(!pathname.startsWith('/api/'))return env.ASSETS.fetch(req);
    const source={};
    try{
      if(pathname==='/api/state'&&req.method==='GET')return reply(await state(env.DB));
      if(pathname==='/api/portrait'&&req.method==='GET'){
        const image=await storedPortrait(env.DB,url.searchParams.get('url'));
        return reply(image?{image}:{});
      }
      if(pathname==='/api/battle/leaderboard'&&req.method==='GET')
        return reply({leaders:await battleLeaders(env.DB)});
      const battle=pathname.match(/^\/api\/battle\/(home|result)$/);
      if(pathname==='/api/rogue/leaderboard'&&req.method==='GET')
        return reply({leaders:await rogueLeaders(env.DB)});
      if(battle||pathname==='/api/rogue/result'||pathname==='/api/rogue/leaderboard'){
        if(req.method!=='POST'||req.headers.get('Origin')!==origin||req.headers.get('X-Street')!=='1')return reply({},403);
        return await battleRequest(req,env.DB,battle?.[1]??'rogue');
      }
      const m=pathname.match(/^\/api\/(add|refresh)\/(\w{1,15})$/);
      if(!m)return reply({},404);
      if(req.method!=='POST'||req.headers.get('Origin')!==origin||req.headers.get('X-Street')!=='1')return reply({},403);
      const result=await change(env.DB,m[2],m[1],source);
      return reply({...result,source});
    }catch{return reply({error:'街区服务暂不可用',source},503)}
  }
};
