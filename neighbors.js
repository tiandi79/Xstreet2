import * as T from './three.module.js'
import {civilianFactory} from './street-npc.js'
import {march} from './battle-soldier.js'

// Columns are the clock, player motion and a nearby resident.
const scripts=[
 ['社牛',.99,'{time}好！全街击掌|{time}开趴缺个你','你{playerAction}也带上我呀|{playerAction}团还收人吗','{neighbor}，加个群呗|{neighbor}，咱俩熟了'],
 ['社恐',.8,'{time}也要社交吗|{time}，隐身失效了','你{playerAction}，我装盆栽|别管我，你继续{playerAction}','{neighbor}，能打字吗|嘘，{neighbor}来了'],
 ['话痨',.95,'{time}篇才讲到序言|{time}聊点啥，先列个表','趁你{playerAction}讲个长的|{playerAction}的典故听过吗','{neighbor}，还有九点|{neighbor}，听续集吗'],
 ['毒舌',.83,'{time}了，脑子开机没|{time}，树都比你忙','{playerAction}也要读条吗|你{playerAction}还挺费电','{neighbor}，发型掉帧了|{neighbor}，鞋又迷路了'],
 ['戏精',.92,'{time}场，灯光就位|{time}，轮到我哭了','你{playerAction}，我演风|{playerAction}这幕再来一条','{neighbor}，快演路灯|{neighbor}，接住我'],
 ['吃货',.74,'{time}适合吃第五顿|{time}，烤串醒了吗','你{playerAction}，我追餐车|{playerAction}也能点餐吗','{neighbor}，分口锅巴|{neighbor}，拼奶茶吗'],
 ['摸鱼',.65,'{time}该换地方发呆了|{time}，工位想我了','{playerAction}算外勤吗|教我带薪{playerAction}呗','{neighbor}，帮我打卡|{neighbor}，老板走没'],
 ['迷糊',.85,'{time}了，我出门没|{time}，今天星期几来着','你{playerAction}，我去哪来着|{playerAction}要带钥匙吗','{neighbor}，我住哪儿|{neighbor}，这是哪站'],
 ['高冷',.34,'{time}，暂停营业|{time}，惜字如金','你{playerAction}，我省电|{playerAction}，已阅。','{neighbor}，免寒暄|{neighbor}，点头算聊']
]
const contrasts=[
 [0,1,'来个全街大合照？','我当隐形摄影师'],
 [2,8,'能听我讲完八集吗？','跳到片尾，谢谢'],
 [3,4,'演技也要充会员？','首月免费，哭给你看'],
 [6,5,'摸鱼被抓怎么办？','交给我，红烧灭证']
]
const common=[
 ['街口捡到麦克风咋办？',['开场全街演唱会','放下，别让它认出我','正好讲完前情提要','先给你的嘴装静音','灯光！我要领奖了','能换根烤肠吗','录段语音替我开会','咦，我的勺子会响？','关掉，清静点']],
 ['要是突然出名呢？',['给全街签个名','连夜搬去隔壁街','先写十卷自传','你先睡醒再说','终于轮到我走红毯','能刷脸吃饭吗','找个替身去上班','我叫什么来着','谢绝一切采访']],
 ['多放一天假干嘛？',['挨家挨户串个门','关门，假装不在家','一天只够讲个开头','给你的闹钟放个假','演一天失踪人口','把三顿拆成九顿','练习明天怎么请假','等等，今天上班吗','睡到假期结束']]
]
function hash(s){
 let n=2166136261
 for(const c of s.toLowerCase())n=Math.imul(n^c.charCodeAt(0),16777619)
 return n>>>0
}
export const persona=id=>hash('persona'+id)%scripts.length
function profile(id,cache){
 const pick=(key,items)=>items[hash(key+id)%items.length]
 const style={
  gender:cache[id]?.gender??(hash(id)>>>31?'female':'male'),
  build:pick('width',[.88,.96,1,1.09,1.18]),
  hair:pick('cut',['buzz','bob','ponytail','short']),
  hairColor:pick('hair',['#302322','#85523b','#231d34','#ad713d']),
  top:pick('fit',['loose','slim','regular']),bottom:pick('pants',['straight','slim']),
  topColor:pick('tee',['#e55b44','#338ad1','#ffb831','#26ae91','#a35bdc','#ef87ac','#eae5cc']),
  bottomColor:pick('denim',['#35445e','#73413b','#273143','#827153']),
  cap:hash('cap'+id)%4===0,backpack:hash('bag'+id)%3===0,glasses:hash('eyes'+id)%4===0
 }
 const kind=persona(id)
 const factor=.82+.36*hash('pace'+id)/0xffffffff
 const basePace=Math.max(.65,[1.94,1.54,1.15,1.36,1.7,2.03,.76,.74,.95][kind]*factor)
 return {style,kind,basePace,origin:hash('start'+id)%10<6?'street':'door'}
}
const distance=(p,q)=>Math.hypot(p.x-q.x,p.z-q.z)
const graphemes=new Intl.Segmenter('zh',{granularity:'grapheme'})
function cut(text,count){
 return [...graphemes.segment(text)].slice(0,count).map(g=>g.segment).join('')
}
export function nickname(person,id){
 return (person?.name||'').replace(/@[\w_]*/g,'').replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,' ').trim()||id
}
export function shortName(person,id){
 const name=nickname(person,id)
 const main=name.split(/[|｜•·（(]/)[0].trim()||name
 const first=main.split(/\s+/)[0]
 const brief=main.length>10&&first.length>=2?first.replace(/的$/,''):main
 return cut(brief||main,/^[\x20-\x7e]+$/.test(brief)?10:7).trim()
}
function sign(actor){
 const canvas=document.createElement('canvas')
 canvas.width=1536;canvas.height=384
 const ctx=canvas.getContext('2d'),map=new T.CanvasTexture(canvas)
 map.colorSpace=T.SRGBColorSpace
 const sprite=new T.Sprite(new T.SpriteMaterial({map,depthWrite:false}))
 actor.body.add(sprite)
 sprite.center.set(.5,0);sprite.position.y=1.94
 actor.sign=sprite
 ctx.font='bold 86px sans-serif'
 const name=actor.name
 let label=cut(name,18)
 while(ctx.measureText(label).width>1210)label=cut(label,[...graphemes.segment(label)].length-1)
 actor.label=label===name?name:label+'…'
 return line=>{
  ctx.clearRect(0,0,1536,384)
  ctx.textAlign='center';ctx.textBaseline='middle'
  function pill(w,y,h,bg){
   ctx.fillStyle=bg;ctx.beginPath();ctx.roundRect(768-w/2,y,w,h,h/2);ctx.fill()
  }
  ctx.font='bold 86px sans-serif'
  const w=ctx.measureText(actor.label).width+218
  actor.width=w
  pill(w,215,162,'#142439f5')
  ctx.fillStyle='#fff';ctx.fillText(actor.label,834,302)
  const x=768-w/2+82
  ctx.save();ctx.beginPath();ctx.arc(x,296,68,0,Math.PI*2);ctx.clip()
  if(actor.photo)ctx.drawImage(actor.photo,x-68,228,136,136)
  else{
   ctx.fillStyle='#287977';ctx.fillRect(x-68,228,136,136)
   ctx.fillStyle='#fff';ctx.fillText(cut(name,1),x,302,126)
  }
  ctx.restore()
  if(line){
   ctx.font='bold 104px sans-serif'
   const width=Math.min(1528,ctx.measureText(line).width+114)
   actor.width=Math.max(w,width)
   pill(width,8,188,'#fff4c7')
   ctx.fillStyle='#241f17';ctx.fillText(line,768,110,width-96)
  }
  map.needsUpdate=true
 }
}
export function neighbors(scene,residents,active,cache,personal={},people=new Map(),getPortrait=()=>null){
 // The existing portrait loader fills this URL cache asynchronously in D1 mode.
 // Never copy a remote image or a cross-origin fallback into WebGL.
 function portrait(a){
  const url=people.get(a.id)?.avatar_url
  if(!url||a.photo||a.loading)return
  const src=getPortrait(url)
  if(!src||src===a.failed||!/^data:image\/(png|jpeg|jpg|webp|gif|avif);base64,/i.test(src))return
  a.loading=true
  const image=new Image()
  image.onload=()=>{
   if(live.get(a.id)!==a)return
   a.photo=image;a.draw(a.line)
  }
  image.onerror=()=>{a.loading=false;a.failed=src}
  image.src=src
 }
 const live=new Map(),profiles=new Map(),last=new Map(),cooldown=new Map()
 let time=0,serial=0,context={time:'白天',playerAction:'站着'}
 function speak(a,line,source,extra={}){
  a.line=line;a.source=source;a.context={...context,...extra};a.spokenAt=time
  last.set(a.id,line);a.draw(line)
  a.until=time+(source==='pair'?3.6:a.kind===2?1.8:3.3)
  a.next=a.until+(a.kind===2?.12:2+Math.random()*6)
 }
 function say(a){
  const neighbor=[...live.values()].filter(b=>b!==a&&distance(a.body.position,b.body.position)<16)
    .sort((b,c)=>distance(a.body.position,b.body.position)-distance(a.body.position,c.body.position))[0]
  const id=neighbor?.id
  const vars={...context,neighbor:id?shortName(people.get(id),id):null,neighborId:id}
  const fresh=s=>s!==last.get(a.id)
  const own=personal?.[a.id]
  if(Array.isArray(own)&&Math.random()<.35){
   const choices=own.filter(s=>typeof s==='string'&&s&&s.length<=18&&fresh(s))
   if(choices.length)return speak(a,choices[Math.floor(Math.random()*choices.length)],'personal')
  }
  if(context.playerAction==='刚下观光车'){
   const reactions=['全街来接站','还好没同座','听我讲沿途八卦','晕车还是晕路','下车戏再来一条','车上有盒饭吗','车票能报销吗','这是哪站来着','一路好走']
   const line='刚下观光车？'+reactions[a.kind]
   if(fresh(line)&&Math.random()<.65)return speak(a,line,'template',vars)
  }
  const choices=scripts[a.kind].slice(2,neighbor?5:4).flatMap(group=>group.split('|'))
   .map(pattern=>pattern.replace(/\{(\w+)\}/g,(_,key)=>vars[key])).filter(s=>fresh(s)&&s.length<=18&&!s.includes('刚下观光车'))
  speak(a,choices[Math.floor(Math.random()*choices.length)],'template',vars)
 }
 function chat(){
  for(const [key,end] of cooldown)if(time>=end)cooldown.delete(key)
  for(const a of live.values()){
   if(!a.reply)continue
   if(!live.has(a.reply.info.partner)){a.reply=null;continue}
   if(time<a.reply.due)continue
   const {line,info}=a.reply
   a.reply=null
   speak(a,line,'pair',info)
  }
  const ready=a=>!a.exiting&&!a.reply&&time>=a.next&&!a.line
  for(const a of live.values()){
   if(!ready(a))continue
   for(const b of live.values()){
    if(a===b||!ready(b)||distance(a.body.position,b.body.position)>=7)continue
    const key=[a.id,b.id].sort().join(':')
    if(cooldown.has(key))continue
    const special=contrasts.find(([x,y])=>a.kind===x&&b.kind===y||a.kind===y&&b.kind===x)
    const [ask,answer]=special&&special[0]===b.kind?[b,a]:[a,b]
    const options=common.map(([q,r])=>[q,r[answer.kind]])
    options.push(...options.splice(0,Math.floor(Math.random()*options.length)))
    if(special)options.unshift(special.slice(2))
    const [question,line]=options.find(([q,r])=>last.get(ask.id)!==q&&last.get(answer.id)!==r)
    const pair=++serial
    speak(ask,question,'pair',{pair,role:'ask',partner:answer.id})
    answer.reply={due:time+1.2+Math.random()*.5,line,info:{pair,role:'answer',partner:ask.id}}
    cooldown.set(key,time+30)
    break
   }
  }
 }
 function spawn(p,info){
  const door=active.get(p)?.root.userData.door
  if(info.origin==='door'&&!door)return
  const angle=p.turn*Math.PI/2,x=Math.sin(angle),z=Math.cos(angle)
  const alongX=p.turn%2===0,coord=alongX?p.x:p.z,axisSign=alongX?z:-x
  const J=Math.floor(coord/122)*122
  const lo=(J+7.5-coord)*axisSign,hi=(J+114.5-coord)*axisSign
  const minOffset=Math.max(-26,Math.min(lo,hi)),maxOffset=Math.min(26,Math.max(lo,hi))
  const start=info.origin==='door'
  const a=Object.assign(civilianFactory()(info.style),info,{id:p.id,p,x,z,
   dir:hash('dir'+p.id)%2?1:-1,minOffset,maxOffset,
   offset:start?0:.75*(minOffset+hash('place'+p.id)/0xffffffff*(maxOffset-minOffset)),
   exiting:start,next:0,until:0,turn:0})
  // Match the bent right arm in the v2 shader.
  if(a.kind===5||a.kind===6){
   const food=a.kind===5
   a.prop=new T.Mesh(food?new T.SphereGeometry(.108,12,8):new T.BoxGeometry(.11,.2,.021),
    new T.MeshStandardMaterial({color:food?0xf49b31:0x172539}))
   const width=(info.style.gender==='female'?.9:1)*info.style.build
   a.prop.position.set(.201*width,1.34,.46)
   if(food)a.prop.scale.y=.72
   else a.prop.rotation.x=-.38
   a.body.add(a.prop)
  }
  a.name=nickname(people.get(p.id),p.id)
  a.draw=sign(a);a.draw('')
  if(start){
   a.body.position.set(door.x-x*.36,.16,door.z-z*.36)
   say(a)
  }else place(a)
  scene.add(a.body);live.set(p.id,a)
 }
 function place(a){
  a.body.position.set(a.p.x+12.35*a.x+a.offset*a.z,.16,a.p.z+12.35*a.z-a.offset*a.x)
 }
 function remove(a){
  scene.remove(a.body);live.delete(a.id)
  a.prop?.geometry.dispose();a.prop?.material.dispose()
  a.mesh.geometry.dispose();a.coat.dispose()
  a.sign.material.map.dispose();a.sign.material.dispose()
 }
 function step(a,pos,dt){
  const at=a.body.position,k=a.kind,d=distance(at,pos)
  const near=d<(k===0?17:10)
  if(!near)a.met=false
  if(a.line&&time>a.until){a.line='';a.draw('')}
  let pace=a.basePace
  if(a.exiting){
   const dx=a.p.x+12.35*a.x-at.x,dz=a.p.z+12.35*a.z-at.z
   const left=Math.hypot(dx,dz)
   pace=k===1?2.45:a.basePace
   if(left<=pace*dt){a.exiting=false;place(a)}
   else{
    at.x+=dx*pace*dt/left;at.z+=dz*pace*dt/left
    a.body.rotation.y=Math.atan2(dx,dz)
   }
  }else{
   const other=[...live.values()].find(b=>b!==a&&!b.exiting&&distance(at,b.body.position)<6)
   if(near&&!a.met&&!a.reply&&time>=a.next){
    a.met=true
    if(Math.random()<scripts[k][1])say(a)
   }else if(!a.reply&&time>a.next&&(k===2||Math.random()<dt*.09))say(a)
   const shy=k===1&&(near||other?.kind===0)
   const target=near?pos:other?.body.position
   const along=target?(target.x-at.x)*a.z-(target.z-at.z)*a.x:0
   if((k===0&&target)||shy){
    if(Math.abs(along)>.35)a.dir=Math.sign(along)*(shy?-1:1)
    pace=shy?3.55:distance(target,at)<2.4?0:a.basePace
   }
   if(k===7&&time>a.turn){a.dir*=-1;a.turn=time+1+Math.random()*3}
   if((k===4&&a.line)||(k===6&&!near))pace=0
   if(k===6&&near)pace=a.basePace*2.15
   a.offset=Math.max(a.minOffset,Math.min(a.maxOffset,a.offset+pace*dt*a.dir))
   if(a.offset===a.minOffset)a.dir=1
   if(a.offset===a.maxOffset)a.dir=-1
   place(a)
   a.body.rotation.y=pace?Math.atan2(a.z*a.dir,-a.x*a.dir):Math.atan2(pos.x-at.x,pos.z-at.z)
  }
  a.pace=pace
  if(pace)march(a,pace,dt*T.MathUtils.clamp(Math.sqrt(pace/1.45),.68,1.2))
  else{
   for(const {pivot,joint} of a.limbs)pivot.rotation.x=joint.rotation.x=0
   a.upper.rotation.x=0;at.y=0
  }
  at.y+=.16
  const arm=a.limbs[3]
  arm.pivot.rotation.z=.12
  if(k===0&&near||k===4&&a.line)arm.pivot.rotation.z=2.45+.4*Math.sin(time*9)
  if(a.prop)a.prop.visible=k===5||!near
  if(k===5||k===6&&!near){arm.pivot.rotation.x=-.5;arm.joint.rotation.x=-1.7}
  if(k===4&&a.line)a.upper.rotation.x=.55*Math.sin(time*5)
  if(k===8&&a.line)a.upper.rotation.x=.2*Math.abs(Math.sin(time*4))
  // Pull speech forward past the awning as the actor crosses the threshold.
  a.sign.position.z=a.exiting?Math.min(1.9,Math.max(0,12-(at.x-a.p.x)*a.x-(at.z-a.p.z)*a.z)):0
  if(d<21)portrait(a)
  a.size=T.MathUtils.clamp(d*.65,4.6,8.5)
  a.inRange=d<21
 }
 function update(pos,dt,enabled,vars=context){
  context=vars
  time+=dt
  const before=live.size
  for(const a of live.values())
   if(!enabled||distance(a.p,pos)>50||residents.get(a.id.toLowerCase())!==a.p)remove(a)
  if(enabled&&live.size<14){
   const candidates=[]
   for(const p of residents.values()){
    if(p.owner||p.facility||p.building||live.has(p.id)||distance(p,pos)>50)continue
    if(!profiles.has(p.id))profiles.set(p.id,profile(p.id,cache))
    const info=profiles.get(p.id),door=active.get(p)?.root.userData.door
    const d=door?distance(pos,door):distance(p,pos)
    if(info.origin==="street"||d<13)candidates.push({p,info,d})
   }
   candidates.sort((a,b)=>a.d-b.d)
   for(const {p,info} of candidates){
    if(live.size>=14)break
    spawn(p,info)
   }
  }
  if(enabled)chat()
  for(const a of live.values())step(a,pos,dt)
  return before!==live.size
 }
 function stats(){
  return [...live.values()].map(({id,style,origin,kind,exiting,body,line,p,source,context,spokenAt,box,basePace,pace,label,photo})=>({
   id,style,origin,label,avatar:!!photo,basePace,pace,personality:scripts[kind][0],exiting,line,box,source:line?source:null,context:line?context:null,spokenAt,x:body.position.x,z:body.position.z,turn:p.turn
  }))
 }
 // Sprite dimensions in CSS pixels, using the same perspective scale as Three.
 function layout(camera,hud=[]){
  camera.updateMatrixWorld()
  const placed=[...hud]
  for(const a of [...live.values()].sort((a,b)=>Number(!!b.line)-Number(!!a.line))){
   const sign=a.sign
   a.box=null;sign.visible=false
   if(!a.inRange)continue
   const v=sign.getWorldPosition(new T.Vector3()).applyMatrix4(camera.matrixWorldInverse)
   if(v.z>=0)continue
   const pixels=-innerHeight*camera.projectionMatrix.elements[5]/(2*v.z)
   v.applyMatrix4(camera.projectionMatrix)
   if(Math.abs(v.z)>1)continue
   const x=(1+v.x)*innerWidth/2,y=(1-v.y)*innerHeight/2
   const w=Math.min(Math.max(264,a.size*pixels),innerWidth-12,360),h=w/4
   const width=w*a.width/1536
   if(w<100||x<0||x>innerWidth)continue
   // Move the entire sprite. Try the nearest free horizontal gap first,
   // then higher rows, or just below a top panel on narrow screens.
   const height=h*(a.line?1:.45),gap=5
   const rows=[y,y-h-gap,y-2*(h+gap)]
   for(const r of hud){
    const below=r.bottom+gap+height
    if(below>y&&below<=y+.65*h)rows.push(below)
   }
   for(const bottom of rows){
    const top=bottom-height
    if(top<gap||bottom>innerHeight-gap)continue
    const blockers=placed.filter(r=>top<r.bottom+gap&&bottom>r.top-gap)
    const left=width/2+gap,right=innerWidth-left
    const candidates=[Math.max(left,Math.min(right,x))]
    for(const r of blockers)candidates.push(r.left-left,r.right+left)
    const center=candidates.sort((a,b)=>Math.abs(a-x)-Math.abs(b-x)).find(cx=>
     cx>=left&&cx<=right&&Math.abs(cx-x)<=w*.35&&
     blockers.every(r=>cx<=r.left-left||cx>=r.right+left))
    if(center===undefined)continue
    const box={left:center-width/2,right:center+width/2,top,bottom}
    sign.center.set(.5+(x-center)/w,-(y-bottom)/h)
    sign.scale.set(w/pixels,h/pixels,1)
    sign.visible=true;a.box=box;placed.push(box)
    break
   }
  }
 }
 function reserveLabels(camera,occupied){
  for(const a of live.values())if(a.box)occupied.push(a.box)
 }
 return {update,stats,layout,reserveLabels}
}
