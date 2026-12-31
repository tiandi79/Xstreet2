import * as T from './three.module.js'
import {march} from './battle-soldier.js'

const looks=[
 {hairColor:'#492b21',topColor:'#159798',bottomColor:'#34496b'},
 {hairColor:'#663826',topColor:'#c54a37',bottomColor:'#344955',hair:'bob',gender:'female'},
 {hairColor:'#191820',topColor:'#edac38',bottomColor:'#34314a',hair:'buzz',build:1.06},
 {hairColor:'#81492d',topColor:'#405fa5',bottomColor:'#82654b',hair:'ponytail',gender:'female'}
]
const {sin,cos,PI,exp,abs}=Math
const bell=x=>exp(-x*x)
const skin=[.61,0],cloth=[.85,0],hair=[.45,.05],shoe=[.4,.08]

// Sections in millimetres: height, half width, depth, forward offset, lateral offset, occlusion.
function sculpt(o){
 const pos=[],rgb=[],index=[],surface=[]
 let bone=0
 function loft(color,finish,rows,n=12,detail=1,shape=()=>{}){
  const tint=new T.Color(color),start=pos.length/3
  const rings=rows.map(([y,w,d,z=0,x=0,a=1])=>[y,w,d,z,x,a])
  if(o.cap||o.backpack||o.glasses)n=Math.max(7,n-1)
  const last=(rings.length-1)*detail
  for(let j=0;j<=last;j++){
   const k=Math.floor(j/detail),t=j/detail-k
   const [y,w,d,z,x,a]=rings[k].map((b,i)=>{
    if(!t)return b
    const p=rings[Math.max(0,k-1)][i],c=rings[k+1][i],q=rings[Math.min(k+2,rings.length-1)][i]
    return b+.5*t*(c-p+t*(2*p-5*b+4*c-q+t*(3*(b-c)+q-p)))
   })
   for(let i=0;i<n;i++){
    const angle=2*PI*i/n,s=sin(angle),f=cos(angle)
    const v={x:x+s*w,y,z:z+f*d,a}
    shape(v,s,f,j/last,angle)
    if(bone===2||bone===4)v.y+=42
    else if(!bone&&v.y>920&&v.y<1535&&finish!==hair)v.y+=42*T.MathUtils.smoothstep(v.y,930,1380)*(1-T.MathUtils.smoothstep(v.y,1430,1535))
    pos.push(v.x/1000,v.y/1000,v.z/1000)
    rgb.push(tint.r*v.a,tint.g*v.a**(finish===skin?1.23:1),tint.b*v.a**(finish===skin?1.42:1))
    surface.push(...finish,bone)
    const l=start+j*n+i,r=start+j*n+(i+1)%n
    if(j)index.push(l-n,r-n,l,l,r-n,r)
   }
  }
  const end=start+last*n
  for(let i=1;i<n-1;i++)index.push(start,start+i+1,start+i,end,end+i,end+i+1)
 }
 const female=o.gender==='female',b=(female?.9:1)*(o.build??1)
 const face=o.skinColor??'#dc946b',h=o.hairColor,tee=o.topColor,pants=o.bottomColor
 const dark='#212633',trim=new T.Color(tee).multiplyScalar(.58)
 const fit=b*(o.top==='loose'?1.08:o.top==='slim'?.96:1)
 const leg=o.bottom==='straight'?1.12:o.bottom==='slim'?.93:1
 // Pelvis and core, with the shirt draped over the ribs.
 loft(pants,cloth,[[809,50,53],[846,151*b,87,-9],[895,168*b,119,-7,0,.76],[956,149*b,111]],14,2)
 loft(face,skin,[[939,123*b,83],[1090,125*b,86],[1260,152*b,99],[1350,139*b,76],[1410,55,52]],10,1)
 loft(tee,cloth,[[904,175,132,-6,0,.7],[910,176,133,-6],[931,173,130,-5],[1000,154,112],[1075,female?139:151,109],[1160,165,116],[1245,192,127,2],[1308,204,117,-3],[1353,204,98,-6],[1376,183,84,-5],[1394,126,74],[1424,73,66]],18,2,(v,s,f,t,u)=>{
  v.x*=fit
  v.z+=f*bell((v.y-1250)/75)*(female?21:9)*bell((abs(v.x)-83)/66)
  v.z+=f*3*sin(8*u+v.y*.013)*bell((v.y-963)/123)
  v.a*=1-.25*abs(s)**6*bell((v.y-1230)/98)-.12*bell((v.y-1415)/15)
  v.y-=Math.max(f,0)**3*26*bell((v.y-1424)/48)
 })
 const neckLine=(v,s,f)=>v.y-=26*Math.max(f,0)**3
 loft(trim,cloth,[[1415,84,75],[1427,78,70],[1429,68,62,0,0,.65]],24,1,neckLine)
 loft(face,skin,[[1382,80,69,0,0,.53],[1424,61,57,-3,0,.74],[1480,51,52,-6,0,.65],[1574,61,60,0,0,.55]],14,2)
 // Jaw, orbital recesses, cheekbones and brow.
 loft(face,skin,[[1535,21,29,59,0,.76],[1544,47,59,36],[1570,69,83,13],[1607,78,98,4],[1640,81,99,1],[1682,80,96,-2],[1721,70,81,-5],[1750,39,51,-8],[1757,8,10]],24,2,(v,s,f)=>{
  if(f<0)return
  const x=abs(v.x),eye=bell((x-32)/21)*bell((v.y-1634)/11)
  v.z+=f*(.16*x-6*eye+5*bell((v.y-1650)/8)+4*bell((v.y-1611)/14)*bell((x-41)/24))
  v.a*=1-.23*eye-.2*bell((v.y-1690)/19)
 })
 loft(face,skin,[[1596,9,6,102,0,.62],[1602,16,12,106],[1609,11,14,110],[1624,8,11,103],[1653,7,6,98]],10,2)
 loft('#a45446',skin,[[1568,9,3,96],[1574,23,5,97],[1577,21,5,97,0,.57],[1581,11,4,98]],14,1,(v,s)=>v.y+=2*abs(s))
 for(const side of [-1,1]){
  loft(face,skin,[[1590,5,8,0,79*side],[1606,10,15,-3,82*side],[1634,12,17,-6,82*side],[1647,6,11,-5,80*side]],9,2,(v,s,f)=>{v.a*=1-.36*Math.max(f,0)})
  loft(face,skin,[[1598,4,4,104,11*side,.6],[1603,7,9,104,11*side],[1610,4,5,104,10*side]],8)
  function eye(color,z,w,d,height,y,x=32){
   loft(color,skin,[[y-height,w*.23,1,z,x*side],[y,w,d,z,x*side],[y+height,w*.27,1,z,x*side]],8,2,(v,s)=>{
    v.z-=.41*(abs(v.x)-32)
    v.y+=side*s*w*.04-(y>1640?3*s*s:0)
   })
  }
  eye('#f2dfce',96,15,5,5,1633)
  eye('#624132',100,5,2,4.9,1633)
  eye('#211b22',101,3.6,2,4,1633)
  eye(h,102,20,4,3,1650,34)
  if(o.glasses)eye('#28313b',111,26,4,17,1633)
 }
 if(o.glasses)loft(dark,shoe,[[1634,17,2,116],[1638,17,2,116]],8)
 // Hairline drops behind the ears. Offset ridges sweep away from the part.
 const buzz=o.hair==='buzz',bob=o.hair==='bob',pony=o.hair==='ponytail'
 loft(h,hair,[[1681,82,103,-3],[1697,90,111,-4],[1724,89,107,-7],[1753,72,89,-7,-4],[1771,45,61,-8,-9],[1778,13,19,-6,-11]],18,2,(v,s,f,t,u)=>{
  const drop=(1-t)**2
  v.y-=drop*(bob?204*(1-Math.max(f,0)**3):44*(1-Math.max(f,0)**3)+80*Math.max(-f,0)+31*bell((f-.52)/.14))
  if(!bob)v.x*=1-.19*drop*Math.max(-f,0)
  v.z+= (1-t)**6*24*Math.max(-f,0)
  if(bob)v.x*=1+.21*(1-t)
  if(buzz){v.x*=.96;v.z*=.96;v.y-=12*t}
  v.a*=.94+.06*cos(10*u+4*t)
 })
 if(!buzz&&!pony)for(const side of [-1,1]){
  const wide=side===-1
  loft(h,hair,[[1670,8,8,87,side*50],[1687,wide?41:25,23,83,side*42],[1720,wide?58:34,42,68,side*36],[1755,wide?52:34,49,42,side*33],[1776,wide?30:17,27,22,side*31],[1781,3,4,12,side*31]],10,2,(v,s,f,t,u)=>{
   v.y+=side*s*(wide?-13:-7)*sin(PI*t)-t*(wide?2:12)
   v.x+=16*sin(PI*t)+9*t
   v.a*=.92+.08*sin(5*u-4*t)
  })
 }
 if(pony)loft(h,hair,[[1360,12,15,-158],[1450,41,34,-134],[1570,35,33,-129],[1660,23,27,-109],[1684,13,17,-94]],10,2)
 if(o.cap){
  loft(dark,cloth,[[1708,99,119],[1753,96,112],[1791,62,79],[1798,17,25]],14,2)
  loft(dark,cloth,[[1703,77,76,103],[1712,84,80,103]],16)
 }
 if(o.backpack){
  loft(dark,cloth,[[988,109,43,-142],[1032,149,83,-155],[1270,141,75,-146],[1356,93,48,-115]],10,2)
  for(const side of [-1,1])loft(dark,cloth,[[1110,18,24,63,side*128],[1260,20,25,102,side*115],[1376,19,59,43,side*119],[1406,18,72,-18,side*110]],8,2)
 }
 for(const side of [-1,1]){
  bone=side<0?1:3
  const hip=side*87*b
  const trouser=(v,s,f)=>{
   v.x=hip+v.x*(v.y>600?Math.min(b,1.02):leg)+side*7*bell((v.y-450)/170)
   v.a*=1-.19*Math.max(0,-side*s)*bell((v.y-730)/205)-.18*Math.max(0,-f)*bell((v.y-427)/35)
  }
  loft(pants,cloth,[[93,61,65,0,0,.65],[103,63,67],[130,61,65],[180,54,59,-4],[296,69,82,-14],[364,65,72,-6],[413,63,68,3],[449,66,73,5],[516,70,79],[646,80,94],[760,87,108,-4],[832,85,115,-8],[868,77,103,-6],[903,45,61,-4,0,.76]],10,2,trouser)
  const foot=(v,s,f)=>{v.x+=hip;v.y+=Math.max(0,f)**5*8}
  loft('#e1ded2',shoe,[[0,60,132,49],[7,68,142,50],[29,69,144,50],[34,66,141,50]],16,1,foot)
  loft('#293442',shoe,[[34,69,144,50],[60,66,137,48],[78,62,116,32],[103,68,86,4],[127,67,74,-2,0,.64]],16,2,foot)
  bone++
  const shoulder=side*201*b
  const arm=(v,s,f)=>{v.x+=shoulder-side*29*Math.max(0,(755-v.y)/164)**2
   if(v.y<673)v.a*=1-.13*(673-v.y)/82*(1+cos(v.z*.29))
   v.a*=1-.24*bell((v.y-1168)/28)-.12*bell((v.y-994)/24)*Math.max(f,0)}
  loft(face,skin,[[591,10,22,12],[603,15,35,12],[673,21,46,13],[714,25,46,14],[755,29,36,13],[804,33,39,9],[902,47,54],[960,45,50,-4],[1004,41,45,-6],[1064,49,56],[1146,56,62],[1240,55,59]],10,2,arm)
  const sleeve=(v,s,f)=>{
   v.x=shoulder+v.x*fit-side*Math.max(0,v.y-1300)*.58
   v.a*=1-.27*Math.max(0,-s*side)
  }
  loft(tee,cloth,[[1162,70,77],[1200,72,79],[1277,78,87],[1321,74,81],[1355,54,62],[1375,21,31]],10,2,sleeve)
  loft(trim,cloth,[[1155,71,78],[1174,73,80]],10,1,sleeve)
  loft(face,skin,[[653,8,9,76,-side*10],[668,13,14,75,-side*11],[704,14,21,58,-side*9],[733,13,16,42]],8,2,arm)
 }
 const g=new T.BufferGeometry()
 for(const [key,array] of Object.entries({position:pos,color:rgb,surface}))g.setAttribute(key,new T.Float32BufferAttribute(array,3))
 g.setIndex(index)
 g.computeVertexNormals()
 return g
}

// The same joint angles come from uniforms for a standalone actor and attributes for crowds.
function fabric(b){
 const m=new T.MeshStandardMaterial({vertexColors:true})
 const pose=[new T.Vector4(),new T.Vector4(),new T.Vector4()]
 m.userData.pose=pose
 m.onBeforeCompile=s=>{
  pose.forEach((value,i)=>s.uniforms['pose'+i]={value})
  s.vertexShader=`
  #ifdef USE_INSTANCING
    attribute vec4 pose0,pose1,pose2;
  #else
    uniform vec4 pose0,pose1,pose2;
  #endif
  attribute vec3 surface;
  varying vec2 finish;
  mat2 turn(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
  `+s.vertexShader.replace('#include <beginnormal_vertex>',`
   vec3 p=position,objectNormal=normal;
   finish=surface.xy;
   float id=surface.z;
   bool arm=id==2. || id==4.;
   if(id>0.){
    float side=id<3.?-1.:1.;
    vec4 pairAngles=id<3.?pose0:pose1;
    vec2 angles=arm?pairAngles.zw:pairAngles.xy;
    vec3 base=vec3(side*(arm?.201:.087)*${b.toFixed(6)},arm?1.342:.824,0.);
    p-=base;
    float hinge=arm?-.30:-.395;
    mat2 bend=turn(angles.y*(1.-smoothstep(hinge-.076,hinge+.076,p.y)));
    p.y-=hinge;
    p.yz=bend*p.yz;
    p.y+=hinge;
    objectNormal.yz=bend*objectNormal.yz;
    if(arm){
     mat2 spread=turn(side<0.?pose2.x:pose2.y);
     p.xy=spread*p.xy;
     objectNormal.xy=spread*objectNormal.xy;
    }
    mat2 stride=turn(angles.x);
    p.yz=stride*p.yz;
    objectNormal.yz=stride*objectNormal.yz;
    p+=base;
   }
   if(arm||id==0.){
    mat2 lean=turn(pose2.z);
    p.y-=.824;
    p.yz=lean*p.yz;
    p.y+=.824;
    objectNormal.yz=lean*objectNormal.yz;
   }
  `).replace('#include <begin_vertex>','vec3 transformed=p;')
  s.fragmentShader='varying vec2 finish;\n'+s.fragmentShader
   .replace('#include <roughnessmap_fragment>','float roughnessFactor=finish.x;')
   .replace('#include <metalnessmap_fragment>','float metalnessFactor=finish.y;')
 }
 m.customProgramCacheKey=()=>String(b)
 return m
}
function angles(actor,out){
 const l=actor.limbs
 for(let i=0;i<2;i++){
  const leg=l[i*2],arm=l[i*2+1]
  out[i].set(leg.pivot.rotation.x,leg.joint.rotation.x,arm.pivot.rotation.x,arm.joint.rotation.x)
 }
 out[2].set(l[1].pivot.rotation.z,l[3].pivot.rotation.z,actor.upper.rotation.x,0)
}
export function civilianFactory(){
 const cache=new Map()
 return function create(id=0,options={}){
  if(typeof id==='object'){options=id;id=0}
  const o={...looks[id%looks.length],...options},key=JSON.stringify(o)
  const b=(o.gender==='female'?.9:1)*(o.build??1)
  if(!cache.has(key))cache.set(key,sculpt(o))
  const body=new T.Group(),upper=new T.Group(),limbs=[],coat=fabric(b)
  const mesh=new T.Mesh(cache.get(key),coat)
  body.add(mesh,upper)
  body.userData.appearanceId=String(id)
  for(const side of [-1,1])for(const arm of [false,true]){
   const pivot=new T.Group(),joint=new T.Group()
   pivot.add(joint)
   ;(arm?upper:body).add(pivot)
   if(arm)pivot.rotation.z=side*.155
   limbs.push({pivot,joint,arm,sign:arm?side:-side})
  }
  const actor={body,upper,limbs,coat,mesh,soldier:true,phase:id}
  mesh.onBeforeRender=()=>angles(actor,coat.userData.pose)
  return actor
 }
}
export function createStreetNPC(scene,points,capacity=20,instanced=true,styles=looks){
 const create=civilianFactory(),active=[]
 const pools=styles.map(style=>{
  const actors=[],base=create(style)
  let batch
  if(instanced){
   const g=new T.InstancedBufferGeometry(),src=base.mesh.geometry
   g.index=src.index
   for(const [k,v] of Object.entries(src.attributes))g.setAttribute(k,v)
   for(let j=0;j<3;j++)g.setAttribute('pose'+j,new T.InstancedBufferAttribute(new Float32Array(capacity*4),4))
   batch=new T.InstancedMesh(g,base.coat,capacity)
   batch.frustumCulled=false
   scene.add(batch)
  }
  return {actors,batch,style,base}
 })
 return function update(x,z,radius,time,dt){
  for(const a of active)a.body.visible=false
  active.length=0
  for(const pool of pools)pool.count=0
  const nearby=[]
  points.forEach((p,id)=>{
   const px=p.x+.28*sin(time+id),pz=p.z+.28*cos(time+id)
   const d=(px-x)**2+(pz-z)**2
   if(d<=radius*radius)nearby.push({id,px,pz,d})
  })
  nearby.sort((a,b)=>a.d-b.d)
  for(const {id,px,pz} of nearby.slice(0,capacity)){
   const pool=pools[id%styles.length],{actors,batch}=pool,i=pool.count++
   if(!actors[i]){
    actors[i]=i?create(pool.style):pool.base
    if(!batch)scene.add(actors[i].body)
   }
   const a=actors[i]
   active.push(a)
   a.body.userData.appearanceId=String(id)
   a.phase=id+(time-dt)*5.65
   march(a,1,dt)
   a.body.position.set(px,a.body.position.y,pz)
   a.body.rotation.y=time+id+PI/2
   a.body.visible=true
   if(batch){
    a.body.updateMatrix()
    batch.setMatrixAt(i,a.body.matrix)
    const pose=a.coat.userData.pose
    angles(a,pose)
    pose.forEach((v,j)=>v.toArray(batch.geometry.attributes['pose'+j].array,4*i))
   }
  }
  for(const {batch,count} of pools)if(batch){
   batch.visible=!!count
   batch.count=count
   batch.instanceMatrix.needsUpdate=true
   for(let j=0;j<3;j++)batch.geometry.attributes['pose'+j].needsUpdate=true
  }
  return active.length
 }
}

export function studio(renderer,scene){
 const room=new T.Scene(),generator=new T.PMREMGenerator(renderer)
 room.background=new T.Color('#879bb5')
 for(const [x,y,z] of [[-3,3,2],[2,2,-3]]){
  const panel=new T.Mesh(new T.PlaneGeometry(4,5),new T.MeshBasicMaterial({color:new T.Color(3,3,3)}))
  panel.position.set(x,y,z)
  panel.lookAt(0,0,0)
  room.add(panel)
 }
 const target=generator.fromScene(room,.12,.1,20)
 generator.dispose()
 room.children.forEach(p=>{p.geometry.dispose();p.material.dispose()})
 scene.environment=target.texture
 scene.environmentIntensity=.34
 return target
}
