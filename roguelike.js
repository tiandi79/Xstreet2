import * as T from './three.module.js';
import {soldierFactory,march} from './battle-soldier.js';

const $=id=>document.getElementById(id);
const cards=[
 ['散弹喷子','五弹扇射，贴脸重创','✹'],
 ['连发冲锋枪','每秒十发，持续压制','»'],
 ['追踪火箭筒','锁定追兵，爆破半径 6 米','➤'],
 ['激光脉冲枪','光束贯穿整条火线','ϟ'],
 ['射速狂飙','射击间隔缩短 32%','⌁'],
 ['弹匣扩容','弹量翻倍，额外穿透一人','▥'],
 ['疾风翻滚','移速 +35%，翻滚冷却减半','⟳'],
 ['急救装甲','生命回满，护盾 +80','✚'],
 ['街头战猫','召唤夜光战猫自动扑咬','🐾'],
 ['邻居补给空投','前往金色光柱，回血并清场','◆'],
 ['重装撞角','撞伤翻倍，装甲强化，撞飞爆破','✸']
];
const scores={
 read(){return JSON.parse(localStorage.getItem('street.wanted.v1')||'[]')},
 write(rows){localStorage.setItem('street.wanted.v1',JSON.stringify(rows))}
};
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const gold=0xffc341,ink=0x111929,red=0xff304e,blue=0x26dcff;
const timeLabel=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');

export function createWanted(ctx,storage=scores){
 const {scene,pos,camera,view,distance,lanes,roadRoute,move,doors,hero,heading,enter}=ctx;
 let run;
 const ui=document.createElement('div');
 ui.id='rogue';ui.hidden=true;document.body.append(ui);
 ui.innerHTML=`
 <div id="rStats"></div><div id="rTop"><button id="rFull">全屏</button> <button id="rExit">退出</button></div>
 <div id="rAlert"></div><div id="rHint"></div>
 <div id="rKeys"><button id="rRoll">翻滚</button> <button id="rCar">上车</button> <button id="rFire">攻击</button></div>
 <section id="rModal" hidden></section>`;
 const modal=$('rModal');
 $('rFull').onclick=()=>$('fullscreen').click();
 $('wanted').onclick=$('wantedMenu').onclick=()=>{if(!run)run=start()};
 function start(){
  const restore=enter(),events=new AbortController(),assets=new Set(),root=new T.Group();
  scene.add(root);ui.hidden=false;modal.hidden=true;
  document.body.classList.add('battling','wanted');$('map').inert=true;
  const own=a=>{assets.add(a);return a},soldier=soldierFactory(own);
  const cube=own(new T.BoxGeometry()),materials=new Map();
  const group=(parent=root)=>{const g=new T.Group();parent.add(g);return g};
  function box(parent,c,x,y,z,w,h,d,lit=false,geometry=cube){
   const key=c+'-'+lit;
   if(!materials.has(key))materials.set(key,own(lit?new T.MeshBasicMaterial({color:c}):new T.MeshLambertMaterial({color:c})));
   const m=new T.Mesh(geometry,materials.get(key));
   m.position.set(x,y,z);m.scale.set(w,h,d);parent.add(m);return m;
  }
  const wheel=own(new T.CylinderGeometry(.42,.42,.32,14).rotateZ(Math.PI/2));
  function vehicle(police=false){
   const g=group(),paint=police?0xe2ecff:0xff5926;
   box(g,ink,0,.48,0,2,.44,4.4);
   box(g,paint,0,.85,0,2.1,.46,4.18);
   box(g,0x163049,0,1.27,.2,1.8,.58,2.38);
   box(g,paint,0,1.6,.2,1.86,.12,2.2);
   box(g,ink,0,1.26,1.97,2.22,.12,.38);
   for(const i of [-1,1]){
    for(const j of [-1,1]){
     box(g,ink,i,.47,j*1.4,1,1,1,false,wheel);
     box(g,0xa1adbf,i*1.08,.47,j*1.4,.6,.6,.6,false,wheel);
     box(g,j<0?0xffffbe:red,i*.69,.88,j*2.1,.51,.16,.06,true);
    }
    box(g,ink,i*.22,1.09,-1.72,.2,.03,.76);
    box(g,paint,i*.9,1.29,.43,.08,.63,.11);
    box(g,i<0?blue:red,i*.32,1.74,.2,.61,.16,.32,true);
   }
   return g;
  }
  const cars=[],enemies=[],effects=[],chosen=[];
  for(const [x,z] of [[2.45,-3.5],[-2,-51],[2,45],[45,2],[-45,-2]]){
   const g=vehicle();g.position.set(x,0,z);cars.push({g,p:g.position,hp:100});
  }
  let t=0,wave=0,hp=100,shield=40,kills=0,rams=0,car,cat,drop,boss,weapon=-1,
   ammo=18,capacity=18,rate=1,pierce=0,agility=1,armor=1,roll=0,ready=0,
   fire=false,next=0,shake=0,spawnAt=0,left=0,paused=false,alertUntil=0,ended=false;
  const last=pos.clone(),gun=group();
  box(gun,ink,.34,1.23,-.73,.14,.19,.86);
  box(gun,gold,.34,1.27,-1.12,.15,.09,.3,true);
  const audio=window.AudioContext?new AudioContext():null;
  function tone(freq,end,duration,level){
   if(!audio)return;
   const o=audio.createOscillator(),v=audio.createGain(),now=audio.currentTime;
   o.type='triangle';o.frequency.value=freq;o.frequency.linearRampToValueAtTime(end,now+duration);
   v.gain.value=level;v.gain.exponentialRampToValueAtTime(.001,now+duration);
   o.connect(v).connect(audio.destination);o.start();o.stop(now+duration);
   return o;
  }
  let engine;
  function announce(msg){$('rAlert').textContent=msg;alertUntil=t+1.7}
  function listen(el,name,fn){el.addEventListener(name,fn,{signal:events.signal})}
  function exit(){
   events.abort();audio?.close();root.removeFromParent();assets.forEach(a=>a.dispose());
   hero()?.setStreetPose(false,0);hero()?.clearCombat();restore();
   ui.hidden=true;modal.replaceChildren();$('map').inert=false;
   document.body.classList.remove('battling','wanted');run=null;
  }
  function nearby(){return cars.find(c=>c.hp>0&&distance(c.p,pos)<5)}
  function board(){
   if(paused)return;
   if(car){
    engine?.stop();engine=null;
    const a=car.g.rotation.y;
    car=null;
    for(const side of [-2,2]){
     const dx=side*Math.cos(a),dz=-side*Math.sin(a);
     if(lanes({x:pos.x+dx,z:pos.z+dz}).length){move(dx,dz);break}
    }
   }else if((car=nearby())){
    pos.x=car.p.x;pos.z=car.p.z;last.copy(pos);roll=0;
    engine=tone(65,65,600,.09);
   }else announce('靠近橙色改装车');
  }
  function dodge(){if(!paused&&!car&&t>=ready){roll=.42;ready=t+(agility>1?1:2)}}
  listen($('rCar'),'click',board);listen($('rRoll'),'click',dodge);
  listen($('rExit'),'click',exit);
  listen(window,'keydown',e=>{
   if(e.repeat||paused)return;
   if(e.code==='KeyF')board();
   if(e.code==='KeyR')dodge();
   if(e.code==='Space'){e.preventDefault();fire=true;shoot()}
  });
  listen(window,'keyup',e=>{if(e.code==='Space')fire=false});
  let pointer;
  for(const el of [view,$('rFire')])listen(el,'pointerdown',e=>{
   if(el===view&&e.pointerType==='touch')return;
   pointer=e.pointerId;fire=true;shoot();
  });
  for(const name of ['pointerup','pointercancel'])listen(window,name,e=>{if(pointer===e.pointerId)fire=false});
  listen(window,'blur',()=>fire=false);

  function effect(g,duration,animate){
   effects.push({g,duration,age:0,animate});
  }
  function sparks(p,n=10){
   for(let i=0;i<n;i++){
    const m=box(root,i%2?gold:red,p.x,.9,p.z,.08,.08,.28,true);
    const v=V(Math.random()-.5,Math.random(),Math.random()-.5).multiplyScalar(5);
    effect(m,.4,u=>{m.position.copy(p).addScaledVector(v,u);m.position.y=1+v.y*u-4*u*u});
   }
  }
  function beam(a,b,c,width=.045){
   const m=box(root,c,0,0,0,width,width,a.distanceTo(b),true);
   m.position.lerpVectors(a,b,.5);m.lookAt(b);
   effect(m,.24,u=>m.scale.x=m.scale.y=width*(1-u*.8));
  }
  const ring=own(new T.RingGeometry(.94,1,64).rotateX(-Math.PI/2));
  function circle(p,r,c){
   return box(root,c,p.x,.23,p.z,r,1,r,true,ring);
  }
  function blast(p,r,damage){
   const m=circle(p,1,gold);effect(m,.45,u=>m.scale.setScalar(.1+r*u));sparks(p,20);
   for(const e of enemies)if(distance(e.p,p)<=r)hurt(e,damage);
  }
  function hurt(e,d,ram=false){
   if(e.hp<=0)return;
   e.hp-=d;
   if(ram){
    rams++;shake=.34;sparks(e.p);tone(160,32,.25,.24);
    const start=e.p.clone(),dir=V(-Math.sin(car.g.rotation.y),0,-Math.cos(car.g.rotation.y));
    e.flight=.74;
    effect(e.g,.74,u=>{
     e.p.copy(start).addScaledVector(dir,8*u);e.p.y=16*u*(1-u);e.g.rotation.x=u*6.28;
     if(u>=1&&e.hp>0){e.g.rotation.x=0;if(!lanes(e.p).length)e.p.copy(start);root.add(e.g)}
    });
   }
   if(e.hp<=0){kills++;if(!ram&&e.flight<=0)e.g.removeFromParent();e.warn?.removeFromParent();sparks(e.p,5)}
  }
  function targets(p=pos){return enemies.filter(e=>e.hp>0).sort((a,b)=>distance(a.p,p)-distance(b.p,p))}
  function shoot(){
   if(paused||car||t<next)return;
   const a=V(pos.x,1.3,pos.z),target=targets().find(e=>distance(e.p,pos)<42);
   const b=target?target.p.clone().add(V(0,1,0)):a.clone().add(V(Math.sin(heading()),0,-Math.cos(heading())).multiplyScalar(30));
   const dir=b.clone().sub(a).normalize();
   a.addScaledVector(dir,.95);a.x+=.32*Math.cos(heading());
   next=t+([.56,.1,.72,.35][weapon]??.24)*rate;
   if(--ammo===0){ammo=capacity;next+=1}
   tone(290,44,.095,.11);
   if(weapon===2){
    const rocket=box(root,gold,a.x,a.y,a.z,.23,.23,.6,true);
    effect(rocket,.38,u=>{rocket.position.lerpVectors(a,target?.p||b,u);if(u===1)blast(rocket.position,6,115)});
    return;
   }
   for(let i=weapon===0?-2:0;i<=(weapon===0?2:0);i++){
    const ray=dir.clone().applyAxisAngle(V(0,1,0),i*.105);
    let remaining=weapon===3?Infinity:1+pierce,length=42;
    for(const e of targets()){
     const delta=e.p.clone().add(V(0,1,0)).sub(V(pos.x,1.3,pos.z)),along=delta.dot(ray);
     if(along<0||along>42||delta.addScaledVector(ray,-along).length()>(e===boss?2:.82))continue;
     hurt(e,[37,23,0,82][weapon]??38);sparks(e.p,3);
     if(--remaining===0){length=along;break}
    }
    beam(a,a.clone().addScaledVector(ray,length),weapon===3?blue:gold,weapon===3?.16:.065);
   }
  }
  function spawn(type){
   const unit=['drone','car','boss'].includes(type)?null:soldier(left);
   const g=unit?.body||(type==='car'?vehicle(true):group());
   root.add(g);
   const p=g.position;
   const index=enemies.length;
   for(let i=0;i<24;i++){
    const a=heading()+(i?i*Math.PI/4:0),r=index<4?10+index*4:22+Math.random()*9;
    const side=[-.8,2.4,-2,0][index%4];
    p.set(pos.x+r*Math.sin(a)+side*Math.cos(a),0,pos.z-r*Math.cos(a)+side*Math.sin(a));
    if(lanes(p).length)break;
   }
   const max={patrol:76,rifle:110,heavy:240,drone:65,car:230,captain:190,boss:2400}[type];
   const e={g,p,type,unit,hp:max,max,next:t+2,flight:0};
   enemies.push(e);
   if(unit){
    box(g,ink,-.29,1.17,.48,.14,.17,.72);
    if(type==='heavy')box(g,0x345785,0,1,.6,1,1.45,.15);
    if(type==='captain')g.scale.setScalar(1.35);
   }else if(type==='drone'){
    box(g,ink,0,1.22,0,1.3,.29,.55);
    for(const i of [-1,1])box(g,red,i*.68,1.42,0,.62,.05,.62,true);
   }else if(type==='boss'){
    boss=e;box(g,ink,0,3,0,3.6,3,2);
    box(g,red,0,4,1.04,2.7,.4,.14,true);
    for(const i of [-1,1]){
     box(g,0x495774,i*1.1,1,0,1.1,2,1.5);
     box(g,0x873038,i*2.2,3.2,.4,1.2,1.8,2.3);
     box(g,gold,i*2.2,3.2,1.6,.72,.72,1,true);
    }
   }
   e.bar=box(g,red,0,type==='boss'?5:2.13,0,1,.075,.075,true);
  }
  const waves=[[],['patrol'],['rifle','patrol'],['heavy','drone'],['car','captain','rifle'],['captain','drone','heavy','rifle']];
  function summon(){spawn(waves[wave][left%waves[wave].length]);left--}
  function advance(){
   wave++;audio?.resume();paused=false;modal.hidden=true;left=10+wave*3;spawnAt=t+2;
   announce('通缉升级 '+'★'.repeat(wave));tone(450,1100,.65,.16);tone(1050,430,.88,.09);
   if(wave===5)spawn('boss');
   for(let i=0;i<4;i++)summon();
  }
  function damage(d){
   if(roll>0)return;
   if(car){car.hp-=d/armor;if(car.hp<=0){
     const wreck=car.p;
     car.g.visible=false;board();blast(wreck,6,130);shake=.5;
     tone(125,26,.6,.32);announce('车辆爆炸 · 已弹出');
    }return}
   hp-=Math.max(0,d-shield);shield=Math.max(0,shield-d);
  }
  function pursue(e,dt){
   const {type,p,g,unit}=e;
   if(e.flight>0){e.flight-=dt;return}
   const d=distance(p,pos);
   if(car&&speed>9&&d<2.75&&t>=(e.hit||0)){
    e.hit=t+1.1;hurt(e,165*armor,true);if(armor>1)blast(p,5,100);damage(5);return;
   }
   if(d>52){
    const old=e.p.clone();
    for(const a of [0,Math.PI/2,Math.PI,-Math.PI/2]){
     p.set(pos.x+24*Math.sin(a),0,pos.z-24*Math.cos(a));if(lanes(p).length)return;
    }
    p.copy(old);
   }
   const melee=['drone','car','heavy'].includes(type);
   const pace=type==='car'?16:type==='drone'?9:type==='heavy'?2.6:3.65;
   const walking=d>(melee?1.4:type==='patrol'?3:10);
   const aim=walking&&type!=='drone'?(roadRoute(p,pos)?.[0]||pos):pos;
   const angle=Math.atan2(aim.x-p.x,aim.z-p.z);
   g.rotation.y=angle+(type==='car'?Math.PI:0);
   if(walking){
    const stride=Math.min(distance(p,aim),dt*pace);
    p.x+=Math.sin(angle)*stride;p.z+=Math.cos(angle)*stride;
   }
   if(unit)march(unit,walking?pace:0,dt);
   e.bar.scale.x=e.hp/e.max;e.bar.rotation.y=-heading()-g.rotation.y;
   if(e===boss&&e.warn&&t>e.strike){
    if(distance(pos,e.warn.position)<7)damage(40);
    sparks(e.warn.position,35);e.warn.removeFromParent();e.warn=null;
   }
   if(t<e.next||d>(melee?2.4:18))return;
   if(e===boss){
    e.warn=circle(pos,7,red);e.strike=t+1.65;e.next=t+4;announce('⚠ 机甲轰击 · 撤离红圈');
   }else{
    const burst=type==='rifle'||type==='captain';
    e.burst=(e.burst||0)+1;e.next=t+(burst&&e.burst%3 ? .21 : 2.25);
    if(!melee)beam(p.clone().add(V(0,1.2,0)),V(pos.x,1,pos.z),red,.032);
    damage(melee?9:burst?2:4);
   }
  }
  function choose(id){
   chosen.push(id);
   if(id<4)weapon=id;
   if(id===4)rate*=.68;
   if(id===5){capacity*=2;ammo=capacity;pierce++}
   if(id===6)agility=1.35;
   if(id===7){hp=100;shield+=80}
   if(id===8){
    cat=group();cat.position.copy(pos);cat.position.y=0;
    box(cat,0xff9335,0,.42,0,.46,.48,.88);
    box(cat,gold,0,.75,.39,.61,.53,.5);
    box(cat,blue,0,.8,.66,.64,.17,.07,true);
    for(const i of [-1,1]){
     box(cat,gold,i*.21,1.05,.38,.13,.24,.14);
     for(const j of [-1,1])box(cat,ink,i*.17,.18,j*.31,.13,.31,.12);
    }
    box(cat,gold,0,.68,-.45,.1,.59,.12);
   }
   if(id===9){
    const p=doors().sort((a,b)=>distance(a,pos)-distance(b,pos))[0];
    drop=box(root,gold,p.x,11,p.z,.48,22,.48,true);
    box(root,gold,p.x,.52,p.z,1,.95,1).name='crate';
   }
   if(id===10)armor=2;
   advance();
  }
  function upgrade(){
   paused=true;fire=false;audio?.suspend();modal.hidden=false;
   modal.innerHTML='<small>WAVE 0'+wave+'　 /　 街区突围</small><h2>波次击退 · 三选一强化</h2><div id="rCards"></div>';
   const pool=cards.map((_,i)=>i).filter(i=>!chosen.includes(i));
   for(let n=0;n<3;n++){
    const rarity=i=>[1,1,2,2,0,0,0,0,2,1,2][i];
    const weights=pool.map(i=>Math.pow(.44+wave*.26,rarity(i)));
    let roll=Math.random()*weights.reduce((a,b)=>a+b);
    const [id]=pool.splice(weights.findIndex(w=>(roll-=w)<=0),1);
    const [name,desc,icon]=cards[id],r=rarity(id),btn=document.createElement('button');
    btn.style.setProperty('--tone',['#59caff','#c18aff','#ffce57'][r]);
    btn.innerHTML='<small>0'+(n+1)+'　 /　 '+['普通','稀有','传说'][r]+'</small><b>'+icon+'</b><strong>'+name+'</strong><span>'+desc+'</span><em>选择强化　↗</em>';
    btn.onclick=()=>{if(paused&&!ended)choose(id)};$('rCards').append(btn);
   }
  }
  const score=()=>kills*100+rams*75+wave*250+Math.floor(t)*2;
  function finish(win){
   ended=paused=true;fire=false;engine?.stop();
   const total=score()+(win?5000:0);
   let rows=[],saved=false;
   try{
    rows=[...storage.read(),total].filter(Number.isFinite).sort((a,b)=>b-a).slice(0,10);
    storage.write(rows);saved=true;
   }catch{}
   modal.hidden=false;
   modal.innerHTML=`<h2>${win?'街头传说 · 通关胜利':'被捕 · 战败结算'}</h2>
   <strong>最高通缉 ${'★'.repeat(wave)}　总积分 ${total}</strong>
   <p>击倒 ${kills}　撞飞 ${rams}　用时 ${timeLabel(t)}</p>
   <div>${chosen.map(i=>cards[i][0]).join(' · ')||'初始装备'}</div>
   <p>本地 TOP 10　${saved?rows.map((v,i)=>'#'+(i+1)+' '+v).join('　'):'无法保存'}</p>
   <div><button id="rAgain">再来一局</button> <button id="rBack">返回街区漫游</button></div>`;
   $('rAgain').onclick=()=>{exit();run=start()};$('rBack').onclick=exit;
  }
  let speed=0,smoke=0;
  function step(dt){
   t+=dt;shake=Math.max(0,shake-dt);
   if(roll>0){move(Math.sin(heading())*dt*12,-Math.cos(heading())*dt*12);roll=Math.max(0,roll-dt)}
   speed=distance(pos,last)/dt;
   if(car){
    if(speed>.1)car.g.rotation.y=Math.atan2(last.x-pos.x,last.z-pos.z);
    car.p.set(pos.x,0,pos.z);if(engine)engine.frequency.value=60+speed*4;
    if(car.hp<30&&t>smoke){
     smoke=t+.14;
     const m=box(root,0x45424b,pos.x,1,pos.z,.5,.5,.5);
     effect(m,1,u=>{m.position.y=1+u*3;m.scale.setScalar(.3+u)});
    }
   }
   last.copy(pos);
   if(t>=spawnAt&&(left>0||wave===5)&&targets().length<9){
    if(left<=0)left=4;
    summon();spawnAt=t+2.9;
   }
   if(fire)shoot();
   for(const e of targets())if(e.hp>0)pursue(e,dt);
   if(cat){
    const p=cat.position,e=targets()[0],goal=e?.p||pos;
    cat.lookAt(goal.x,p.y,goal.z);p.lerp(V(goal.x,0,goal.z),Math.min(1,dt*13/(distance(p,goal)||1)));
    p.y=.48*Math.abs(Math.sin(t*7));
    if(e&&distance(p,goal)<1&&t>=(cat.next||0)){hurt(e,52);sparks(p);cat.next=t+.6}
   }
   if(drop&&distance(drop.position,pos)<3){
    blast(drop.position,1000,999);hp=100;drop.removeFromParent();root.getObjectByName('crate')?.removeFromParent();drop=null;
   }
   for(let i=effects.length-1;i>=0;i--){
    const f=effects[i];f.age+=dt;
    if(f.age>=f.duration){f.g.removeFromParent();effects.splice(i,1)}
    f.animate(Math.min(1,f.age/f.duration));
   }
   for(let i=enemies.length-1;i>=0;i--)if(enemies[i].hp<=0)enemies.splice(i,1);
   if(hp<=0||boss?.hp<=0)finish(hp>0);
   else if(!left&&!enemies.length)upgrade();
   hud();
  }
  let lastStats;
  function hud(){
   $('rAlert').hidden=t>alertUntil;
   $('rCar').textContent=car?'下车':'上车';
   $('rHint').textContent=car?(car.hp<30?'⚠ 冒烟！立即下车':'F 下车 · 高速冲撞'):nearby()?'F 上车　·　长按攻击 / 空格　·　R 翻滚':'长按攻击 / 空格　·　R 翻滚';
   const bar=(v,c)=>'<i style="background:linear-gradient(90deg,'+c+' '+v+'%,#394356 '+v+'%)"></i>';
   const stats=`<div><b>${'★'.repeat(wave)}</b><span>${'★'.repeat(5-wave)}</span>　WAVE 0${wave} / 05　 ${timeLabel(t)}</div>
   击倒 ${kills}　撞飞 ${rams}　积分 ${score()}　${car?'耐久 '+Math.ceil(car.hp):(cards[weapon]?.[0]||'手枪')+' '+ammo+'/'+capacity}
   <div>生命 ${Math.max(0,hp)} ${bar(hp,'#39edb1')} 护盾 ${shield} ${bar(Math.min(100,shield),'#46caff')}${car?bar(car.hp,'orange'):''}</div>
   ${boss?'封锁机甲 '+bar(boss.hp/24,'red'):''}${drop?'　◆ 补给 '+Math.round(distance(pos,drop.position))+'m':''}`;
    if(stats!==lastStats)$('rStats').innerHTML=lastStats=stats;
  }
  function pose(){
   hero()?.setStreetPose(!!car,roll?roll/.42*6.28:0);
   hero()?.combat(car?0:3,Math.max(0,next-t)*.16,0);
   gun.visible=!car;gun.position.set(pos.x,0,pos.z);gun.rotation.y=-heading();
   const back=car?8:5;
   camera.position.set(pos.x-back*Math.sin(heading())+shake*Math.random(),car?4.8:2.9,pos.z+back*Math.cos(heading()));
   camera.lookAt(pos.x+5*Math.sin(heading()),1,pos.z-5*Math.cos(heading()));
  }
  advance();hud();
  return {step,pose,get paused(){return paused},get speed(){return car?25:6*agility}};
 }
 return {get active(){return !!run},get paused(){return !!run?.paused},get speed(){return run.speed},
  step:dt=>run.step(dt),pose:()=>run.pose()};
}
