import * as T from './three.module.js';
import {mergeGeometries} from './assets/three/BufferGeometryUtils.js';

const pi=Math.PI,S=[-1,1],black=0x101520,rubber=0x202431,steel=0x53657c,silver=0xc9d7e5,
 orange=0xff4815,amber=0xffac23,ice=0x50faff,red=0xff1837,blue=0x176bff;
const v=p=>new T.Vector3(...p);

// Local reflection map. Three caches its PMREM until the source texture is disposed.
export function arsenal(own){
 const pixels=new Uint8Array(128*64*4);
 for(let y=0;y<64;y++)for(let x=0;x<128;x++){
  const light=y>34&&y<48&&x%37<14;
  pixels.set(light?[255,255,255,255]:y>32?[138,184,232,255]:[41,38,47,255],4*(128*y+x));
 }
 const env=own(new T.DataTexture(pixels,128,64));
 env.mapping=T.EquirectangularReflectionMapping;env.needsUpdate=true;
 const pbr=(metalness,roughness,extra={})=>own(new T.MeshStandardMaterial({
  vertexColors:true,metalness,roughness,envMap:env,...extra
 }));
 const mats={
  armor:pbr(.38,.39),metal:pbr(.78,.26),soft:pbr(.03,.73),
  paint:own(new T.MeshPhysicalMaterial({vertexColors:true,envMap:env,envMapIntensity:1.6,
   clearcoat:1,clearcoatRoughness:.13,metalness:.48,roughness:.24})),
  glass:pbr(.24,.13,{transparent:true,opacity:.68,depthWrite:false,side:T.DoubleSide}),
  light:own(new T.MeshBasicMaterial({vertexColors:true,toneMapped:false})),
  blur:own(new T.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.3,depthWrite:false,side:T.DoubleSide}))
 };
 // Soft contact without forcing a street-wide shadow map update for every step.
 const shade=new Uint8Array(32*32*4);
 for(let y=0;y<32;y++)for(let x=0;x<32;x++){
  const r=Math.hypot(x-15.5,y-15.5)/15;
  shade[(y*32+x)*4+3]=185*(1-T.MathUtils.smoothstep(r,.25,1));
 }
 const map=own(new T.DataTexture(shade,32,32));map.needsUpdate=true;
 map.magFilter=T.LinearFilter;
 const ground=own(new T.PlaneGeometry().rotateX(-pi/2));
 const shadow=own(new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}));
 function contact(g,w,d){
  const m=new T.Mesh(ground,shadow);
  m.position.y=.018;m.scale.set(w,1,d);g.add(m);
  g.contact=m;return g;
 }
 const cache=new Map();
 function model(key,build,uniform=false){
  if(!cache.has(key)){
   const g=new T.Group(),batches=new Map();
   function part(geo,c,p,kind='armor',rotation=[0,0,0]){
    if(uniform&&kind!=='light')kind='armor';
    geo.rotateX(rotation[0]).rotateY(rotation[1]).rotateZ(rotation[2]).translate(...p);
    geo.deleteAttribute('uv');
    const colors=new Float32Array(geo.attributes.position.count*3),color=new T.Color(c);
    for(let i=0;i<colors.length;i+=3)color.toArray(colors,i);
    geo.setAttribute('color',new T.BufferAttribute(colors,3));
    if(!batches.has(kind))batches.set(kind,[]);
    batches.get(kind).push(geo);
   }
   const oval=(c,p,[x,y,z],k,r,n=10)=>part(new T.SphereGeometry(1,n,Math.ceil(n*.6)).scale(x,y,z),c,p,k,r);
   function rod(c,a,b,r,k,end=r,n=10){
    const d=v(b).sub(v(a)),geo=new T.CylinderGeometry(end,r,d.length(),n);
    geo.applyQuaternion(new T.Quaternion().setFromUnitVectors(v([0,1,0]),d.normalize()));
    part(geo,c,v(a).lerp(v(b),.5).toArray(),k);
   }
   const hoop=(c,p,r,t,rot,k,n=20)=>part(new T.TorusGeometry(r,t,6,n),c,p,k,rot);
   function line(c,points,r,k){
    part(new T.TubeGeometry(new T.CatmullRomCurve3(points.map(v)),points.length*2,r,6),c,[0,0,0],k);
   }
   // Each station specifies height, half width, half depth and fore/aft offset.
   function hull(c,p,rows,k,rot,n=8){
    const xyz=[],idx=[];
    rows.forEach(([y,w,d,z=0],j)=>{
     for(let i=0;i<n;i++){
      const a=(i+.5)*2*pi/n,f=Math.cos(pi/n);
      const corner=n===12&&rot===undefined;
      const edge=t=>corner?Math.sign(t)*Math.pow(Math.abs(t/f),.24):t/f;
      xyz.push(w*edge(Math.sin(a)),y,z+d*edge(Math.cos(a)));
      const l=j*n+i,h=j*n+(i+1)%n;
      if(j)idx.push(l-n,h-n,l,l,h-n,h);
     }
    });
    const top=xyz.length/3-n;
    for(let i=1;i<n-1;i++)idx.push(0,i+1,i,top,top+i,top+i+1);
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));geo.setIndex(idx);geo.computeVertexNormals();
    part(geo,c,p,k,rot);
   }
   function plate(c,p,[w,h,d],k,r){
    hull(c,p,[[-h/2,w*.39,d*.39],[-h*.29,w/2,d/2],[h*.27,w/2,d/2],[h/2,w*.41,d*.4]],k,r);
   }
   build({oval,rod,hoop,line,hull,plate});
   for(const [kind,parts] of batches){
    const geometry=own(mergeGeometries(parts));
    if(kind==='carbon'){
     const pos=geometry.attributes.position,uv=[];
     for(let i=0;i<pos.count;i++){
      const u=pos.getX(i),v=pos.getZ(i)+pos.getY(i)*.6;
      uv.push((u+v)*11,(u-v)*11);
     }
     geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    }
    g.add(new T.Mesh(geometry,mats[kind]));
   }
   cache.set(key,g);
  }
  return cache.get(key).clone();
 }
 function vehicle(police){
  return model(police?'police':'tuner',({hull,plate,oval,rod,line,hoop})=>{
   const paint=police?0xeaf2ff:orange,trim=police?blue:amber,side=[0,pi/2,0],along=[pi/2,0,0];
   // Transverse sections from splitter to tail. Local -Z points forward.
   hull(paint,[0,.7,0],[[-2.19,.82,.18,-.08],[-2.06,1,.26,-.02],[-1.59,1.05,.34],
    [-1,1.02,.36],[-.35,.99,.34],[.85,1.01,.37],[1.42,1.07,.39],[1.98,1.01,.34],[2.14,.93,.23]],'paint',along,12);
   hull(black,[0,.96,0],[[0,.91,1.44,.19],[.12,.87,1.28,.191],[.54,.736,.681,.228],[.62,.694,.61,.25]],'glass',undefined,12);
   hull(paint,[0,1.48,.24],[[0,.77,.8],[.085,.736,.75],[.13,.61,.6]],'paint',undefined,12);
   plate(black,[0,.85,.05],[1.74,.35,2.5],'soft');
   plate(black,[0,.35,-2],[2.14,.115,.55]);
   plate(black,[0,.59,-2.16],[1.46,.35,.16]);
   for(const y of [.49,.57,.65])rod(steel,[-.57,y,-2.25],[.57,y,-2.25],.014,'metal');
   plate(black,[0,.42,1.98],[2.07,.29,.46]);
   plate(black,[0,.82,2.12],[1.94,.23,.1]);
   rod(red,[-.84,.85,2.18],[.84,.85,2.18],.024,'light');
   for(const i of S){
    rod(black,[i*.81,.983,-.699],[i*.81,1.123,-.70],.06);
    oval(black,[i*.39,1.14,.38],[.27,.32,.16],'soft');
    plate(black,[i*.39,1.39,.42],[.34,.22,.19],'soft');
    line(paint,[[i*.859,1,-1.146],[i*.72,1.51,-.38],[i*.7,1.53,.86],[i*.858,1,1.54]],.057,'paint');
    rod(black,[i*.91,1,.3],[i*.746,1.53,.3],.05);
    oval(paint,[i*1.01,1.16,-.68],[.16,.066,.11],'paint');
    rod(black,[i*.87,1.1,-.68],[i*1.01,1.16,-.68],.032);
    plate(black,[i, .37,0],[.19,.22,2.72]);
    plate(police?0x112953:black,[i*1.006,.7,0],[.075,.29,2.05],'paint');
    rod(trim,[i*1.06,.48,-.95],[i*1.06,.48,.95],.026,'light');
    plate(silver,[i*1.012,.92,.38],[.05,.05,.21],'metal');
    line(black,[[i*.38,.91,-2.09],[i*.71,.925,-2.04],[i*.95,.89,-1.83]],.093);
    line(0xe2ffff,[[i*.38,.925,-2.17],[i*.74,.94,-2.11],[i*.99,.91,-1.89]],.038,'light');
    rod(red,[i*.48,.78,2.18],[i*.85,.78,2.18],.038,'light');
    line(paint,[[i*.59,.93,-2.04],[i*.596,1.008,-1.65],[i*.68,1.055,-1.09]],.019,'paint');
    plate(black,[i*.38,1.039,-1.52],[.24,.04,.59],undefined,[.13,0,0]);
    rod(silver,[i*.74,.4,2.08],[i*.74,.4,2.29],.105,'metal');
    rod(black,[i*.74,.4,2.28],[i*.74,.4,2.3],.079);
    if(!police)rod(black,[i*.69,1,1.76],[i*.69,1.29,1.95],.052);
    for(const j of S){
     const z=j*1.39;
     const arch=new Array(9).fill(0).map((_,a)=>[i*1.019,.46+.506*Math.sin(a*pi/8),z+.527*Math.cos(a*pi/8)]);
     line(black,arch,.077);
     line(paint,arch.map(([x,y,z])=>[x*1.035,y+.042,z]),.058,'paint');
     rod(rubber,[i*.89,.46,z],[i*1.134,.46,z],.45,'soft',.45,24);
     for(const x of [.958,1.04])rod(black,[i*x,.46,z],[i*(x+.014),.46,z],.454,'soft',.454,24);
     hoop(black,[i*1.092,.46,z],.374,.081,side,'soft',24);
     hoop(silver,[i*1.155,.46,z],.312,.021,side,'metal',24);
     rod(steel,[i*1.135,.46,z],[i*1.143,.46,z],.253,'metal',.253,20);
     plate(red,[i*1.148,.46,z+.194],[.025,.23,.085]);
     for(let a=0;a<2*pi-.01;a+=pi/4)
      rod(silver,[i*1.18,.46,z],[i*1.16,.46+.31*Math.sin(a),z+.31*Math.cos(a)],.043,'metal',.023,5);
     rod(black,[i*1.17,.46,z],[i*1.204,.46,z],.089);
    }
    if(police){
     rod(black,[i*.43,.4,-2.245],[i*.43,.875,-2.305],.05,'metal');
     rod(steel,[0,.67,-2.298],[i*.43,.67,-2.298],.031,'metal');
     plate(i<0?red:blue,[i*.344,1.734,.14],[.688,.17,.32],'glass');
     for(let q=0;q<5;q++)oval(i<0?red:blue,[i*(.09+q*.122),1.73,.14],[.052,.06,.138],'light',undefined,6);
     for(const j of S)rod(blue,[i*1.05,.61,j*.31],[i*1.05,.79,j*.45],.036,'light');
     rod(blue,[i*1.07,.72,0],[i*1.088,.72,0],.108,'light',.108,6);
     plate(silver,[i*1.054,.72,0],[.034,.33,.29],'metal');
    }
   }
   if(police)plate(black,[0,1.635,.14],[1.49,.066,.41]);
   else plate(black,[0,1.3,1.96],[2.25,.095,.39],'metal',[.14,0,0]);
  });
 }
 function weapon(type){
  const gun=model('weapon'+type,({plate,rod,oval})=>{
   const rocket=type===2,long=type===3,c=long?ice:amber;
   if(type===-1){
    plate(black,[0,-.1,0],[.106,.235,.126],'soft',[.16,0,0]);
    plate(steel,[0,0,.092],[.119,.084,.36]);
    rod(black,[0,.04,.17],[0,.04,.303],.038,'metal');return;
   }
   plate(steel,[0,0,.06],[.132,.153,.45]);
   plate(black,[0,-.117,0],[.078,.21,.092],'soft',[.3,0,0]);
   plate(black,[0,-.123,.19],[.089,.205,.1],undefined,[-.26,0,0]);
   rod(black,[0,0,-.31],[0,0,.49],rocket?.118:.056,'metal');
   for(let i=0;i<5;i++)rod(i===4?c:steel,[0,0,.27+i*.041],[0,0,.295+i*.041],rocket?.13:.067,i===4?'light':'metal');
   rod(steel,[0,0,.48],[0,0,long?.73:.58],rocket?.15:.073,'metal');
   rod(black,[0,0,.57],[0,0,long?.735:.59],rocket?.123:.05);
   if(type===0){
    rod(steel,[0,-.084,.23],[0,-.084,.58],.046,'metal');

    plate(0x854126,[0,-.036,-.222],[.115,.174,.264],undefined,[-.27,0,0]);
   }else if(rocket){
    rod(steel,[0,0,-.347],[0,0,-.195],.158,'metal',.121);
    rod(amber,[0,0,-.2],[0,0,-.164],.127,'light');
    rod(black,[0,.136,-.124],[0,.136,.105],.05);
   }else if(long){
    for(const i of S){
     rod(silver,[i*.071,0,.22],[i*.071,0,.682],.027);
     rod(ice,[i*.095,0,.28],[i*.095,0,.649],.011,'light');
    }
    plate(silver,[0,.002,-.22],[.14,.163,.231]);
   }else{

    plate(black,[0,-.047,-.299],[.09,.21,.059]);
   }
   for(const i of S)plate(c,[i*.067,0,.059],[.01,.019,.13],'light');
   rod(black,[0,.106,-.12],[0,.106,.12],.047);
   oval(c,[0,.106,.12],[.035,.035,.012],'light');
  },true);
  if(type===0||type===-1){
   const part=model('action'+type,({plate,rod})=>{
    if(type===0){
     rod(0x854126,[0,-.084,.226],[0,-.084,.413],.073);
     for(let i=0;i<6;i++)rod(black,[0,-.084,.24+i*.03],[0,-.084,.25+i*.03],.075);
    }else{
     plate(silver,[0,.055,.09],[.132,.083,.38],'metal');
     plate(amber,[0,.106,.24],[.028,.026,.03],'light');
    }
   });
   gun.add(part);gun.action=part;
  }
  return gun;
 }
 function cartridge(type){
  if(type===2)return rocket();
  return model('load'+type,({rod,plate})=>{
   if(type===0){
    rod(red,[0,0,-.09],[0,0,.09],.046,'paint');
    rod(amber,[0,0,-.112],[0,0,-.065],.05,'metal');return;
   }
   const h=type===1?.36:type===3?.255:.19;
   plate(steel,[0,0,0],[.097,h,.123],'metal');
   for(const sign of S)plate(black,[0,sign*h*.45,0],[.111,.039,.135]);
   plate(type===3?ice:amber,[0,0,0],[.102,h*.52,.13],'light');
  });
 }
 function soldier(type){
  const body=new T.Group(),limbs=[],heavy=type==='heavy',patrol=type==='patrol',chief=type==='captain';
  const color=chief?0xb62337:heavy?0x405473:patrol?0x286ad0:0x293043;
  const accent=chief?amber:heavy?orange:patrol?ice:0x70ffa4;
  const upper=model(type,({hull,plate,oval,rod,line})=>{
   hull(color,[0,0,0],[[.76,.155,.119],[.98,.18,.129],[1.24,.252,.16],[1.38,.198,.12],[1.42,.11,.08]]);
   hull(black,[0,0,.06],[[.95,.153,.1],[1.23,.221,.152],[1.35,.17,.108]]);
   plate(color,[0,1.24,.197],[.35,.19,.067]);
   plate(accent,[0,1.25,.235],[.17,.025,.018],'light');
   oval(black,[0,.875,0],[.228,.093,.172],'soft');
   plate(silver,[0,.872,.17],[.09,.063,.036],'metal');
   rod(black,[0,1.32,0],[0,1.55,0],.105);
   for(const i of S){
    plate(steel,[i*.11,1.025,.169],[.14,.156,.081]);
    plate(black,[i*.202,.86,.062],[.084,.156,.133]);
    plate(heavy?steel:color,[i*.264,1.306,0],heavy?[.31,.31,.41]:[.205,.18,.278],undefined,[0,0,-i*.45]);
    if(chief){
     plate(amber,[i*.273,1.39,0],[.22,.062,.31],'metal',[0,0,-i*.42]);
    }
   }
   if(heavy){
    hull(steel,[.17,0,.54],[[.18,.285,.062],[.39,.483,.088],[1.17,.472,.088],[1.41,.307,.054]]);
    plate(black,[.17,1.14,.63],[.69,.21,.05]);
    plate(ice,[.17,1.14,.661],[.54,.057,.018],'light');
    for(const i of S){
     rod(black,[.17+i*.359,.408,.591],[.17+i*.359,1.19,.591],.034);
     for(const y of [.46,.94])oval(silver,[.17+i*.359,y,.627],[.027,.027,.016]);
    }
    for(const i of S)plate(orange,[.17+i*.123,.74,.635],[.292,.071,.029],undefined,[0,0,i*.48]);
   }
  },true);
  body.add(upper);
  const head=model(type+'head',({oval,line,plate,rod})=>{
   oval(patrol?0xb97550:black,[0,1.562,.021],[.164,.196,.159],'soft');
   oval(color,[0,1.673,-.012],[.196,.171,.197]);
   oval(black,[0,1.63,.098],[.207,.047,.16]);
   oval(black,[0,1.581,.132],[.174,.081,.089],'metal');
   line(accent,[[-.15,1.58,.18],[0,1.563,.221],[.15,1.58,.18]],.018,'light');
   if(!patrol){
    plate(steel,[0,1.483,.168],[.17,.132,.106]);
    for(const y of [1.46,1.49,1.52])rod(black,[-.051,y,.224],[.051,y,.224],.009);
   }
   for(const i of S){
    if(patrol&&i===1){
     oval(0x78422b,[0,1.488,.167],[.035,.007,.007],'soft');
    }
    plate(black,[i*.183,1.584,0],[.073,.183,.144]);
    if(chief)rod(amber,[i*.154,1.69,0],[i*.246,1.942,-.093],.058,'metal',.006);
   }
  },true);
  const neck=new T.Group();
  neck.position.y=1.42;head.position.y=-1.42;neck.add(head);upper.add(neck);

  for(const sign of S)for(const arm of [true,false]){
   const length=arm?.297:.395,r=arm?.086:.108;
   const pivot=model(type+'upper'+arm,({rod,oval})=>{
    rod(black,[0,0,0],[0,-length,0],r,'soft',r*.77);
    oval(color,[0,-length*.42,0],[r*1.13,length*.48,r*1.16]);
   },true);
   const joint=model(type+'lower'+arm,({rod,oval,plate})=>{
    oval(black,[0,0,0],[r,r,r]);
    rod(color,[0,-.036,0],[0,-length*.88,0],r,'armor',r*.71);
    plate(steel,[0,-.047,r*.78],[r*1.36,r*1.75,r*.65]);
    if(arm)oval(black,[0,-length,.01],[.078,.1,.086],'soft');
    else plate(black,[0,-.373,.05],[.19,.119,.308],'soft');
   },true);
   (arm?upper:body).add(pivot);pivot.position.set(sign*(arm?.25:.113),arm?1.301:.824,0);
   pivot.add(joint);joint.position.y=-length;
   limbs.push({sign,arm,pivot,joint});
  }
  const gun=weapon(chief?3:1);gun.position.set(heavy?-.328:-.25,1.176,.306);upper.add(gun);
  contact(body,.94,.71);
  if(chief)body.scale.setScalar(1.35);
  // Keep the trigger hand on the receiver while march animates the torso and free arm.
  const hand=limbs.find(l=>l.arm&&l.sign<0);
  const support=limbs.find(l=>l.arm&&l.sign>0);
  function grip(aim=0,kick=0,hit=0,pace=0){
   const sway=Math.sin(unit.phase)*Math.min(1,pace/3);
   body.contact.position.y=(.018-body.position.y)/body.scale.y;
   upper.rotation.set(.12*aim-.32*kick-.52*hit+.16*pace/4,0,.064*sway);
   upper.position.set(.035*sway,.824*(1-Math.cos(upper.rotation.x)),-.824*Math.sin(upper.rotation.x));
   neck.rotation.set(-upper.rotation.x*.7,-sway*.09,-sway*.045);
   hand.pivot.rotation.set(.55*sway*(1-aim)-.44*aim+.36*kick,0,heavy?-.32:0);
   hand.joint.rotation.set(-1.81-.42*kick,0,heavy?-.21:0);
   if(aim){
    support.pivot.rotation.x+=( -.86-support.pivot.rotation.x)*aim;
    support.joint.rotation.set(support.joint.rotation.x*(1-aim)-.88*aim,-.85*aim,0);
   }else support.joint.rotation.y=0;
   gun.position.set(0,-.297,0).applyEuler(hand.joint.rotation).add(hand.joint.position)
    .applyEuler(hand.pivot.rotation).add(hand.pivot.position);
   gun.position.y+=.094;
   gun.rotation.x=.42*(1-aim)+.26*sway*(1-aim)-upper.rotation.x-.31*kick;
  }
  const unit={body,upper,limbs,gun,soldier:true,phase:0,grip};
  grip();
  return unit;
 }
 function drone(){
  const g=model('drone',({oval,hoop,rod,hull})=>{
   const weave=new Uint8Array(16*16*4);
   for(let x=0;x<16;x++)for(let y=0;y<16;y++){
    const warp=(x>>3)===(y>>3),thread=warp?x:y;
    const l=(warp?172:93)+44*Math.sin(pi*thread/8)+(thread%2)*26;
    weave.set([l,l,l,255],4*(16*y+x));
   }
   const fiber=own(new T.DataTexture(weave,16,16));
   fiber.wrapS=fiber.wrapT=T.RepeatWrapping;
   fiber.generateMipmaps=true;fiber.minFilter=T.LinearMipmapLinearFilter;fiber.needsUpdate=true;
   mats.carbon=pbr(.49,.29,{map:fiber});
   hull(0x414959,[0,1.25,0],[[-.145,.18,.21],[0,.39,.425],[.106,.305,.29],[.16,.125,.17]],'carbon');
   oval(steel,[0,1.356,0],[.24,.076,.373],'carbon');
   oval(black,[0,1.055,.185],[.149,.155,.165]);
   rod(steel,[0,1.06,.295],[0,1.06,.373],.103,'armor');
   oval(red,[0,1.06,.38],[.078,.078,.036],'light');
   rod(red,[0,1.055,.4],[0,.93,.91],.009,'light',.002);
   for(const i of S)for(const j of S){
    const x=.63*i,z=.416*j;
    rod(steel,[0,1.209,0],[x,1.322,z],.091,'carbon',.044);
    hoop(black,[x,1.382,z],.333,.024,[pi/2,0,0]);
    rod(black,[x,1.26,z],[x,1.414,z],.071);
    rod(j>0?red:ice,[x,1.41,z],[x,1.432,z],.056,'light');
   }
  });
  for(const i of S)for(const j of S){
   const rotor=model('rotor',({oval})=>{
    for(const a of [0,pi/2])oval(silver,[0,0,0],[.313,.008,.052],'blur',[0,a,0],8);
   });
   rotor.name='rotor';rotor.position.set(.63*i,1.387,.416*j);g.add(rotor);
  }
  return g;
 }
 function boss(){
  return model('boss',({hull,rod,hoop,plate,oval})=>{
   const wine=0x982433;
   hull(black,[0,0,0],[[1.55,.72,.54],[2.45,.88,.63],[3.55,1.68,.86],[4,1.29,.68],[4.23,.65,.5]]);
   plate(steel,[0,4.13,.34],[1.14,.84,1.08]);
   plate(black,[0,4.23,.89],[1,.33,.19]);
   plate(red,[0,4.23,1],[.76,.076,.04],'light');
   for(const i of S){
    const x=i*1.03;
    for(const y of [2.41,2.74,3.07,3.4])plate(y>3?wine:steel,[i*.86,y,.563],[1.41,.47,.72],undefined,[0,i*.24,i*.31]);
    plate(steel,[i*1.62,4.028,0],[1.176,1.13,1.62],undefined,[-.1,0,-i*.16]);
    for(const a of [-1,0,1])for(const b of S){
     const X=i*1.62+a*.303,Y=3.974+b*.216;
     rod(black,[X,Y,.62],[X,Y,.94],.144);
     rod(red,[X,Y,.941],[X,Y,1.012],.091,'light',.038);
    }
    const A=i*2.19;
    rod(steel,[i*1.32,3.49,0],[A,2.54,.17],.447);
    plate(wine,[A,2.814,.33],[1.17,1.31,1.52],undefined,[0,0,i*.22]);
    rod(black,[A,2.73,.56],[A,2.73,1.34],.547,'metal',.48,16);
    if(i>0){
     for(let j=0;j<6;j++){
      const X=A+.29*Math.sin(j*pi/3),Y=2.73+.29*Math.cos(j*pi/3);
      rod(steel,[X,Y,1.31],[X,Y,2.19],.133,'metal');
      rod(black,[X,Y,2.19],[X,Y,2.21],.09);
     }
     hoop(black,[A,2.73,1.91],.41,.065,[0,0,0]);
    }else{
     rod(steel,[A,2.73,1.32],[A,2.73,1.97],.453,'metal',.542);
     hoop(amber,[A,2.73,1.99],.384,.055,[0,0,0],'light');
     oval(ice,[A,2.73,2],[.31,.31,.138],'light');
    }
    rod(steel,[i*.63,2,0],[x,1.23,.37],.421);
    rod(black,[x,1.23,.37],[x,.55,-.26],.345);
    rod(silver,[x*1.35,1.42,.12],[x*1.35,.39,-.42],.086,'metal');
    for(const h of [1.14,1.29,1.44])plate(black,[x,h,.837+(h-1.29)*.34],[.47,.057,.06]);
    plate(wine,[x,1.29,.47],[.87,.91,.69],undefined,[.33,0,0]);
    plate(steel,[x,.66,-.28],[.89,.84,.83],undefined,[-.31,0,0]);
    plate(black,[x,.259,.19],[1.14,.51,1.68]);
    for(const j of S)plate(steel,[x+j*.249,.236,.736],[.46,.44,.88],undefined,[.22,0,0]);
   }
   for(let j=0;j<12;j++){
    const a=j*pi/6;
    plate(steel,[.694*Math.sin(a),3.11+.694*Math.cos(a),1.031],[.16,.195,.105],'metal',[0,0,-a]);
   }
   for(const [r,z,c] of [[.69,.94,black],[.525,1.06,silver],[.4,1.17,red]])
    hoop(c,[0,3.11,z],r,.105,[0,0,0],c===red?'light':'metal');
   oval(amber,[0,3.11,1.1],[.36,.36,.24],'light');
  });
 }
 function cat(){
  const fur=0xee8424,cream=0xffdfae;
  const g=model('cat',({oval,rod,hoop,hull,plate})=>{
   oval(fur,[0,.446,0],[.236,.252,.456],'soft',undefined,16);
   oval(black,[0,.47,.08],[.252,.254,.266]);
   plate(steel,[0,.689,.046],[.37,.099,.33]);
   hoop(blue,[0,.581,.324],.191,.045,[pi/2,0,0]);
   oval(ice,[0,.546,.532],[.052,.067,.042],'light');
   oval(fur,[0,.79,.392],[.337,.28,.281],'soft',undefined,20);
   for(const i of S){
    hull(fur,[i*.219,.92,.374],[[0,.134,.121],[.103,.102,.069],[.274,.009,.009,-.031]],'soft',[0,0,-i*.246]);
    hull(0x7c3534,[i*.231,.984,.469],[[0,.077,.021],[.17,.006,.005,-.103]],'soft',[0,0,-i*.246]);
    const rot=[0,i*.36,i*.23];
    oval(black,[i*.139,.823,.628],[.104,.094,.052],'soft',rot);
    oval(ice,[i*.14,.821,.65],[.079,.071,.046],'light',rot);
    oval(black,[i*.133,.82,.691],[.019,.061,.012],'soft',rot);
    oval(0xffffff,[i*.15,.85,.696],[.014,.014,.009],'light');
    oval(cream,[i*.061,.711,.649],[.087,.062,.054],'soft');
    for(const j of S){
     oval(fur,[i*.156,.272,j*.28],[.093,.226,.107],'soft');
     oval(cream,[i*.156,.084,j*.28+.032],[.108,.079,.131],'soft');
     for(const s of [-1,0,1])oval(cream,[i*.156+s*.054,.058,j*.28+.132],[.038,.043,.046],'soft',undefined,6);
    }
   }
   oval(black,[0,.738,.702],[.041,.029,.02]);
   for(const x of [-.068,0,.068])rod(0x9b4618,[x,1.058,.47],[x,.954,.631],.026,'soft',.003);
  });
  const tail=model('tail',({line,oval})=>{
   line(fur,[[0,0,0],[.12,.094,-.25],[.23,.383,-.37],[.168,.612,-.429],[.026,.638,-.418]],.054,'soft');
   oval(cream,[.026,.638,-.418],[.088,.059,.059],'soft');
  });
  tail.position.set(0,.407,-.32);tail.name='tail';g.add(tail);return g;
 }
 const ammoBox=()=>model('ammoBox',({plate,rod})=>{
  const mint=0x48ffac;
  plate(0x165345,[0,0,0],[1.1,.56,.64]);
  for(const i of S){
   plate(black,[0,i*.28,0],[1.16,.09,.7]);
   plate(mint,[0,i*.22,0],[1.12,.035,.66],'light');
   plate(steel,[i*.45,0,0],[.11,.65,.72],'metal');
   rod(steel,[i*.21,.32,0],[i*.21,.45,0],.038,'metal');
   for(const x of [-.16,0,.16]){
    rod(amber,[x,-.14,i*.34],[x,.055,i*.34],.057,'metal');
    rod(0xffec94,[x,.055,i*.34],[x,.15,i*.34],.049,'light',.012);
   }
  }
  rod(black,[-.24,.45,0],[.24,.45,0],.046);
 });
 const crate=()=>model('crate',({plate,rod,hoop})=>{
  plate(steel,[0,.45,0],[.92,.81,.92]);
  plate(amber,[0,.831,0],[1,.19,1]);
  for(const i of S){
   for(const j of S)rod(black,[i*.356,.059,j*.356],[i*.356,.84,j*.356],.091);
   for(const a of [0,pi/2])for(const b of [0,pi/2])
    plate(ice,[i*.468*Math.sin(a),.444,i*.468*Math.cos(a)],[.35,.085,.024],'light',[0,a,b]);
  }
  hoop(black,[0,.936,0],.21,.041,[pi/2,0,0]);
 });
 const rocket=()=>model('rocket',({rod,plate})=>{
  rod(steel,[0,0,-.4],[0,0,.17],.109,'metal',.137,20);
  rod(orange,[0,0,.17],[0,0,.34],.138,'paint',.104,20);
  rod(silver,[0,0,.34],[0,0,.53],.104,'metal',.009,20);
  for(const z of [-.34,.12])rod(amber,[0,0,z],[0,0,z+.047],.141,'light');
  for(let i=0;i<4;i++){
   const a=i*pi/2;
   plate(orange,[.147*Math.cos(a),.147*Math.sin(a),-.275],[.16,.028,.23],'paint',[0,-.36,a]);
  }
  rod(black,[0,0,-.475],[0,0,-.38],.129,'metal',.093);
 });
 return {
  cartridge,
  soldier,weapon,drone,rocket,ammoBox,
  vehicle:police=>contact(vehicle(police),3.65,6.35),
  boss:()=>contact(boss(),6,3.2),
  cat:()=>contact(cat(),1.03,1.52),
  crate:()=>contact(crate(),1.82,1.82)
 };
}
