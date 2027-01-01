import {axes,contact,overlap} from './rogue-collision.js';
import * as T from './three.module.js';
import {arsenal} from './rogue-models.js';
import {march} from './battle-soldier.js';

const $=id=>document.getElementById(id);
const cards=[
 ['霰弹枪','五弹扇射，贴脸重创','✹'],
 ['冲锋枪','每秒十发，持续压制','»'],
 ['追踪火箭筒','锁定追兵，爆破半径 6 米','➤'],
 ['激光脉冲枪','光束贯穿整条火线','ϟ'],
 ['射速狂飙','射击间隔缩短 32%','⌁'],
 ['弹匣扩容','强力武器弹量上限 +50%，补满并穿透 +1','▥'],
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
const gold=0xffc341,red=0xff304e,blue=0x26dcff;
const timeLabel=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');

export function createWanted(ctx,storage=scores){
 const {scene,pos,camera,view,distance,lanes,roadRoute,move,doors,hero,heading,enter}=ctx;
 let run;
 const ui=document.createElement('div');
 ui.id='rogue';ui.hidden=true;document.body.append(ui);
 ui.innerHTML=`
 <div id="rStats"><div id="rVitals"></div><button id="rWeapon" title="切换武器 · 1–5"></button></div><div id="rTop"><button id="rFull">全屏</button> <button id="rExit">退出</button></div>
 <div id="rAlert"></div><div id="rHint"></div>
 <div id="rKeys"><button id="rRoll">翻滚</button> <button id="rCar">上车</button> <button id="rFire">攻击</button></div>
 <section id="rModal" hidden></section>`;
 const modal=$('rModal');
 $('rFull').onclick=()=>$('fullscreen').click();
 $('wantedMenu').onclick=()=>{if(!run)run=start()};
 function start(){
  const restore=enter(),events=new AbortController(),assets=new Set(),root=new T.Group();
  scene.add(root);ui.hidden=false;modal.hidden=true;
  document.body.classList.add('battling','wanted');$('map').inert=true;
  const own=a=>{assets.add(a);return a},models=arsenal(own);
  const cube=own(new T.BoxGeometry()),materials=new Map();
  const group=(parent=root)=>{const g=new T.Group();parent.add(g);return g};
  function box(parent,c,x,y,z,w,h,d,lit=false,geometry=cube){
   const key=c+'-'+lit;
   if(!materials.has(key))materials.set(key,own(lit?new T.MeshBasicMaterial({color:c}):new T.MeshLambertMaterial({color:c})));
   const m=new T.Mesh(geometry,materials.get(key));
   m.position.set(x,y,z);m.scale.set(w,h,d);parent.add(m);return m;
  }
  const round=own(new T.SphereGeometry(.5,8,6));
  const column=own(new T.CylinderGeometry(.5,.5,1,12));
  const cars=[],enemies=[],effects=[],chosen=[];
  for(const [x,z] of [[2.45,-3.5],[-2,-51],[2,45],[45,2],[-45,-2]]){
   const g=models.vehicle(false);root.add(g);g.position.set(x,0,z);cars.push({g,p:g.position,hp:100});
  }
  let t=0,wave=0,hp=100,shield=40,kills=0,rams=0,car,cat,drop,boss,weapon=-1,
   rate=1,pierce=0,agility=1,armor=1,roll=0,ready=0,
   fire=false,next=0,shake=0,spawnAt=0,left=0,paused=false,alertUntil=0,ended=false;
  const last=pos.clone(),gun=group();
  let playerFlash,shot=-Infinity;
  function recoil(){
   return ([.42,.13,.48,.36][weapon]??.23)*Math.max(0,1-(t-shot)/(weapon===1?.095:.21))**2;
  }
  function aimGun(){
   const kick=recoil(),m=gun.children[0];
   gun.position.set(pos.x,0,pos.z);gun.rotation.y=-heading();
   m.position.set(.24,1.23+kick*.18,-.52+kick*.52);m.rotation.x=kick*.6;
   flash(playerFlash,t-shot);
  }
  function equip(){
   const m=models.weapon(weapon);m.position.set(.34,1.23,-.65);m.rotation.y=Math.PI;
   gun.clear();gun.add(m);playerFlash=muzzle(m,weapon===3?.74:.6,weapon===3?blue:gold);
  }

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
  function pause(){
   paused=true;fire=false;
   numbers.forEach(n=>n.label.remove());numbers.clear();
   for(const id of ['rAlert','rHint'])$(id).textContent='';
   ui.classList.add('paused');
  }
  function exit(){
   pause();
   events.abort();audio?.close();root.removeFromParent();assets.forEach(a=>a.dispose());
   hero()?.setStreetPose(false,0);hero()?.clearCombat();restore();
   ui.hidden=true;modal.replaceChildren();$('map').inert=false;
   document.body.classList.remove('battling','wanted');run=null;
  }
  function nearby(){return cars.find(c=>c.hp>0&&distance(c.p,pos)<5)}
  const vehicles=()=>cars.concat(enemies.filter(e=>e.type==='car')).filter(c=>c.hp>0);
  const radius=e=>e===boss?1.8:e?.type==='captain'?.66:.52;
  const grounded=e=>e.hp>0&&e.type!=='car'&&!e.flight;
  function safeSide(c,side=1){
   const [right,back]=axes(c);
   for(const offset of [3.15,3.5,4,5])for(const sign of [side,-side])for(const z of [0,1,-1,2,-2,3,-3]){
    const p=c.p.clone().addScaledVector(right,sign*offset).addScaledVector(back,z);
    if(!lanes(p).length||vehicles().some(v=>contact(v,p,.56)))continue;
    if(c!==car&&distance(p,pos)<1.2)continue;
    if(!enemies.some(e=>grounded(e)&&distance(e.p,p)<radius(e)+.55))return p;
   }
  }
  let boarding,impulse=V();
  function board(){
   if(paused)return;
   if(car){
    const p=safeSide(car);
    if(!p&&car.hp>0)return announce('车侧受阻，请驶至空旷处');
    engine?.stop();engine=null;
    if(p){pos.x=p.x;pos.z=p.z}
    car=null;boarding=null;last.copy(pos);
   }else if((car=nearby())){
    boarding={from:pos.clone(),time:t};roll=0;impulse.setScalar(0);
    engine=tone(65,65,600,.09);
   }else announce('靠近橙色改装车');
  }
  function separate(p,r,list){
   for(let i=0;i<6;i++){
    let clear=true;
    for(const c of list){
     const push=contact(c,p,r);
     if(!push)continue;
     clear=false;
     const q=p.clone().add(push);
     if(!lanes(q).length)return false;
     p.copy(q);
    }
    if(clear)return true;
   }
   return !list.some(c=>contact(c,p,r));
  }
  // Move in short steps. Roll back a blocked substep if it would pin a pedestrian.
  function drive(c,goal,yaw,dt){
   const others=vehicles().filter(v=>v!==c);
   const walkers=enemies.filter(grounded).map(e=>({p:e.p,r:radius(e),e}));
   if(!car)walkers.push({p:pos,r:.52});
   const turn=T.MathUtils.clamp(Math.atan2(Math.sin(yaw-c.g.rotation.y),Math.cos(yaw-c.g.rotation.y)),-dt*5,dt*5);
   const delta=goal.clone().sub(c.p);delta.y=0;
   const steps=Math.max(1,Math.ceil((delta.length()+3*Math.abs(turn))/.32));
   delta.divideScalar(steps);
   for(let i=0;i<steps;i++){
    const old=c.p.clone(),angle=c.g.rotation.y;
    let rebound=false;
    c.p.add(delta);c.g.rotation.y+=turn/steps;
    for(const v of others){
     const push=overlap(c,v);
     if(!push)continue;
     if(c===car&&v.type==='car'&&speed>9&&t>=(v.hit||0)){
      v.hit=t+.85;hurt(v,165*armor);shake=.24;tone(145,30,.22,.24);
      rebound=true;push.setLength(push.length()+.48);damage(5);
      if(!car)return;
     }
     if(v===car||v.hp>0)c.p.sub(push);
     if(c.type==='car'&&v===car)strike(c);
    }
    const moved=[];
    let blocked=!lanes(c.p).length||others.some(v=>v.hp>0&&overlap(c,v));
    for(const {p,r,e} of walkers){
     if(blocked||e&&!grounded(e)||!contact(c,p,r))continue;
     if(e&&c===car&&speed>9&&t>=(e.hit||0)){
      e.hit=t+1.1;hurt(e,165*armor,true);if(armor>1)blast(p,5,100);damage(5);
      if(!car)return;
      continue;
     }
     if(!e)strike(c);
     moved.push([p,p.clone()]);
     blocked=!separate(p,r,[c,...others]);
    }
    if(blocked){
     c.p.copy(old);c.g.rotation.y=angle;
     for(const [p,start] of moved)p.copy(start);
     break;
    }
    if(rebound)break;
   }
  }
  function dodge(){if(!paused&&!car&&t>=ready){roll=.42;ready=t+(agility>1?1:2)}}
  listen($('rCar'),'click',board);listen($('rRoll'),'click',dodge);
  listen($('rExit'),'click',exit);
  listen(window,'keydown',e=>{
   if(e.repeat||paused)return;
   if(e.code==='KeyF')board();
   if(e.code==='KeyQ')dodge();
   if(e.code==='KeyR')reload();
   if(/^Digit[1-5]$/.test(e.code))select(Number(e.code.slice(-1))-1);
   if(e.code==='Space'){e.preventDefault();fire=true;shoot()}
  });
  listen(window,'keyup',e=>{if(e.code==='Space')fire=false});
  let pointer;
  for(const el of [view,$('rFire')])listen(el,'pointerdown',e=>{
   if(paused||el===view&&e.pointerType==='touch')return;
   pointer=e.pointerId;fire=true;shoot();
  });
  for(const name of ['pointerup','pointercancel'])listen(window,name,e=>{if(pointer===e.pointerId)fire=false});
  listen(window,'blur',()=>fire=false);

  function effect(g,duration,animate){
   effects.push({g,duration,age:0,animate});
  }
  function sparks(p,n=10){
   for(let i=0;i<n;i++){
    const m=box(root,i%2?gold:red,p.x,.9,p.z,.08,.08,.28,true,round);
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
  // Shared additive halo for the light bar, tracers and muzzle flashes.
  const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
  const paint=canvas.getContext('2d'),gradient=paint.createRadialGradient(32,32,0,32,32,32);
  gradient.addColorStop(0,'white');gradient.addColorStop(1,'transparent');
  paint.fillStyle=gradient;paint.fillRect(0,0,64,64);
  const glowMap=own(new T.CanvasTexture(canvas)),glows=new Map();
  function glow(parent,color,size){
   if(!glows.has(color))glows.set(color,own(new T.SpriteMaterial({map:glowMap,color,blending:T.AdditiveBlending,depthWrite:false})));
   const s=new T.Sprite(glows.get(color));s.scale.setScalar(size);parent.add(s);return s;
  }
  function muzzle(parent,z,color){
   const m=group(parent);m.position.z=z;m.visible=false;
   box(m,color,0,0,.1,.26,.26,.53,true,round);
   box(m,0xffffdb,0,0,.14,.58,.045,.07,true);
   box(m,0xffffdb,0,0,.14,.045,.58,.07,true);
   glow(m,color,1.1);return m;
  }
  function flash(m,age){
   m.visible=age<.105;
   m.scale.setScalar(Math.max(.01,1.45-11*age));
  }
  function tracer(a,b,hostile=0){
   const g=group(),color=hostile?0xff4017:gold;
   g.position.copy(a);g.lookAt(b);
   box(g,0xfff8bc,0,0,0,.135,.135,.32,true,round);
   glow(g,color,.62);
   const tail=box(g,color,0,0,0,.077,.077,1,true);
   const length=a.distanceTo(b),duration=Math.max(.08,length/(hostile?19:88));
   effect(g,duration,u=>{
    const old=g.position.clone();g.position.lerpVectors(a,b,u);
    tail.scale.z=Math.min(hostile?2:3.8,u*length);tail.position.z=-tail.scale.z/2;
    if(!hostile)return;
    const segment=g.position.clone().sub(old);
    const aim=V(pos.x,1,pos.z).sub(old);
    const fraction=T.MathUtils.clamp(aim.dot(segment)/(segment.lengthSq()||1),0,1);
    if(aim.addScaledVector(segment,-fraction).length()<(car?1.55:.62)){
     damage(hostile);g.removeFromParent();return true;
    }
   });
  }
  const white=own(new T.MeshBasicMaterial({color:0xffffff}));
  function tint(e,on){
   for(const [m,original] of e.surfaces)m.material=on?white:original;
  }
  const numbers=new Set();
  function number(p,d,shielded){
   if(paused)return;
   const label=document.createElement('strong');
   label.textContent='−'+d;label.style.cssText='position:absolute;pointer-events:none;font:bold 23px sans-serif;text-shadow:0 2px 4px black;color:'+(shielded?'#62edff':d>50?'#ffbe38':'white');
   ui.append(label);numbers.add({label,p:p.clone(),start:t,x:Math.random()*40-20});
  }
  function smokeAt(p,y=1.35){
   const m=box(root,0x28252b,p.x,y,p.z,.4,.4,.4,false,round);
   effect(m,1,u=>{m.position.y=y+u*3;m.position.x=p.x+u*.7;m.scale.setScalar(.4+Math.sin(u*Math.PI))});
  }
  let bounty=0;
  function destroy(e){
   bounty+=350;shake=.48;tone(115,22,.65,.34);announce('装甲警车击毁 +350');
   const ring=circle(e.p,1,0xff6423);
   effect(ring,.55,u=>ring.scale.setScalar(1+6*u));sparks(e.p,34);
   for(let i=0;i<8;i++){
    const m=box(root,i%2?gold:0xff4815,e.p.x+Math.sin(i),1,e.p.z+Math.cos(i),1,1,1,true,round);
    effect(m,.45+i*.035,u=>{m.position.y=1+u*2;m.scale.setScalar(.1+2.5*Math.sin(u*Math.PI))});
   }
  }
  function fall(e){
   e.bar.visible=false;e.g.contact.visible=false;
   const fade=new Map();
   effect(e.g,.65,u=>{
    e.g.rotation.x=-1.53*Math.min(1,(u*1.55)**2);
    e.p.y=.22*u;
    if(u<.16)return;
    for(const [m,original] of e.surfaces){
     if(!fade.has(original)){
      const mat=own(original.clone());mat.transparent=true;fade.set(original,mat);
     }
     m.material=fade.get(original);m.material.opacity=Math.min(1,(1-u)*3);
    }
    if(u===1)fade.forEach(m=>{m.dispose();assets.delete(m)});
   });
  }
  function hurt(e,d,ram=false){
   if(e.hp<=0)return;
   const absorbed=Math.min(d,e.armor||0);
   e.armor-=absorbed;e.hp-=d-absorbed;
   tint(e,true);e.flash=t+.11;
   number(e.p,d,absorbed>0);sparks(e.p,e.type==='car'?16:6);tone(absorbed?1920:1330,680,.07,.09);
   if(ram){
    rams++;shake=.34;sparks(e.p);tone(160,32,.25,.24);
    const start=e.p.clone(),dir=car.p.clone().sub(last).setY(0).normalize();
    if(!dir.lengthSq())dir.copy(axes(car)[1]).negate();
    e.flight=.74;
    if(e.g.contact)e.g.contact.visible=false;
    effect(e.g,.74,u=>{
     e.p.copy(start).addScaledVector(dir,8*u);e.p.y=16*u*(1-u);e.g.rotation.x=u*6.28;
     if(u>=1&&e.g.contact)e.g.contact.visible=true;
     if(u>=1&&e.hp>0){
      e.flight=0;e.g.rotation.x=0;
      if(!lanes(e.p).length||!separate(e.p,radius(e),vehicles())){
       e.p.copy(start);separate(e.p,radius(e),vehicles());
      }
      root.add(e.g);
     }
    });
   }
   if(e.hp<=0){kills++;
    if(e.type==='car'||e.unit&&Math.random()<.5)dropAmmo(e.p,e.type==='car');
    if(e.type==='car')destroy(e);
    if(!e.flight){if(e.unit)fall(e);else e.g.removeFromParent()}
    e.warn?.removeFromParent();sparks(e.p,5)}
  }
  function targets(p=pos){return enemies.filter(e=>e.hp>0).sort((a,b)=>distance(a.p,p)-distance(b.p,p))}
  const weapons=[
   {name:'手枪',ammo:12,max:12,open:true},
   ...[[18,24],[50,80],[6,10],[18,26]].map(([ammo,max],i)=>({name:cards[i][0],ammo,max,open:false}))
  ];
  const packs=new Set(),reloadTime=1.1;
  let reloadEnd=0;
  function reload(){
   if(paused||car||weapon!==-1||reloadEnd||weapons[0].ammo===12)return;
   reloadEnd=t+reloadTime;tone(550,95,.19,.12);
  }
  function select(slot){
   const item=weapons[slot];
   if(paused||!item?.open||weapon===slot-1)return;
   if(slot&&!item.ammo)return announce('弹药不足 · 击倒敌兵拾取弹药包');
   weapon=slot-1;shot=-Infinity;equip();
   if(!slot&&!item.ammo)reload();
   hud();
  }
  listen($('rWeapon'),'click',()=>{
   for(let i=1;i<weapons.length;i++){
    const slot=(weapon+1+i)%weapons.length;
    if(weapons[slot].open&&(!slot||weapons[slot].ammo))return select(slot);
   }
   announce('暂无其他可用武器');
  });
  function dropAmmo(p,large){
   const base=circle(p,large?1.35:1,0x4affac),box=models.ammoBox();
   root.add(box);box.position.copy(p);box.position.y=.85;
   if(large)box.scale.setScalar(1.4);
   glow(box,0x36ff99,2.2);
   packs.add({base,box,large});
  }
  function supplies(dt){
   if(reloadEnd&&t>=reloadEnd){
    weapons[0].ammo=12;reloadEnd=0;tone(170,740,.12,.1);
   }
   for(const pack of packs){
    const {base,box,large}=pack;
    box.rotation.y+=dt*2;box.position.y=.89+.14*Math.sin(t*4);
    if(distance(base.position,pos)>(car?3.6:2.2))continue;
    let used=false;
    for(const item of weapons.slice(1)){
     if(!item.open||item.ammo>=item.max)continue;
     item.ammo=Math.min(item.max,item.ammo+Math.ceil(item.max*(large?.5:.2)));used=true;
    }
    if(!used)continue;
    base.removeFromParent();box.removeFromParent();packs.delete(pack);
    announce(large?'+弹药 · 大型子弹箱':'+弹药');tone(650,1550,.26,.14);
   }
  }
  function shoot(){
   if(paused||car||t<next||weapon===-1&&reloadEnd)return;
   const item=weapons[weapon+1];
   item.ammo--;
   fireRound();
   if(!item.ammo){
    if(weapon===-1)reload();
    else{
     next=Math.min(next,t+.24*rate);select(0);
     announce('弹药耗尽，已切回手枪 · 击倒敌兵拾取弹药包');
    }
   }
  }
  function fireRound(){
   shot=t;aimGun();
   const a=playerFlash.getWorldPosition(V()),target=targets().find(e=>distance(e.p,pos)<42);
   const b=target?target.p.clone().add(V(0,1,0)):a.clone().add(V(Math.sin(heading()),0,-Math.cos(heading())).multiplyScalar(30));
   const dir=b.clone().sub(a).normalize();

   next=t+([.56,.1,.72,.35][weapon]??.24)*rate;
   tone(290,44,.095,.11);
   if(weapon===2){
    const rocket=models.rocket();rocket.position.copy(a);rocket.lookAt(b);root.add(rocket);
    glow(rocket,gold,.85);
    let trail=0;
    effect(rocket,.38,u=>{
     rocket.position.lerpVectors(a,target?.p||b,u);
     if(u>trail){trail=u+.09;smokeAt(rocket.position.clone(),rocket.position.y)}
     if(u===1)blast(rocket.position,6,115);
    });
    return;
   }
   for(let i=weapon===0?-2:0;i<=(weapon===0?2:0);i++){
    const ray=dir.clone().applyAxisAngle(V(0,1,0),i*.105);
    let remaining=weapon===3?Infinity:1+pierce,length=42;
    for(const e of targets()){
     const delta=e.p.clone().add(V(0,1,0)).sub(a),along=delta.dot(ray);
     if(along<0||along>42||delta.addScaledVector(ray,-along).length()>(e===boss?2:e.type==='car'?1.4:.82))continue;
     hurt(e,[37,23,0,82][weapon]??38);sparks(e.p,3);
     if(--remaining===0){length=along;break}
    }
    const end=a.clone().addScaledVector(ray,length);
    if(weapon===3){beam(a,end,blue,.16);beam(a.clone().add(V(0,.078,0)),end.clone().add(V(0,.078,0)),0xffffff,.06)}
    else tracer(a,end);
   }
  }
  function spawn(type,point){
   const unit=['drone','car','boss'].includes(type)?null:models.soldier(type);
   const g=unit?.body||(type==='car'?models.vehicle(true):models[type]());
   root.add(g);
   const p=g.position;
   const index=enemies.length;
   for(let i=0;i<24;i++){
    const a=heading()+(i?i*Math.PI/4:0),r=index<4?10+index*4:22+Math.random()*9;
    const side=[-.8,2.4,-2,0][index%4];
    p.set(pos.x+r*Math.sin(a)+side*Math.cos(a),0,pos.z-r*Math.cos(a)+side*Math.sin(a));
    if(lanes(p).length)break;
   }
   const max={patrol:76,rifle:110,heavy:240,drone:65,car:420,captain:190,boss:2400}[type];
   const e={g,p,type,unit,hp:max,max,next:t+2,flight:0};
   if(point)p.copy(point);
   if(type==='car'){
    g.rotation.y=Math.atan2(p.x-pos.x,p.z-pos.z);
    for(let i=0;i<16&& (vehicles().some(v=>overlap(v,e))||enemies.some(v=>grounded(v)&&contact(e,v.p,radius(v))));i++){
     p.addScaledVector(axes(e)[1],3);
    }
    if(!lanes(p).length||vehicles().some(v=>overlap(v,e))||enemies.some(v=>grounded(v)&&contact(e,v.p,radius(v)))){
     g.removeFromParent();return spawn('rifle');
    }
   }else separate(p,type==='boss'?1.8:radius(e),vehicles());
   e.surfaces=[];e.shot=-Infinity;e.flash=0;e.armor=0;
   g.traverse(m=>{if(m.isMesh&&m!==g.contact)e.surfaces.push([m,m.material])});
   if(unit)e.muzzle=muzzle(unit.gun,type==='captain'?.74:.6,0xff4917);
   enemies.push(e);
   if(type==='boss')boss=e;
   if(type==="car")return police(e);
   e.bar=box(g,red,0,type==='boss'?5:2.13,0,1,.075,.075,true);
  }
  const waves=[[],['patrol'],['rifle','patrol'],['heavy','drone'],['heavy','captain','rifle'],['captain','drone','heavy','rifle']];
  function summon(){
   const types=waves[wave];
   spawn(wave>=2&&left===9+wave*3?'car':types[left%types.length]);
   left--;
  }
  function advance(){
   ui.classList.remove('paused');wave++;audio?.resume();paused=false;modal.hidden=true;left=10+wave*3;spawnAt=t+2;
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
  function police(e){
   const {g}=e;
   e.armor=120;e.charge=t+1;e.deploy=t+2;e.smoke=0;e.burst=0;
   e.bar=group(g);e.bar.position.y=2.7;
   box(e.bar,0x101626,0,0,0,3.3,.45,.06,true);
   e.health=box(e.bar,red,0,-.09,.05,3.1,.125,.04,true);
   e.shield=box(e.bar,blue,0,.09,.05,3.1,.125,.04,true);
   for(let i=-2;i<=2;i++)box(e.bar,0x101626,i*.52,.09,.085,.04,.15,.02,true);
   e.lights=[-1,1].map(side=>{
    const lamp=group(g),color=side<0?red:0x167aff;
    lamp.position.set(side*.34,1.76,.14);
    box(lamp,color,0,0,0,.68,.22,.4,true,round);glow(lamp,color,2.2);
    return lamp;
   });
   e.window=group(g);e.window.position.set(.94,1.27,-.46);
   e.muzzle=muzzle(e.window,0,0xff531b);
  }
  function strike(e){
   if(!(e.rush>t))return;
   e.rush=0;e.rest=t+2;shake=.26;
   if(!roll){damage(22);impulse.copy(e.dir).multiplyScalar(15);sparks(pos)}
  }
  function chase(e,d,dt){
   const {p,g}=e;
   e.lights.forEach((m,i)=>m.visible=(Math.floor(t*13)%2===i));
   if(e.hp<210&&t>=e.smoke){
    smokeAt(p);e.smoke=t+(e.hp<105?.09:.22);if(e.hp<105)sparks(p,3);
   }
   if(t>=e.deploy&&d<21){
    const point=safeSide(e,e.recruits?-1:1);
    if(point){
     spawn(e.recruits?'rifle':'patrol',point);e.deploy=e.recruits?Infinity:t+.35;
     e.recruits=true;announce('⚠ 警车放下增援！');tone(670,980,.24,.1);
    }
   }
   if(e.warn){
    if(t<e.go)return;
    e.warn.removeFromParent();e.warn=null;e.rush=t+.62;e.rest=t+2.5;
   }
   const rushing=e.rush>t;
   if(!rushing&&t>=e.charge&&d<=15&&d>3){
    e.dir=V(pos.x-p.x,0,pos.z-p.z).normalize();
    e.warn=group();e.warn.position.copy(p);e.warn.lookAt(p.clone().add(e.dir));
    for(const x of [-1,0,1])box(e.warn,red,x,.19,8,.12,.04,16,true);
    e.go=t+.95;e.charge=t+5;tone(480,1250,.42,.2);tone(960,450,.76,.12);
    announce('⚠ 警车冲撞 · 横向闪避');return;
   }
   if(rushing||d>8&&!(t<e.rest)){
    const goal=roadRoute(p,pos)?.[0]||pos;
    const dir=rushing?e.dir:V(goal.x-p.x,0,goal.z-p.z).normalize();
    drive(e,p.clone().addScaledVector(dir,dt*(rushing?26:15)),Math.atan2(-dir.x,-dir.z),dt);
   }else if(t>=e.next&&d<24){
    e.window.lookAt(pos.x,1,pos.z);
    enemyShot(e,3);e.next=t+(++e.burst%3?.17:1.9);
   }
  }
  function enemyShot(e,d){
   e.shot=t;flash(e.muzzle,0);tone(205,60,.07,.055);
   tracer(e.muzzle.getWorldPosition(V()),V(pos.x,1,pos.z),d);
  }
  function pursue(e,dt){
   const {type,p,g,unit}=e;
   if(e.flash&&t>=e.flash){tint(e,false);e.flash=0}
   if(e.flight)return;
   const d=distance(p,pos);
   if(e.muzzle)flash(e.muzzle,t-e.shot);
   if(d>52&&!e.warn){
    for(const a of [0,Math.PI/2,Math.PI,-Math.PI/2]){
     const q=V(pos.x+24*Math.sin(a),0,pos.z-24*Math.cos(a));
     if(!lanes(q).length)continue;
     if(type==='car'){
      const candidate={p:q,g};
      if(vehicles().some(v=>v!==e&&overlap(candidate,v))||enemies.some(v=>grounded(v)&&contact(candidate,v.p,radius(v))))continue;
     }else if(!separate(q,radius(e),vehicles()))continue;
     p.copy(q);return;
    }
   }
   if(type==='car')return chase(e,d,dt);
   const melee=type==='drone',pace=melee?9:type==='heavy'?2.6:3.65;
   const walking=!e.flash&&d>(melee?1.4:type==='patrol'?3:type==='heavy'?5:10);
   const aim=walking&&!melee?(roadRoute(p,pos)?.[0]||pos):pos;
   const angle=Math.atan2(aim.x-p.x,aim.z-p.z);
   g.rotation.y=d<19?Math.atan2(pos.x-p.x,pos.z-p.z):angle;
   if(walking){
    const stride=Math.min(distance(p,aim),dt*pace),old=p.clone();
    p.x+=Math.sin(angle)*stride;p.z+=Math.cos(angle)*stride;
    if(!lanes(p).length||!separate(p,radius(e),vehicles()))p.copy(old);
   }
   if(melee)for(const part of g.children)if(part.name==='rotor')part.rotation.y+=dt*62;
   if(unit){
    const speed=walking?pace:0;
    if(walking)march(unit,speed,dt);
    else{
     p.y=0;
     for(const l of unit.limbs){l.pivot.rotation.set(0,0,0);l.joint.rotation.set(l.arm?-.42:0,0,0)}
    }
    const aimWeight=T.MathUtils.clamp((21-d)/3,0,1);
    unit.grip(aimWeight,Math.max(0,1-(t-e.shot)/.18)**2,Math.max(0,(e.flash-t)/.11),speed);
   }
   if(e===boss&&e.warn&&t>e.strike){
    if(distance(pos,e.warn.position)<7)damage(40);
    sparks(e.warn.position,35);e.warn.removeFromParent();e.warn=null;
   }
   if(e.flash||t<e.next||d>(melee?2.4:18))return;
   if(e===boss){
    e.warn=circle(pos,7,red);e.strike=t+1.65;e.next=t+4;announce('⚠ 机甲轰击 · 撤离红圈');
   }else{
    const burst=type==='rifle'||type==='captain';
    e.burst=(e.burst||0)+1;e.next=t+(burst&&e.burst%3 ? .21 : 2.25);
    if(melee)damage(9);else enemyShot(e,type==='heavy'?6:burst?2:4);
   }
  }
  function choose(id){
   chosen.push(id);
   if(id<4){weapons[id+1].open=true;weapon=id;equip()}
   if(id===4)rate*=.68;
   if(id===5){for(const w of weapons.slice(1))w.ammo=w.max=Math.ceil(w.max*1.5);pierce++}
   if(id===6)agility=1.35;
   if(id===7){hp=100;shield+=80}
   if(id===8){
    cat=models.cat();root.add(cat);cat.position.copy(pos);cat.position.y=0;
   }
   if(id===9){
    const p=doors().sort((a,b)=>distance(a,pos)-distance(b,pos))[0];
    drop=box(root,gold,p.x,11,p.z,.48,22,.48,true,column);
    const crate=models.crate();crate.position.set(p.x,0,p.z);crate.name='crate';root.add(crate);
   }
   if(id===10)armor=2;
   advance();
  }
  function upgrade(){
   pause();audio?.suspend();modal.hidden=false;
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
  const score=()=>bounty+kills*100+rams*75+wave*250+Math.floor(t)*2;
  function finish(win){
   ended=true;pause();engine?.stop();
   if(win)for(const f of [261.63,329.63,392,523.25])tone(f,f,1.45,.12);
   else tone(130,31,1.65,.32);
   const total=score()+(win?5000:0);
   const grade=win?(total>=14500&&t<=300&&hp>=40?'S':'A'):total>=9000&&wave===5?'A':'B';
   const result={won:win,score:total,stars:wave,kills,rams,elapsedMs:Math.max(1,Math.round(t*1000)),grade};
   const local={...result,name:'本机玩家',guest:true};
   let rows=[local],saved=false;
   try{
    const old=storage.read().map(v=>typeof v==='number'?{score:v,name:'历史记录',guest:true}:v)
     .filter(v=>Number.isFinite(v?.score));
    rows=rows.concat(old).sort((a,b)=>Number(!!b.won)-Number(!!a.won)||b.score-a.score||
     (a.elapsedMs??Infinity)-(b.elapsedMs??Infinity)).slice(0,10);
    storage.write(rows);saved=true;
   }catch{}
   modal.hidden=false;
   modal.innerHTML=`<div class="rResult ${win?'passed':'wasted'}">
    <h2>${win?'MISSION PASSED':'WASTED'}</h2>
    <div class="rSubtitle">${win?'街头传说 · 通关胜利':'通缉落网 · 战败结算'}</div>
    <div class="rPanel" id="rSummary">
     <div class="rValues">
      <div>最高通缉星级<strong>${'★'.repeat(wave)}</strong></div>
      <div>击倒数<strong>${kills}</strong></div>
      <div>撞飞数<strong>${rams}</strong></div>
      <div>${win?'通关用时':'生存用时'}<strong>${timeLabel(t)}</strong></div>
      <div>总积分<strong>${total.toLocaleString('zh-CN')}</strong></div>
     </div>
     <div class="rGrade"><strong>${grade}</strong>综合评级</div>
    </div>
    <div class="rPanel" id="rRanking" hidden>
     <div id="rSource" role="status"></div>
     <div class="battleBoard" id="rBoard"></div>
    </div>
    <div class="rActions"><button id="rAgain">再来一局</button><button id="rRank">查看排行榜</button><button id="rBack">返回街区漫游</button></div>
   </div>`;
   $('rAgain').onclick=()=>{exit();run=start()};$('rBack').onclick=exit;
   const board=$('rBoard'),source=$('rSource'),rank=$('rRank');
   function render(list,title){
    if(events.signal.aborted)return;
    source.textContent=title;
    board.replaceChildren();
    for(const [i,u] of list.entries()){
     const line=document.createElement('div');
     line.innerHTML='<b></b><span class="fighter"><span class="face"></span><span></span></span><span class="placement"></span><time></time><strong></strong>';
     const [badge,fighter,label,clock,points]=line.children;
     badge.textContent=i+1;
     const [icon,name]=fighter.children;
     name.textContent=u.name||u.handle||'游客';
     icon.textContent=u.guest?'客':Array.from(name.textContent)[0];
     if(!u.guest&&u.avatar_url){
      const img=new Image();img.alt='';img.onerror=()=>img.remove();
      img.avatarUrl=u.avatar_url;img.portraitHost=icon;ctx.showPortrait(img);
     }
     label.textContent=u.grade||'—';
     clock.textContent=u.elapsedMs?timeLabel(u.elapsedMs/1000):'—';
     points.textContent=u.score;
     board.append(line);
    }
   }
   const fallback=()=>render(rows,saved?'本地排行榜 · TOP 10':'本地排行榜 · 无法保存');
   async function online(request){
    try{
     const {leaders}=await request;
     if(!Array.isArray(leaders)||!leaders.length||!leaders.every(u=>Number.isFinite(u?.score)&&
       u.elapsedMs>0&&typeof u.name==='string'&&['S','A','B'].includes(u.grade)))throw Error();
     render(leaders.slice(0,10),'街区排行榜 · TOP 10');
    }catch{fallback()}
   }
   if(ctx.submitRogue){
    source.textContent='正在读取排行榜…';
    const timer=setTimeout(fallback,4500);
    online(ctx.submitRogue(result)).finally(()=>clearTimeout(timer));
   }else fallback();
   rank.onclick=()=>{
    const open=$('rRanking').hidden;
    $('rRanking').hidden=!open;$('rSummary').hidden=open;
    rank.textContent=open?'返回战绩':'查看排行榜';
    if(open&&ctx.fetchRogue&&board.childElementCount)online(ctx.fetchRogue());
   };
  }
  let speed=0,smoke=0;
  function step(dt){
   if(paused)return;
   t+=dt;shake=Math.max(0,shake-dt);
   if(roll>0){move(Math.sin(heading())*dt*12,-Math.cos(heading())*dt*12);roll=Math.max(0,roll-dt)}
   if(boarding){
    const u=Math.min(1,(t-boarding.time)/.24);
    pos.x=T.MathUtils.lerp(boarding.from.x,car.p.x,u*u*(3-2*u));
    pos.z=T.MathUtils.lerp(boarding.from.z,car.p.z,u*u*(3-2*u));
    if(u===1)boarding=null;
    speed=0;
   }else if(car){
    speed=distance(pos,last)/(dt||1);
    if(speed>.1)drive(car,pos,Math.atan2(last.x-pos.x,last.z-pos.z),dt);
    if(car){pos.x=car.p.x;pos.z=car.p.z}
    if(engine)engine.frequency.value=60+speed*4;
   }else{
    move(impulse.x*dt,impulse.z*dt);impulse.multiplyScalar(Math.exp(-6*dt));
    const delta=pos.clone().sub(last),steps=Math.max(1,Math.ceil(delta.length()/.32));
    const list=vehicles();
    pos.copy(last);
    for(let i=0;i<steps;i++){
     const p=pos.clone().addScaledVector(delta,1/steps);
     if(!lanes(p).length||!separate(p,.52,list))break;
     pos.copy(p);
    }
   }
   if(car&&car.hp<30&&t>smoke){smoke=t+.14;smokeAt(car.p.clone())}
   if(t>=spawnAt&&(left>0||wave===5)&&targets().length<9){
    if(left<=0)left=4;
    summon();spawnAt=t+2.9;
   }
   supplies(dt);
   if(fire)shoot();
   for(const e of targets())if(e.hp>0)pursue(e,dt);
   if(cat){
    const p=cat.position,e=targets()[0],goal=e?.p||pos;
    cat.getObjectByName("tail").rotation.y=Math.sin(t*5)*.55;
    cat.lookAt(goal.x,p.y,goal.z);p.lerp(V(goal.x,0,goal.z),Math.min(1,dt*13/(distance(p,goal)||1)));
    p.y=.48*Math.abs(Math.sin(t*7));
    cat.contact.position.y=.018-p.y;
    if(e&&distance(p,goal)<1&&t>=(cat.next||0)){hurt(e,52);sparks(p);cat.next=t+.6}
   }
   if(drop&&distance(drop.position,pos)<3){
    blast(drop.position,1000,999);hp=100;drop.removeFromParent();root.getObjectByName('crate')?.removeFromParent();drop=null;
   }
   for(let i=effects.length-1;i>=0;i--){
    const f=effects[i];f.age+=dt;
    if(f.age>=f.duration)f.g.removeFromParent();
    const done=f.animate(Math.min(1,f.age/f.duration));
    if(done===true||f.age>=f.duration)effects.splice(i,1);
   }
   for(let i=enemies.length-1;i>=0;i--)if(enemies[i].hp<=0)enemies.splice(i,1);
   last.copy(pos);
   if(hp<=0||boss?.hp<=0)finish(hp>0);
   else if(!left&&!enemies.length&&!effects.some(f=>f.g.contact))upgrade();
   hud();
  }
  let lastStats;
  function hud(){
   if(paused)return;
   const item=weapons[weapon+1];
   const loading=weapon===-1&&reloadEnd;
   const button=$('rWeapon');
   const caption=item.name+' '+item.ammo+'/'+item.max+(weapon===-1?' ∞':'')+(loading?' · 换弹中…':'　⇄');
   if(button.textContent!==caption)button.textContent=caption;
   button.style.setProperty('--loaded',loading?(100*(1-(reloadEnd-t)/reloadTime))+'%':'0%');
   $('rAlert').hidden=t>alertUntil;
   $('rHint').classList.toggle('driving',!!car);
   $('rCar').textContent=car?'下车':'上车';
   $('rHint').textContent=car?(car.hp<30?'⚠ 冒烟！立即下车':'F 下车 · 高速冲撞'):
    (nearby()?'F 上车 · ':'')+'空格 / 长按攻击 · Q 翻滚 · R 换弹 · 1–5 切枪';
   const bar=(v,c)=>'<i style="background:linear-gradient(90deg,'+c+' '+v+'%,#394356 '+v+'%)"></i>';
   const stats=`<div><b>${'★'.repeat(wave)}</b><span>${'★'.repeat(5-wave)}</span>　WAVE 0${wave} / 05　 ${timeLabel(t)}</div>
   击倒 ${kills}　撞飞 ${rams}　积分 ${score()}　${car?'耐久 '+Math.ceil(car.hp):''}
   <div>生命 ${Math.max(0,hp)} ${bar(hp,'#39edb1')} 护盾 ${shield} ${bar(Math.min(100,shield),'#46caff')}${car?bar(car.hp,'orange'):''}</div>
   ${boss?'封锁机甲 '+bar(boss.hp/24,'red'):''}${drop?'　◆ 补给 '+Math.round(distance(pos,drop.position))+'m':''}`;
    if(stats!==lastStats)$('rVitals').innerHTML=lastStats=stats;
  }
  function pose(){
   hero()?.setStreetPose(!!car&&!boarding,roll?roll/.42*6.28:0);
   hero()?.combat(car?0:weapon<0?1:3,recoil(),0);
   gun.visible=!car;aimGun();
   const back=car?8:5;
   camera.position.set(pos.x-back*Math.sin(heading())+shake*Math.random(),(car?4.8:2.9)+recoil()*.17,pos.z+back*Math.cos(heading()));
   camera.lookAt(pos.x+5*Math.sin(heading()),1,pos.z-5*Math.cos(heading()));
   camera.updateMatrixWorld();
   for(const e of enemies){
    e.bar.quaternion.copy(e.g.quaternion).invert().multiply(camera.quaternion);
    if(e.health){
     for(const [m,f] of [[e.health,e.hp/e.max],[e.shield,e.armor/120]]){
      m.scale.x=f*3.1;m.position.x=(f-1)*1.55;
     }
    }else e.bar.scale.x=e.hp/e.max;
   }
   if(paused)return;
   for(const n of numbers){
    const age=t-n.start;
    if(age>.68){n.label.remove();numbers.delete(n);continue}
    const screen=n.p.clone().add(V(0,1.65+age*1.7,0)).project(camera);
    n.label.hidden=Math.abs(screen.z)>1;
    n.label.style.left=((screen.x+1)*ui.clientWidth/2+n.x)+'px';
    n.label.style.top=((1-screen.y)*ui.clientHeight/2)+'px';
    n.label.style.opacity=Math.min(1,(.68-age)*4);
   }
  }
  equip();
  advance();hud();
  return {step,pose,get paused(){return paused},get speed(){return boarding?0:car?25:6*agility}};
 }
 return {get active(){return !!run},get paused(){return !!run?.paused},get speed(){return run.speed},
  step:dt=>run.step(dt),pose:()=>run.pose()};
}
