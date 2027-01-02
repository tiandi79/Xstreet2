import {saveBattleCard} from './battle-card.js';
import {soldierFactory,march,aimEnemy} from './battle-soldier.js';
import {mergeGeometries} from './assets/three/BufferGeometryUtils.js';
import * as T from './three.module.js';

const $=id=>document.getElementById(id);
const coats=['#ff4359','#ff9615','#29baff','#8753ef','#00cf95','#fa56c8','#ccdc23','#466cff','#ff6739'];
const guns=[
  {name:'空手',range:2.8,delay:.45,damage:25},
  {name:'手枪',range:21,delay:.42,damage:19},
  {name:'冲锋枪',range:26,delay:.15,damage:10},
  {name:'步枪',range:37,delay:.25,damage:22}
];
// Durations in ms, except for the existing simulation clock (seconds).
const shotProfiles=[
  null,
  {ms:13,lift:.047,damping:130,press:.89,pulse:115,trail:210,width:.065,tail:3.4,flash:95,color:0xffb336},
  {ms:8,lift:.034,damping:88,press:.91,pulse:82,trail:180,width:.055,tail:2.5,flash:78,color:0xff8226},
  {ms:24,lift:.075,damping:165,press:.86,pulse:145,trail:240,width:.086,tail:6,flash:116,color:0xffcd54}
];
// Triangle sweep [Hz, Hz, seconds, gain], bandpass noise [Hz, seconds, gain].
const attackSounds=[
  {tone:[145,52,.12,.17],noise:[680,.15,.24]},
  {tone:[680,108,.106,.18],noise:[4100,.11,.36]},
  {tone:[335,71,.062,.15],noise:[2200,.072,.31]},
  {tone:[240,48,.175,.29],noise:[2950,.155,.49]}
];
const colors=['#ff4359','#50cfff','#ca78ff','#ffbd2b','#26f5ef'];
const shieldMax=50;
const hpColor=h=>h>55?'#45e999':h>25?'#ffd459':'#ff5248';
const nickname=user=>user.name?.trim()||user.handle;
const initial=user=>Array.from(nickname(user))[0]?.toUpperCase()||'?';
const mix=(a,b,k)=>({x:a.x+(b.x-a.x)*k,z:a.z+(b.z-a.z)*k});
function shuffle(a){
  for(let i=a.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [a[i],a[j]]=[a[j],a[i]];
  }
  return a;
}

// A single ribbed canopy mesh and one set of suspension lines per jumper.
function parachute(color,shoulder,width){
  const rig=new T.Group(),vertices=[],colors=[],lines=[];
  const cream=new T.Color(0xfff5d6),accent=new T.Color(color),rim=new T.Color(0x15394b);
  const panels=12;
  function cloth(u,v){
    const angle=u*Math.PI*2,theta=v*1.39;
    const bulge=.12*Math.sin((u*panels%1)*Math.PI)*v;
    const r=Math.sin(theta)*(1+bulge*.32);
    return [2.63*r*Math.cos(angle),shoulder+2.53+1.47*Math.cos(theta)+bulge,1.74*r*Math.sin(angle)];
  }
  for(let i=0;i<panels;i++){
    const seam=cloth(i/panels,1);
    lines.push((seam[0]<0?-width:width),shoulder,.06,...seam);
    for(let j=0;j<4;j++)for(let k=0;k<8;k++){
      const u=(i+j/4)/panels,w=u+1/(4*panels);
      const v=k/8,t=(k+1)/8;
      const a=cloth(u,v),b=cloth(w,v),c=cloth(w,t),d=cloth(u,t);
      const dye=k===7?rim:(i%3===1?cream:accent);
      vertices.push(...a,...b,...c,...a,...c,...d);
      for(let n=0;n<6;n++)colors.push(dye.r,dye.g,dye.b);
    }
  }
  const fabric=new T.BufferGeometry();
  fabric.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  fabric.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  fabric.computeVertexNormals();
  const cords=new T.BufferGeometry();
  cords.setAttribute('position',new T.Float32BufferAttribute(lines,3));
  rig.add(new T.Mesh(fabric,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})),
    new T.LineSegments(cords,new T.LineBasicMaterial({color:0x263542})));
  return rig;
}

const openingRadius=178;
function chooseLanding(nodes,districts,H,last){
  const points=[...nodes.values()];
  const xs=points.map(n=>n.x),zs=points.map(n=>n.z);
  const minX=Math.min(...xs),maxX=Math.max(...xs),minZ=Math.min(...zs),maxZ=Math.max(...zs);
  const cells=new Set(districts?.map(d=>d.x+','+d.z));
  // A bare road graph can also describe the occupied blocks by closed squares.
  if(!districts){
    for(const n of points){
      const east=nodes.get((n.x+H)+','+n.z),south=nodes.get(n.x+','+(n.z+H));
      const corner=nodes.get((n.x+H)+','+(n.z+H));
      if(n.links.has(east)&&n.links.has(south)&&east.links.has(corner)&&south.links.has(corner))
        cells.add(n.x+','+n.z);
    }
  }
  const reach=Math.ceil(openingRadius/H);
  let best=0,pool=[];
  for(const n of points){
    if(n.links.size!==4)continue;
    let margin=Math.min(openingRadius,n.x-minX,maxX-n.x,n.z-minZ,maxZ-n.z);
    if(margin<best)continue;
    // A partially built outer ring can have missing corners inside the bounds.
    // Limit clearance by the closest point on every missing cell rectangle.
    for(let i=-reach;i<reach;i++)for(let j=-reach;j<reach;j++){
      if(cells.has((n.x+i*H)+','+(n.z+j*H)))continue;
      const dx=Math.max(i,-i-1,0),dz=Math.max(j,-j-1,0);
      margin=Math.min(margin,H*Math.hypot(dx,dz));
    }
    if(margin>best){best=margin;pool=[]}
    if(margin===best&&margin>0)pool.push(n);
  }
  if(pool.length>1)pool=pool.filter(n=>n!==last);
  const center=pool[Math.floor(Math.random()*pool.length)];
  const roads=[...center.links];
  const road=roads[Math.floor(Math.random()*roads.length)];
  const landing=mix(center,road,(12+Math.random()*12)/H);
  return {center,landing,radius:best};
}

export function createBattle({testing=false,onWin,submitBattle,scene,camera,view,pos,nodes,streets,districts,people,plots,me,showPortrait,lanes,distance,H,strongCamo=()=>true,getKaya=()=>null,getYaw=()=>0,onDrop=()=>{},face,resetControls}){
  let round,lastCenter;
  if(testing)Object.defineProperty(window,'__battleDebug',{configurable:true,get:()=>round?.debug()??null});
  function startBattle(){
    stopBattle();
    resetControls();
    document.activeElement?.blur();
    const {center,landing,radius}=chooseLanding(nodes,districts,H,lastCenter);
    lastCenter=center;
    pos.set(landing.x,2.35,landing.z);
    onDrop(Math.atan2(center.x-pos.x,pos.z-center.z));
    const root=new T.Group(),events=new AbortController(),resources=new Set();
    const player={p:pos,hp:100,shield:0,gun:0,next:0};
    const inventory=new Set(),weaponButton=$('battleWeapon');
    function showWeapon(){
      const label=guns[player.gun].name+(player.gun?' ∞':'')+(inventory.size>1?' ⇄':'');
      if(weaponButton.textContent!==label)weaponButton.textContent=label;
      weaponButton.disabled=inventory.size<2||game.finished;
    }
    function switchWeapon(id){
      if(game.finished||game.altitude||!inventory.has(id)||player.gun===id)return;
      player.gun=id;player.shot=undefined;
      showWeapon();
    }
    const actors=[player],items=[],kills=[],held=new Set();
    const ui=$('battleUI'),attack=$('attack');
    const game=round={center,actors,items,radius,finished:false,altitude:30,dispose,step,syncCombat,debug};
    scene.add(root);
    document.body.classList.add('battling');
    $('map').inert=true;
    ui.hidden=false;
    $('battleResult').hidden=true;
    const save=$('battleSave');
    save.disabled=false;save.textContent='保存战绩图';
    let time=0,tick=1,newsUntil=4,redUntil=0,tap=false,audio;
    $('battleNews').textContent='空降中 · 微调落点';
    attack.disabled=true;
    const feedback=guns.map(({name},id)=>({id,name,shots:0,vibrate:0,camera:0,button:0}));
    let lastVibrate=null,vibrateAfter=0,buttonPulse,forcedGun=null;
    function debug(){
      return {altitude:game.altitude,finished:game.finished,gun:player.gun,lastVibrate,
        audioState:audio?.state??"unavailable",feedback:feedback.map(f=>({...f})),
        activeEffects:trails.length+actors.filter(a=>a.weapon?.userData.muzzle.visible).length,
        tracers:trails.filter(f=>f.core.visible).length,impacts:trails.filter(f=>f.burst.visible).length,
        flashes:actors.filter(a=>a.weapon?.userData.muzzle.visible).length,
        playerEffects:trails.filter(f=>f.local).length,
        equip(id){
          if(round!==game||game.finished||game.altitude||!Number.isInteger(id)||!guns[id])return false;
          if(id)inventory.add(id);
          forcedGun=player.gun=id;player.shot=undefined;player.next=time;
          return true;
        }};
    }
    function pulse(type){
      const f=feedback[type],profile=shotProfiles[type],now=performance.now();
      if(now>=vibrateAfter&&typeof navigator.vibrate==='function'){
        try{
          navigator.vibrate(profile.ms);
          f.vibrate++;lastVibrate=profile.ms;vibrateAfter=now+profile.ms+35;
        }catch{}
      }
      const timing={duration:profile.pulse,easing:'ease-out'};
      buttonPulse?.cancel();
      buttonPulse=attack.animate?.([{scale:String(profile.press)},{scale:'1.035',offset:.72},{scale:'1'}],timing);
      if(buttonPulse)f.button++;
    }
    function clearShots(){
      buttonPulse?.cancel();
      for(const f of trails)f.group.visible=false;
      trails.length=0;
      for(const a of actors)if(a.weapon)a.weapon.userData.muzzle.visible=false;
    }
    $('battleShield').hidden=true;
    let powder;
    function resumeAudio(){
      if(!audio||audio.state==='running'||audio.state==='closed')return;
      try{audio.resume()?.catch(()=>{})}catch{}
    }
    try{
      const Context=window.AudioContext||window.webkitAudioContext;
      audio=new Context();
      resumeAudio();
      powder=audio.createBuffer(1,Math.ceil(audio.sampleRate*.2),audio.sampleRate);
      const samples=powder.getChannelData(0);
      for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
    }catch{}
    function playVoice(source,start,duration,level,filter){
      const envelope=audio.createGain();
      envelope.gain.setValueAtTime(0,start);
      envelope.gain.linearRampToValueAtTime(level,start+.002);
      envelope.gain.exponentialRampToValueAtTime(.001,start+duration);
      if(filter)source.connect(filter);
      (filter||source).connect(envelope);
      envelope.connect(audio.destination);
      source.onended=()=>{
        source.disconnect();filter?.disconnect();envelope.disconnect();
        source.onended=null;
      };
      source.start(start);source.stop(start+duration+.005);
    }
    function tone(from,to,duration,level,delay=0){
      if(!audio)return;
      const osc=audio.createOscillator(),start=audio.currentTime+delay;
      osc.type='triangle';
      osc.frequency.setValueAtTime(from,start);
      osc.frequency.exponentialRampToValueAtTime(to,start+duration*.75);
      playVoice(osc,start,duration,level);
    }
    function attackSound(id,target){
      if(!audio)return;
      const profile=attackSounds[id];
      tone(...profile.tone);
      if(powder){
        const [hz,duration,gain]=profile.noise;
        const source=audio.createBufferSource(),filter=audio.createBiquadFilter();
        source.buffer=powder;
        filter.type='bandpass';filter.frequency.value=hz;filter.Q.value=.72;
        playVoice(source,audio.currentTime,duration,gain,filter);
      }
      if(target)tone(target.shield?1920:1330,680,.067,.09,.045);
    }
    function listen(el,type,fn){el.addEventListener(type,fn,{signal:events.signal})}
    const portraits=new Set();
    const duration=ms=>(ms/1000).toFixed(3)+' 秒';
    function renderBoard(board,leaders){
      board.replaceChildren();
      if(!leaders.length)board.textContent='暂无上榜记录';
      leaders.forEach((user,i)=>{
        const line=document.createElement('div'),rank=document.createElement('b'),clock=document.createElement('time');
        rank.textContent=i+1;clock.textContent=duration(user.elapsedMs);
        const label=document.createElement('span');
        label.className='placement';
        label.textContent=(user.placement??1)===1?'吃鸡':'第'+user.placement+'名';
        line.append(rank,fighter(user),label,clock);
        board.append(line);
      });
    }
    const toggle=$('battleLeaders'),overlay=$('rankOverlay'),list=$('rankList');
    const cacheKey='xstreet2_battle_leaders_v1';
    let revision=0;
    toggle.hidden=false;
    function closeRanks(){
      revision++;
      overlay.hidden=true;
      toggle.setAttribute('aria-expanded','false');
      for(const img of portraits){
        if(list.contains(img.portraitHost)){
          img.portraitSettled=true;
          portraits.delete(img);
        }
      }
      list.replaceChildren();
    }
    function validRanks(rows){
      return Array.isArray(rows)&&rows.every(u=>u&&Number.isFinite(u.elapsedMs)&&
        typeof u.name==='string'&&typeof u.avatar_url==='string');
    }
    async function openRanks(){
      const current=++revision;
      held.clear();tap=false;
      overlay.hidden=false;
      toggle.setAttribute('aria-expanded','true');
      list.textContent='正在读取排行榜…';
      overlay.firstElementChild.scrollTop=0;
      $('rankClose').focus({preventScroll:true});
      if(submitBattle){
        try{
          const signal=AbortSignal.any?AbortSignal.any([events.signal,AbortSignal.timeout(10000)]):events.signal;
          const res=await fetch('/api/battle/leaderboard',{cache:'no-store',signal});
          const rows=res.status===200&&(await res.json()).leaders;
          if(current!==revision)return;
          if(validRanks(rows)){
            renderBoard(list,rows);
            try{localStorage.setItem(cacheKey,JSON.stringify(rows))}catch{}
            return;
          }
        }catch{}
      }
      if(current!==revision)return;
      let cached;
      try{cached=JSON.parse(localStorage.getItem(cacheKey))}catch{}
      if(validRanks(cached)){
        renderBoard(list,cached);
        list.prepend('上次记录');
      }else list.textContent='排行榜暂时不可用';
    }
    listen(toggle,'click',()=>overlay.hidden?openRanks():closeRanks());
    listen($('rankClose'),'click',closeRanks);
    listen(overlay,'click',e=>{if(e.target===overlay)closeRanks()});
    for(const el of [toggle,overlay])for(const type of ['pointerdown','pointermove','pointerup'])
      listen(el,type,e=>e.stopPropagation());
    listen($('battleExit'),'click',stopBattle);
    listen($('battleBack'),'click',stopBattle);
    listen($('battleAgain'),'click',startBattle);
    for(const el of [view,attack]){
      listen(el,'pointerdown',e=>{
        if(game.altitude||e.button!==0||el===view&&e.pointerType!=='mouse')return;
        resumeAudio();
        el.setPointerCapture(e.pointerId);
        held.add(e.pointerId);tap=true;
      });
      for(const type of ['pointerup','pointercancel','lostpointercapture'])
        listen(el,type,e=>held.delete(e.pointerId));
    }
    listen(weaponButton,'click',()=>{
      for(let offset=1;offset<guns.length;offset++){
        const id=(player.gun+offset)%guns.length;
        if(inventory.has(id))return switchWeapon(id);
      }
    });
    listen(attack,'contextmenu',e=>e.preventDefault());
    listen(window,'keydown',e=>{
      if(!overlay.hidden){
        if(e.code==='Escape')closeRanks();
        if(['Space','KeyJ','Escape'].includes(e.code))e.preventDefault();
        return;
      }
      if(e.code==='Escape'&&!e.repeat)return stopBattle();
      if(!e.repeat&&/^Digit[1-3]$/.test(e.code))switchWeapon(Number(e.code.slice(-1)));
      if(!game.finished&&(e.code==='Space'||e.code==='KeyJ')){
        e.preventDefault();
        if(!game.altitude&&!e.repeat){resumeAudio();held.add(e.code);tap=true}
      }
    });
    listen(window,'keyup',e=>held.delete(e.code));
    listen(window,'blur',()=>{held.clear();tap=false});
    function portrait(user,host,paint){
      const img=new Image();
      portraits.add(img);
      img.alt='';
      if(paint){img.crossOrigin='anonymous';img.onload=paint}
      img.onerror=()=>img.remove();
      img.avatarUrl=user.avatar_url;
      img.portraitHost=host;
      showPortrait(img);
      return img;
    }
    function fighter(user){
      const node=document.createElement('span'),icon=document.createElement('span'),name=document.createElement('span');
      node.className='fighter';icon.className='face';
      icon.textContent=initial(user);name.textContent=nickname(user);
      if(!user.guest&&user.avatar_url)portrait(user,icon);
      node.append(icon,name);
      return node;
    }
    function identity(a){
      if(a===player)return '你';
      return a?.user?fighter(a.user):a?.reason||'安全区外伤害';
    }
    function dispose(){
      clearShots();
      closeRanks();
      events.abort();audio?.close().catch(()=>{});
      removeChutes();
      scene.remove(root);
      getKaya()?.clearCombat();
      player.weapon?.removeFromParent();
      for(const img of portraits){
        img.onload=img.onerror=null;img.portraitSettled=true;
      }
      $('battleSummary').replaceChildren();
      $('battleNews').replaceChildren();
      for(const r of resources)r.dispose();
      ui.hidden=true;ui.style.boxShadow='';$('map').inert=false;
      document.body.classList.remove('battling');
      resetControls();
    }
    function own(r){resources.add(r);return r}
    const cube=own(new T.BoxGeometry()),ball=own(new T.SphereGeometry(.5,10,8));
    const flat=(color,options)=>own(new T.MeshBasicMaterial({color,...options}));
    function mesh(parent,geo,mat,x,y,z,w=1,h=1,d=1){
      const obj=new T.Mesh(geo,mat);
      obj.position.set(x,y,z);obj.scale.set(w,h,d);parent.add(obj);return obj;
    }
    const wall=mesh(root,own(new T.CylinderGeometry(1,1,3,128,1,true)),
      flat(0x27ffff,{transparent:true,opacity:.24,depthWrite:false,side:T.DoubleSide,fog:false}),center.x,1.5,center.z);
    const ring=mesh(root,own(new T.RingGeometry(.987,1,128)),
      flat(0x72ffff,{side:T.DoubleSide,fog:false}),center.x,.095,center.z);
    ring.rotation.x=-Math.PI/2;
    function label(a,user,color){
      const canvas=document.createElement('canvas');
      canvas.width=384;canvas.height=96;
      const c=canvas.getContext('2d'),map=own(new T.CanvasTexture(canvas));
      map.colorSpace=T.SRGBColorSpace;
      const sprite=new T.Sprite(own(new T.SpriteMaterial({map,depthWrite:false})));
      sprite.position.y=a.soldier?2.25:2.85;a.body.add(sprite);
      let img;
      a.paint=()=>{
        c.clearRect(0,0,384,96);
        c.fillStyle='#102735eb';c.fillRect(40,6,340,84);
        c.save();c.beginPath();c.arc(48,48,45,0,Math.PI*2);c.clip();
        c.fillStyle=color;c.fillRect(0,0,96,96);
        c.fillStyle='white';c.font='bold 48px sans-serif';c.textAlign='center';
        c.fillText(initial(user),48,65);
        if(img?.naturalWidth)c.drawImage(img,3,3,90,90);
        c.restore();c.fillStyle='white';c.font='bold 32px sans-serif';
        c.fillText(nickname(user),104,48,265);
        c.fillStyle=hpColor(a.hp);c.fillRect(104,63,2.6*a.hp,12);
        if(a.shield){c.fillStyle=colors[4];c.fillRect(104,77,260*a.shield/shieldMax,6)}
        map.needsUpdate=true;
      };
      img=portrait(user,document.createDocumentFragment(),a.paint);
      a.paint();
      return sprite;
    }
    const buildEnemy=soldierFactory(own,strongCamo());
    function bot(p,path,user,i){
      const a={...buildEnemy(i,user),p,path,hp:100,shield:0,user,gun:0,next:0,arrival:32+i*6.7};
      root.add(a.body);
      a.tag=label(a,user,coats[i]);
      actors.push(a);
    }
    // Bake the details into one vertex-coloured mesh per item type. All
    // ground copies and equipped weapons share these five geometries.
    const alloy=own(new T.MeshPhongMaterial({vertexColors:true,specular:0x849199,shininess:32}));
    const lengths=[0,.27,.46,.8];
    function itemGeometry(type){
      const parts=[];
      const charcoal=0x182333,steel=0x60778b,edge=0xb6cad4,accent=colors[type];
      function part(shape,color,x,y,z,rx=0,rz=0){
        shape.rotateX(rx).rotateZ(rz).translate(x,y,z);
        const tint=new T.Color(color),count=shape.attributes.position.count;
        const rgb=new T.BufferAttribute(new Float32Array(count*3),3);
        const metal=color===steel||color===edge;
        for(let i=0;i<count;i++){
          const up=shape.attributes.normal.getY(i);
          const k=metal?1+.24*up:color===charcoal?.82+.08*up:.94+.12*up;
          rgb.setXYZ(i,tint.r*k,tint.g*k,tint.b*k*(metal?1.045:1));
        }
        shape.setAttribute('color',rgb);
        parts.push(shape);
      }
      function box(color,x,y,z,w,h,d,rx,rz){
        part(new T.BoxGeometry(w,h,d),color,x,y,z,rx,rz);
      }
      function tube(color,y,z,r,len){
        part(new T.CylinderGeometry(r,r,len,10),color,0,y,z,Math.PI/2);
      }
      if(type===0){
        box(0xe6ebec,0,-.055,0,1.08,.61,.51);
        box(steel,0,.19,0,1.105,.045,.525);
        box(0xffffff,0,.282,0,1.12,.15,.54);
        box(charcoal,0,.51,0,.46,.065,.115);
        for(const side of [-1,1]){
          box(charcoal,side*.2,.43,0,.065,.15,.115);
          box(0xe62c38,0,-.055,side*.27,.398,.116,.048);
          box(0xe62c38,0,-.055,side*.27,.116,.398,.05);
          for(const x of [-.4,.4]){
            box(charcoal,x,.183,side*.28,.111,.19,.048);
            box(edge,x,.17,side*.31,.067,.061,.018);
            box(steel,x,-.335,side*.26,.18,.071,.042);
          }
        }
      }else if(type===4){
        const navy=0x0d2443,blue=0x156095;
        box(navy,0,-.05,0,.82,.79,.268);
        for(const side of [-1,1]){
          box(navy,side*.29,.405,0,.19,.39,.215,0,-side*.22);
          box(blue,side*.294,.461,0,.205,.077,.231,0,-side*.22);
          box(blue,side*.439,-.18,0,.127,.39,.221);
          const z=side*.15;
          box(blue,0,.07,z,.68,.41,.08);
          for(const x of [-1,1]){
            box(accent,x*.132,.092,side*.203,.32,.07,.04,0,x*.41);
            box(edge,x*.3,.297,side*.16,.087,.074,.05);
          }
          for(let j=0;j<3;j++){
            box(blue,0,-.189-j*.093,z,.735-j*.06,.073,.075);
            box(accent,0,-.189-j*.093,side*.195,.33-j*.055,.032,.022);
          }
        }
      }else{
        const rifle=type===3,pistol=type===1,len=lengths[type];
        const receiver=pistol ? .25 : rifle ? .51 : .355;
        box(charcoal,0,-.023,.016,.079,.208,.094,-.24);
        box(steel,0,-.123,.04,.089,.04,.1,-.24);
        box(charcoal,0,.046,.055-receiver/2,.109,.098,receiver);
        box(steel,0,.109,.056-receiver/2,.112,.054,receiver);
        tube(steel,.075,-len*.62,.032,len*.76);
        tube(charcoal,.075,-len+.016,.042,.076);
        tube(edge,.075,-len+.046,.043,.012);
        box(charcoal,0,.151,-receiver+.09,.037,.037,.035);
        box(charcoal,0,.15,.024,.077,.033,.036);
        box(charcoal,0,-.047,-.074,.039,.015,.089);
        box(charcoal,0,-.024,-.11,.039,.054,.015);
        for(const side of [-1,1]){
          box(accent,side*.057,.1,-.062,.009,.026,.135);
          for(let i=0;i<3;i++)box(charcoal,side*.058,.11,.035-i*.017,.008,.043,.008);
        }
        if(!pistol){
          box(charcoal,0,-.099,-.146,.082,.246,.089,.19);
          box(steel,0,-.209,-.166,.096,.051,.103,.19);
          box(steel,0,.069,.15,.069,.052,.235);
          box(charcoal,0,.057,.259,.098,.141,.1);
          box(accent,0,.057,.31,.1,.147,.014);
          for(let j=0;j<(rifle?7:4);j++)box(charcoal,0,.077,-.215-.034*j,.122,.121,.016);
          box(steel,0,.15,-.082,.062,.061,.128);
          if(rifle){
            tube(charcoal,.197,-.095,.055,.257);
            tube(steel,.197,-.209,.068,.061);
            tube(0x47d9ff,.197,-.242,.05,.01);
          }else box(accent,0,.188,-.081,.079,.025,.083);
        }
      }
      const geometry=own(mergeGeometries(parts));
      for(const part of parts)part.dispose();
      return geometry;
    }
    const models=colors.map((_,type)=>itemGeometry(type));
    const halo=own(new T.PlaneGeometry(2.38,2.38));
    const pixels=new Uint8Array(128*128*4).fill(255);
    for(let y=0;y<128;y++)for(let x=0;x<128;x++){
      const r=Math.hypot(x-63.5,y-63.5)/64;
      const core=.32*(1-T.MathUtils.smoothstep(r,0,.93));
      const rim=1-T.MathUtils.smoothstep(Math.abs(r-.7),.018,.078);
      const aura=.35*(1-T.MathUtils.smoothstep(Math.abs(r-.7),0,.3));
      pixels[(y*128+x)*4+3]=255*Math.min(1,core+rim+aura);
    }
    const glowMap=own(new T.DataTexture(pixels,128,128));
    glowMap.magFilter=T.LinearFilter;
    glowMap.minFilter=T.LinearMipmapLinearFilter;
    glowMap.generateMipmaps=true;glowMap.needsUpdate=true;
    const lootMats=colors.map(c=>flat(c,{map:glowMap,transparent:true,depthWrite:false}));
    function loot(p,type){
      if(distance(p,pos)<2)return;
      const body=new T.Group();
      root.add(body);body.position.set(p.x,0,p.z);
      mesh(body,halo,lootMats[type],0,.065,0).rotation.x=-Math.PI/2;
      const icon=new T.Group();body.add(icon);
      const model=new T.Mesh(models[type],alloy);
      icon.add(model);
      if(type>0&&type<4){
        model.rotation.y=-Math.PI/2;
        model.position.x=[0,-.115,-.076,-.247][type];
        icon.scale.setScalar([1,3.65,2.06,1.61][type]);
      }
      items.push({p,type,body,icon,taken:false});
    }
    // Each route follows one or two connected grid edges back to the junction.
    const spawns=[];
    for(const node of center.links){
      for(const offset of [47,86,115]){
        const p=mix(center,node,offset/H);
        if(distance(p,pos)>26)spawns.push({p,path:[center]});
      }
      for(const next of node.links){
        if(next===center||distance(next,center)>H*1.5)continue;
        for(const offset of [38,92]){
          const p=mix(node,next,offset/H);
          if(distance(p,center)<radius)spawns.push({p,path:[node,center]});
        }
      }
    }
    const users=shuffle([...people.values()].filter(u=>u.handle!==me.handle));
    shuffle(spawns);
    // Reserve four road landings near the player, leaving room to gear up.
    const candidates=[];
    for(const node of center.links)for(const offset of [13,29,47,68,86,102,115]){
      const p=mix(center,node,offset/H);
      if(distance(p,pos)>28)candidates.push({p,path:[center]});
    }
    shuffle(candidates);
    const selected=[];
    const separated=s=>selected.every(other=>distance(other.p,s.p)>12);
    for(const s of candidates.sort((a,b)=>distance(a.p,pos)-distance(b.p,pos))){
      if(separated(s))selected.push(s);
      if(selected.length===4)break;
    }
    for(const s of spawns){
      if(selected.length===9)break;
      if(separated(s))selected.push(s);
    }
    selected.sort((a,b)=>distance(b.p,center)-distance(a.p,center));
    for(let i=0;i<9&&selected.length;i++){
      const {p,path}=selected.pop();
      bot(p,path,users[i%users.length]||me,i);
    }
    for(const {a,b} of streets.values()){
      if(Math.min(distance(a,center),distance(b,center))>H)continue;
      for(let j=0;j<6;j++){
        const p=mix(a,b,(j+.5)/6);
        if(distance(p,center)<radius-4)loot(p,[1,0,2,4,0,3][j]);
      }
    }
    const near=lanes(pos)[0];
    if(near){
      const end=distance(pos,near.a)>H/2?near.a:near.b;
      loot(mix(pos,end,5/distance(pos,end)),1);
    }
    // The same actors take over on the road. Their ground routes stay fixed
    // while the airborne transforms drift from the opening formation.
    const origin={x:pos.x,z:pos.z},heading=getYaw();
    const jumpers=[player,...actors.slice(1).sort((a,b)=>distance(a.p,pos)-distance(b.p,pos)).slice(0,4)];
    const shades=[0xff5634,0x05bfa1,0xffc026,0x4877ef,0xd651a2];
    const rigs=jumpers.map((a,i)=>{
      const shoulder=i?(a.soldier?1.30:1.38):1.43;
      const rig=parachute(shades[i],shoulder,i?(a.soldier ? .21 : .42):.15);
      root.add(rig);
      return rig;
    });
    const localSide=a=>(a.p.x-origin.x)*Math.cos(heading)+(a.p.z-origin.z)*Math.sin(heading);
    const formation=jumpers.slice(1).sort((a,b)=>localSide(a)-localSide(b));
    const starts=formation.map((a,i)=>{
      const side=[-10,-5,5,10][i],ahead=[10,3,3,10][i];
      return {x:origin.x+side*Math.cos(heading)+ahead*Math.sin(heading),
        z:origin.z+side*Math.sin(heading)-ahead*Math.cos(heading)};
    });
    let elapsed=0;
    for(const a of actors.slice(1)){
      a.body.position.set(a.p.x,0,a.p.z);
      a.tag.scale.set(3,.75,1);
    }
    function removeChutes(){
      for(const rig of rigs){
        rig.removeFromParent();
        for(const part of rig.children){
          part.geometry.dispose();part.material.dispose();
        }
      }
      rigs.length=0;
      game.altitude=0;
      attack.disabled=false;
    }
    function descend(dt){
      elapsed+=dt;
      const t=Math.min(1,elapsed/3.6);
      if(t>=1){
        removeChutes();
        for(const a of formation){
          a.body.position.set(a.p.x,0,a.p.z);
          for(const {pivot,joint} of a.limbs){
            pivot.rotation.set(0,0,0);joint?.rotation.set(0,0,0);
          }
        }
        $('battleNews').textContent='拾取武器 · 按住攻击';
        return false;
      }
      // Flare before touchdown, with zero vertical speed at ground contact.
      const height=game.altitude=30*(1-t)*(1-t**5);
      const drift=T.MathUtils.smoothstep(t,.07,.73);
      for(const [i,a] of jumpers.entries()){
        const rig=rigs[i];
        if(a===player){
          const curb=Math.min(Math.abs(pos.x-H*Math.round(pos.x/H)),Math.abs(pos.z-H*Math.round(pos.z/H)));
          rig.position.set(pos.x,height+.16*T.MathUtils.smoothstep(curb,3.8,4.22),pos.z);
          rig.rotation.y=-getYaw();
        }else{
          const p=mix(starts[formation.indexOf(a)],a.p,drift);
          const lift=height*(.81+.038*i);
          a.body.position.set(p.x,lift,p.z);
          a.body.rotation.y=Math.atan2(center.x-a.p.x,center.z-a.p.z);
          rig.position.copy(a.body.position);
          rig.rotation.y=a.body.rotation.y;
          for(const {pivot,arm,sign,joint} of a.limbs){
            if(arm){
              pivot.rotation.z=sign*2.58;
              if(joint)joint.rotation.z=sign*.52;
            }else pivot.rotation.x=-.19+sign*.16*Math.sin(elapsed*3+i);
          }
        }
        rig.rotation.z=.032*Math.sin(elapsed*2.6+i);
        rig.scale.y=.97+.03*T.MathUtils.smoothstep(t,0,.12);
      }
      $('battleCount').textContent='存活 '+actors.length+'/'+actors.length+' · 空降 '+Math.ceil(height)+' m';
      showWeapon();
      $('battleHP').style.background=hpColor(100);
      return true;
    }
    function collect(a){
      for(const item of items){
        if(item.taken||distance(a.p,item.p)>2.25)continue;
        if(item.type===4){
          if(a.shield===shieldMax)continue;
          a.shield=shieldMax;a.paint?.();
        }else if(item.type){
          if(a===player){
            if(forcedGun!==null||inventory.has(item.type))continue;
            inventory.add(item.type);
          }else if(item.type<=a.gun)continue;
          if(item.type>a.gun){a.gun=item.type;a.shot=undefined}
        }else{
          if(a.hp===100)continue;
          a.hp=Math.min(100,a.hp+45);a.paint?.();
        }
        item.taken=true;item.body.visible=false;
      }
    }
    function damage(a,amount,by){
      const absorbed=Math.min(a.shield,amount);
      a.shield-=absorbed;
      a.hp=Math.max(0,a.hp-(amount-absorbed));
      if(a===player){redUntil=time+.18;tone(160,46,.12,.18)}
      else {a.flash=time+.12;a.paint()}
      if(a.hp)return;
      a.fell=time;
      if(by===player)kills.push(a.user);
      $('battleNews').replaceChildren(identity(by),' 淘汰了 ',identity(a));
      newsUntil=time+3;
      const alive=actors.filter(b=>b.hp);
      if(player.hp&&alive.length>1)return;
      game.finished=true;clearShots();
      const won=player.hp>0,placement=won?1:alive.length+1;
      closeRanks();toggle.hidden=true;
      if(player.hp&&!testing)onWin?.();
      const house=plots.filter(p=>people.has(p.id)).sort((p,q)=>distance(p,pos)-distance(q,pos))[0];
      $('battleTitle').textContent=player.hp?'大吉大利，今晚吃鸡！':'你被淘汰了';
      const summary=$('battleSummary');
      summary.replaceChildren('第 '+placement+' 名 / '+actors.length+'　淘汰 '+kills.length+' 人');
      function row(...content){
        const line=document.createElement('div');
        line.append(...content);summary.append(line);
      }
      if(!player.hp)row('击败者 ',identity(by));
      if(kills.length)row('已淘汰 ',...kills.map(fighter));
      else row('未淘汰邻居');
      if(house)row('在 ',fighter(people.get(house.id)),' 家门口');
      const result={
        title:$('battleTitle').textContent,rank:placement,total:actors.length,
        kills:[...kills],killer:player.hp?null:by?.user,reason:by?.reason||'安全区外伤害',
        house:people.get(house?.id),portrait,nickname,signal:events.signal
      };
      listen(save,'click',async()=>{
        save.disabled=true;save.textContent='生成中…';
        try{
          await saveBattleCard(result);
          if(!events.signal.aborted)save.textContent='保存战绩图';
        }catch{
          if(!events.signal.aborted)save.textContent='重试保存';
        }finally{
          if(!events.signal.aborted)save.disabled=false;
        }
      });
      const elapsedMs=Math.max(1,Math.round(time*1000));
      row('战斗用时 '+duration(elapsedMs));
      const button=$('battleRank'),board=$('battleBoard'),title=$('battleTitle');
      const reportTitle=title.textContent;
      board.hidden=true;board.replaceChildren();summary.hidden=false;
      button.hidden=!submitBattle||testing;
      $('battleResult').classList.toggle('victory',won);
      $('battleResult').hidden=false;
      $('battleResult').firstElementChild.scrollTop=0;
      resetControls();
      if(!submitBattle||testing)return;
      const response=submitBattle(won,placement,elapsedMs).catch(()=>null);
      listen(button,'click',()=>{
        const open=board.hidden;
        $('battleResult').classList.toggle('victory',won&&!open);
        board.hidden=!open;summary.hidden=open;
        title.textContent=open?'吃鸡榜 · 前 10 名':reportTitle;
        button.textContent=open?'返回本局报告':'查看排行榜';
        button.closest('.card').scrollTop=0;
      });
      button.textContent='查看排行榜';
      board.textContent='正在读取排行榜…';
      response.then(data=>{
        if(events.signal.aborted)return;
        if(!data){board.textContent='排行榜暂时不可用，本局成绩未确认';return}
        renderBoard(board,data.leaders);
      });
    }
    function visible(p,q,d){
      for(let i=.7;i<d;i+=.7)if(!lanes(mix(p,q,i/d)).length)return false;
      return true;
    }
    // One reusable group per concurrent tracer. Capture the muzzle only after
    // the current frame's hand pose, so a moving shooter never drags old shots.
    const trails=[],spares=[];
    const axis=new T.Vector3(0,0,1);
    const tracerPaint=shotProfiles.map(p=>p&&flat(p.color,{fog:false,toneMapped:false}));
    const enemyPaint=flat(0xef622c,{fog:false,toneMapped:false});
    function makeTrail(){
      const group=new T.Group(),burst=new T.Group();
      root.add(group);group.add(burst);
      const core=mesh(group,ball,hot,0,0,0),tail=mesh(group,ball,spark,0,0,0);
      const flecks=[];
      for(let i=0;i<6;i++){
        const chip=mesh(burst,ball,i%2?hot:spark,0,0,0,.06,.06,.34);
        const angle=i*2.4;
        const direction=new T.Vector3(Math.cos(angle),Math.sin(angle),-.35-i*.09).normalize();
        chip.quaternion.setFromUnitVectors(axis,direction);
        flecks.push({chip,direction});
      }
      return {group,burst,core,tail,flecks,delta:new T.Vector3()};
    }
    function trace(a,muzzle){
      const f=spares.pop()||makeTrail();
      f.local=a===player;f.profile=shotProfiles[a.gun];f.start=time;f.hit=a.impact;
      f.group.visible=true;
      muzzle.getWorldPosition(f.group.position);
      f.delta.subVectors(a.end,f.group.position);
      f.length=f.delta.length();
      f.group.quaternion.setFromUnitVectors(axis,f.delta.normalize());
      f.tail.material=f.local?tracerPaint[a.gun]:enemyPaint;
      f.burst.position.z=f.length;
      trails.push(f);
    }
    function updateTrails(){
      for(let i=trails.length-1;i>=0;i--){
        const f=trails[i],p=f.profile,u=(time-f.start)*1000/p.trail;
        if(u>=1){
          f.group.visible=false;trails.splice(i,1);spares.push(f);continue;
        }
        const head=f.length*Math.min(1,.16+u*1.65);
        const fade=Math.min(1,(1-u)*2.1);
        const length=Math.min(head,p.tail)*fade;
        const width=p.width*(f.local?1:.72)*fade;
        f.tail.position.z=head-length/2;
        f.tail.scale.set(width,width,length);
        f.core.position.z=head;
        f.core.scale.set(width*2,width*2,Math.min(head,.44*fade));
        // The damage is still instantaneous. Only the visual travels.
        f.burst.visible=f.hit&&u>=.45;
        if(f.burst.visible){
          const v=(u-.45)/.55;
          f.burst.scale.setScalar((f.local?1:.65)*(1-v*v));
          for(const {chip,direction} of f.flecks)chip.position.copy(direction).multiplyScalar(.18+v*.94);
        }
      }
    }
    const spark=flat(0xffdf65,{fog:false}),hot=flat(0xfff8ce,{fog:false});
    const wind=own(new T.RingGeometry(.74,.83,24,1,-1.08,2.16));
    const windMat=flat(0xcfffff,{side:T.DoubleSide,transparent:true,opacity:.8,depthWrite:false});
    // Models share the round's geometries and materials. Local forward is -Z.
    function weapon(type){
      const gun=new T.Group(),length=lengths[type];
      gun.add(new T.Mesh(models[type],alloy));
      const muzzle=new T.Group();
      gun.add(muzzle);muzzle.position.set(0,.075,-length-.025);
      const size=[0,.145,.125,.21][type];
      mesh(muzzle,ball,spark,0,0,-size*.55,size*1.35,size*1.35,size*2);
      mesh(muzzle,cube,hot,0,0,-size,size*.41,size*.41,size*2.8);
      mesh(muzzle,cube,hot,0,0,-size*.6,size*2.65,size*.22,size*.28);
      mesh(muzzle,cube,hot,0,0,-size*.6,size*.22,size*2.65,size*.28);
      mesh(muzzle,ball,tracerPaint[type],0,0,-size*1.35,size*.65,size*.65,size*2.7);
      muzzle.visible=false;gun.userData.muzzle=muzzle;
      return gun;
    }
    function equip(a,kaya){
      if(a.model===a.gun&&a.rig===kaya)return;
      a.weapon?.removeFromParent();
      a.weapon=null;a.model=a.gun;a.rig=kaya;
      if(!a.gun)return;
      const gun=a.weapon=weapon(a.gun);
      if(a===player&&kaya){
        kaya.rightHand.add(gun);
        gun.position.set(.061,0,0);
        gun.rotation.y=-Math.PI/2;
        gun.scale.setScalar(1/1.17);
      }else{
        (a.upper||root).add(gun);
        if(a.body)gun.scale.setScalar(a.soldier?1.37:1.63);
      }
    }
    function animateAttack(a,kaya){
      const age=time-(a.shot??-10),type=a.gun;
      const duration=[.32,.24,.13,.245][type];
      const progress=Math.min(1,age/duration);
      const recoil=a===player?[0,.29,.14,.37]:[0,.27,.11,.34];
      const kick=recoil[type]*(1-progress)**2;
      const punch=type?0:Math.sin(Math.PI*Math.min(1,progress+.04))*(progress<1?1:0);
      equip(a,kaya);
      const yaw=a===player?-getYaw():a.body.rotation.y+Math.PI;
      if(a===player){
        kaya?.combat(type,kick,punch,a.side);
        if(!kaya&&type){
          a.weapon.position.set(.24,-.28,-.54).applyAxisAngle(T.Object3D.DEFAULT_UP,yaw).add(pos);
          a.weapon.rotation.set(kick,yaw,0,'YXZ');
        }
      }else if(a.hp){
        const recoil=kick*1.18;
        const strike=age<.4?Math.sin(Math.PI*(age/.4)**.74):0;
        aimEnemy(a,recoil,strike,age);
      }
      if(a.arc)a.arc.visible=false;
      if(!type){
        if(!punch||!a.hp)return;
        const arc=a.arc??=mesh(root,wind,windMat,0,0,0);
        arc.visible=true;
        arc.position.set(a.p.x,1.36+.2*punch,a.p.z);
        arc.rotation.set(-Math.PI/2+.34*a.side,yaw,Math.PI/2+a.side*(progress-.5),'YXZ');
        arc.scale.setScalar(.55+punch*.88);
        return;
      }
      const muzzle=a.weapon.userData.muzzle;
      const profile=shotProfiles[type],phase=age*1000/profile.flash;
      muzzle.visible=!!a.hp&&phase<1;
      if(muzzle.visible)muzzle.scale.setScalar((a===player?1.48:1.15)*(1-.75*phase));
      if(a.pending){
        trace(a,muzzle);a.pending=false;
        if(a===player&&camera)feedback[type].camera++;
      }
      // app.js rebuilds the base camera each frame. Never change aim or yaw.
      if(a===player&&camera&&age*1000<profile.damping){
        const u=age*1000/profile.damping,k=profile.lift*(1-u)**2;
        camera.translateY(k*Math.cos(6*u));
        camera.translateX(a.side*.38*k*Math.sin(9*u));
        camera.updateMatrixWorld();
      }
    }
    function syncCombat(){
      if(game.altitude||game.finished)return;
      for(const a of actors)animateAttack(a,a===player?getKaya():null);
      updateTrails();
    }
    function fire(a){
      const gun=guns[a.gun];
      let target,range=gun.range;
      for(const b of actors){
        if(b===a||!b.hp)continue;
        const d=distance(a.p,b.p);
        if(d<=range&&visible(a.p,b.p,d)){target=b;range=d}
      }
      if(!target&&a!==player){a.next=time+.08;return}
      if(target){
        const dx=target.p.x-a.p.x,dz=target.p.z-a.p.z;
        if(a===player)face(Math.atan2(dx,-dz));
        else a.body.rotation.y=Math.atan2(dx,dz);
      }
      if(a===player){
        feedback[a.gun].shots++;
        attackSound(a.gun,target);
      }
      a.shot=time;a.side=-(a.side||1);
      if(target)a.end=new T.Vector3(target.p.x,1.35,target.p.z);
      else if(a.gun){
        const dx=Math.sin(getYaw()),dz=-Math.cos(getYaw());
        let d=.5;
        while(d<range&&lanes({x:pos.x+dx*d,z:pos.z+dz*d}).length)d+=.5;
        a.end=new T.Vector3(pos.x+dx*d,1.35,pos.z+dz*d);
      }
      if(a.gun){
        a.pending=true;a.impact=!!target||distance(a.p,a.end)<gun.range;
        if(a===player)pulse(a.gun);
      }
      a.next=time+gun.delay*(a===player?1:2.6+Math.random());
      if(target)damage(target,a===player?gun.damage:Math.ceil(gun.damage*.61),a);
    }
    function advance(a,dt){
      const {body,p,tag}=a;
      if(!a.hp){
        tag.visible=false;
        body.rotation.z=Math.min(1.55,(time-a.fell)*5);
        if(a.soldier)body.position.y=.22*Math.sin(body.rotation.z);
        body.visible=time-a.fell<2;
        return;
      }
      const goal=a.path[0],d=distance(p,goal);
      const remaining=d+(a.path.length>1?H:0);
      const speed=distance(p,center)>game.radius-5?5.6:
        T.MathUtils.clamp(remaining/Math.max(.1,a.arrival-time),.85,4.8);
      const stride=Math.min(d,speed*dt);
      if(d>.01){
        if(!(time-a.shot<.4))body.rotation.y=Math.atan2(goal.x-p.x,goal.z-p.z);
        Object.assign(p,mix(p,goal,stride/d));
      }else if(a.path.length>1)a.path.shift();
      else{
        const angle=Math.random()*Math.PI*2;
        a.path[0]={x:center.x+3*Math.cos(angle),z:center.z+3*Math.sin(angle)};
      }
      body.position.set(p.x,0,p.z);
      march(a,speed,dt);
      const size=T.MathUtils.clamp(distance(p,pos)*.17,2.5,7);
      tag.scale.set(size,size/4,1);
      a.coat.emissive.setHex(time<a.flash?0xffffff:0);
    }
    function step(dt){
      if(game.finished)return;
      const flying=game.altitude&&descend(dt);
      const clock=time+elapsed;
      for(const {body,icon,p,taken} of items){
        if(taken)continue;
        body.visible=distance(p,pos)<(flying?85:70);
        if(!body.visible)continue;
        icon.position.y=1+.16*Math.sin(clock*3+p.x);
        icon.rotation.set(.10*Math.cos(clock*1.8+p.x),clock*1.12+p.z,.14+.07*Math.sin(clock*2+p.x),'YXZ');
      }
      if(flying)return;
      time+=dt;
      const phase=Math.min(2,Math.floor(time/27)),radii=[radius,radius*145/openingRadius,radius*96/openingRadius,5];
      game.radius=T.MathUtils.lerp(radii[phase],radii[phase+1],Math.min(1,(time-phase*27)/27));
      wall.scale.set(game.radius,1,game.radius);ring.scale.setScalar(game.radius);
      if(time>newsUntil)$('battleNews').textContent='';
      for(const a of actors){
        if(a!==player)advance(a,dt);
        if(!a.hp)continue;
        collect(a);
        if(time>=tick&&distance(a.p,center)>game.radius)damage(a,[3,6,12][phase]);
        if(game.finished)break;
        if(a.hp&&time>=a.next&&(a!==player||held.size||tap)){
          fire(a);
          if(a===player)tap=false;
        }
        if(game.finished)break;
      }
      if(time>=tick)tick++;
      // Break a final stalemate by distance from the road center.
      if(time>=90&&!game.finished){
        const alive=actors.filter(a=>a.hp).sort((a,b)=>distance(b.p,center)-distance(a.p,center));
        for(const a of alive.slice(0,-1)){
          damage(a,a.hp+a.shield,{reason:'终局裁定'});
          if(game.finished)break;
        }
      }
      const outside=distance(pos,center)>game.radius;
      ui.style.boxShadow=time<redUntil?'inset 0 0 65px #ff2525cc':outside?'inset 0 0 48px #ff262675':'';
      $('battleCount').textContent='存活 '+actors.filter(a=>a.hp).length+'/'+actors.length+' · '+
        (time<81?'缩圈 '+(phase+1)+'/3 '+Math.ceil((phase+1)*27-time):'决胜 '+Math.ceil(90-time))+'秒';
      showWeapon();
      const shield=$('battleShield');
      shield.hidden=!player.shield;
      if(player.shield)shield.style.background='linear-gradient(90deg,'+colors[4]+' '+(player.shield*100/shieldMax)+'%,#294651 0)';
      $('battleHP').style.background='linear-gradient(90deg,'+hpColor(player.hp)+' '+player.hp+'%,#456061 0)';
    }
    wall.scale.set(game.radius,1,game.radius);ring.scale.setScalar(game.radius);
    step(0);
  }
  function stopBattle(){round?.dispose();round=null}
  function updateBattle(dt){round?.step(dt)}
  function drawMap(c){
    if(!round)return;
    const {center,radius,actors,items}=round;
    c.save();
    c.strokeStyle='#008ec4';c.lineWidth=5;c.beginPath();
    c.arc(center.x,center.z,radius,0,Math.PI*2);c.stroke();
    c.fillStyle='#00658b';c.fillRect(center.x-4,center.z-4,8,8);
    for(const {taken,p,type} of items)if(!taken){
      c.fillStyle=colors[type];c.fillRect(p.x-3,p.z-3,6,6);
    }
    c.fillStyle='#8d2236';
    for(const a of actors.slice(1))if(a.hp){
      const p=round.altitude?a.body.position:a.p;
      c.beginPath();c.arc(p.x,p.z,6,0,Math.PI*2);c.fill();
    }
    c.restore();
  }
  return {startBattle,stopBattle,updateBattle,drawMap,syncCombat(){round?.syncCombat()},get altitude(){return round?.altitude||0},get airborne(){return !!round?.altitude},get active(){return !!round},get finished(){return !!round?.finished}};
}
