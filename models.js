import * as THREE from './three.module.js'; const maxAniso=4;
const SH = 2.6;                         // 每层楼高（世界单位）
function hashStr(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function mulberry(seed) { return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const pick = (r, a) => a[Math.floor(r() * a.length) % a.length];
function shade(hex, amt) { const c = new THREE.Color(hex); const hsl = {}; c.getHSL(hsl); c.setHSL(hsl.h, hsl.s, Math.min(1, Math.max(0, hsl.l + amt))); return '#' + c.getHexString(); }
export function classifyByFollowers(f) {
  // hut <500 · shack <1000 · cottage <3000 · townhouse <8000 · house <20000 · villa <50000 · mansion <100000 · estate <300000 · else palace
  if (f < 500) return 'hut';
  if (f < 1000) return 'shack';
  if (f < 3000) return 'cottage';
  if (f < 8000) return 'townhouse';
  if (f < 20000) return 'house';
  if (f < 50000) return 'villa';
  if (f < 100000) return 'mansion';
  if (f < 300000) return 'estate';
  return 'palace';
}
const TYPE_CN = {
  hut: '小草房', shack: '小棚屋', cottage: '小屋', townhouse: '联排小宅', house: '独栋住宅',
  villa: '别墅', mansion: '大宅', estate: '庄园', palace: '大庄园'
};
const TYPE_ORDER = ['hut', 'shack', 'cottage', 'townhouse', 'house', 'villa', 'mansion', 'estate', 'palace'];


/* ------------------------------------------------------------- textures */
// Install before module-level surfaces are drawn. Only track CanvasTextures,
// including labels repainted after construction, never the DOM maps.
const canvasBackups=new Map();
const markTexture=Object.getOwnPropertyDescriptor(THREE.Texture.prototype,'needsUpdate').set;
function forgetCanvas(){canvasBackups.delete(this)}
Object.defineProperty(THREE.CanvasTexture.prototype,'needsUpdate',{
  configurable:true,
  set(value){
    markTexture.call(this,value);
    if(value!==true)return;
    const canvas=this.image,ctx=canvas?.getContext?.('2d');
    if(!ctx?.getImageData||!canvas.width||!canvas.height||ctx.isContextLost?.())return;
    let pixels;
    try{pixels=ctx.getImageData(0,0,canvas.width,canvas.height)}
    catch{return} // A cross-origin image may prohibit readback.
    // Pick a painted pixel even on mostly transparent sprites.
    let alpha=3;
    while(alpha<pixels.data.length&&!pixels.data[alpha])alpha+=4;
    if(alpha>=pixels.data.length)return;
    const index=(alpha-3)/4;
    canvasBackups.set(this,{ctx,pixels,x:index%canvas.width,y:Math.floor(index/canvas.width)});
    this.addEventListener('dispose',forgetCanvas);
  }
});
export function restoreCanvasTextures(){
  let restored=false;
  for(const [texture,{ctx,pixels,x,y}] of canvasBackups){
    if(ctx.isContextLost?.()||ctx.canvas!==texture.image)continue;
    if(ctx.getImageData(x,y,1,1).data[3])continue;
    ctx.putImageData(pixels,0,0);
    markTexture.call(texture,true);
    restored=true;
  }
  return restored;
}

function canvasTex(size, draw, repeat = 1) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = maxAniso; t.repeat.set(repeat, repeat);
  return t;
}
function noise(ctx, s, n, colors, rmin, rmax, alpha) {
  const r = mulberry(n);
  for (let i = 0; i < n; i++) {
    ctx.globalAlpha = 0.22 * alpha * (0.4 + r() * 0.6); ctx.fillStyle = colors[Math.floor(r() * colors.length)];
    const x = r() * s, y = r() * s, rad = rmin + r() * (rmax - rmin);
    ctx.fillRect(x, y, rad, rad);
  }
  ctx.globalAlpha = 1;
}
// Shared, seeded CanvasTextures. All relief and colour variation is baked once.
const matCache = new Map();
const commonMaps=new Set();
function surface(size,draw){
  const t=canvasTex(size,draw);
  commonMaps.add(t);
  return t;
}
function grain(c,size,seed,count,amount){
  const rand=mulberry(seed);
  for(let i=0;i<count;i++){
    c.fillStyle=rand()<.5?'#473e32':'#fffff1';
    c.globalAlpha=rand()*amount;
    c.fillRect(rand()*size,rand()*size,1+rand()*2,1+rand());
  }
  c.globalAlpha=1;
}
// Seeded, periodic noise on a lattice. The same coordinates drive soil colour,
// grass height and density so sparse tufts occur over exposed earth.
function terrainNoise(seed){
  const r=mulberry(seed),v=Float32Array.from({length:65536},()=>r());
  return (x,y,n)=>{
    x*=n;y*=n;
    const a=Math.floor(x),b=Math.floor(y),i=(a%n+n)%n,j=(b%n+n)%n;
    const u=x-a,w=y-b,s=u*u*(3-2*u),t=w*w*(3-2*w);
    const l=j*256,h=((j+1)%n)*256,k=(i+1)%n;
    return (1-t)*(v[l+i]*(1-s)+v[l+k]*s)+t*(v[h+i]*(1-s)+v[h+k]*s);
  };
}
const geology=terrainNoise(31417);
const saturation=(x)=>Math.min(1,Math.max(0,x));
// Add mineral deposits, pores, aggregate and abrasion below the size of a block.
function patina(c,s,seed,intensity){
  const pixels=c.getImageData(0,0,s,s);
  if(!pixels)return;
  const r=mulberry(seed),buf=pixels.data;
  for(let y=0,i=0;y<s;y++)for(let x=0;x<s;x++,i+=4){
    const u=x/s+seed%7/7,v=y/s;
    const cloud=geology(u,v,5)-.5,grit=geology(u,v,31)-.5;
    const f=(cloud*29+grit*17+(r()-.5)*32-(r()<.013?55:0))*intensity;
    buf[i]+=f+cloud*6;buf[i+1]+=f;buf[i+2]+=f-cloud*7;
  }
  c.putImageData(pixels,0,0);
}
function masonry(cols,rows,base,joint,variation,kind='stone'){
  return surface(512,(c,s)=>{
    const r=mulberry(cols*701+rows),w=s/cols,h=s/rows;
    const slate=kind==='slate',paving=kind==='paving',brick=kind==='brick';
    const seam=slate?1.18:paving?1.31:brick?.88:1.01;
    c.fillStyle=joint;c.fillRect(0,0,s,s);
    let y=0;
    for(let j=0;j<rows;j++){
      const next=j===rows-1?s:(j+1)*h+(r()-.5)*h*(slate?.04:brick?.055:.19);
      const offset=(j%2)*.5*w;
      let x=offset;
      for(let i=0;i<cols;i++){
        const right=i===cols-1?s+offset:offset+(i+1)*w+(r()-.5)*w*(slate?.04:brick?.085:paving?.17:.45);
        const width=right-x-2*seam,high=next-y-seam*(slate?2.6:1.63);
        const top=y+seam*.84,chip=.4+r()**2*(slate?3.1:paving?6.4:4.8);
        const tint=new THREE.Color(shade(base,(r()-.53)*variation));
        const hue=(r()-.5)*(paving?.14:.087);
        tint.r*=1+hue;tint.b*=1-hue;
        const tone='#'+tint.getHexString();
        // Draw a continuation of the last stone over the wrap seam.
        const seed=r()*1e6;
        for(const start of right>s?[x,x-s]:[x]){
          const rand=mulberry(seed),left=start+seam;
          const grad=c.createLinearGradient(0,top,0,top+high);
          grad.addColorStop(0,shade(tone,slate?-.26:.065));
          grad.addColorStop(.12,shade(tone,slate?-.08:0));
          grad.addColorStop(.87,tone);grad.addColorStop(1,shade(tone,slate?.075:-.11));
          c.fillStyle=grad;
          c.beginPath();c.moveTo(left+chip,top);
          c.lineTo(left+width-.4,top);c.lineTo(left+width,top+high-chip);
          c.lineTo(left+width-chip*.66,top+high);c.lineTo(left,top+high);
          c.lineTo(left,top+chip*.85);c.fill();
          c.fillStyle='#3827143a';c.fillRect(left,top,1.2,high);
          for(let k=0;k<10;k++){
            c.fillStyle=rand()<.4?'#fff4df44':'#48322142';
            c.fillRect(left+rand()*(width-2),top+(k%2?high-1:0),.57+rand()*2.37,rand()*2.18);
          }
          if(rand()<(paving?.32:.17)){
            c.strokeStyle='#40332666';c.lineWidth=.68;c.beginPath();
            const q=left+rand()*width*.62;c.moveTo(q,top);
            for(let k=1;k<=5;k++)c.lineTo(q+rand()*4+k*.79,top+high*k*.143);
            c.stroke();
          }
        }
        x=right;
      }
      y=next;
    }
    patina(c,s,rows+cols,paving?1.24:slate?.64:.89);
  });
}
const brick=masonry(12,28,'#d29979','#e4c5a8',.18,'brick');
const limestone=masonry(6,12,'#ede5d6','#928576',.213);
const pavers=masonry(7,14,'#afa594','#625b4e',.215,'paving');
const shingles=masonry(12,20,'#e3e2dc','#605e61',.18,'slate');
const meadow=terrainNoise(723);
function pasture(x,z){
  return saturation(.5+1.05*(meadow(x,z,4)-.5)+.6*(meadow(x,z,11)-.5)+.31*(meadow(x,z,29)-.5));
}
const grassTex=surface(1024,(c,s)=>{
  const r=mulberry(955),im=c.createImageData(s,s);
  if(!im?.data)return;
  for(let y=0,i=0;y<s;y++)for(let x=0;x<s;x++,i+=4){
    const u=x/s,v=y/s,d= pasture(u,v);
    const soil=saturation((.168-d)*6+(r()-.5)*.36);
    const dry=saturation((.454-d)*3.24);
    const light=39*(meadow(u,v,71)-.5)+(r()-.5)*42;
    im.data[i]=82+dry*58+light;
    im.data[i+1]=108+dry*28-soil*35+light;
    im.data[i+2]=57+dry*20+light*.78;
    im.data[i+3]=255;
  }
  c.putImageData(im,0,0);
  for(let i=0;i<87000;i++){
    const x=r()*s,y=r()*s,d=pasture(x/s,y/s);
    if(d<.11+r()*.13){
      c.fillStyle=r()<.5?'#50331a60':'#e6c49161';
      c.fillRect(x,y,.7+r()*2,.6+r());continue;
    }
    const a=meadow(x/s,y/s,9)*5.2;
    const palette=d<.34?['#81633199','#dec68eaf','#aca05bd4']:['#273711b0','#36542196','#798f39ba','#bcc7689f'];
    for(let k=0;k<3;k++){
      const dir=a+r()*2.71,len=1.8+r()*8.8;
      c.strokeStyle=pick(r,palette);c.lineWidth=.74+r();
      c.beginPath();c.moveTo(x,y);c.lineTo(x+len*Math.cos(dir),y+len*Math.sin(dir));c.stroke();
    }
  }
});
const asphaltTex=surface(512,(c,s)=>{
  c.fillStyle='#636569';c.fillRect(0,0,s,s);
  grain(c,s,12,87000,.115);
  for(const x of [0,112,200,312,400,512]){
    const f=c.createLinearGradient(x-35,0,x+35,0);
    f.addColorStop(0,'#20252900');f.addColorStop(.5,x%512?'#26252219':'#20252966');f.addColorStop(1,'#20252900');
    c.fillStyle=f;c.fillRect(x-35,0,70,s);
  }
});
const hedgeTex=surface(256,(c,s)=>{
  const r=mulberry(190);
  c.fillStyle='#426039';c.fillRect(0,0,s,s);
  for(let i=0;i<4600;i++){
    c.fillStyle=pick(r,['#4e6e36','#688248','#506338','#263921','#7e8e4c']);
    c.beginPath();c.ellipse(r()*s,r()*s,2+r()*3,2+r()*5,r()*3,0,Math.PI*2);c.fill();
  }
});
const hedgeMat=mat('#ffffff',{name:'hedge'});
hedgeMat.map=hedgeTex;hedgeMat.bumpMap=hedgeTex;hedgeMat.bumpScale=.061;
const doorTex=surface(256,(c,s)=>{
  c.fillStyle='#ffffff';c.fillRect(0,0,s,s);
  for(let x of [19,138])for(let y of [12,134]){
    c.fillStyle='#928477';c.fillRect(x,y,99,110);
    c.fillStyle='#e5d6bc';c.fillRect(x+5,y+4,89,103);
    c.fillStyle='#b8aea0';c.fillRect(x+9,y+7,81,98);
  }
});
function tiled(geo,w,h,d,unit){
  const uv=geo.attributes.uv;
  for(let i=0;i<uv.count;i++){
    const face=Math.floor(i/4);
    uv.setXY(i,uv.getX(i)*(face<2?d:w)/unit,uv.getY(i)*(face===2||face===3?d:h)/unit);
  }
}
// Distant skyline: one shared mesh batch, outside the playable grid.
// Track a fraction of camera travel so the distant blocks have slow parallax.
export function cityBackdrop(){
  const group=new THREE.Group(),r=mulberry(1342);
  group.name="skyline";
  const sky=surface(1024,(c,s)=>{
    const grad=c.createLinearGradient(0,s*.16,0,s*.51);
    grad.addColorStop(0,'#46699b');grad.addColorStop(.54,'#98b6d3');grad.addColorStop(.86,'#ffc5a9');grad.addColorStop(1,'#f1e3ce');
    c.fillStyle=grad;c.fillRect(0,0,s,s);
    // Periodic value noise in sky coordinates, evaluated only at construction.
    const grid=Float32Array.from({length:256*256},()=>r());
    function noise(x,y,period){
      const i=Math.floor(x),j=Math.floor(y);
      const fade=t=>t*t*(3-2*t);
      const u=fade(x-i),v=fade(y-j);
      const row=k=>{
        const p=(k&255)*256;
        return grid[p+i%period]*(1-u)+grid[p+(i+1)%period]*u;
      };
      return row(j)*(1-v)+row(j+1)*v;
    }
    for(let y=188;y<500;y++){
      const f=Math.min(1,(500-y)/85,(y-188)/55);
      for(let x=0;x<s;x++){
        let n=0;
        for(let i=0;i<5;i++){
          const k=2**i;
          n+=noise(x*k/64,y*k/36,16*k)*(.52/k);
        }
        if(n<.485)continue;
        const shade=Math.min(255,Math.floor(219+n*49));
        c.fillStyle='rgba('+shade+','+(shade+1)+',255,'+Math.min(.88,(n-.485)*5)*f+')';
        c.fillRect(x,y,1,1);
      }
    }
    // Distant ridges on a continuous equirectangular horizon.
    for(let k=0;k<4;k++){
      c.fillStyle=['#a28c8b55','#927d8066','#5768788a','#465f6acc'][k];
      c.beginPath();c.moveTo(0,560);
      for(let i=0;i<=4096;i++){
        const x=i*.25;
        let y=460+14*k;
        for(let q=0;q<6;q++){
          const freq=8<<q;
          y+=(noise(x*freq/1024,11+k*3,freq)-.5)*49/Math.pow(1.82,q);
        }
        c.lineTo(x,y-(k>1?r()*3.8:0));
      }
      c.lineTo(1024,560);c.fill();
    }
  });
  const dome=new THREE.Mesh(new THREE.SphereGeometry(131,48,26),
    new THREE.MeshBasicMaterial({map:sky,side:THREE.BackSide,fog:false,depthWrite:false}));
  dome.material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,skyUniforms);
    shader.fragmentShader=skyCode+shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      float radius=length((vMapUv-vec2(.3965,.5752))*vec2(2.,1.));
      float glow=.44*pow(1.-smoothstep(.0,.136,radius),2.);
      diffuseColor.rgb+=daylight*(glow*vec3(1.,.62,.34)+vec3(1.6,1.4,1.)*(1.-smoothstep(.007,.01,radius)));
    `);
  };
  dome.renderOrder=-10;group.add(dome);
  const towers=[];
  for(let layer=0;layer<2;layer++){
    const radius=layer?87:112;
    for(let j=0;j<78;j++){
      const a=(j+r()*.7)*Math.PI*2/78,x=radius*Math.cos(a),z=radius*Math.sin(a);
      const w=5+r()*9,d=5+r()*7,h=(layer?6:12)+r()**2*(layer?17:31);
      const color=pick(r,['#8192a3','#adb5ba','#7190a0','#abb1c0','#b5aba1']);
      if(z>0&&Math.abs(x)<.998*radius||r()<.29)continue;
      towers.push([x,z,w,d,h,color,layer]);
      if(h>14)towers.push([x,z,w*.63,d*.65,h+1+r()*2,color,layer]);
    }
  }
  // Staggered towers on the city side of the skyline, beyond playable roads.
  for(let j=0;j<19;j++){
    const a=(j+.19)*Math.PI/19,radius=72+r()*9;
    const x=radius*Math.cos(a),z=-radius*Math.sin(a);
    const h=18+21*r(),w=7+6*r(),d=9+r()*4;
    const color=pick(r,['#977f71','#6f8794','#d9d5cf','#a7acb4','#b8aca1']);
    towers.push([x,z,w,d,h,color,1],[x,z,w*.81,d*.72,h+1.95,color,1]);
  }
  const density={value:0};
  group.userData.cityDensity=density;
  const material=new THREE.MeshBasicMaterial({fog:false});
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,skyUniforms);shader.uniforms.urban=density;
    const shared='uniform float urban; varying vec3 cityPoint; varying float cityLight;\n';
    shader.vertexShader=shared+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      cityPoint=(instanceMatrix*vec4(position,1.)).xyz;
      cityLight=.69+.31*dot(normal,normalize(vec3(.8,.4,.3)));
      transformed.y*=.66+.66*urban;
      transformed.y+=instanceMatrix[3].y*(-.34+.66*urban)/instanceMatrix[1].y;
      cityPoint.y*=.66+.66*urban;
    `);
    shader.fragmentShader=skyCode+shared+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      diffuseColor.rgb=vColor.rgb;
      float pattern=fract(dot(diffuseColor.rgb,vec3(1.5,2.1,5.4)));
      vec2 facade=fract(vec2((cityPoint.x+cityPoint.z)*(.4+.37*pattern),cityPoint.y*.45));
      float windowMask=step(.13+.23*pattern,facade.x)*step(.17+.29*pattern,facade.y);
      float band=step(.07,facade.y)*step(facade.y,.13);
      float glint=fract(sin(dot(floor(vec2((cityPoint.x+cityPoint.z)*(.4+.37*pattern),cityPoint.y*.45)),vec2(12.87,32.13)))*1839.);
      vec3 glass=mix(vec3(.027,.044,.067),vec3(.12,.18,.255),glint);
      if(pattern>.62)windowMask=step(.31,facade.y)*step(.041,facade.x);
      vec3 building=mix(diffuseColor.rgb*cityLight*(1.-.41*band),glass,windowMask);
      building+=step(.96,glint)*windowMask*vec3(.39,.25,.098);
      diffuseColor.rgb=mix(streetFog,building*diffuse,(.62+.33*urban)*smoothstep(-2.,15.,cityPoint.y));
    `);
  };
  const blocks=new THREE.InstancedMesh(new THREE.BoxGeometry(),material,towers.length);
  towers.forEach(([x,z,w,d,h,color,layer],i)=>{
    blocks.setMatrixAt(i,new THREE.Matrix4().makeScale(w,h+4,d).setPosition(x,(h-4)/2,z));
    blocks.setColorAt(i,new THREE.Color(color).lerp(new THREE.Color('#e7eef6'),layer ? .06 : .3));
  });
  group.add(blocks);
  // Break the join between the lawn and the layered hills with a forest fringe.
  const fringe=surface(1024,(c,s)=>{
    for(let i=0;i<3400;i++){
      const x=r()*s,y=412+35*Math.sin(x*.02454)+23*Math.sin(x*.0675)+r()*185;
      c.fillStyle=pick(r,['#667979','#7a8584','#84938a','#647676','#526b6d']);
      for(let j=-1;j<2;j++){
        const u=x+j*s;
        c.beginPath();c.moveTo(u,y);c.lineTo(u-3-r()*3,y+116);
        c.lineTo(u-2,1024);c.lineTo(u+3,1024);c.lineTo(u+4,y+137);c.fill();
      }
    }
  });
  fringe.repeat.x=5;
  const fringeMesh=new THREE.Mesh(new THREE.CylinderGeometry(79,79,19,96,1,true),new THREE.MeshBasicMaterial({map:fringe,side:THREE.BackSide,alphaTest:.45,fog:false}));
  fringeMesh.position.y=1.27;group.add(fringeMesh);
  group.userData.tintSky=(color,fog=color,intensity=4.85)=>{
    skyUniforms.streetSky.value.copy(color);skyUniforms.streetFog.value.copy(fog);
    skyUniforms.daylight.value=THREE.MathUtils.smoothstep(intensity,.56,4.85);
    renderFx.revision++;
    for(const mesh of [dome,blocks,fringeMesh])mesh.material.color.copy(color);
  };
  group.userData.renderRoadMirror=(renderer,scene,camera)=>{
    const lawn=scene.children.find(o=>o.userData.populate);
    lawn?.userData.populate(scene,camera);
    renderRoadMirror(renderer,scene,camera);
  };
  return group;
}

const skyUniforms={
  streetSky:{value:new THREE.Color(0xffffff)},streetFog:{value:new THREE.Color(0xa0afaf)},daylight:{value:1}
};
const skyCode=`
  uniform vec3 streetSky,streetFog;
  uniform float daylight;
  vec3 streetLight(float elevation){
    return mix(streetFog*.54,streetSky*vec3(.16,.26,.42),smoothstep(-.1,.8,elevation));
  }
`;
function vehicleFinish(m,packed=false){
  m.customProgramCacheKey=()=>packed?'coach':'tram';
  m.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,skyUniforms);
    if(packed){
      shader.vertexShader='attribute vec2 finishPair; varying vec2 finishValue;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        finishValue=finishPair;
      `);
      shader.fragmentShader='varying vec2 finishValue;\n'+shader.fragmentShader.replace('#include <metalnessmap_fragment>',`
        #include <metalnessmap_fragment>
        roughnessFactor=finishValue.x;metalnessFactor=finishValue.y;
      `);
    }
    shader.fragmentShader=skyCode+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 eyeDir=normalize(vViewPosition);
      float up=inverseTransformDirection(reflect(-eyeDir,normal),viewMatrix).y;
      float sheen=(1.-roughnessFactor)*(.08+.51*metalnessFactor+.25*pow(1.-abs(dot(eyeDir,normal)),3.));
      outgoingLight=mix(outgoingLight,streetLight(up),clamp(sheen,0.,.72));
      #include <opaque_fragment>
    `);
  };
  return m;
}
export const renderFx={revision:0,vehicleFinish,wet:true,water:true,wetPasses:0,waterPasses:0};
const wetStreet={
  streetMap:{value:null},streetProjection:{value:new THREE.Matrix4()},streetMix:{value:0}
};
let streetTarget;
const streetCamera=new THREE.PerspectiveCamera();
function renderRoadMirror(renderer,scene,camera){
  wetStreet.streetMix.value=0;
  if(!renderer.setRenderTarget)return;
  const hotel=scene.children.find(o=>o.userData.mall);
  scene.getObjectByName('skyline').userData.cityDensity.value=hotel?
    1-THREE.MathUtils.smoothstep(camera.position.distanceTo(hotel.position),29,60):0;
  if(!hotel||!renderFx.wet)return;
  const distance=camera.position.distanceTo(hotel.position);
  if(distance>=35||camera.position.y<.16)return;
  const small=window.matchMedia?.('(pointer:coarse)').matches;
  streetTarget??=new THREE.WebGLRenderTarget(small?320:640,small?180:360);
  const dir=camera.getWorldDirection(new THREE.Vector3());
  const mirror=streetCamera;
  mirror.position.copy(camera.position);mirror.position.y*=-1;
  dir.y*=-1;
  mirror.up.set(0,1,0).applyQuaternion(camera.quaternion);mirror.up.y*=-1;
  mirror.lookAt(dir.add(mirror.position));
  mirror.projectionMatrix.copy(camera.projectionMatrix);
  mirror.updateMatrixWorld();
  wetStreet.streetProjection.value.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
  const old=renderer.getRenderTarget(),dirty=renderer.shadowMap.needsUpdate,hidden=[];
  for(const o of scene.children){
    if(!o.visible||o.isLight||o.name==='skyline'||o===hotel)continue;
    if(!small&&o.userData.house&&!o.userData.moat&&camera.position.distanceTo(o.position)<29)continue;
    hidden.push(o);o.visible=false;
  }
  try{
    renderer.shadowMap.needsUpdate=false;
    renderer.setRenderTarget(streetTarget);
    renderFx.wetPasses++;
    renderer.render(scene,mirror);
    wetStreet.streetMap.value=streetTarget.texture;
    wetStreet.streetMix.value=1-THREE.MathUtils.smoothstep(distance,25,35);
  }finally{
    renderer.setRenderTarget(old);
    renderer.shadowMap.needsUpdate=dirty;
    for(const o of hidden)o.visible=true;
  }
}

// Profiles run the full 22 m frontage. Units share the pavement datum at 0.16.
function streetEdge(g,crossing){
  const rand=mulberry(crossing?5107:1271);
  const section=new THREE.Shape();
  section.moveTo(-.5,0);section.lineTo(.5,0);section.lineTo(.5,.87);
  section.lineTo(.43,1);section.lineTo(-.37,1);section.lineTo(-.5,.78);section.closePath();
  const profile=new THREE.ExtrudeGeometry(section,{depth:1,bevelEnabled:false});
  profile.translate(0,0,-.5);
  const stones=new THREE.InstancedMesh(profile,mat('#ffffff',{name:'granite edge'}),176);
  const gravel=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),mat('#ffffff',{name:'gravel'}),300);
  const matrix=new THREE.Matrix4(),scale=new THREE.Vector3(),tint=new THREE.Color();
  let n=0,k=0;
  function coping(side,x,y,z,width,height,len,c){
    matrix.makeRotationY(side===1?0:Math.PI).scale(scale.set(width,height,len)).setPosition(side*x,y,z);
    stones.setMatrixAt(n,matrix);stones.setColorAt(n++,tint.set(c));
  }
  for(const side of [-1,1]){
    const mall=crossing&&side===1;
    // Recessed gutter, dark mortar bed and a continuous foundation behind the stone.
    detail(g,'#514f49',side*3.89,.005,0,.23,.009,22);
    detail(g,'#605d58',side*5,.058,0,2.01,.176,22);
    detail(g,'#706a5e',side*4.14,.088,0,.25,.115,22);
    for(let j=0;j<20;j++){
      const z=(j-9.5)*1.1;
      const dropped=crossing&&Math.abs(z-side*5.68)<1.21;
      coping(side,4.133,-.015,z,.272,dropped?.18:.228,1.083,pick(rand,['#c7c2b6','#aca99f','#bdb8af','#c4bfb7']));
      if(Math.abs(Math.abs(z)-8.25)>.1)
        detail(g,'#85837d',side*3.895,.01,z,.19,.009,1.083);
      if(!mall&&Math.abs(z)>1.66)coping(side,5.962,-.019,z,.142,.207,1.085,'#aea695');
      if(j%2===0)detail(g,'#665f50',side*5.093,.158,z-.542,1.648,.008,.016);
    }
    const walk=ground('paving',1.638,22,.16);
    walk.position.x=side*5.08;g.add(walk);
    // Step down from the sidewalk to the garden with two courses of flagstones.
    detail(g,'#726756',side*6.65,.012,0,1.48,.122,3.32);
    for(let j=0;j<6;j++)for(let i=0;i<2;i++){
      const x=6.36+i*.69;
      coping(side,x,-.026,(j-2.5)*.55,.706,.181-i*.047,.531,
        pick(rand,['#9e9586','#b8ad97','#b2a899']));
    }
    if(mall)continue;
    for(const sign of [-1,1]){
      detail(g,'#73634b',side*6.19,.029,sign*6.34,.34,.127,9.31);
      const turf=ground('grass',1.02,9.31,.038);
      turf.position.set(side*6.88,.038,sign*6.34);g.add(turf);
      for(let j=0;j<73;j++){
        const x=6.08+rand()*.31,z=sign*(1.74+rand()*9.17),r=.027+rand()*.07;
        matrix.makeRotationY(rand()*6.28).scale(scale.set(r,.63*r,1.34*r)).setPosition(side*x,.114,z);
        gravel.setMatrixAt(k,matrix);gravel.setColorAt(k++,tint.set(pick(rand,['#817560','#b0a28a','#696451','#cabb9d'])));
      }
      for(let j=0;j<11;j++)
        coping(side,6.38,-.02,sign*(2.102+j*.847),.102,.122,.827,'#938976');
    }
  }
  stones.count=n;gravel.count=k;
  stones.castShadow=stones.receiveShadow=gravel.receiveShadow=true;
  g.add(stones,gravel);
}

function storefrontCrossing(g){
  for(const dir of [-1,1]){
    const x=dir*4.32,z=dir*5.68;
    detail(g,soot,x,2.42,z,.14,4.76,.14);
    detail(g,soot,x, .48,z,.25,.81,.25);
    detail(g,soot,x-dir*.87,4.69,z,1.82,.118,.133);
    detail(g,soot,x-dir*1.65,4.07,z,.49,1.34,.32);
    for(let i=0;i<3;i++){
      detail(g,'#0e1213',x-dir*1.65,4.43-i*.36,z+dir*.215,.44,.085,.31);
      const lens=mesh(new THREE.CylinderGeometry(.129,.129,.089,18),i===0?mat('#f3331c',{emissive:0xd6230a}):mat('#1e362e'));
      lens.rotation.x=Math.PI/2;lens.position.set(x-dir*1.65,4.31-i*.36,z+dir*.16);g.add(lens);
    }
    panel(g,bronze,'#222c33',x,3.5,z,.65,1.15,.51);
    for(const i of [-1,1])panel(g,bronze,'#e2c480',x,3.49+i*.43,z,.71,.07,.56);
    for(let i=-4;i<=4;i++)detail(g,'#d8d6c9',i*.81,.017,z,.45,.018,2.17);
    detail(g,'#e2dfca',dir*1.92,.017,z+dir*1.77,3.62,.02,.14);
    for(let j=-2;j<=2;j++){
      const side=dir*5.97;
      fitting(g,'bollard',side,.162,j*1.68,.92);
    }
  }
  finishDetails(g);flushFacades(g);
}
export function ground(kind,w,d,height,crossing=false,segment=0){
  const maps={grass:grassTex,road:asphaltTex,paving:pavers};
  const unit={grass:8,road:8,paving:3.2}[kind];
  const material=mat('#ffffff',{name:kind});
  material.map=maps[kind];
  if(kind==='road'){
    material.roughness=.69;
    material.bumpMap=asphaltTex;material.bumpScale=.023;
    material.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,wetStreet,skyUniforms);
      shader.vertexShader='varying vec4 streetCoord;uniform mat4 streetProjection;\n'+shader.vertexShader.replace('#include <project_vertex>',`
        #include <project_vertex>
        streetCoord=streetProjection*modelMatrix*vec4(position,1.);
      `);
      shader.fragmentShader=skyCode+'varying vec4 streetCoord;uniform sampler2D streetMap;uniform float streetMix;\n'+shader.fragmentShader.replace('#include <normal_fragment_maps>' ,`
        #include <normal_fragment_maps>
        vec2 st=vMapUv*6.283185;
        float patches=sin(st.x+sin(st.y*2.))+cos(st.y+sin(st.x*3.))+.23*sin(st.x*8.+st.y*6.);
        patches+=.24*cos(st.x*17.+3.*sin(st.y*9.))*sin(st.y*11.);
        float grain=texture2D(map,vMapUv).r-.123;
        float wet=smoothstep(.90-1.49*streetMix,1.80-1.08*streetMix,patches+grain*4.);
        vec2 refUV=.5+.5*streetCoord.xy/max(.001,streetCoord.w);
        refUV.y+=grain*.11+.002*sin(st.y*49.);
        roughnessFactor=mix(.84,.24,wet);
        diffuseColor.rgb*=1.-.77*wet;
        float viewAngle=pow(1.-abs(dot(normalize(vViewPosition),normal)),3.);
        vec3 skyTint=streetLight(1.-viewAngle);
        vec3 reflection=texture2D(streetMap,clamp(refUV,.001,.999)).rgb;
        totalEmissiveRadiance+=mix(skyTint,reflection,streetMix)*wet*(.08+.88*viewAngle);
      `);
    };
  }
  if(kind==='grass'||kind==='paving'){
    material.customProgramCacheKey=()=>kind;
    material.bumpMap=maps[kind];
    material.bumpScale=kind==='grass'?.021:.027;
    material.roughness=kind==='grass'?.96:.84;
    material.onBeforeCompile=shader=>{
      shader.uniforms.exposureMap={value:exposure};
      shader.vertexShader='varying vec3 groundPos;\n'+shader.vertexShader.replace('#include <project_vertex>',`
        #include <project_vertex>
        groundPos=(modelMatrix*vec4(position,1.)).xyz;
      `);
      shader.fragmentShader='uniform sampler2D exposureMap;varying vec3 groundPos;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 pos=groundPos.xz;
        float fleck=texture2D(map,mat2(.87,-.49,.49,.87)*pos*.089).g;
        float mottling=texture2D(map,pos*.033).r;
        ${kind==='grass'?`
          vec3 broad=texture2D(exposureMap,pos*.018).rgb;
          vec2 mixedUV=mat2(.133,.066,-.066,.133)*pos+.28*(broad.rg-.5);
          vec3 cover=texture2D(map,mixedUV+.29).rgb;
          float detailWeight=1.-smoothstep(8.,30.,length(vViewPosition));
          vec3 leaf=texture2D(map,mixedUV*2.78).rgb;
          float micro=smoothstep(.101,.263,leaf.g);
          cover*=1.+detailWeight*(micro-.4)*.47;
          float b=mix(.2,.82,smoothstep(.057,.255,mottling));
          vec3 sod=mix(diffuseColor.rgb,cover,b)*(.83+.81*fleck+.42*mottling);
          float bleached=smoothstep(.46,.78,broad.r+.14*(broad.g-.5));
          diffuseColor.rgb=sod*mix(vec3(.88,1.02,.95),vec3(1.35,1.14,.84),bleached);
        `:`
          vec3 grit=texture2D(exposureMap,pos*.134).rgb;
          float frost=smoothstep(.62,.84,grit.r*.54+grit.b*.46);
          diffuseColor.rgb*=.64+.37*fleck+.23*mottling+.37*grit.r;
          diffuseColor.rgb+=vec3(.086,.072,.061)*frost;
        `}
      `);
    };
  }
  const m=flat(w,d,material,height);
  if(kind==='grass'&&w>100)meadowLayer(m);
  if(kind==='road')m.userData.footprint=[7.6,d/2+.3];
  if(kind==='road' && d===22){
    const kerbs=new THREE.Group();kerbs.rotation.x=Math.PI/2;
    if(crossing){
      storefrontCrossing(kerbs);
      const apron=ground('paving',1.68,22,.095);apron.position.x=6.8;kerbs.add(apron);
      for(const z of [-9,9]){
        panel(kerbs,ashlar,'#675e55',6.82,.43,z,1.14,.78,2.14);
        panel(kerbs,ashlar,chalk,6.82,.84,z,1.21,.12,2.18);
      }
      grove(kerbs,[{lx:6.81,lz:-9,s:.94},{lx:6.81,lz:9,s:.83}]);flushFacades(kerbs);
    }
    for(const dir of [-1,1]){

      for(const z of [-8.25,8.25]){
        detail(kerbs,'#333435',dir*3.86,.018,z,.246,.024,.61);
        for(let k=-4;k<=4;k++)detail(kerbs,'#797875',dir*3.86,.034,z+.06*k,.239,.017,.024);
      }
    }
    streetEdge(kerbs,crossing);
    finishDetails(kerbs);m.add(kerbs);
    const verge=new THREE.Group();
    verge.rotation.x=Math.PI/2;
    roadside(verge,d,crossing?194:hashStr(String(segment)),crossing);
    m.add(verge);
  }
  m.geometry.attributes.uv.array.forEach((n,i,a)=>a[i]=n*(i%2?d:w)/unit);
  return m;
}
const paveTex = canvasTex(256, (ctx, s) => {
  ctx.fillStyle = '#d9d1c1'; ctx.fillRect(0, 0, s, s);
  const r = mulberry(7); const n = 8, t = s / n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { ctx.fillStyle = shade('#d6cdbb', (r() - 0.5) * 0.06); ctx.fillRect(x * t + 1, y * t + 1, t - 2, t - 2); }
  noise(ctx, s, 1500, ['#bfb6a4', '#e8e1d3'], 1, 2, 0.4);
});
const stoneTex = canvasTex(128, (ctx, s) => { ctx.fillStyle = '#cbc6bb'; ctx.fillRect(0, 0, s, s); ctx.strokeStyle = 'rgba(0,0,0,.08)'; ctx.lineWidth = 2; for (let i = 0; i <= 4; i++) { ctx.beginPath(); ctx.moveTo(0, i * s / 4); ctx.lineTo(s, i * s / 4); ctx.moveTo(i * s / 4, 0); ctx.lineTo(i * s / 4, s); ctx.stroke(); } });


/* ------------------------------------------------------------- materials / helpers */
function mat(color, o = {}) {
  const key = color + JSON.stringify(o);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...o }));
  return matCache.get(key);
}
function mesh(geo, material, { cast = true, receive = true } = {}) { const m = new THREE.Mesh(geo, material); m.castShadow = cast; m.receiveShadow = receive; return m; }
function box(w, h, d, material, x = 0, y = 0, z = 0, o) { const m = mesh(new THREE.BoxGeometry(w, h, d), material, o); m.position.set(x, y, z);
  if(material===hedgeMat)tiled(m.geometry,w,h,d,2.35);
  return m;
}
function flat(w, d, material, y = 0.02) { const m = mesh(new THREE.PlaneGeometry(w, d, Math.ceil(w/24), Math.ceil(d/24)), material, { cast: false }); m.rotation.x = -Math.PI / 2; m.position.y = y; return m; }
const polar = (R, theta) => new THREE.Vector3(R * Math.sin(theta), 0, -R * Math.cos(theta));   // θ: 自北顺时针

// Local coordinates keep dirt at the plinth and beneath the eaves, even on
// rotated wings. A shared bump texture supplies shallow mortar relief.
function weatheredWall(material,height){
  material.bumpMap=material.map;
  material.bumpScale=.023;
  material.onBeforeCompile=shader=>{
    shader.uniforms.wallHeight={value:height};
    shader.vertexShader='varying vec3 wallPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nwallPoint=position;');
    shader.fragmentShader='varying vec3 wallPoint;uniform float wallHeight;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      float elevation=wallPoint.y+wallHeight*.5;
      float edgeDark=smoothstep(0.,.62,wallHeight-elevation);
      float wet=smoothstep(.05,1.12,elevation+.12*sin(7.*(wallPoint.x+wallPoint.z)));
      float drip=texture2D(map,vMapUv*vec2(2.1,.26)).r;
      vec2 tile=fract(vMapUv*vec2(3.,2.));
      float dirt=texture2D(map,vMapUv*vec2(.45,.63)).r;
      float stain=smoothstep(.25,.9,drip)*smoothstep(.46,.95,tile.y);
      diffuseColor.rgb*=vec3(.87,.84,.81)+dirt*.21-stain*.085;
      diffuseColor.rgb*=mix(.27,1.,edgeDark)*mix(.56,1.,wet)*(.86+.16*drip);
    `);
  };
}
const room=surface(256,(c,s)=>{
  c.fillStyle='#6d5b4b';c.fillRect(0,0,s,s);
  c.fillStyle='#423631';c.fillRect(0,0,256,63);
  c.fillStyle='#91765b';c.fillRect(68,56,130,142);
  c.fillStyle='#3d3331';c.fillRect(79,97,61,78);
  const r=mulberry(35);
  for(let i=0;i<30;i++){
    c.fillStyle=pick(r,['#b38a62','#705557','#5e6a69','#c4ab8c']);
    c.fillRect(82+(i%10)*5,102+Math.floor(i/10)*24,4,12+r()*8);
  }
  const light=c.createRadialGradient(172,136,1,172,136,74);
  light.addColorStop(0,'#ffe1a9');light.addColorStop(1,'#edbb7100');
  c.fillStyle=light;c.fillRect(98,62,148,148);
  c.fillStyle='#392d28';c.fillRect(170,135,3,52);c.fillRect(123,181,108,42);
  c.fillStyle='#ffe4ae';c.fillRect(154,119,34,22);
  c.fillStyle='#3a3331';c.fillRect(0,216,256,40);
});
// Parallax for the back wall, with the curtains and reflected skyline at
// the glazing plane. No extra scene pass or transparent sorting.
const pane=mat('#ffffff',{name:'room',roughness:.13});
pane.map=room;
pane.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,skyUniforms);
  shader.vertexShader='varying vec3 sight;varying float variant;\n'+shader.vertexShader.replace('#include <project_vertex>',`
    #include <project_vertex>
    variant=fract(dot(modelMatrix[3].xz,vec2(.1397,.3173))+dot(instanceMatrix[3].xyz,vec3(.377,.786,.249)));
    mat3 basis=mat3(modelViewMatrix*instanceMatrix);
    sight=vec3(dot(-mvPosition.xyz,normalize(basis[0])),dot(-mvPosition.xyz,normalize(basis[1])),dot(-mvPosition.xyz,normalize(basis[2])));
  `);
  shader.fragmentShader=skyCode+'varying vec3 sight;varying float variant;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
    vec3 v=normalize(sight);
    vec2 uv=vMapUv;
    vec2 inside=clamp(.5+(uv-.5)*.68-.29*v.xy,.01,.99);
    if(variant>.5)inside.x=1.-inside.x;
    vec3 roomColor=texture2D(map,inside).rgb*mix(.12,.41,variant);
    float hem=abs(uv.x-.5)-.11-.26*variant-.09*uv.y;
    vec3 folds=mix(vec3(.62,.45,.27),vec3(.53,.64,.69),variant)*(.73+.24*cos(uv.x*91.));
    roomColor=mix(roomColor,folds,smoothstep(-.01,.01,hem));
    float horizon=sin(v.x*24.)*.04+sin(v.x*57.)*.014;
    vec3 outside=mix(vec3(.07,.13,.13),streetLight(-v.y),smoothstep(-.015,.025,horizon-v.y));
    float skyline=sin(v.x*31.+variant)*.045+sin(v.x*76.)*.023;
    float canopy=1.-smoothstep(-.02,.035,-v.y-skyline+.04);
    outside=mix(outside,vec3(.04,.10,.08),canopy*.68);
    float band=abs(fract(3.8*v.x+.04)-.5);
    outside*=mix(.35,1.,daylight)*(.74+.26*smoothstep(.014,.035,band));
    float fresnel=.45+.46*pow(1.-abs(v.z),2.);
    outside*=.59+.41*smoothstep(.01,.05,abs(fract(v.x*4.1)-.5));
    roomColor*=.75+.25*smoothstep(.09,.2,fract(uv.y*28.));
    diffuseColor.rgb=mix(roomColor,outside,fresnel);
    diffuseColor.rgb*=.34+.66*smoothstep(.0,.18,min(min(uv.x,1.-uv.x),1.-uv.y));
    // Modulate the warm light with the interior and curtain folds.
    totalEmissiveRadiance*=.55+.35*variant+.65*roomColor.g;
    totalEmissiveRadiance+=diffuseColor.rgb*.19;
  `);
};

// Public buildings keep the original glazing. All residential batches share
// one emissive uniform, including houses streamed in after the clock changes.
const homePane=mat('#ffffff',{name:'home window',roughness:.13,emissive:0xffbb54,emissiveIntensity:0});
homePane.map=room;
homePane.onBeforeCompile=pane.onBeforeCompile;
export function setRoomLevel(level){
  homePane.emissiveIntensity=1.8*level;
}

// Symmetric low boundary sections leave the central path and garage free.
// Small lathe-turned pieces are made once. Positioning a pair does not
// advance the house RNG or affect any of the existing plot boundaries.
const streetFittings=new Map();
const lampMaterial=mat('#ffffff',{name:'gate lamp',vertexColors:true,side:THREE.DoubleSide,emissive:0xffb84d,emissiveIntensity:0});
lampMaterial.onBeforeCompile=shader=>{
  // Only the pale glass has a red channel near 1 in this vertex palette.
  shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',
    'totalEmissiveRadiance *= step(.99, vColor.r);');
};
const poolMaterial=new THREE.MeshBasicMaterial({
  map:surface(64,(c,s)=>{
    const glow=c.createRadialGradient(32,32,0,32,32,32);
    glow.addColorStop(0,'#ffbc59');
    glow.addColorStop(.45,'rgba(255,163,60,.4)');
    glow.addColorStop(1,'rgba(255,145,42,0)');
    c.fillStyle=glow;c.fillRect(0,0,s,s);
  }),transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,visible:false
});
export function setLampLevel(level){
  lampMaterial.emissiveIntensity=3*level;
  poolMaterial.visible=level>0;
  poolMaterial.opacity=.38*level;
}
function gateLamp(g,x,y,z,size){
  fitting(g,'lamp',x,y,z,size);
  const pool=flat(3.6,3.6,poolMaterial,.068);
  pool.position.set(x,.068,z+.25);
  (g.userData.lightPools??=[]).push(pool);
}
function fitting(g,kind,x,y,z,size=1){
  if(!streetFittings.has(kind)){
    const {add,geometry}=colouredParts();
    const dark='#293537',bronzeTone='#ab7d42',pale='#dbcfb9';
    const lathe=(color,points,n=12)=>add(new THREE.LatheGeometry(points.map(([r,h])=>new THREE.Vector2(r,h)),n),color);
    if(kind==='bollard'){
      lathe(dark,[[.14,0],[.14,.09],[.11,.11],[.11,.16],[.082,.19],[.072,.68],[.096,.72],[.096,.81],[.118,.84],[.097,.89],[.04,.925],[0,.934]]);
      lathe('#ddab52',[[.099,.73],[.099,.795]]);
      lathe('#69716e',[[.112,.115],[.112,.145]]);
    }else if(kind==='lamp'){
      lathe(dark,[[.175,0],[.175,.04],[.093,.08],[.207,.114],[.208,.15],[0,.15]],8);
      lathe('#ffe2a0',[[.137,.15],[.171,.474]],8);
      for(let i=0;i<8;i++){
        const a=i*Math.PI/4;
        add(new THREE.CylinderGeometry(.014,.014,.34,5),dark,.156*Math.sin(a),.313,.156*Math.cos(a),.10,a);
      }
      lathe(dark,[[.214,.47],[.221,.504],[.19,.53],[.077,.636],[.054,.65],[.042,.71],[0,.745]],8);
      lathe(bronzeTone,[[.193,.522],[.186,.546]],8);
    }else{
      const modern=kind==='topiary',terra=kind==='geranium';
      const clay=modern?'#414944':terra?'#a75635':'#957456';
      lathe(clay,[[.255,0],[.255,.064],[.205,.096],[.202,.147],[.264,.18],[.34,.35],[.351,.486],[.33,.51],[.387,.54],[.386,.615],[.322,.615],[.302,.546],[0,.546]],16);
      lathe(modern?bronzeTone:pale,[[.352,.455],[.355,.491],[.339,.516]],16);
      lathe('#392b24',[[.326,.563],[0,.563]],16);
      const rand=mulberry(modern?332:180);
      if(modern){
        add(new THREE.CylinderGeometry(.03,.052,.56,9),'#5b4838',0,.83,0);
        add(new THREE.IcosahedronGeometry(.38,1),'#3f632e',0,1.22,0);
      }
      for(let i=0;i<36;i++){
        const a=i*2.39996,r=Math.sqrt(i/36),h=Math.sqrt(1-r*r);
        const leaf=pick(rand,['#38572f','#537435','#6c883e','#809644']);
        if(modern){
          add(new THREE.IcosahedronGeometry(.098+rand()*.04,0),leaf,.34*r*Math.sin(a),1.22+.34*h*(i%2?1:-1),.34*r*Math.cos(a));
        }else{
          add(new THREE.OctahedronGeometry(1).scale(.075,.226,.057),leaf,.24*r*Math.sin(a),.612+.157*h,.24*r*Math.cos(a),r*1.66,a);
          if(i%3===0){
            const x=.29*r*Math.sin(a),z=.29*r*Math.cos(a),y=.774+.218*h;
            add(new THREE.CylinderGeometry(.009,.009,y-.58,4),'#617335',x,(y+.58)/2,z);
            for(let j=0;j<5;j++)add(new THREE.IcosahedronGeometry(.049,0),terra?pick(rand,['#be3542','#f16a54']):pick(rand,['#fcce80','#fff2cc']),x+.043*Math.sin(j*1.257),y+rand()*.033,z+.043*Math.cos(j*1.257));
          }
        }
      }
    }
    const geo=geometry();geo.userData.fitting=true;
    streetFittings.set(kind,geo);
  }
  const item=mesh(streetFittings.get(kind),kind==='lamp'?lampMaterial:mat('#ffffff',{name:'street fittings',vertexColors:true,side:THREE.DoubleSide}));
  item.position.set(x,y,z);item.scale.setScalar(size);g.add(item);
}
function dressedPost(g,x,z,bottom,top,w,d=w){
  for(const [y,h,k,c] of [[bottom+.065,.13,1.48,'#988673'],[bottom+.174,.09,1.28,stone],[bottom+.239,.04,1.19,capstone],
    [top-.2,.04,1.13,'#917d69'],[top-.14,.08,1.25,stone],[top-.057,.086,1.47,capstone]]){
    panel(g,ashlar,c,x,y,z,w*k,h,d*k);
  }
}
function porchTruss(g,x,z,height){
  dressedPost(g,x,z,.025,height,.17);
  detail(g,oak,x,height-.42,z,.174,.073,.2);
  for(const dir of [-1,1])detail(g,oak,x+dir*.162,height-.301,z,.055,.489,.083,-dir*.8);
}

function frontage(g,L,type,seed){
  const palace=type==='palace',span=palace?6:Math.max(.9,L/2- (type==='villa'||type==='mansion'?7.8:2.21));
  const z=L/2-.32,outer=L/2-.54;
  const paint=seed%2?'#254548':'#323d46';
  for(const side of [-1,1]){
    const center=side*(outer-span/2);
    const base=palace?1.38:type==='villa'?.75:.26;
    panel(g,fieldstone,'#c9bdaa',center,base*.5,z,span,base,.4);
    panel(g,ashlar,'#e4dbce',center,base,z,span+.08,.084,.48);
    if(L>10){
      const length=3.41;
      panel(g,ashlar,'#b4aea2',side*outer,.39,z-length*.5,.37,.78,length);
      panel(g,bronze,paint,side*outer,.82,z-length*.5,.41,.08,length);
    }
    for(const height of [.07,.56])detail(g,paint,center,base+height,z,span,.06,.07);
    const count=Math.ceil(span/.24);
    for(let i=1;i<count;i++){
      detail(g,paint,side*(outer-span*i/count),base+.32,z,.038,.55,.038);
    }
    for(const x of [side*outer,side*(outer-span)]){
      const top=base+.78;
      panel(g,ashlar,stone,x,top/2,z,.32,top,.33);
      dressedPost(g,x,z,.02,top,.32,.33);
      detail(g,paint,x,top*.5,z+.173,.186,top-.54,.025);
      detail(g,'#bc9353',x,top*.5,z+.196,.087,.087,.027,.785);
      if(Math.abs(x)<outer){
        gateLamp(g,x,top,z,L<13?.69:.86);
        if(L>=10)fitting(g,L>=20?'topiary':'geranium',x+side*.62,.055,z-.58,L>=20?1:.76);
      }
    }
  }
  if(seed%3===0||palace){
    const x=outer*(seed%2?1:-1),y=palace?5.4:3.65;
    detail(g,paint,x,y/2,z,.106,y,.106);
    gateLamp(g,x,y-.56,z,.96);

  }
}
// Keep the planting stream independent of plot, tree and roof selection.
// One local clump instanced across the verge rather than rebuilding thousands
// of independent blades whenever the street streams in.
function tuftGeometry(blades=9){
  const v=[],colors=[],indices=[],r=mulberry(813);
  for(let k=0;k<blades;k++){
    const a=k*2.3999,s=Math.sin(a),c=Math.cos(a),w=(.024+.017*r())*Math.sqrt(9/blades);
    const h=.53+.59*r(),b=.08+.61*r(),x=s*.14,z=c*.14;
    const base=v.length/3;
    for(const [t,l,br] of [[0,w,.23],[.56,w*.73,.63],[.92,w*.23,1]]){
      const px=x+s*b*t*t,pz=z+c*b*t*t;
      v.push(px-c*l,t*h,pz+s*l,px+c*l,t*h,pz-s*l);
      colors.push(br*.84,br,br*.71,br*.95,br,br*.83);
    }
    v.push(x+s*b,h,z+c*b);colors.push(1,1,.91);
    for(let i=base;i<base+4;i+=2)indices.push(i,i+1,i+3,i,i+3,i+2);
    indices.push(base+4,base+5,base+6);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(v,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  return geometry;
}
// Reuse a single set of grass clumps in the foreground. Scatter in world
// coordinates, masking roads, structures and gates even as lots stream in.
function meadowLayer(lawn){
  const small=window.matchMedia?.('(pointer:coarse)').matches;
  const radius=small?13:19,stride=small?.47:.34;
  const max=Math.ceil(2*radius/stride+2)**2;
  const material=mat('#ffffff',{name:'tussocks',vertexColors:true,roughness:.98,side:THREE.DoubleSide});
  const field=new THREE.InstancedMesh(tuftGeometry(),material,max);
  field.count=0;field.receiveShadow=true;field.frustumCulled=false;
  field.rotation.x=Math.PI/2;lawn.add(field);
  const matrix=new THREE.Matrix4(),size=new THREE.Vector3(),color=new THREE.Color();
  let key='';
  lawn.userData.populate=(scene,camera)=>{
    const px=Math.round(camera.position.x/4)*4,pz=Math.round(camera.position.z/4)*4;
    const occupied=[],ids=[px,pz,lawn.position.x,lawn.position.z];
    for(const root of scene.children){
      if(!root.isGroup||root.name==='skyline')continue;
      const x=root.position.x,z=root.position.z;
      if(Math.abs(px-x)>radius+22||Math.abs(pz-z)>radius+22)continue;
      ids.push(root.id);
      const footprint=root.userData.footprint||root.children[0]?.userData.footprint;
      if(!footprint){
        occupied.push([x,z,11,11]);continue;
      }
      const a=root.rotation.y,swapped=Math.abs(Math.sin(a))>.5;
      const w=footprint[0]*root.scale.x,d=footprint[1]*root.scale.z,delta=(footprint[2]||0)*root.scale.z;
      occupied.push([x+Math.sin(a)*delta,z+Math.cos(a)*delta,swapped?d:w,swapped?w:d]);
    }
    const state=ids.join(',');
    if(state===key)return;
    key=state;
    let count=0;
    for(let i=Math.floor((px-radius)/stride);i<(px+radius)/stride;i++){
      next:for(let j=Math.floor((pz-radius)/stride);j<(pz+radius)/stride;j++){
        const rand=mulberry(Math.imul(i,131071)^Math.imul(j,65537));
        const x=(i+rand())*stride,z=(j+rand())*stride;
        const range=(x-px)**2+(z-pz)**2;
        if(range>radius*radius)continue;
        for(const [cx,cz,w,d] of occupied)if(Math.abs(cx-x)<w&&Math.abs(cz-z)<d)continue next;
        const clump=pasture(x*.126,z*.126)*.66+.34*meadow(x/41,z/41,6);
        if(rand()>.09+.98*clump)continue;
        const h=(.126+.33*rand())*(.46+clump)*Math.min(1,(1-range/(radius*radius))*2.8);
        const r=.19+rand()*.23;
        matrix.makeRotationY(rand()*6.28).scale(size.set(r,h,r)).setPosition(x-lawn.position.x,0,z-lawn.position.z);
        field.setMatrixAt(count,matrix);
        const dry=rand()<.58-.62*clump;
        color.set(dry?pick(rand,['#d9ba74','#bea357','#aa8c54']):pick(rand,['#829b44','#9ea557','#668339','#728542']));
        field.setColorAt(count++,color);
      }
    }
    field.count=count;
    field.instanceMatrix.needsUpdate=true;
    if(field.instanceColor)field.instanceColor.needsUpdate=true;
  };
}

function roadside(g,L,seed,crossing){
  const coarse=window.matchMedia?.('(pointer:coarse)').matches;
  const n=coarse?465:879,random=mulberry(seed^19457);
  const blades=mat('#ffffff',{name:'tussocks',vertexColors:true,roughness:.98,side:THREE.DoubleSide});
  const grass=new THREE.InstancedMesh(grassLevels[0],blades,n*2);
  const m=new THREE.Matrix4(),size=new THREE.Vector3(),color=new THREE.Color();
  let count=0;
  for(const side of [-1,1]){
    if(crossing&&side>0)continue;
    for(let i=0;i<n;i++){
      const z=(random()-.5)*(L-.44);
      if(Math.abs(z)<1.82)continue;
      const x=side*(6.46+random()*.79);
      const mass=pasture(x/8,z/8);
      if(random()>.23+mass)continue;
      const height=(.1+.37*random()**2)*(.55+.99*mass);
      const width=.155+.089*random();
      m.makeRotationY(random()*Math.PI*2).scale(size.set(width,height,width)).setPosition(x,.026,z);
      grass.setMatrixAt(count,m);
      const straw=random()<.12+Math.max(0,.46-mass);
      color.set(straw?pick(random,['#ccac72','#c6a562','#af944e']):pick(random,['#80943d','#b1b558','#778c3b','#96ab47']));
      grass.setColorAt(count++,color);
    }
  }
  // Thin both sides proportionally, without biasing the end of the road.
  const limit=coarse?547:998;
  if(count>limit){
    for(let i=0;i<limit;i++){
      const j=Math.floor(i*count/limit);
      grass.getMatrixAt(j,m);grass.setMatrixAt(i,m);
      grass.getColorAt(j,color);grass.setColorAt(i,color);
    }
    count=limit;
  }
  grass.count=count;grass.receiveShadow=true;g.add(grass);
}
// Instance stone, timber and metal mouldings together, tint per piece.
function detail(g,color,x,y,z,w,h,d,rz=0){
  const parts=g.userData.parts??=[];
  parts.push([color,x,y,z,w,h,d,rz]);
}
// Project joinery along the longest axis of each member. Identical geometry
// shares the draw with painted railings but only warm timber gets dark veins.
const joinery=mat('#ffffff',{name:'joinery',roughness:.75});
joinery.onBeforeCompile=shader=>{
  shader.vertexShader='varying vec2 frameUV;varying vec2 cutUV;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    vec3 dims=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
    vec3 local=position*dims;
    frameUV=uv;cutUV=(dims.y>max(dims.x,dims.z))?vec2(local.x+local.z,local.y):
      (dims.x>=dims.z?vec2(local.y+local.z,local.x):vec2(local.x+local.y,local.z));
    cutUV.x+=dot(instanceMatrix[3].xyz,vec3(.17,.36,.24));
  `);
  shader.fragmentShader='varying vec2 frameUV;varying vec2 cutUV;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
    #include <color_fragment>
    float rim=min(min(frameUV.x,frameUV.y),min(1.-frameUV.x,1.-frameUV.y));
    diffuseColor.rgb+=vec3(.042)*(1.-smoothstep(.01,.06,rim))*(1.-smoothstep(.02,.1,fwidth(rim)));
    float amount=smoothstep(.027,.121,diffuseColor.r-diffuseColor.g)*(1.-smoothstep(.42,.68,diffuseColor.r));
    float vein=cutUV.x*206.+.71*sin(8.*cutUV.y+cutUV.x*19.)+.5*sin(cutUV.y*2.66);
    float visible=1.-smoothstep(.65,3.1,fwidth(vein));
    diffuseColor.rgb*=1.-amount*(.096+.19*visible*sin(vein)+.112*cos(vein*.18));
  `);
};
function finishDetails(g){
  const parts=g.userData.parts;
  if(!parts)return;
  const batch=new THREE.InstancedMesh(new THREE.BoxGeometry(),joinery,parts.length);
  const m=new THREE.Matrix4(),scale=new THREE.Vector3();
  parts.forEach(([color,x,y,z,w,h,d,rz],i)=>{
    m.makeRotationZ(rz).scale(scale.set(w,h,d)).setPosition(x,y,z);
    batch.setMatrixAt(i,m);batch.setColorAt(i,new THREE.Color(color));
  });
  batch.castShadow=batch.receiveShadow=true;
  g.add(batch);
  delete g.userData.parts;
}
const stone='#e5d6bb',capstone='#f8efd9',iron='#353b3b';
function dressBlock(g,cx,cz,w,d,floors,door,grand){
  const h=floors*SH,front=cz+d/2;
  const add=(color,x,y,z,a,b,c,angle)=>detail(g,color,cx+x,y,front+z,a,b,c,angle);
  // Continuous stone base, string courses, projecting fascia and rain pipes.
  for(const [y,t,out,color] of [[.31,.18,.07,'#837d70'],[.46,.08,.105,stone],[h-.24,.13,.13,stone],[h-.12,.1,.21,capstone]]){
    add(color,0,y,-d/2,w+2*out,t,d+2*out);
  }
  for(let f=1;f<floors;f++){
    add(stone,0,SH*f+.1,-d/2,w+.18,.13,d+.18);
    add('#a49682',0,SH*f,-d/2,w+.23,.048,d+.23);
  }
  for(const sign of [-1,1]){
    for(const z of [-d,0]){
      add(stone,sign*(w/2-.105),h/2,z,.31,h-.44,.22);
      for(let j=0;j<floors*4;j++){
        add(j%2?stone:capstone,sign*(w/2-.085),.7+j*.65,z,j%2?.32:.46,.27,.29);
      }
    }
    add('#5e5850',sign*(w/2-.39),h/2,.09,.074,h-.42,.086);
  }
  if(!door)return;
  const wide=w>7.5;
  for(const side of [-1,1]){
    add(stone,side*.57,1.32,.09,.15,2.24,.22);
    add('#5e4c3d',side*.49,1.28,.135,.045,2.13,.065);
    if(wide&&!grand){
      add(capstone,side*.94,1.36,1.05,.17,2.41,.17);
      add(stone,side*.94,.32,1.05,.3,.42,.31);
      add(stone,side*.94,2.38,1.05,.33,.17,.31);
    }
    if(!grand){
      add(iron,side*.86,1.9,.15,.18,.39,.18);
      add('#ffdb91',side*.86,1.91,.2,.14,.27,.16);
    }
  }
  add(stone,0,2.37,.07,1.34,.14,.26);
  if(!grand){
    const width=wide?2.58:1.96,depth=wide?1.42:1.08;
    add(iron,0,2.59,depth/2,width,.1,depth);
    add(stone,0,2.49,depth/2,width-.08,.13,depth-.1);
    add('#705839',0,1.22,.13,.065,1.89,.056);
    add('#ada08d',0,.06,.9,width-.15,.11,.37);

  }
}

/* instanced windows (collected, built at the end) */
const windowJobs = [];
function addWindow(group, x, y, z, rotY, s = 1) { windowJobs.push({ group, x, y, z, rotY, s }); }
function flushWindows(scene) {
  if (!windowJobs.length) return;
  scene.updateMatrixWorld(true);
  // One instance batch per material, including the recessed inner lip and sill.
  const style=scene.userData.style;
  const depth=({hut:.67,shack:.57,cottage:.83,townhouse:1.27,house:1.04,villa:1.59,palace:1.8})[style]||1;
  const trim=mat(style==='villa'?'#cebd9e':style==='townhouse'?'#dacdb7':'#eee3cf',{roughness:.93});
  const sash=mat(style==='villa'?'#a88049':'#514839',{metalness:.56,roughness:.28});
  const pieces=[
    [-.5,0,.065,.104,1.39,.225],[.5,0,.065,.104,1.39,.225],
    [0,.685,.075,1.23,.14,.29],[0,-.68,.105,1.26,.13,.36],
    [0,.79,.1,1.32,.07,.33],[0,-.79,.055,1.06,.1,.18]
  ];
  const inset=[
    [0,0,.08,.046,1.23,.075],[0,.245,.08,.9,.061,.075],
    [-.42,0,.046,.06,1.23,.13],[.42,0,.046,.06,1.23,.13]
  ];
  for(const [material,parts] of [[trim,pieces],[sash,inset],[style?homePane:pane,[[0,0,.012,.89,1.28,.04]]]]){
    const im=new THREE.InstancedMesh(new THREE.BoxGeometry(),material,windowJobs.length*parts.length);
    const local=new THREE.Matrix4(),base=new THREE.Matrix4();
    let i=0;
    for(const j of windowJobs){
      base.makeRotationY(j.rotY).scale(new THREE.Vector3(j.s,j.s,j.s));
      base.setPosition(j.x,j.y,j.z).premultiply(j.group.matrixWorld);
      for(const [x,y,z,w,h,d] of parts){
        local.makeScale(w,h,d*depth).setPosition(x,y,z*depth).premultiply(base);
        im.setMatrixAt(i++,local);
      }
    }
    im.castShadow=material===trim;im.receiveShadow=true;scene.add(im);
  }
  windowJobs.length=0;
}
/* ------------------------------------------------------------- palettes */
const WALLS = ['#f3e3c3', '#efe0cc', '#f7f1e6', '#dde8ec', '#f2d9cb', '#e9e1cf', '#d4e4d4', '#f4e7b2', '#e6d3c2', '#dfe2ea'];
const ROOFS = ['#b5523b', '#94402f', '#5c6870', '#404b53', '#7b5135', '#a8653f', '#4f6b5a', '#c06c43', '#6b4a6e', '#8a6a3c'];
const APT_WALLS = ['#e6dfd2', '#d9d2c4', '#efe8dc', '#cfd6d9', '#e8d8c6', '#d8cfc0'];
const GLASS = ['#4f7fa6', '#3f7f88', '#5a7393', '#7d6a55', '#4a6d8c'];
const CAR = ['#e74c3c', '#2f80ed', '#f2c94c', '#ffffff', '#27ae60', '#333a40', '#9b51e0', '#e67e22'];

/* ------------------------------------------------------------- building blocks */
function gabledBlock({ w, d, h, rise, wallMat, roofMat, overhang = 0.45, t = 0.22 }) {
  const g = new THREE.Group();
  const facade=wallMat.clone();
  facade.map=wallMat.color.r>wallMat.color.b+.08 ? brick : limestone;
  weatheredWall(facade,h);
  const wall=box(w,h,d,facade,0,h/2,0);
  tiled(wall.geometry,w,h,d,5.2);
  g.add(wall);
  const shape = new THREE.Shape(); shape.moveTo(-d / 2, 0); shape.lineTo(d / 2, 0); shape.lineTo(0, rise); shape.closePath();
  const pg = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false }); pg.translate(0, 0, -w / 2); pg.rotateY(Math.PI / 2);
  const gableUV=pg.attributes.uv;
  for(let i=0;i<gableUV.count;i++)gableUV.setXY(i,gableUV.getX(i)/5.2,gableUV.getY(i)/5.2);
  const gableMat=wallMat.clone();gableMat.map=facade.map;
  const prism = mesh(pg, gableMat); prism.position.y = h; g.add(prism);
  const s = d / 2 + overhang, a = Math.atan2(rise, d / 2), L = s / Math.cos(a);
  for (const side of [1, -1]) {
    const tiles=roofMat.clone();
    tiles.map=tiles.bumpMap=shingles;tiles.bumpScale=.024;
    const fascia=box(w+overhang*2,.15,.14,mat('#423f38'),0,h-overhang*Math.tan(a),side*s);
    g.add(fascia);
    if(rise>1.15){
      const attic=mesh(new THREE.CylinderGeometry(.34,.34,.145,18),mat('#423c35'));
      attic.rotation.z=Math.PI/2;attic.position.set(side*w/2,h+rise*.4,0);g.add(attic);
      const ring=mesh(new THREE.TorusGeometry(.355,.079,6,20),mat(stone));
      ring.rotation.y=Math.PI/2;ring.position.set(side*(w/2+.061),h+rise*.4,0);g.add(ring);
    }
    const slab = box(w + overhang * 2, t, L, tiles);
    tiled(slab.geometry,w+overhang*2,t,L,4);
    slab.rotation.x = side * a;
    slab.position.set(0, h + rise - (s * Math.tan(a)) / 2 + t / 2 / Math.cos(a), side * s / 2);
    g.add(slab);
  }
  g.add(box(w + overhang * 2 + 0.05, 0.22, 0.38, mat(shade('#' + roofMat.color.getHexString(), -0.12)), 0, h + rise + 0.12, 0));
  return { group: g, top: h + rise, slope: a };
}

// A twig silhouette with small opaque leaves, cut out without alpha blending.
const leaves=surface(256,(c,s)=>{
  const r=mulberry(66);
  for(let i=0;i<64;i++){
    const a=r()*Math.PI*2,d=35+r()*75,x=128+Math.cos(a)*d,y=128+Math.sin(a)*d;
    c.strokeStyle='#514936';c.lineWidth=2;
    c.beginPath();c.moveTo(128,141);c.lineTo(x,y);c.stroke();
    for(let j=0;j<24;j++){
      const t=.24+.76*r(),u=128+(x-128)*t+28*r()-14,v=141+(y-141)*t+28*r()-14;
      c.fillStyle=shade(v<110?'#91b359':'#598044',r()*.22-.11);
      c.beginPath();c.ellipse(u,v,3+r()*4,3+r()*8,a+r(),0,Math.PI*2);c.fill();
    }
  }
});
function grove(g,trees){
  g.userData.trees=trees;
  if(!trees.length)return;
  const foliage=mat('#ffffff',{name:'leaves',side:THREE.DoubleSide,alphaTest:.37,alphaToCoverage:true});
  foliage.map=leaves;
  const wood=new THREE.InstancedMesh(new THREE.CylinderGeometry(.55,1,1,6,1,true),mat('#74543c'),trees.length*15);
  const crown=new THREE.InstancedMesh(new THREE.PlaneGeometry(),foliage,trees.length*42);
  const mass=new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1,0),hedgeMat,trees.length*14);
  const up=new THREE.Vector3(0,1,0),q=new THREE.Quaternion(),matrix=new THREE.Matrix4();
  let k=0,n=0;
  function branch(from,to,r){
    const dir=to.clone().sub(from);
    const len=dir.length();
    q.setFromUnitVectors(up,dir.normalize());
    matrix.compose(from.clone().lerp(to,.5),q,new THREE.Vector3(r,len,r));
    wood.setMatrixAt(k++,matrix);
  }
  const autumn=['palace','estate'].includes(g.userData.style);
  for(const {lx:x,lz:z,s} of trees){
    const tint=autumn?new THREE.Color().setRGB(...[[3.1,.68,.08],[3.62,1.42,.18],[1.46,.92,.25],[4.52,.19,.09],[.26,.53,.38]][hashStr('leaf'+x)%5]):new THREE.Color().setRGB(.66+(hashStr(x)%57)/100,.87,.75);
    const r=mulberry(hashStr(x+','+z)),origin=new THREE.Vector3(x,0,z);
    const point=(a,b,c)=>origin.clone().addScaledVector(new THREE.Vector3(a,b,c),s);
    const h=autumn?4.15+r()*.9:4.65+r()*1.42;
    const spread=autumn?1.06:.9+.39*r();
    branch(origin,point(.06,h*.8,0),.2*s);
    for(let i=0;i<14;i++){
      const a=i*2.4+r()*.65,reach=(.42+.77*Math.sin(i*.24))*(.74+.39*r())*spread,y=h*(.39+.044*i+.12*r());
      const end=point(Math.cos(a)*reach,y+Math.sin(a*3)*.27,Math.sin(a)*reach);
      branch(point(.03,y*.58,0),end,.087*s);
      matrix.compose(end,q,new THREE.Vector3(.435*s,.48*s,.435*s));
      mass.setMatrixAt(n/3,matrix);
      mass.setColorAt(n/3,tint.clone().multiplyScalar(.37+i*.041));
      for(let j=0;j<3;j++){
        q.setFromEuler(new THREE.Euler((j-1)*.68,a+j*1.047,r()-.5,'YXZ'));
        matrix.compose(end,q,new THREE.Vector3(1.72*s,1.66*s,1));
        crown.setMatrixAt(n,matrix);
        crown.setColorAt(n++,tint.clone().multiplyScalar(.44+i*.072));
      }
    }
  }
  crown.castShadow=wood.castShadow=true;
  crown.receiveShadow=wood.receiveShadow=true;
  mass.receiveShadow=true;
  g.add(wood,mass,crown);
}
/* ------------------------------------------------------------- building blocks (low-rise, 1–3 storeys) */
// 一个带坡屋顶的矩形体块：sx × sz 占地（局部坐标），floors 层；自动在四面开窗
function block(g, { cx = 0, cz = 0, sx, sz, floors, ridgeZ = false, wallMat, roofMat, hide = '', ws = 1, door = null, pitch = 0.55, overhang = 0.4 }) {
  const h = floors * SH, w = ridgeZ ? sz : sx, d = ridgeZ ? sx : sz;
  const rise = (d / 2) * Math.tan(pitch);
  const b = gabledBlock({ w, d, h, rise, wallMat, roofMat, overhang });
  if(!ridgeZ && door){
    const wide=g.userData.style==='villa';
    const face=cz+sz/2;
    detail(g,wide?'#374c4b':'#594537',cx,h-.14,face+.12,sx+.41,.22,.35);
    detail(g,wide?'#b4965d':'#352f2a',cx,h-.26,face+.24,sx+.54,.055,.25);
    for(let k=0;k<Math.floor(sx/.52);k++)
      detail(g,stone,cx-sx/2+.25+k*.52,h-.34,face+.12,.095,.15,.34);
    if(wide){
      detail(g,'#254a43',cx,2.73,face+.83,4.34,.25,1.74);
      detail(g,'#cda35d',cx,2.65,face+1.71,4.39,.058,.065);
      for(const side of [-1,1])detail(g,iron,cx+side*2,1.35,face+1.53,.081,2.7,.081);
    }
  }
  if (ridgeZ) b.group.rotation.y = Math.PI / 2;
  b.group.position.set(cx, 0, cz); g.add(b.group);
  b.group.traverse((o) => { o.userData.bld = true; });
  dressBlock(g,cx,cz,sx,sz,floors,door,floors>=3);

  const fnd = box(sx + 0.3, 0.25, sz + 0.3, mat('#9d968a'), cx, 0.12, cz); fnd.userData.bld = true; g.add(fnd);
  const nx = Math.max(1, Math.floor(sx / 2.1)), nz = Math.max(1, Math.floor(sz / 2.1));
  for (let f = 0; f < floors; f++) {
    const y = (f + 0.55) * SH;
    for (let i = 0; i < nx; i++) {
      const x = cx - sx / 2 + (i + 0.5) * (sx / nx);
      if (!hide.includes('f') && !(door && f === 0 && Math.abs(x - cx) < 1.1)) addWindow(g, x, y, cz + sz / 2 + 0.03, 0, ws);
      if (!hide.includes('b')) addWindow(g, x, y, cz - sz / 2 - 0.03, Math.PI, ws);
    }
    for (let i = 0; i < nz; i++) {
      const z = cz - sz / 2 + (i + 0.5) * (sz / nz);
      if (!hide.includes('r')) addWindow(g, cx + sx / 2 + 0.03, y, z, Math.PI / 2, ws);
      if (!hide.includes('l')) addWindow(g, cx - sx / 2 - 0.03, y, z, -Math.PI / 2, ws);
    }
  }
  if (door) {
    const doorH = 2.1;
    g.userData.door = new THREE.Vector3(cx, doorH / 2 + 0.2, cz + sz / 2 + 0.11);
    mat(door).map=doorTex;
    g.add(box(.095,.095,.075,mat('#dab16b'),cx+.34,1.18,cz+sz/2+.14));
    g.add(box(1.0, doorH, 0.12, mat(door), cx, doorH / 2 + 0.2, cz + sz / 2 + 0.04));
    g.add(box(1.7, 0.12, 0.9, mat('#e9e4da'), cx, doorH + 0.42, cz + sz / 2 + 0.45));
    g.add(box(1.7, 0.2, 0.8, mat('#bdb6aa'), cx, 0.1, cz + sz / 2 + 0.4));
  }
  return { top: h + rise, h, rise };
}
const contactMap=surface(128,(c,s)=>{
  for(let i=0;i<32;i++){
    c.fillStyle='rgba(30,24,23,.029)';
    c.fillRect(i,i,s-2*i,s-2*i);
  }
});
const contactMat=new THREE.MeshBasicMaterial({map:contactMap,transparent:true,depthWrite:false,opacity:.82});
// Reuse the existing ground quad and opacity map beneath parked vehicles.
const tyreContact=contactMat.clone();
tyreContact.onBeforeCompile=shader=>{
  shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
    vec2 offset=abs(vMapUv-.5)*vec2(1.76,3.05)-vec2(.56,.779);
    diffuseColor.a+=.31*(1.-smoothstep(.045,.21,length(offset)));
    #include <opaque_fragment>
  `);
};
function contact(g,x,z,w,d,y=.036){
  const plane=flat(w,d,contactMat,y);plane.position.x=x;plane.position.z=z;g.add(plane);
}
function lotBase(g, W, D, rnd, { frontHedge = false, gate = 3, hedgeH = 0.7 } = {}) {
  rnd(); // Preserve the seeded sequence for the rest of the house.
  g.add(ground('grass',W,D,.025));
  contact(g,0,0,W*.99,D*.99);
  const hm = hedgeMat, t = W < 7 ? 0.35 : 0.55, ex = W / 2 - t / 2, ez = D / 2 - t / 2;
  g.add(box(W, hedgeH, t, hm, 0, hedgeH / 2, -ez));
  g.add(box(t, hedgeH, D - t, hm, -ex, hedgeH / 2, 0));
  g.add(box(t, hedgeH, D - t, hm, ex, hedgeH / 2, 0));
  const fences = [
    { x: 0, z: -ez, hw: W / 2, hd: t / 2 },
    { x: -ex, z: 0, hw: t / 2, hd: (D - t) / 2 },
    { x: ex, z: 0, hw: t / 2, hd: (D - t) / 2 },
  ];
  if (frontHedge) {
    const sw = (W - gate) / 2;
    for (const s of [-1, 1]) {
      const fx = s * (gate / 2 + sw / 2);
      g.add(box(sw, hedgeH, t, hm, fx, hedgeH / 2, ez));
      fences.push({ x: fx, z: ez, hw: sw / 2, hd: t / 2 });
    }
  }
  g.userData.fenceColliders = fences;
}
function path(g, x, z0, z1, w, color = '#d8cfbf', y = 0.04) {
  if (x === 0) g.userData.walkWidth = w;
  const length=Math.abs(z1-z0);
  const stone=mat(color,{name:'gardenPath'});
  stone.map=pavers;stone.bumpMap=pavers;stone.bumpScale=.034;
  const p=flat(w,length,stone,y);
  p.geometry.attributes.uv.array.forEach((n,i,a)=>a[i]=n*(i%2?length:w)/4);
  p.position.set(x,y,(z0+z1)/2);
  g.add(p);
}
// Keep the whole canopy outside the path, including the approach to the step.
function blocksEntry(g, x, z, radius) {
  const {door, walkWidth} = g.userData;
  return door && z + radius >= door.z &&
    Math.abs(x - door.x) < Math.max(0.85, walkWidth / 2 + 0.15) + radius;
}
function bushes(g, rnd, n, x0, x1, z0, z1) {
  const bm = hedgeMat;
  for (let i = 0; i < n; i++) {
    const r = 0.45 + rnd() * 0.2;
    const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0);
    if (blocksEntry(g, x, z, r)) continue;
    const bush = mesh(new THREE.IcosahedronGeometry(r, 1), bm);
    bush.position.set(x, 0.35, z);
    g.add(bush);
  }
}
function pool(g, x, z, pw, pd) {
  g.add(box(pw + 1.6, 0.12, pd + 1.6, mat('#e6dfd1'), x, 0.06, z, { cast: false }));
  g.add(box(pw + 0.5, 0.2, pd + 0.5, mat('#f4f1ea'), x, 0.1, z, { cast: false }));
  const surfaceMat=mat('#6faaa9',{name:'pool',roughness:.16,metalness:.045});
  surfaceMat.map=lake;surfaceMat.bumpMap=lake;surfaceMat.bumpScale=.08;
  const water = flat(pw,pd,surfaceMat,.215); water.position.set(x, 0.215, z); g.add(water);
  // Slatted pool loungers with an adjustable back and separate cushions.
  for(const sign of [-1,1]){
    const cx=x+sign*pw/4,cz=z+pd/2+.55;
    for(const dir of [-1,1]){
      detail(g,oak,cx+dir*.302,.285,cz,.063,.09,1.56);
      for(const k of [-1,1])detail(g,iron,cx+dir*.302,.194,cz+k*.51,.066,.184,.082);
    }
    for(let j=0;j<9;j++)detail(g,oak,cx,.322,cz-.22+j*.118,.69,.059,.097);
    detail(g,'#f2e6cf',cx,.395,cz+.245,.655,.102,1.04);
    for(const [offset,w,h,d,color] of [[0,.701,.093,.662,oak],[.055,.652,.099,.624,'#f1e4cd']]){
      const back=box(w,h,d,mat(color),cx,.538+offset,cz-.5+offset);
      back.rotation.x=.699;g.add(back);
    }
    detail(g,'#35807d',cx,.462,cz+.54,.65,.042,.218);
  }
}

// Four overlapping courses of reeds, narrowing to a short bound ridge.
function thatch(rnd){
  const vertices=[],colors=[];
  function triangle(a,b,c,tint){
    vertices.push(...a,...b,...c);
    const rgb=new THREE.Color(tint);
    const root=rgb.clone().multiplyScalar(.68).toArray();
    colors.push(...root,...root,...rgb.toArray());
  }
  function ring(t,lip){
    const x=2.35-1.78*t+lip,z=1.97-1.94*t+lip,y=2.23+1.64*t;
    return [[-x,y,z],[x,y,z],[x,y,-z],[-x,y,-z]];
  }
  for(let row=0;row<4;row++){
    const base=ring(row/4,.109),top=ring((row+1)/4,0);
    for(let face=0;face<4;face++){
      const next=(face+1)%4;
      const inner=ring(row/4,row?0:-.52);
      triangle(base[face],inner[face],inner[next],'#644325');
      triangle(base[face],inner[next],base[next],'#644325');
      const at=(r,t)=>r[face].map((v,i)=>v+(r[next][i]-v)*t);
      const count=Math.ceil(Math.abs(base[face][face%2?2:0])*68);
      let edge=at(base,0);
      for(let j=0;j<count;j++){
        const a=edge,b=at(base,(j+1)/count);
        b[1]-=rnd()*.095;
        edge=b;
        const c=at(top,j/count),d=at(top,(j+1)/count);
        const straw=pick(rnd,['#917345','#ad915a','#998158','#766442','#c3ab76']);
        triangle(a,b,c,straw);triangle(b,d,c,straw);
        const tip=at(base,(j+rnd())/count);
        tip[1]-=.054+rnd()*.079;
        triangle(a,b,tip,straw);
        if(j%3===0){
          const reed=at(top,(j+.45)/count);
          const tail=tip.slice();tail[1]-=.094;
          tail[face%2?0:2]+=face<2?.054:-.054;
          triangle(a,tail,reed,j%2?'#6f5330':'#e5c183');
        }
      }
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.computeVertexNormals();
  return mesh(geo,mat('#ffffff',{vertexColors:true,side:THREE.DoubleSide}));
}

function buildHut(g,rnd,W,D){
  lotBase(g,W,D,rnd,{hedgeH:.29});
  const timber='#654329',front=1.5;

  const mud={skin:renderCoat,tint:'#e0c392',frame:'#3a271b',low:.78,high:.52,depth:.22,gap:.51};
  pavilion(g,0,.09,0,4.03,2.25,3.46,3,mud,1);
  for(const t of [-1,1]){
    porchTruss(g,t*1.71,2.45,2.04);
    fitting(g,'geranium',t*1.07,.213,2.32,.71);
    detail(g,timber,t*1.71,1.05,2.45,.116,2.05,.116);
    detail(g,timber,t*1.71,2.02,1.99,.17,.13,1.06);
  }
  hip(g,0,2.15,2,4.07,1.39,.46,3.09,'#ad8244',shingles);
  g.add(thatch(rnd));
  detail(g,timber,0,3.87,0,1.4,.17,.32);
  detail(g,'#976542',0,.1,2.17,3.88,.2,1.1);
  g.userData.door=new THREE.Vector3(0,1.11,1.74);
  for(let j=0;j<7;j++)detail(g,'#73482a',0,.205,1.71+.147*j,3.8,.028,.016);
  detail(g,timber,0,.117,2.88,1.32,.121,.42);
  path(g,0,2.51,D/2,.89,'#c7ab7e');
  return {top:3.98,floors:1};
}

/* 小棚屋：迷你披屋/棚屋，低矮单坡感 */
function buildShack(g, info, rnd, trees, L, W = L, D = L) {
  lotBase(g,W,D,rnd,{hedgeH:.38});
  const style={skin:sandBrick,tint:'#e2cbb0',frame:soot,low:.74,high:.41,gap:.39,depth:.24};
  pavilion(g,0,.11,-.21,5.18,2.62,4.55,3,style,1);
  pavilion(g,3.04,.09,-.64,1.66,2.24,3.62,1,{...style,tint:'#94745c'});
  const cover=pick(rnd,['#555e63','#724e46','#536066']);
  hip(g,0,2.77,-.21,5.89,5.26,1.03,5.67,cover,shingles);
  hip(g,3.03,2.4,-.64,2.19,4.16,.52,1.23,cover,shingles);
  for(let i=-2;i<=2;i++)for(const k of [-1,1]){
    const u=k*1.73+i*.28;
    detail(g,oak,u,.45,2.12,.25,.59,.08);
    detail(g,oak,u,2.48,2.12,.25,.43,.08);
  }
  for(const k of [-1,1])detail(g,oak,k*1.01,1.23,2.93,.14,2.43,.14);
  hip(g,0,2.46,2.45,2.46,1.51,.35,1.87,cover);
  for(const k of [-1,1])porchTruss(g,k*1.01,2.93,2.39);
  entrance(g,2.065,D/2,.96);
  trees.push({lx:-3.45,lz:-.88,s:.49});
}

// Facade modules are expressed in metres along a wall, from its outer face.
// Keep masonry, timber, conductive trim and glass in separate instance draws.
const limeWash=surface(512,(c,s)=>{
  // Fine, nearly flush mortar underneath a thin wash.
  const r=mulberry(626);
  c.fillStyle='#c9c3b9';c.fillRect(0,0,s,s);
  for(let j=0;j<24;j++)for(let i=-1;i<9;i++){
    const x=(i+.5*(j%2))*s/9,y=j*s/24;
    c.fillStyle=shade('#f2f0e9',-.054*r());c.fillRect(x+.55,y+.59,s/9-1,s/24-.88);
    c.fillStyle='#fffef670';c.fillRect(x+1,y+.63,s/9-2,.77);
  }
  for(let i=0;i<320;i++){
    const x=r()*s,y=r()*s,w=.7+r()*4;
    c.fillStyle='rgba(82,72,64,.05)';
    c.fillRect(x,y,w,r()*49);
  }
  patina(c,s,23,.92);
});
const firedTiles=surface(512,(c,s)=>{
  const r=mulberry(77),w=s/15,h=s/14;
  c.fillStyle='#483e39';c.fillRect(0,0,s,s);
  for(let j=0;j<14;j++)for(let i=0;i<15;i++){
    const x=i*w,y=j*h,wear=r()*.17-.13;
    const grad=c.createLinearGradient(x,0,x+w,0);
    for(const [u,t] of [[0,'#777675'],[.16,'#e2ded8'],[.29,'#fffcf6'],[.52,'#b8b1aa'],[.78,'#d6c7b9'],[1,'#908680']])
      grad.addColorStop(u,shade(t,wear));
    c.fillStyle=grad;c.fillRect(x,y,w+.24,h-.82-r()*.68);
    c.fillStyle='#25171484';c.fillRect(x,y,w,2.5+r()*2);
    c.fillStyle='#fff3d987';c.fillRect(x,y+h-3,w*.82,1.3);
    for(let n=0;n<9;n++){
      c.fillStyle=r()<.45?'#27170655':'#fff9d14c';
      c.fillRect(x+r()*w,y+h-4+r()*3,1+r(),1.7*r());
    }
  }
  patina(c,s,17,.87);
});
const bronze=mat('#ffffff',{name:'anodized',metalness:.48,roughness:.31});
bronze.onBeforeCompile=shader=>{
  shader.vertexShader='varying vec2 lipUV,lipSize;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    vec3 size=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
    lipUV=uv;lipSize=(abs(normal.x)>.5?size.zy:abs(normal.y)>.5?size.xz:size.xy);
  `);
  shader.fragmentShader='varying vec2 lipUV,lipSize;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
    #include <color_fragment>
    vec2 dist=min(lipUV,1.-lipUV)*lipSize;
    float lip=min(dist.x,dist.y);
    diffuseColor.rgb+=vec3(.061)*(1.-smoothstep(.001,.006,lip))*(1.-smoothstep(.003,.014,fwidth(lip)));
  `);
};
// Independent channels for mineral colour, capillary staining and small chips.
// Tileable in both axes, shared by the facades, roofs and stone paving.
const exposure=surface(512,(ctx,n)=>{
  const image=ctx.createImageData(n,n);
  if(!image?.data)return;
  const random=mulberry(727);
  for(let y=0,k=0;y<n;y++)for(let x=0;x<n;x++,k+=4){
    const u=x/n,v=y/n;
    const porous=geology(u,v,54)*.64+geology(u,v,137)*.36;
    const cloud=geology(u,v,5)*.5+geology(u,v,13)*.28+porous*.22;
    const rain=geology(u,v,23)*.58+geology(u,v,85)*.27+random()*.15;
    image.data[k]=255*cloud;
    image.data[k+1]=255*rain;
    image.data[k+2]=255*(porous*.73+random()*.27);
    image.data[k+3]=255;
  }
  ctx.putImageData(image,0,0);
});
exposure.colorSpace=THREE.NoColorSpace;
function finishRoof(m,cover){
  m.map=cover;m.bumpMap=cover;m.bumpScale=.032;
  m.onBeforeCompile=shader=>{
    shader.uniforms.exposureMap={value:exposure};
    shader.fragmentShader='uniform sampler2D exposureMap;\n'+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      vec3 patina=texture2D(exposureMap,vMapUv*.62).rgb;
      float lichen=smoothstep(.591,.86,patina.r*.69+patina.b*.31);
      float streak=smoothstep(.21,.74,texture2D(exposureMap,vMapUv*vec2(1.3,.19)).g);
      diffuseColor.rgb*=.8+.34*patina.r+.15*streak;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.105,.115,.056),lichen*.44);
      roughnessFactor=clamp(.73+.19*lichen-.14*streak+.16*patina.b,.54,.98);
    `);
  };
}
function cladding(key,map,unit){
  const m=mat('#ffffff',{name:key,roughness:.91});
  m.map=map;m.bumpMap=exposure;m.bumpScale=.012;
  m.onBeforeCompile=shader=>{
    shader.uniforms.exposureMap={value:exposure};
    const vary='varying vec3 wallPos; varying vec2 reveal; varying vec2 wallSize;\n';
    shader.vertexShader=vary+shader.vertexShader.replace('#include <uv_vertex>',`
      #include <uv_vertex>
      vec3 at=(instanceMatrix*vec4(position,1.)).xyz;
      vec3 dims=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
      wallPos=at;
      vec2 uvWall=abs(normal.x)>.5?at.zy:abs(normal.z)>.5?at.xy:at.xz;
      wallSize=abs(normal.x)>.5?dims.zy:abs(normal.z)>.5?dims.xy:dims.xz;
      reveal=uv;
      vMapUv=uvWall/${unit.toFixed(2)};
      vBumpMapUv=uvWall*.38;
    `);
    // Height uses the linear pore channel, independent of plaster pigment.
    const bump=THREE.ShaderChunk.bumpmap_pars_fragment.replaceAll(').x',').b');
    shader.fragmentShader=vary+'uniform sampler2D exposureMap;\n'+shader.fragmentShader
      .replace('#include <bumpmap_pars_fragment>',bump).replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 p=vec2(wallPos.x+wallPos.z,wallPos.y);
      vec3 mineral=texture2D(exposureMap,p*.176).rgb;
      float rain=texture2D(exposureMap,p*vec2(.315,.037)+.28).g;
      vec2 edge=min(reveal,1.-reveal)*wallSize;
      float rim=min(edge.x,edge.y);
      float eroded=(1.-smoothstep(.002,.006+mineral.b*.029,rim))*(1.-smoothstep(.06,.42,p.y));

      float under=1.-smoothstep(.015,.31+mineral.r*.19,(1.-reveal.y)*wallSize.y);
      float stain=smoothstep(.48,.83,rain+.13*(mineral.r-.5));
      float grime=1.-smoothstep(.01,.54+1.18*mineral.r,p.y);
      float occlusion=.12*grime+.11*under*smoothstep(1.8,2.8,wallSize.y);
      float pores=smoothstep(.08,.64,mineral.b);
      float damp=clamp(.53*grime+.16*stain+.29*under*stain,0.,.91);
      diffuseColor.rgb*=mix(vec3(1.),vec3(.32,.287,.19),damp);
      diffuseColor.rgb*=(1.-occlusion)*(.71+.44*mineral.r+.184*pores);
      float scuff=smoothstep(.54,.89,mineral.b+.21*eroded);
      diffuseColor.rgb+=vec3(.069,.057,.045)*eroded*pores;
      float bevel=(1.-smoothstep(.001,.012,rim))*(1.-smoothstep(.006,.028,fwidth(rim)));
      diffuseColor.rgb*=1.+.105*bevel-.035*scuff*grime;
    `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor=clamp(.62+.22*mineral.g+.19*eroded+.12*pores-.28*damp,.39,.99);
    `);
  };
  m.customProgramCacheKey=()=>key;
  return m;
}
const renderCoat=cladding('limecoat',limeWash,3.62);
const ashlar=cladding('cutstone',limestone,3.77);
const fieldstone=cladding('weatheredRock',masonry(8,17,'#d6c5b2','#766955',.235),3.61);
const sandBrick=cladding('sandbrick',masonry(11,24,'#f1eadf','#b8aa99',.173,'brick'),3.21);
const cedar=cladding('cedar',surface(256,(c,s)=>{
  const r=mulberry(771);
  c.fillStyle='#ddc8af';c.fillRect(0,0,s,s);
  for(let i=0;i<390;i++){
    const ox=r()*s;
    c.beginPath();
    for(let j=0;j<=40;j++){
      const x=ox+.43*Math.sin(ox*.76+j*.53)+.89*Math.cos(ox*.14-j*.12);
      c.lineTo(x,j/40*s);
    }
    c.strokeStyle=r()<.57?'#6b41203c':'#fff2d54d';c.lineWidth=.39+r();c.stroke();
  }
  for(const [x,y] of [[31,57],[138,165],[203,22]]){
    for(let k=1;k<=6;k++){
      c.beginPath();c.ellipse(x,y,k*.92,k*2.85,.093,0,Math.PI*2);
      c.strokeStyle='#4c301942';c.lineWidth=.79;c.stroke();
    }
  }
  patina(c,s,56,.91);
}),1.21);
function panel(g,m,color,x,y,z,w,h,d,rot=0,roll=0){
  const batches=g.userData.facades??=new Map();
  if(!batches.has(m))batches.set(m,[]);
  const matrix=new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0,rot,roll,'YXZ'));
  matrix.scale(new THREE.Vector3(w,h,d)).setPosition(x,y,z);
  batches.get(m).push([matrix,color]);
}
function flushFacades(g,residential=!!g.userData.style){
  for(const [m,items] of g.userData.facades||[]){
    const material=residential&&m===pane?homePane:m;
    const batch=new THREE.InstancedMesh(new THREE.BoxGeometry(),material,items.length);
    items.forEach(([matrix,color],i)=>{
      batch.setMatrixAt(i,matrix);
      if(color)batch.setColorAt(i,new THREE.Color(color));
    });
    batch.castShadow=m!==pane;batch.receiveShadow=true;g.add(batch);
  }
  delete g.userData.facades;
}
// A frustum with independently pitched hips and projected, scale-stable tile UVs.
const roofShapes=new Map();
let roofBytes=0;
// Render alternatives are attached only after lot sizing and door placement.
const roofs=new Set(),verges=new Set();
const levels=new WeakMap();
const grassLevels=[9,5,2].map(tuftGeometry);
export function settleLot(root){
  renderFx.revision++;
  root.updateMatrixWorld(true);
  root.traverse(o=>{
    if(o.geometry?.userData.roofKey){
      roofs.add(o);
      levels.set(o,{full:o.geometry,low:roofShapes.get(o.geometry.userData.roofKey).low});
    }
    if(o.geometry===grassLevels[0])verges.add(o);
    if(o.material?.uniforms?.rippleMap||o.geometry?.userData.vehicle||o.material?.name==='tussocks')return;
    o.matrixAutoUpdate=o.matrixWorldAutoUpdate=false;
  });
}
const eye=new THREE.Vector3();
export function selectDetail(camera,height,flying){
  camera.updateMatrixWorld();
  const pixels=height*camera.projectionMatrix.elements[5]*.5;
  for(const o of roofs){
    const {full,low}=levels.get(o);
    const depth=-eye.setFromMatrixPosition(o.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z;
    const relief=(o.material.name==='slate'?.035:.052)*pixels/Math.max(1,depth-6);
    o.geometry=!flying&&depth>16&&relief<(o.geometry===low?.8:.5)?low:full;
  }
  for(const o of verges){
    const d=eye.setFromMatrixPosition(o.matrixWorld).distanceTo(camera.position);
    o.geometry=grassLevels[d<(o.geometry===grassLevels[0]?18:15)?0:d>(o.geometry===grassLevels[2]?29:33)?2:1];
  }
}
// r169 captures the main geometry in its render list before shadowMap.render.
// Its shadow pass reads object.geometry afresh. Restore even on context failure.
export function installRoofShadows(map){
  const draw=map.render;
  map.render=function(...args){
    if(!map.enabled||(!map.autoUpdate&&!map.needsUpdate))return draw.apply(map,args);
    for(const o of roofs){
      const l=levels.get(o);l.saved=o.geometry;o.geometry=l.low;
    }
    try{return draw.apply(map,args)}
    finally{for(const o of roofs)o.geometry=levels.get(o).saved}
  };
}
function hipShell(foot,cap){
  const vertices=[],uv=[],colors=[];
  function quad(a,b,c,d){
    for(const p of [a,b,c,a,c,d]){
      vertices.push(...p);uv.push((p[0]+p[2])/3,p[1]/3);
      colors.push(.96,.94,.92);
    }
  }
  for(let i=0;i<4;i++){
    const j=(i+1)%4;
    quad(foot[i],foot[j],cap[j],cap[i]);
  }
  quad(...cap);quad(...foot.slice().reverse());
  const geo=new THREE.BufferGeometry();
  for(const [key,data,n] of [['position',vertices,3],['uv',uv,2],['color',colors,3]])
    geo.setAttribute(key,new THREE.Float32BufferAttribute(data,n));
  geo.computeVertexNormals();
  return geo;
}
function courses(w,d,rise,ridge,clay,foot,cap){
  const key=[w,d,rise,ridge,clay].join('/');
  const old=roofShapes.get(key);
  if(old){
    roofShapes.delete(key);roofShapes.set(key,old);
    old.users++;
    return old.geometry;
  }
  const v=[],uv=[],indices=[];
  // Lay the tiles in slope coordinates. Clip the ends to the four hip lines
  // instead of scaling a whole course down to a point near the ridge.
  const shades=[],tileRand=mulberry(hashStr(key));
  const profile=clay?[[0,0],[.23,.025],[.38,.029],[.67,.004],[1,0]]:[[0,0],[.14,.003],[1,0]];
  for(let face=0;face<4;face++){
    const width=face%2?d:w,head=face%2?.09:ridge;
    const run=face%2?(w-ridge)*.5:d*.5-.045;
    const slope=Math.hypot(rise,run),rows=Math.max(1,Math.round(slope/(clay?.314:.247)));
    const step=clay?.244:.285,cols=clay?15:12;
    const toe=Math.min(rise/rows*.51,clay?.052:.035);
    const at=foot[face],back=cap[face];
    const dir=face<2?1:-1;
    const add=(u,t,lift,s,tv,shade,warmth)=>{
      const half=(width+(head-width)*t)*.5;
      const along=Math.max(-half,Math.min(half,u))*dir;
      const across=face%2?0:2;
      const base=at[across]+(back[across]-at[across])*t;
      v.push(face%2?base:along,rise*t+lift,face%2?-along:base);
      uv.push(s,tv);shades.push(shade,shade*warmth,shade*warmth*warmth);
    };
    for(let row=0;row<rows;row++){
      const t=row/rows,top=(row+1)/rows,half=(width+(head-width)*t)*.5;
      const offset=!clay&&row%2?.5:0;
      const bottom=row/(clay?14:20),pitch=1/(clay?14:20);
      for(let j=Math.floor(-half/step-offset);(j+offset)*step<half;j++){
        const left=(j+offset)*step;
        const fade=.89+tileRand()*.32,heat=.917+tileRand()*.135;
        const chipped=tileRand()<.14,lip=toe*(.86+.22*tileRand());
        const camber=.74+.41*tileRand(),edgeWear=tileRand()*.24;

        let prev=-1;
        for(const [f,crown] of profile){
          const u=left+f*step,edge=(j+f)/cols;
          const k=v.length/3,cut=chipped&&f===0?.65+edgeWear:1;
          add(u,t,0,edge,bottom,.47*fade,heat);
          add(u,t,(lip+crown*camber)*cut,edge,bottom+.082*pitch,fade,heat);
          add(u,top,crown*.59*camber,edge,bottom+.984*pitch,.92*fade,heat);
          if(prev>=0){
            indices.push(prev,k,k+1,prev,k+1,prev+1,prev+1,k+1,k+2,prev+1,k+2,prev+2);
          }
          prev=k;
        }
      }
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(v,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(shades,3));
  geo.setIndex(indices);geo.computeVertexNormals();
  const bytes=geo.index.array.byteLength+Object.values(geo.attributes).reduce((sum,a)=>sum+a.array.byteLength,0);
  geo.userData.roofKey=key;
  const low=hipShell(foot,cap);
  low.userData.roofKey=key;
  const total=bytes+36*44;
  roofShapes.set(key,{geometry:geo,low,users:1,bytes:total});
  roofBytes+=total;
  return geo;
}
function releaseCourses(geo){
  roofShapes.get(geo.userData.roofKey).users--;
  // Active roofs stay resident. Evict idle shapes in least-recently-used order.
  if(roofBytes<16*1024*1024)return;
  for(const [key,item] of roofShapes){
    if(item.users)continue;
    roofShapes.delete(key);roofBytes-=item.bytes;item.geometry.dispose();item.low.dispose();
    if(roofBytes<16*1024*1024)break;
  }
}
function hip(g,x,y,z,w,d,rise,ridge,color,cover=firedTiles){
  const corners=(W,D,Y)=>[[-W,Y,D],[W,Y,D],[W,Y,-D],[-W,Y,-D]];
  const foot=corners(w/2,d/2,0),cap=corners(ridge/2,.045,rise);
  const clay=cover===firedTiles;
  const geo=courses(w,d,rise,ridge,clay,foot,cap);
  const roof=mat(color,{name:clay?'ceramic':'slate',roughness:.67,vertexColors:true,side:THREE.DoubleSide});
  finishRoof(roof,cover);
  const top=mesh(geo,roof);top.position.set(x,y,z);g.add(top);
  detail(g,'#302d2b',x,y-.108,z,w-.055,.172,d-.055);
  detail(g,shade(color,-.069),x,y-.045,z,w+.07,.061,d+.07);
  detail(g,color,x,y+rise+.028,z,ridge+.25,.145,.24);
  for(let i=0;i<4;i++){
    const a=new THREE.Vector3(...foot[i]),b=new THREE.Vector3(...cap[i]);
    const axis=b.clone().sub(a),length=axis.length();
    const batches=g.userData.facades??=new Map();
    if(!batches.has(bronze))batches.set(bronze,[]);
    const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),axis.normalize());
    batches.get(bronze).push([new THREE.Matrix4().compose(a.lerp(b,.5).add(new THREE.Vector3(x,y+.029,z)),q,new THREE.Vector3(.107,length,.107)),color]);
  }
}
const soot='#303337',oak='#8a6042',chalk='#eae3d3',gilt='#c59453';
function elevation(g,x,z,rot=0){
  const c=Math.cos(rot),s=Math.sin(rot);
  return (m,t,u,y,depth,w,h,d,rz=0)=>panel(g,m,t,x+c*u+s*depth,y,z-s*u+c*depth,w,h,d,rot,rz);
}
// Recessed bays. The structural core ends behind the panes and the piers,
// sills and heads define the actual openings between them.
function bays(g,x,z,angle,y,width,height,count,style,entry=-1){
  const put=elevation(g,x,z,angle);
  const {skin,tint,frame,gap,low,high,depth}=style;
  const pitch=width/count,opening=pitch-gap,h=height-low-high;
  const cy=y+low+h/2;
  if(y<.34&&low>.33){
    // Splash course follows the openings, never brick over an entrance.
    const plinth=Math.min(.39,low-.05);
    for(let i=0;i<count;i++){
      if(i===entry)continue;
      put(fieldstone,'#b5aca0',pitch*(i+.5)-width/2,y+plinth/2,.028,pitch,plinth,.095);
      put(ashlar,'#dacdb9',pitch*(i+.5)-width/2,y+plinth,.054,pitch,.069,.15);
    }
  }
  for(let i=0;i<=count;i++){
    const edge=i===0||i===count;
    const u=-width/2+pitch*i+(i===0?gap/4:i===count?-gap/4:0);
    put(skin,tint,u,y+height/2,-depth/2,edge?gap/2:gap,height,depth);
    if(style.city&&!edge){
      put(ashlar,'#e7d6b9',u,y+height/2,.076,gap*.64,height,.16);
      for(const side of [-1,1])put(bronze,gilt,u+side*gap*.34,y+height/2,.149,.038,height,.035);
    }
  }
  for(let i=0;i<count;i++){
    const u=-width/2+(i+.5)*pitch,isDoor=i===entry;
    if(!isDoor)put(skin,tint,u,y+low/2,-depth/2,opening,low,depth);
    put(skin,tint,u,y+height-high/2,-depth/2,opening,high,depth);
    if(!isDoor&&low>.46){
      // The projecting sill ends leave a narrow, stained drip edge.
      put(skin,shade(tint,-.097),u,y+low-.098,.008,opening-.08,.124,.026);
    }
    if(isDoor&&!style.city){
      put(bronze,'#302722',u,y+1.2,-depth+.045,opening,2.4,.09);
      for(let j=-4;j<=4;j++)put(cedar,oak,u+j*.115,y+1.18,-depth+.102,.102,2.15,.044);
      for(const side of [-1,1]){
        put(bronze,'#6f5542',u+side*.56,y+1.17,-depth+.178,.09,2.34,.148);
        put(pane,null,u+side*(opening*.25+.31),y+1.22,-depth+.137,Math.max(.031,opening*.5-.62),1.98,.03);
      }
      put(bronze,gilt,u+.37,y+1.16,-depth+.155,.042,.52,.075);
      put(pane,null,u,y+2.32,-depth+.11,1.05,.19,.04);
      continue;
    }
    const wh=isDoor?h+low:h,mid=isDoor?cy-low/2:cy;
    put(pane,null,u,mid,-depth+.048,opening,wh,.035);
    const bars=style.city?3:opening>2.85?3:2;
    for(const side of [-1,1]){
      put(bronze,frame,u+side*(opening/2-.042),mid,-depth*.45,.055,wh,depth*.68);
      if(style.city)put(ashlar,'#cfc5b1',u+side*(opening/2+.05),mid,.08,.113,wh+.21,.19);
    }
    if(!style.city&&low>.4)put(bronze,'#564b42',u,mid+wh/2,.137,opening+.22,.079,.37);
    for(let j=0;j<=bars;j++){
      put(bronze,frame,u+opening*(j/bars-.5),mid,-depth+.102,j%bars?.041:.085,wh,.085);
    }
    for(const dy of [-wh/2,wh/2,wh*.25])put(bronze,frame,u,mid+dy,-depth+.102,opening,.059,.09);
    put(bronze,frame,u,mid+wh/2-.053,-depth/2+.015,opening,.096,depth+.03);
    put(ashlar,style.city?'#cdb995':'#aea89e',u,mid-wh/2,-depth/2+.04,opening+.135,.089,depth+.17);
    if(style.city){
      for(const j of [-1,0,1]){
        put(bronze,'#37292c',u+opening*j/3,mid,-depth+.14,.094,wh,.14);
      }
      put(ashlar,'#d9cab2',u,mid-wh/2-.021,.13,opening+.18,.143,.41);
      put(bronze,'#1e3b39' ,u,y+height-.26,.02,opening,.36,.13);
      for(let j=-4;j<=4;j++)put(bronze,gilt,u+j*opening*.098,y+height-.25,.103,.027,.21,.035);
    }
  }
}
function railing(g,x,y,z,w){
  for(const h of [.08,.88])detail(g,soot,x,y+h,z,w,.051,.055);
  const n=Math.ceil(w/.157);
  for(let j=0;j<=n;j++)detail(g,soot,x+w*(j/n-.5),y+.48,z,j%6?.024:.052,.8,.036);
}
function entrance(g,front,end,width){
  g.userData.door=new THREE.Vector3(0,1.3,front+.03);
  for(let i=0;i<2;i++){
    const edge=front+.92-i*.362,w=width+.53-i*.16;
    panel(g,fieldstone,'#9b886d',0,.064+i*.107,edge-.32,w,.112,.64);
    panel(g,ashlar,'#e3d5bd',0,.12+i*.107,edge-.299,w+.08,.056,.713);
    detail(g,'#7c6e5e',0,.121+i*.107,edge+.012,.012,.058,.097);
  }
  path(g,0,front+.61,end,width,'#d5cabe');
}
function streetHouse(g,info,rnd,trees,L,W,D){
  const compact=info.type==='cottage',semi=info.type==='townhouse';
  const variant=info.isMe?0:hashStr(info.handle)%4;
  const setback=[0,.51,-.27,.31][variant];
  const levels=compact?1:2,w=compact?7.94:semi?10.45:10.05,d=compact?6.12:7.5;
  const x=0,z=(compact?.16:.65)-setback,front=z+d/2,h=2.91,wall=pick(rnd,['#e6e3d8','#eee6d4','#dedfda','#e7d5c0']);
  const roof=info.isMe?'#934945':pick(rnd,['#475058','#555961','#674845','#425459']);
  const side=rnd()<.5?1:-1;g.userData.wing=side;
  lotBase(g,W,D,rnd,{hedgeH:.37});
  const style={skin:renderCoat,tint:wall,frame:soot,gap:.76,low:.71,high:.61,depth:.38};
  const shift=semi?.04:variant===1?1.22:.61;
  for(let j=0;j<levels;j++){
    const y=.13+j*h,X=j?side*shift:0,Z=j?z-.42:z,width=j?w-(variant===1?2.39:.88):w;
    panel(g,renderCoat,wall,X,y+h/2,Z,width-.76,h,d-.76);
    const finish=j&&variant===2?{...style,skin:ashlar,tint:'#b7997c'}:
      j===0&&variant!==2?{...style,skin:sandBrick,tint:'#fffdf8'}:style;
    bays(g,X,Z+d/2,0,y,width,h,j&&variant===3?4:3,{...finish,low:j?.44:.74},j?-1:1);
    bays(g,X,Z-d/2,Math.PI,y,width,h,3,{...finish,gap:1.31});
    for(const dir of [-1,1])bays(g,X+dir*width/2,Z,dir*Math.PI/2,y,d-.76,h,2,{...finish,gap:1.18});
    detail(g,'#89847a',X,y+.018,Z,width+.05,.105,d+.045);
    if(j===0&&levels===2)hip(g,X,y+h+.025,Z,w+.94,d+.96,.64,w-2,roof);
  }
  const eave=.18+h*levels,upper=levels===2?side*shift:0;
  hip(g,upper,eave,z-(compact?0:.42),w+(compact?1.16:variant===1?-.94:.48),d+1.2,compact?1.43:variant===2?2.41:1.69,w*(variant===1?.45:semi?.99:.88),roof);
  // Asymmetric projecting rooms break up the long row-house roof.
  if(semi){
    for(const dir of [-1,1]){
      const u=dir*w/3;
      pavilion(g,u,.115,front-.46,3.23,2.85,2.47,1,{...style,skin:sandBrick,tint:dir===side?'#efe8dc':'#fffdf8'});
      hip(g,u,3.02,front-.46,3.71,3.15,.76,2.86,roof);
      for(const dy of [.32,2.36])detail(g,soot,u,dy,front+.84,3.18,.075,.16);
    }
    panel(g,ashlar,'#bfb6a8',0,5.24,z-1.35,.39,4.78,4.87);
  }else{
    const ext=compact?2.37:3.14;
    pavilion(g,-side*(w/2+.47),.09,z+.36,ext,2.88,d-.45,1,{...style,low:.53});
    hip(g,-side*(w/2+.47),3.02,z+.36,ext+.62,d+.36,1.07,1.24,roof);
  }
  const bayX=side*(w/2+.72),bayZ=z-(semi?1.28:.53);
  if(!compact){
    pavilion(g,bayX,.075,bayZ,1.82,2.8,4.2,1,{...style,tint:'#d4c9b2',gap:.67,low:1.03});
    const flank=elevation(g,bayX+side*.91,bayZ,side*Math.PI/2);
    flank(bronze,soot,0,2.4,.23,3.78,.095,.58);
    for(const k of [-1,1])flank(bronze,'#61605d',k*1.68,1.39,.085,.067,2.71,.11);
    hip(g,bayX,2.94,bayZ,2.4,4.73,.9,.56,roof);
    if(variant===3){
      const wing=side*3.51;
      pavilion(g,wing,3.3,front-.45,3.21,2.66,3.44,1,{...style,low:.43});
      hip(g,wing,6.08,front-.45,3.86,4.15,1.73,1.11,roof);
      panel(g,ashlar,chalk,-side*1.91,3.29,front+.21,5.19,.19,1.41);
      railing(g,-side*1.91,3.35,front+.91,5.19);
    }else for(const t of [-1,1]){
      const bw=w-(variant===1?2.39:.88);
      const u=upper+bw*t/3,rail=bw/3-.21;
      // Flashing and a flat stone landing raised clear of the projecting roof.
      const edge=semi?1.14:.64;
      const level=semi?3.73:3.49;
      panel(g,ashlar,'#c4bbae',u,level-.116,front+(edge-.49)*.5,rail+.16,.22,edge+.49);
      panel(g,bronze,'#60564d',u,level-.148,front+edge,rail+.185,.081,.063);
      railing(g,u,level,front+edge-.048,rail);
      for(const sign of [-1,1]){
        const xx=u+sign*rail/2;
        for(const y of [.08,.88])detail(g,soot,xx,level+y,front+(edge-.46)*.5,.047,.051,edge+.4);
        for(let k=1;k<6;k++)detail(g,soot,xx,level+.48,front-.42+(edge+.36)*k/6,.027,.8,.027);
      }
    }
  }
  for(const sign of [-1,1]){
    const u=sign*w/3;
    detail(g,roof,u,2.57,front+.31,w/3-.16,.085,.78);
    for(const t of [-1,1])detail(g,soot,u+t*(w/6-.22),2.43,front+.19,.042,.25,.38);
    detail(g,'#77756e',sign*(w/2-.09),1.54,front+.073,.079,2.89,.104);
  }
  hip(g,0,2.76,front+.561,2.26,1.55,.44,1.42,roof,shingles);
  for(const t of [-1,1]){
    porchTruss(g,t*.83,front+1.09,2.584);
    detail(g,oak,t*.83,2.59,front+.61,.11,.12,1.31);
  }
  detail(g,'#4b4339',0,2.56,front+1.15,2.16,.13,.147);
  for(const t of [-1,1])detail(g,oak,t*.83,1.34,front+1.09,.09,2.68,.1);
  const ax=-side*(w/2-.73);
  const az=front+(semi?.79:0);
  panel(g,bronze,'#686560',ax,.46,az+.49,.99,.69,.07);
  detail(g,'#ccc9ba',ax,.47,az+.24,1.05,.71,.42);
  for(let j=-4;j<=4;j++)detail(g,soot,ax,.47+j*.057,az+.533,.86,.023,.027);
  // Service pole and drooping insulated wires stay wholly inside the lot.
  const px=-side*(L/2-1.06),pz=front+1.68;
  detail(g,'#646769',px,5.54,pz+.24,.44,.74,.44);
  for(let i=0;i<6;i++)detail(g,'#3c4345',px,5.29+i*.099,pz+.247,.47,.024,.465);
  for(let k=0;k<3;k++)detail(g,k===1?'#e7ae52':'#34373a',px,1.1+k*.27,pz,.19,.26,.19);
  detail(g,'#777369',px,3.74,pz,.156,7.48,.156);
  for(const y of [6.11,7.08]){
    detail(g,soot,px,y,pz,.115,.105,1.32);
    for(const t of [-1,1]){
      const a=new THREE.Vector3(px,y+.13,pz+t*.46),b=new THREE.Vector3(-px,y-.57,pz+t*.46);
      detail(g,'#aba89a',px,y+.14,a.z,.104,.26,.1);
      const curve=new THREE.QuadraticBezierCurve3(a,new THREE.Vector3(0,y-1.12,a.z),b);
      g.add(mesh(new THREE.TubeGeometry(curve,12,.014,4,false),mat('#262830'),{cast:false}));
    }
  }
  detail(g,'#777369',-px,3.4,pz,.14,6.8,.14);
  detail(g,soot,-px,6.54,pz,.1,.09,1.25);
  if(!compact&&variant===1){
    const u=-side*(w*.38);
    panel(g,ashlar,'#c2b9a9',u,1.43,front+1.06,2.86,2.86,.16);
    for(let k=-9;k<=9;k++)detail(g,oak,u+k*.14,1.47,front+1.16,.082,2.45,.13);
    hip(g,u,2.94,front+.72,3.31,1.88,.53,2.72,roof);
  }
  for(const dir of [-1,1]){
    const px=dir*(w/2-.073);
    panel(g,bronze,'#776b5a',px,1.51,front+.11,.105,2.88,.12);
    if(semi){
      const bx=dir*w/3;
      for(let j=-5;j<=5;j++)panel(g,bronze,soot,bx+j*.209,.88,front+.95,.027,.31,.036);
      panel(g,bronze,soot,bx,1.04,front+.95,2.16,.051,.074);
    }
  }
  entrance(g,front,D/2,1.1);
  bushes(g,rnd,5,-w/2,w/2,front+.92,front+1.47);
  trees.push({lx:side*(L/2-1.8),lz:-2.9,s:.8});
}

// Recess the glazing behind the surrounding shell, including both end walls.
function pavilion(g,x,y,z,w,h,d,n,style,door=-1){
  const t=style.depth;
  panel(g,style.skin,style.tint,x,y+h/2,z,w-2*t,h,d-2*t);
  bays(g,x,z+d/2,0,y,w,h,n,style,door);
  bays(g,x,z-d/2,Math.PI,y,w,h,n,style);
  for(const dir of [-1,1]){
    bays(g,x+dir*w/2,z,dir*Math.PI/2,y,d-2*t,h,Math.max(1,Math.round(d/3.2)),style);
  }
}
function buildVilla(g,info,rnd,trees,L,W,D){
  // A low garden gallery, double-height stair volume and a set-back suite.
  const large=info.type==='mansion', side=rnd()<.5?-1:1;
  const limestoneStyle={skin:ashlar,tint:'#e0d5bf',frame:'#544331',gap:.52,low:.27,high:.48,depth:.39};
  const dark={...limestoneStyle,skin:renderCoat,tint:'#474440',frame:'#a1845d',gap:.27};
  const tile=pick(rnd,['#343d44','#574741','#424949']);
  lotBase(g,W,D,rnd,{hedgeH:.52});
  pavilion(g,0,.2,-1.17,8.8,3.31,6.2,3,limestoneStyle,1);
  pavilion(g,-side*6.03,.21,.92,3.72,3.52,8.98,1,dark);
  hip(g,-side*6.03,3.85,.92,4.88,10.02,.94,1.85,tile,shingles);
  const wing=side*6.07;
  panel(g,ashlar,'#ac9985',wing,1.65,-1,3.62,3.26,6);
  hip(g,wing,3.41,-1,4.29,6.94,.88,1.15,tile,shingles);
  for(let j=0;j<19;j++)detail(g,j%2?'#82583e':'#76523a',wing,.25+j*.135,2.04,3.03,.12,.13);
  path(g,wing,2,D/2,3.3,'#a69f94');
  const car=makeCar(pick(rnd,['#363b3e','#eae6df','#5f797b']));car.position.set(wing,0,4.63);g.add(car);
  const dx=side*1.33;
  pavilion(g,dx,3.5,-1.53,8.86,3.17,5.9,3,dark);
  hip(g,dx,6.8,-1.53,11.12,7.93,1.48,5.35,tile,shingles);
  const core=-side*3.59;
  panel(g,ashlar,'#ba9f7d',core,3.96,.33,2.21,7.9,4.15);
  panel(g,bronze,soot,core,7.98,.33,2.41,.18,4.35);
  for(let i=-2;i<=2;i++)panel(g,bronze,'#584635',core+i*.32,4.38,2.413,.105,5.13,.075);
  for(let j=0;j<12;j++)detail(g,oak,side*(3.8+j*.13),5.01,1.65,.06,2.85,.36);
  // Floating terrace with a teak soffit and a shaded outdoor living room.
  detail(g,oak,0,3.26,2.35,10.62,.15,2.45);
  panel(g,ashlar,chalk,0,3.47,2.35,10.73,.32,2.59);
  railing(g,.8*side,3.64,3.48,7.53);
  for(const dir of [-1,1]){
    const x=dir*2.64;
    dressedPost(g,x,3.26,.37,3.2,.185,.192);
    detail(g,'#403e37',x,1.79,3.26,.16,3.14,.19);
    panel(g,bronze,gilt,x,2.27,3.381,.085,.72,.07);
    detail(g,'#cfbaa0',x,.22,2.68,2.7,.33,1.19);
  }
  for(let j=0;j<17;j++)detail(g,oak,side*(j*.31-1.77),6.48,2.52,.095,.15,2.57);
  detail(g,soot,.71*side,6.43,3.77,5.19,.21,.12);
  if(large){
    pavilion(g,0,6.5,-3.9,6.3,3.35,4.7,2,limestoneStyle);
    hip(g,0,9.96,-3.9,7.65,5.84,1.76,3.33,tile);
  }
  const garden=-side*5.85;
  pavilion(g,garden,3.74,-.09,3.81,2.73,7.26,1,{...limestoneStyle,gap:.39,low:.15});
  hip(g,garden,6.56,-.09,4.84,8.17,1.85,1.68,tile,shingles);
  for(const t of [-1,1]){
    panel(g,ashlar,chalk,garden+t*1.98,3.51,4.14,.33,6.94,.75);
    panel(g,bronze,oak,garden+t*1.98,6.84,1.51,.42,.36,6.12);
  }
  panel(g,ashlar,chalk,garden,6.89,4.19,4.55,.42,.85);
  railing(g,garden,3.82,4.17,3.76);
  panel(g,ashlar,chalk,garden,3.65,3.91,4.14,.29,.96);
  for(let j=0;j<13;j++)detail(g,oak,garden-1.81+j*.301,6.76,3.65,.11,.19,1.61);
  pool(g,-side*3.71,6.85,3.89,2.52);

  for(let i=0;i<4;i++)panel(g,bronze,oak,side*3.12,.14,4.23+i*1.06,1.76,.15,.91);
  if(large){
    pavilion(g,side*5.58,3.46,-1.48,3.81,3.32,6.33,1,{...limestoneStyle,tint:'#bbab98'});
    hip(g,side*5.58,6.87,-1.48,4.61,7.41,1.81,2.11,tile);
  }
  for(const sign of [-1,1]){
    panel(g,bronze,'#41362d',sign*2.54,.54,3.11,2.22,.25,.86);
    panel(g,renderCoat,'#e5e1d0',sign*2.54,.78,3.15,2.18,.24,.72);
    panel(g,renderCoat,'#b4a891',sign*2.54,.97,2.82,2.14,.45,.19);
    fitting(g,'cream',sign*1.67,.055,6.97,.99);
    panel(g,ashlar,'#8d7962',sign*1.3,.32,4.85,.28,.58,3.13);
    panel(g,bronze,'#513d2e',sign*1.3,.65,4.85,.36,.091,3.21);
    for(let j=0;j<6;j++){
      panel(g,bronze,'#514f45',sign*1.31,.81,3.56+j*.52,.064,.33,.067);
      panel(g,lantern,null,sign*1.31,.97,3.56+j*.52,.115,.074,.12);
    }
  }
  entrance(g,1.93,D/2,1.68);
  trees.push({lx:-side*6.72,lz:7.43,s:.87},{lx:side*7.61,lz:-6.46,s:1.03});
  for(const dir of [-1,1])bushes(g,rnd,6,dir*1.9,dir*3.89,4.15,5.76);
}
function buildAmenityMall(g,rnd){
  const style={skin:ashlar,tint:'#d4c8b7',frame:'#372f28',gap:.67,low:.37,high:.46,depth:.64,city:true};
  const levels=7;
  const apron=ground('paving',19,19,.042);g.add(apron);
  contact(g,0,.1,18.97,18.68,.067);
  // Street wall flanked by a shorter return wing, with a setback penthouse.
  for(let j=0;j<levels;j++){
    const w=j===6?10.5:13.6,d=j===6?9.6:12.4,y=3.26*j;
    pavilion(g,1.21,y,-.5,w,3.26,d,4,style,j===0?1:-1);
    for(const [dy,lip,h,col] of [[.05,.18,.13,'#a49074'],[3.14,.32,.17,'#f4e5cb']])
      panel(g,ashlar,col,1.21,y+dy,-.5,w+lip,h,d+lip);
    if(j<5)pavilion(g,-6.59,y,-1.59,4.3,3.26,11.9,1,{...style,tint:'#84746b',city:false});
    if(j<=5){
      const color=j<2?'#635246':'#d5c4a4';
      for(let k=0;k<5;k++){
        const u=1.21+(k-2)*3.4;
        panel(g,ashlar,'#776859',u,y+1.63,5.82,.44,3.26,.46);
        for(let block=0;block<6;block++){
          const edge=block===0||block===5;
          const tint=shade(color,.045*Math.sin(23*k+block*43+j*6));
          panel(g,ashlar,tint,u,y+(block+.5)*3.26/6,5.84,edge?.56:.485,.519,edge?.61:.518);
        }
        panel(g,ashlar,chalk,u,y+3.01,5.88,.72,.18,.63);
      }
      panel(g,bronze,'#353338',1.21,y+.16,5.78,13.6,.28,.16);
    }
    if(j===4||j===5){
      panel(g,bronze,'#39554c',1.21,y+3.28,-.5,w+.89,.235,d+.89);
      panel(g,ashlar,'#e4d5c2',1.21,y+3.53,-.5,w+.52,.28,d+.52);
      for(let k=0;k<35;k++)detail(g,chalk,1.21+(k-17)*w/35,y+2.985,d/2-.32,.125,.21,.29);
    }
  }
  panel(g,bronze,soot,-6.59,16.41,-1.59,4.64,.28,12.01);
  panel(g,bronze,soot,1.21,23.13,-2,6.85,.95,4.41);
  const green='#17423e',x=-.49;
  panel(g,bronze,green,x,3.04,6.87,7.81,.86,3.44);
  for(const y of [2.66,3.41])panel(g,bronze,gilt,x,y,6.87,7.92,.059,3.57);
  for(const dir of [-1,1]){
    const u=x+dir*3.42;
    panel(g,bronze,green,u,1.34,8.01,.24,2.68,.25);
    for(const y of [.23,2.45])panel(g,bronze,gilt,u,y,8.01,.4,.21,.42);
    dressedPost(g,u,8.01,.09,2.62,.27);
    fitting(g,'topiary',u,.092,7.31,1.04);
  }
  // A double height shopfront turns the corner under the hotel.
  for(let k=0;k<4;k++){
    const z=-5.14+3.08*k;
    panel(g,bronze,green,8.59,3.27,z,1.41,.39,3.06);
    panel(g,ashlar,'#ae9c85',8.87,1.53,z+1.44,.54,3.06,.56);
    for(let j=0;j<7;j++)panel(g,ashlar,'#88725c',8.87,.23+j*.425,z+1.44,.57,.048,.58);
    panel(g,bronze,green,8.89,2.96,z,1.03,.16,2.47);
    for(let j=-4;j<=4;j++)panel(g,bronze,j%2?'#315347':'#b9a171',9.32,2.83,z+j*.263,.21,.24,.26);
    panel(g,lantern,null,8.92,2.91,z,.19,.14,2.21);
  }
  panel(g,bronze,'#952633',7.82,13.09,6.61,.76,8.32,1.16);
  const blade=canvasTex(256,(c,s)=>{
    c.fillStyle='#93202a';c.fillRect(0,0,s,s);c.fillStyle='#fff0cd';
    c.font='bold 38px serif';c.textAlign='center';c.scale(5,1);
    for(let k=0;k<5;k++)c.fillText('HOTEL'[k],25,43+k*44);
  });
  const bladeSign=mesh(new THREE.PlaneGeometry(.8,8.31),new THREE.MeshBasicMaterial({map:blade}));
  bladeSign.position.set(7.82,13.09,7.21);g.add(bladeSign);
  grove(g,[{lx:-8.14,lz:5.58,s:1.24},{lx:7.86,lz:-8,s:1.18},{lx:8.72,lz:5.94,s:.89}]);
  for(let k=0;k<4;k++){
    const u=-8.31+k*1.23;
    panel(g,bronze,'#3b3230',u,1.37,4.95,.076,2.73,.15);
    panel(g,pane,null,u+.56,1.37,4.93,1.11,2.71,.09);
    panel(g,bronze,green,u+.56,2.72,5.28,1.24,.21,1.19);
    panel(g,bronze,gilt,u+.56,2.62,5.87,1.24,.038,.05);
  }
  const lettering=canvasTex(512,(c,s)=>{
    c.fillStyle=green;c.fillRect(0,0,s,s);
    c.fillStyle='#ffe7ab';c.font='bold 43px serif';c.textAlign='center';
    c.scale(1,8);c.fillText('A R C A D I A',256,47);
  });
  const sign=mesh(new THREE.PlaneGeometry(5.7,.68),new THREE.MeshBasicMaterial({map:lettering}));
  sign.position.set(x,3.036,8.61);g.add(sign);
  for(const dir of [-1,1]){
    const car=makeCar(dir===1?'#cf9a2e':'#34434c');
    car.rotation.y=Math.PI/2;car.scale.setScalar(1.53);car.position.set(dir*6.14,.07,7.86);g.add(car);
    if(dir===1){
      detail(g,'#29211d',6.14,1.815,7.74,.47,.19,.61);
      panel(g,lantern,null,6.14,1.826,8.06,.37,.105,.035);
      for(let k=-9;k<=9;k++)detail(g,k%2?'#313433':'#dca427',6.14+k*.083,.938,8.746,.081,.089,.024);
    }
    contact(g,dir*6.14,7.86,4.36,2.66,.088);
  }
}

// Stone island, arched approach and ascending halls. The longest edge is
// controlled by the water plane and not by the roof height.
const heraldry=mat('#a82431',{roughness:.78,side:THREE.DoubleSide});
const lantern=mat('#ffcc79',{emissive:0xc37e38,emissiveIntensity:.55,roughness:.28});
const lake=surface(512,(c,s)=>{
  const r=mulberry(11);
  c.fillStyle='#74969a';c.fillRect(0,0,s,s);
  for(let i=0;i<6800;i++){
    c.fillStyle=r()<.45?'#d0e0e560':'#2f4c592b';
    c.fillRect(r()*s,r()*s,1+r()*29,r()*1.75);
  }
});
// Reflect only the island and the sky, never the neighbouring districts.
function mirroredLake(g,L,outline){
  const target=new THREE.WebGLRenderTarget(896,512);
  const mirror=new THREE.PerspectiveCamera(),project=new THREE.Matrix4();
  const uniforms={...skyUniforms,reflection:{value:target.texture},project:{value:project},rippleMap:{value:lake},available:{value:0}};
  const water=new THREE.ShaderMaterial({uniforms,vertexShader:`
    uniform mat4 project;
    varying vec4 projected;
    varying vec3 world;
    void main(){
      vec4 p=modelMatrix*vec4(position,1.);
      projected=project*p;world=p.xyz;
      gl_Position=projectionMatrix*viewMatrix*p;
    }`,fragmentShader:`
    ${skyCode}
    uniform sampler2D reflection,rippleMap;
    uniform float available;
    varying vec4 projected;
    varying vec3 world;
    void main(){
      vec3 v=normalize(cameraPosition-world);
      vec2 p=world.xz;
      vec2 uv=p*vec2(.092,.31);
      uv.y+=.025*sin(6.*p.x+sin(p.y))+.012*cos(p.x*2.3-p.y);
      vec2 n=texture2D(rippleMap,uv).rg-vec2(.176,.305);
      n+=.6*(texture2D(rippleMap,p.yx*vec2(.11,.52)).gr-vec2(.305,.176));
      n+=.008*vec2(sin(p.y*16.+3.*sin(p.x*3.)),cos(p.y*24.+p.x*7.));
      n*=.53+.31*sin(p.x*1.42+p.y*.78);
      vec2 coord=projected.xy/max(.001,projected.w)*.5+.5;
      coord+=vec2(n.x*.048,n.y*.13);
      vec3 reflected=texture2D(reflection,clamp(coord,.002,.998)).rgb;
      float fres=pow(1.-clamp(v.y,0.,1.),3.);
      vec3 deep=mix(vec3(.014,.079,.096),vec3(.048,.178,.18),.5+.5*sin(.9*p.x+.46*p.y));
      deep=mix(deep*(.25+.75*daylight),streetLight(v.y),.24*fres);
      vec3 result=mix(deep,pow(reflected,vec3(1.14))*vec3(.78,.85,1.03),available*(.67+.31*fres));
      float light=pow(max(0.,dot(normalize(v.xz),normalize(vec2(-.79,-.61)))),182.);
      result+=vec3(1.,.76,.49)*daylight*light*(.39+smoothstep(.008,.071,n.y+.011*sin(p.y*37.))*2.78);
      result+=vec3(.55,.68,.69)*max(n.x,.0)*(.04+.32*daylight);
      gl_FragColor=vec4(result,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`});
  const shape=new THREE.Shape(outline.map(([x,z])=>new THREE.Vector2(x,-z)));
  const plane=mesh(new THREE.ShapeGeometry(shape),water,{cast:false,receive:false});
  plane.rotation.x=-Math.PI/2;plane.position.y=.074;g.add(plane);
  water.addEventListener('dispose',()=>target.dispose());
  const at=new THREE.Vector3(),dir=new THREE.Vector3();
  let cached='';
  plane.onBeforeRender=(renderer,scene,camera)=>{
    plane.getWorldPosition(at);
    if(!renderFx.water||camera.position.distanceToSquared(at)>36*36||camera.position.y<=at.y){
      cached='';uniforms.available.value=0;return;
    }
    const skyline=scene.getObjectByName('skyline');
    const key=[renderFx.revision,skyline?.position.x,skyline?.position.z,
      target.width,target.height,scene.fog?.near,scene.fog?.far,
      skyline?.userData.cityDensity.value,...camera.matrixWorld.elements,...camera.projectionMatrix.elements].join(',');
    if(key===cached)return;
    mirror.position.copy(camera.position);
    mirror.position.y=2*at.y-camera.position.y;
    camera.getWorldDirection(dir);dir.y*=-1;
    mirror.up.set(0,1,0).applyQuaternion(camera.quaternion);mirror.up.y*=-1;
    mirror.lookAt(dir.add(mirror.position));
    mirror.projectionMatrix.copy(camera.projectionMatrix);
    mirror.updateMatrixWorld();
    project.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
    const hidden=[],old=renderer.getRenderTarget();
    for(const obj of scene.children){
      if(!obj.visible||obj.isLight||obj===g.parent||obj.name==='skyline')continue;
      hidden.push(obj);obj.visible=false;
    }
    plane.visible=false;
    try{
      renderer.setRenderTarget(target);
      renderFx.waterPasses++;
      renderer.render(scene,mirror);
      cached=key;
      uniforms.available.value=1-THREE.MathUtils.smoothstep(camera.position.distanceTo(at),30,36);
    }finally{
      renderer.setRenderTarget(old);
      plane.visible=true;
      for(const obj of hidden)obj.visible=true;
    }
  };
}
// One indexed-by-colour batch of fractured ledges, wet base to dry cap.
function crags(g,rnd){
  const coords=[],colors=[],uv=[];
  const color=new THREE.Color();
  function face(a,b,c,k){
    for(const p of [a,b,c]){
      coords.push(...p);
      colors.push(...color.clone().multiplyScalar(k*(.5+.5*Math.min(1,Math.max(0,p[1])*.93))).toArray());
      uv.push((p[0]+p[2]*.67)*.31,p[1]*.57+p[2]*.12);
    }
  }
  function block(x,z,w,h,d,y=0){
    color.set(pick(rnd,['#a7937f','#a79f90','#908779','#c6b297','#8f8270','#b49e84','#968d86']));
    const n=5+Math.floor(rnd()*3),angle=rnd()*6.28;
    const rings=[[],[],[]];
    const tilt=(rnd()-.5)*.61,lean=(rnd()-.5)*.42;
    for(let i=0;i<n;i++){
      const a=angle+(i+.21*rnd())*Math.PI*2/n,s=Math.sin(a),c=Math.cos(a),r=.78+.33*rnd();
      rings[0].push([x+s*w*r,y-.14,z+c*d*r]);
      rings[1].push([x+s*w*r*.94,y+h*(.44+rnd()*.32),z+c*d*r*.96]);
      rings[2].push([x+w*(s*.64+lean),y+h*(.85+tilt*s+rnd()*.21),z+c*d*.65]);
    }
    for(let i=0;i<n;i++){
      const j=(i+1)%n;
      for(let k=0;k<2;k++){
        const a=rings[k],b=rings[k+1];
        face(a[i],a[j],b[j],.75+rnd()*.31);
        face(a[i],b[j],b[i],.69+rnd()*.38);
      }
      face(rings[2][i],rings[2][j],[x+lean*w,y+h*1.01,z],1.04+rnd()*.18);
    }
  }
  function flush(){
    const geo=new THREE.BufferGeometry();
    for(const [key,array,size] of [['position',coords,3],['color',colors,3],['uv',uv,2]])geo.setAttribute(key,new THREE.Float32BufferAttribute(array,size));
    geo.computeVertexNormals();
    const m=mat('#ffffff',{name:'strata',vertexColors:true,roughness:.86,side:THREE.DoubleSide});
    m.map=granite;m.bumpMap=granite;m.bumpScale=.12;
    g.add(mesh(geo,m));
  }
  return {block,flush};
}
const granite=surface(256,(c,s)=>{
  c.fillStyle='#eeeae7';c.fillRect(0,0,s,s);
  const r=mulberry(805);
  for(let j=0;j<135;j++){
    c.fillStyle=r()<.5?'#473e372b':'#fffbf549';
    c.fillRect(r()*s,r()*s,2+r()*70,.6+r()*4);
  }
  grain(c,s,53,26000,.36);
});

function pennant(g,x,y,z,s){
  detail(g,'#a6824b',x,y+s*.57,z,.053,1.7*s,.053);
  const geo=new THREE.PlaneGeometry(1.51*s,.78*s,10,2);
  const a=geo.attributes.position;
  for(let i=0;i<a.count;i++){
    const t=a.getX(i)/s+.755;
    a.setXYZ(i,t*s,a.getY(i)+.084*s*Math.sin(5*t),s*.19*Math.sin(5*t));
  }
  geo.computeVertexNormals();
  const flag=mesh(geo,heraldry);
  flag.position.set(x,y+s,z);g.add(flag);
  detail(g,gilt,x+.35*s,y+s,z+.2*s,.23*s,.23*s,.04,Math.PI/4);
}
function drum(g,x,z,y,r1,r2,h,m,n=10){
  const geo=new THREE.CylinderGeometry(r2,r1,h,n);
  const uv=geo.attributes.uv;
  for(let j=0;j<uv.count;j++)uv.setXY(j,uv.getX(j)*r1*1.45,uv.getY(j)*h/4);
  const obj=mesh(geo,m);
  obj.rotation.y=Math.PI/n;obj.position.set(x,y+h/2,z);g.add(obj);
}
function castleStone(color){
  const m=mat(color,{name:'castle',roughness:.91});
  m.map=riverStone;m.bumpMap=riverStone;m.bumpScale=.078;
  m.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      vec3 rockSample=texture2D(map,vMapUv).rgb;
      float weather=texture2D(map,vMapUv*vec2(.73,.24)+.41).r;
      float stains=texture2D(map,vMapUv*vec2(1.21,.087)).r;
      diffuseColor.rgb*=mix(vec3(.79,.76,.72),vec3(1.07),smoothstep(.32,.81,stains));
      diffuseColor.rgb*=.72+.36*weather+.13*rockSample.r;
      roughnessFactor=clamp(.97-.15*rockSample.g+.07*(1.-weather),.72,1.);
    `);
  };
  return m;
}
function turret(g,x,z,y,r,h,peak,flag){
  const roof=mat('#26394e',{roughness:.44,metalness:.15});
  finishRoof(roof,shingles);
  const stone=castleStone('#cfc2ad'),trim=castleStone('#eee2cb');
  const t=y+h;
  drum(g,x,z,y,r*1.08,r,h,stone);
  drum(g,x,z,y,r*1.24,r*1.12,h*.16,castleStone('#a48e7d'));
  drum(g,x,z,t-3.13,r,r*1.16,.48,trim);
  drum(g,x,z,t-2.65,r*1.15,r*1.15,2.65,stone);
  for(const rise of [-2.63,-.3,0])drum(g,x,z,t+rise,r*1.22,r*1.22,.155,trim);
  for(let k=0;k<10;k++){
    const a=k*Math.PI/5;
    const put=elevation(g,x+r*1.099*Math.sin(a),z+r*1.099*Math.cos(a),a);
    put(bronze,'#342c29',0,t-1.47,0,r*.361,1.65,.125);
    put(pane,null,0,t-1.48,.071,r*.229,1.34,.05);
    for(const side of [-1,1]){
      put(ashlar,chalk,side*r*.182,t-1.55,.097,.089,1.62,.11);
      put(ashlar,chalk,side*r*.095,t-.71,.105,.117,r*.289,.12,-side*.71);
    }
    put(ashlar,'#a18d7b',0,t-2.29,.085,r*.48,.128,.24);
    put(ashlar,chalk,0,t-2.52,.094,r*.18,.28,.22);
    put(bronze,'#795337',0,t-1.29,.114,r*.27,.073,.038);
    put(ashlar,chalk,0,t-.62,.084,r*.42,.14,.21);
    for(let j=1;j<=Math.floor((h-3)/3.2);j++){
      const mid=t-1.57-j*3.2;
      put(bronze,'#262530',0,mid,-.084*r,.35,1.68,.19);
      put(pane,null,0,mid,-.084*r+.102,.21,1.42,.048);
      for(const k of [-1,1])put(ashlar,'#e3cdb4',k*.235,mid,-.084*r+.1,.085,1.75,.16);
      put(ashlar,chalk,0,mid-.82,-.084*r+.14,.66,.14,.27);
    }
  }
  drum(g,x,z,t+.14,1.46*r,1.08*r,peak*.17,roof);
  drum(g,x,z,t+.14+.17*peak,r*1.09,.049,.83*peak,roof);
  for(const f of [.18,.55,.92]){
    const q=1.32*(1-f)*r;
    drum(g,x,z,t+.14+peak*f,q+.064,q+.035,.106,mat('#bc9350',{metalness:.43}));
  }
  // Folded lead ribs that follow the two pitches, with a band of little dormers.
  for(let k=0;k<10;k++){
    const a=(k+.5)*Math.PI/5;
    const put=elevation(g,x,z,a),run=r*1.09-.05,h1=peak*.83;
    const mm=new THREE.Matrix4().makeRotationY(a).multiply(new THREE.Matrix4().makeRotationX(-Math.atan2(run,h1)));
    mm.scale(new THREE.Vector3(.054,Math.hypot(run,h1),.061)).setPosition(x+Math.sin(a)*(run*.5+.06),t+.14+peak*.585,z+Math.cos(a)*(run*.5+.06));
    g.userData.facades.get(bronze).push([mm,'#aa936e']);
    if(r>1.5&&k%2===0){
      put(bronze,'#101e2c',0,t+peak*.234,r*1.047,.51,.77,.30);
      put(ashlar,chalk,0,t+peak*.234,r*1.22,.39,.59,.05);
      put(bronze,'#203141',0,t+peak*.234,r*1.259,.248,.47,.045);
      for(const k of [-1,1])put(bronze,'#877759',k*.15,t+peak*.234+.45,r*1.223,.48,.112,.32,-k*.82);
    }
  }
  if(flag){
    const finial=mesh(new THREE.SphereGeometry(.132,8,6),mat('#be9250',{metalness:.37}));
    finial.position.set(x,t+peak+.14,z);g.add(finial);
    pennant(g,x,t+peak,z,Math.min(1.49,r*.68));
  }
}
// Pointed gable and recessed traceried lights at the end of each nave.
function nave(g,x,z,w,d,y,h,rise,gate=false){
  const face=z+d/2,top=y+h,half=w/2;
  const reveal=.53;
  panel(g,ashlar,'#cebba7',x,y+h/2,z-reveal/2,w,h,d-reveal);
  const screen=new THREE.Shape();
  screen.moveTo(-half,0);screen.lineTo(half,0);screen.lineTo(half,h);screen.lineTo(-half,h);screen.closePath();
  function lancet(cx,feet,spring,r,rise,round=false){
    const cut=new THREE.Path();
    cut.moveTo(cx-r,feet);cut.lineTo(cx-r,spring);
    if(round)cut.absarc(cx,spring,r,Math.PI,0,true);
    else{
      cut.quadraticCurveTo(cx-r,spring+.59*rise,cx,spring+rise);
      cut.quadraticCurveTo(cx+r,spring+.59*rise,cx+r,spring);
    }
    cut.lineTo(cx+r,feet);cut.closePath();screen.holes.push(cut);
  }
  if(gate)lancet(0,.013,3,1.41,1.41,true);
  else for(let j=-1;j<=1;j++)lancet(j*w*.242,h*.424,h*.87,w*.093,h*.109);
  const screenGeo=new THREE.ExtrudeGeometry(screen,{depth:reveal,bevelEnabled:false,curveSegments:8});
  const uv=screenGeo.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)/4.1,uv.getY(i)/4.1);
  const screenWall=mesh(screenGeo,castleStone('#dac6af'));
  screenWall.position.set(x,y,face-reveal);g.add(screenWall);
  const outline=new THREE.Shape();
  outline.moveTo(-half,0);outline.lineTo(0,rise);outline.lineTo(half,0);outline.closePath();
  const geo=new THREE.ExtrudeGeometry(outline,{depth:d,bevelEnabled:false});
  const tri=mesh(geo,castleStone('#d9c2a5'));
  tri.position.set(x,top,z-d/2);g.add(tri);
  const angle=Math.atan2(rise,half),len=Math.hypot(half,rise);
  const slate=mat('#30435a',{roughness:.49});
  finishRoof(slate,shingles);
  for(const dir of [-1,1]){
    const tile=box(len+.91,.31,d+.93,slate,x+dir*half*.5,top+rise*.5,z);
    tiled(tile.geometry,len,.31,d,3.6);
    tile.rotation.z=-dir*angle;g.add(tile);
    for(const [dy,col,width] of [[0,chalk,.27],[.21,gilt,.071]]){
      detail(g,col,x+dir*half*.5,top+rise*.5+dy,face+.54,len+.84,width,.26,-dir*angle);
    }
    const xx=x+dir*(half-.14);
    panel(g,ashlar,chalk,xx,y+h/2,face+.25,.43,h+.23,.8);
    detail(g,'#b99d79',xx,top-.32,face+.29,.78,.29,1.09);
    detail(g,'#dec8a8',xx,top+.38,face+.25,.31,1.14,.44);
  }
  const radius=Math.min(.84,w*.119);
  const disk=mesh(new THREE.CircleGeometry(radius,24),mat('#333746'));
  disk.position.set(x,top+rise*.32,face+.04);g.add(disk);
  const bezel=mesh(new THREE.TorusGeometry(radius,.115,6,24),mat('#cfab66'));
  bezel.position.copy(disk.position);g.add(bezel);
  for(let k=0;k<6;k++)detail(g,gilt,x,disk.position.y,face+.084,radius*1.72,.034,.06,k*Math.PI/6);
  if(!gate)for(let j=-1;j<=1;j++){
    const cx=x+j*w*.242,cy=top-h*.32,wh=h*.56;
    detail(g,'#44342f',cx,cy,face-.455,w*.192,wh,.11);
    for(let k=-1;k<=1;k++){
      panel(g,pane,null,cx+k*w*.052,cy,face-.361,w*.042,wh*(k?.86:.97),.064);
    }
    for(const sign of [-1,1]){
      detail(g,chalk,cx+sign*w*.097,cy-h*.039,face+.114,.154,wh*.84,.38);
      detail(g,chalk,cx+sign*w*.048,cy+h*.247,face+.114,Math.hypot(w*.097,h*.11),.153,.35,-sign*Math.atan2(h*.11,w*.097));
    }
    for(const offset of [-.19,.2])detail(g,'#645245',cx,cy+wh*offset,face-.235,w*.187,.087,.071);
  }
  detail(g,chalk,x,gate?top-.81:top-h*.59,face+.17,w+.42,.31,.46);
  if(gate)for(let j=-4;j<=4;j++){
    detail(g,'#725948',x+j*.49,top-1,face+.22,.164,.45,.41);
  }
  if(gate){
    const r=1.41;
    detail(g,'#342829',x,y+1.49,face-.39,2.83,3.04,.21);
    const arch=mesh(new THREE.CircleGeometry(r,24,0,Math.PI),mat('#342829'));
    arch.position.set(x,y+3,face-.32);g.add(arch);
    for(let k=0;k<15;k++){
      const a=Math.PI*(k+.5)/15;
      detail(g,k%2?'#d8be99':'#f1daba',x+1.63*Math.cos(a),y+3+1.63*Math.sin(a),face+.26,.49,.33,.68,a);
    }
    for(const dir of [-1,1]){
      detail(g,chalk,x+dir*1.63,y+1.5,face+.26,.49,3,.68);
      panel(g,bronze,gilt,x+dir*.22,y+1.41,face-.194,.081,.63,.11);
    }
    for(let i=-4;i<=4;i++)detail(g,'#775034',x+i*.29,y+1.48,face-.25,.26,2.96,.042);
  }
}
const riverStone=masonry(6,13,'#eee8da','#796f61',.224);
function viaduct(g,n){
  const start=-2,span=5,end=start+n*span,deck=3.41;
  const wall=mat('#a2958a',{name:'viaduct'});
  wall.map=riverStone;wall.bumpMap=riverStone;wall.bumpScale=.085;
  const face=new THREE.Shape();
  face.moveTo(start,-.03);
  const radius=2.15,base=.58;
  for(let i=0;i<n;i++){
    const z=start+span*(i+.5);
    face.lineTo(z-radius,-.03);face.lineTo(z-radius,base);
    face.absarc(z,base,radius,Math.PI,0,true);
    face.lineTo(z+radius,-.03);
  }
  face.lineTo(end,-.03);face.lineTo(end,deck-.22);face.lineTo(start,deck-.22);face.closePath();
  const spans=new THREE.ExtrudeGeometry(face,{depth:3.66,bevelEnabled:false,curveSegments:12});
  const uv=spans.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)/3.8,uv.getY(i)/3.8);
  const body=mesh(spans,wall);body.rotation.y=-Math.PI/2;body.position.x=1.83;g.add(body);
  const pavement=box(4.04,.24,span*n+.06,castleStone('#c9b7a1'),0,deck-.11,(start+end)/2);
  tiled(pavement.geometry,4,.24,20,3.4);g.add(pavement);
  for(let i=0;i<=n;i++){
    const z=start+i*span;
    panel(g,ashlar,'#80746d',0,1.59,z,4.16,3.18,.76);
    for(const x of [-1,1]){
      drum(g,x*1.99,z,0,.57,.415,1.09,castleStone('#847569'),6);
      drum(g,x*1.99,z,1.08,.45,.16,.55,castleStone('#baaa96'),6);
      const put=elevation(g,x*2.108,z,x*Math.PI/2);
      put(ashlar,'#c2ad95',0,2.91,.01,1.03,.26,.42);
      put(bronze,'#88192b',0,2.36,.086,.62,1.12,.077);
      put(bronze,gilt,0,2.37,.142,.26,.26,.04,.785);
      const post=x*1.89;
      panel(g,ashlar,'#eadaca',post,3.93,z,.43,1.11,.43);
      detail(g,'#baaa97',post,4.49,z,.54,.12,.54);
      if(i%2===1||i===0){
        detail(g,soot,post,4.99,z,.096,1.02,.096);
        detail(g,soot,post,5.4,z,.43,.11,.43);
        panel(g,lantern,null,post,5.68,z,.32,.52,.32);
        drum(g,post,z,5.92,.38,.048,.35,mat('#373536'),6);
      }
    }
    if(i===n)break;
    for(const x of [-1,1]){
      const mid=z+span/2;
      for(let j=0;j<21;j++){
        const a=Math.PI*(j+.5)/21,r=radius+.158;
        panel(g,ashlar,j===10?'#f3dbc1':j%3?'#ccbca8':'#b3a495',x*1.86,base+Math.sin(a)*r,mid+Math.cos(a)*r,
          j===10?.51:.342,.324,j===10?.3:.17,-Math.PI/2,a);
      }
      for(const [y,h,w,col] of [[3.11,.13,.44,'#ac9880'],[3.35,.15,.52,'#e1d3c4'],[3.63,.46,.27,'#b4a593'],[4.23,.15,.36,'#ecdecc']]){
        panel(g,ashlar,col,x*1.89,y,mid,w,h,5);
      }
      for(let k=0;k<12;k++){
        const zz=z+(k+.5)*span/12;
        detail(g,'#d6c5ae',x*1.89,3.99,zz,.19,.44,.136);
        if(k%2===0)detail(g,'#958575',x*1.858,2.986,zz,.46,.26,.18);
      }
    }
  }
  for(let j=0;j<16;j++){
    const z=end+.1875+j*.375,h=deck*(1-j/16);
    panel(g,ashlar,j%2?'#bdaca0':'#cebdb1',0,h*.5,z,3.79,h,.375);
    detail(g,'#ebd8bb',0,h,z,3.8,.059,.422);
    for(const x of [-1,1]){
      panel(g,ashlar,'#ab9c8b',x*1.88,(h+.61)/2,z,.34,h+.61,.375);
      if(j%5===0){
        panel(g,ashlar,'#d9c5aa',x*1.88,h+.51,z,.49,1.02,.47);
        if(!g.userData.originalPosts){
          dressedPost(g,x*1.88,z-.045,h,h+1.12,.405,.386);
          if(j===15||j===0)fitting(g,'lamp',x*1.88,h+1.12,z-.045,1.31);
        }
      }
    }
  }
  for(const x of [-1,1])panel(g,ashlar,chalk,x*1.88,2.45,end+3,6.86,.19,.45,-Math.PI/2,-.516);
}

function islandPalace(g,rnd,trees,L){
  g.userData.fenceColliders=[];
  g.userData.walkWidth=3.25;
  g.userData.door=new THREE.Vector3(3.25,4.21,-3.72);
  const rocks=crags(g,rnd),shore=[];
  // A lake confined to the plot, with scalloped edges and a broken stone rim.
  for(let i=0;i<144;i++){
    const a=i*Math.PI/72,c=Math.cos(a),s=Math.sin(a);
    const radius=t=>Math.sign(t)*Math.pow(Math.abs(t),.33);
    const x=22.79*radius(s)*(1+.026*Math.sin(13*a)+.015*Math.sin(31*a));
    const z=23.46*radius(c)*(1-.024*Math.sin(19*a)**2);
    shore.push([x,z]);
  }
  for(let j=0;j<shore.length;j++){
    const [x,z]=shore[j],[u,v]=shore[(j+1)%shore.length],count=Math.ceil(Math.hypot(x-u,z-v)/.51);
    for(let i=0;i<count;i++){
      const xx=x+(u-x)*i/count,zz=z+(v-z)*i/count;
      if(zz>19&&Math.abs(xx+12)<3.25)continue;
      const height=.14+.27*Math.sin(i*.55+j)**2;
      rocks.block(xx,zz,.38+rnd()*.42,height,.34+rnd()*.44);
    }
  }
  mirroredLake(g,L,shore);
  // Split the shore into a lower shelf, outcrops at the waterline and scree.
  for(let j=0;j<55;j++){
    const a=j*2*Math.PI/55,s=Math.sin(a),c=Math.cos(a);
    if(Math.abs(s)<.22&&c>0)continue;
    const x=3.25+s*(11.58+rnd()*.84),z=-12.54+c*(8.29+rnd()*.66);
    rocks.block(x,z,1.91+rnd(),1.24+rnd()*.62,1.46+rnd());
    rocks.block(x-s*.57,z-c*.75,1.52+rnd(),.71+rnd()*1.41,1.64+rnd(),1.09);
    for(let i=0;i<4;i++){
      const reach=1.26+rnd()*2.62;
      rocks.block(x+reach*s+rnd()-.5,z+reach*c,.6+rnd(),.46+rnd()*1.11,.65+rnd());
    }
    if(j%3!==0&&Math.abs(s)>.33)trees.push({lx:x,lz:z,s:.84+rnd()*.76});
  }
  // Short stone abutment set into the bank. Keep the sightline over open water.
  for(const sign of [-1,1]){
    for(let j=0;j<9;j++){
      const dist=2.85+j*.48;
      rocks.block(-11.89+sign*dist,23.12+rnd()*.65,.92+rnd(),.16+rnd()*.55,.86);
    }
  }
  rocks.flush();
  const fort=new THREE.Group();g.add(fort);
  const bridge=new THREE.Group();
  bridge.userData.originalPosts=g.userData.originalPosts;
  const angle=-.514;
  bridge.rotation.y=angle;
  bridge.position.set(3.25+2*Math.sin(angle),0,-3.72+2*Math.cos(angle));
  bridge.scale.set(1,1.23,1);
  fort.add(bridge);viaduct(bridge,5);
  flushFacades(bridge);finishDetails(bridge);
  const keep=new THREE.Group();
  keep.position.set(3.25,1.24,-12.04);keep.scale.set(.84,.967,.84);fort.add(keep);
  const base=new THREE.Group();base.scale.set(1,1,.73);base.position.z=-.73;keep.add(base);
  drum(base,0,0,-.86,14.75,14.18,4.13,castleStone('#958474'),20);
  drum(base,0,0,3.2,14.35,14.41,.37,castleStone('#dfcdb2'),20);
  for(let i=0;i<70;i++){
    const a=i*Math.PI/35;
    if(Math.abs(Math.sin(a))<.28&&Math.cos(a)>0)continue;
    const x=Math.sin(a)*14,z=Math.cos(a)*14;
    panel(base,ashlar,i%3?'#ae9a8a':'#bca794',x,4,z,1.29,.95,.51,a);
    if(i%4===0){
      panel(base,fieldstone,'#ad9c87',x,1.78,z,.91,3.57,1.47,a);
      panel(base,ashlar,chalk,x,3.39,z,1.12,.23,1.58,a);
    }
    if(i%2)panel(base,ashlar,'#e3cfaf',x,4.72,z,.79,.69,.64,a);
  }
  flushFacades(base);
  for(const [level,w,d,z,high,roofH] of [[3.41,20,11,-1,5.5,3.9],[8.91,15,9,-2.3,5.1,4.3],[14,9.2,7,-3.2,5.5,4.55]]){
    pavilion(keep,0,level,z,w,high,d,level<9?5:3,{skin:ashlar,tint:'#cfbaa1',frame:soot,gap:.81,low:1.04,high:.87,depth:.51});
    hip(keep,0,level+high,z,w+1.04,d+1.03,roofH,w*.53,'#253a52',shingles);
  }
  nave(keep,0,6.55,6.8,5.49,3,6.51,3.59,true);
  nave(keep,-.78,1.39,7.38,6,10.38,8.74,4.87);
  turret(keep,0,-3.85,17.69,3.46,10.17,9.21,true);
  // Open traceried loggia beneath the central gable.
  for(let j=-3;j<=3;j++){
    const xx=j*.98;
    panel(keep,ashlar,'#d5c1a6',xx,11.54,5.12,.19,2.94,.45);
    panel(keep,ashlar,chalk,xx,12.98,5.13,.35,.21,.51);
    if(j<3)for(let i=0;i<9;i++){
      const a=(i+.5)*Math.PI/9;
      panel(keep,ashlar,chalk,xx+.49+.49*Math.cos(a),12.93+.71*Math.sin(a),5.14,.28,.15,.37,0,a-Math.PI/2);
    }
  }
  panel(keep,ashlar,'#a49279',0,10.21,5.14,6.46,.31,.88);
  panel(keep,ashlar,chalk,0,13.73,5.14,6.56,.19,.93);
  for(const sign of [-1,1]){
    const tall=sign===1;
    nave(keep,sign*6.73,2.35,4.58,6.46,5.61,tall?7.71:6.48,4.06);
    turret(keep,sign*3.6,7.45,-.4,1.38,10.54,5.12,true);
    turret(keep,sign*10.81,3.06,.66,1.89,11.65,6.89,true);
    turret(keep,sign*4.14,3.11,9.6,1.19,tall?9.61:7.23,5.82,true);
    turret(keep,sign*7.4,-3.92,5.23,2.17,tall?16.69:14.71,8.27,true);
    turret(keep,sign*11.24,-4.85,2.88,1.56,8.13,5.23,false);
    for(const [x,y,z] of [[4.06,6.91,8.95],[9.81,6.84,5.32],[5.37,12.18,4.81]]){
      panel(keep,bronze,'#98202b',sign*x,y,z,.78,2.48,.07);
      detail(keep,gilt,sign*x,y,z+.061,.39,.39,.05,.785);
      detail(keep,gilt,sign*x,y+1.27,z+.01,1.02,.08,.15);
    }
  }
  flushFacades(keep,true);finishDetails(keep);
  flushFacades(fort);finishDetails(fort);
}

function buildCastle(g,info,rnd,trees,L){
  if(info.type==='palace')return islandPalace(g,rnd,trees,L);
  // Moated country seat with a long slate gallery and asymmetric corner towers.
  g.userData.fenceColliders=[];
  g.userData.walkWidth=2.44;
  g.userData.door=new THREE.Vector3(0,2.42,1.14);
  const water=[],ledges=crags(g,rnd);
  for(let i=0;i<96;i++){
    const a=i*Math.PI/48;
    const edge=t=>16.42*Math.sign(t)*Math.abs(t)**.42;
    const x=edge(Math.sin(a)),z=edge(Math.cos(a));
    water.push([x,z]);
    if(Math.abs(x)>2||z<0)ledges.block(x,z,.65,.31,.71);
    const u=Math.sin(a)*11.54,v=-7.12+Math.cos(a)*7.89;
    if(Math.abs(u)>2.1||v<0)ledges.block(u,v,1.46+rnd(),.84+rnd(),1.16+rnd());
  }
  ledges.flush();mirroredLake(g,L,water);
  const crossing=new THREE.Group();
  crossing.scale.set(.79,.69,.765);crossing.position.z=2.29;g.add(crossing);
  viaduct(crossing,3);flushFacades(crossing);finishDetails(crossing);
  panel(g,fieldstone,'#b2a393',0,1.12,-7.19,21.12,2.24,15.69);
  panel(g,ashlar,chalk,0,2.25,-7.19,21.32,.21,15.81);
  const style={skin:ashlar,tint:'#d2bda2',frame:soot,gap:.89,low:.75,high:.55,depth:.49};
  for(let j=0;j<2;j++){
    pavilion(g,0,2.33+j*3.28,-7.11,17.58,3.28,9.46,7,style,j?-1:3);
    panel(g,ashlar,chalk,0,5.48+j*3.28,-7.11,17.82,.21,9.74);
  }
  hip(g,0,8.92,-7.11,18.65,10.34,5.31,13.67,'#374658',shingles);
  nave(g,0,-2.31,5.56,6.35,2.3,7.62,4.73,true);
  for(const k of [-1,1]){
    nave(g,k*5.52,-3.51,3.45,3.57,8.34,2.22,2.63);
    turret(g,k*8.49,-2.97,2.24,1.92,k===1?11.2:7.28,k===1?6.36:4.95,true);
    turret(g,k*8.15,-10.17,2.3,1.52,8.54,4.96,false);
    for(let j=0;j<6;j++)trees.push({lx:k*(4.36+j*1.46),lz:.39-rnd()*1.41,s:.61+rnd()*.34});
  }
}

function buildLot(g, info, rnd, trees, W, D) {
  const L = info.L;            // 建筑尺寸只取决于粉丝数（同一公式），地块长宽比只影响院子形状
  switch (info.type) {
    case 'hut': return buildHut(g, rnd, W, D);
    case 'shack': return buildShack(g, info, rnd, trees, L, W, D);
    case 'cottage': return streetHouse(g, info, rnd, trees, L, W, D);
    case 'townhouse': return streetHouse(g, info, rnd, trees, L, W, D);
    case 'villa': return buildVilla(g, info, rnd, trees, L, W, D);
    case 'mansion': return buildVilla(g, info, rnd, trees, L, W, D);
    case 'estate': return buildCastle(g, info, rnd, trees, L, W, D);
    case 'palace': return buildCastle(g, info, rnd, trees, L, W, D);
    default: return streetHouse(g, info, rnd, trees, L, W, D); // house / me
  }
}

/* car */
// Merge small mouldings into one vertex-coloured draw, preserving their normals.
function colouredParts(finish){
  const pairs=[];
  const positions=[],normals=[],colors=[],indices=[];
  function add(geo,tint,x=0,y=0,z=0,rx=0,ry=0,rz=0){
    const base=positions.length/3,colour=new THREE.Color(tint);
    geo.rotateX(rx);geo.rotateY(ry);geo.rotateZ(rz);geo.translate(x,y,z);
    const {position,normal}=geo.attributes;
    positions.push(...position.array);normals.push(...normal.array);
    const pair=finish?.(tint);
    for(let i=0;i<position.count;i++){
      colors.push(colour.r,colour.g,colour.b);
      if(pair)pairs.push(...pair);
    }
    for(let i=0;i<(geo.index?.count??position.count);i++)indices.push(base+(geo.index?geo.index.getX(i):i));
    geo.dispose();
  }
  function geometry(){
    const geo=new THREE.BufferGeometry();
    for(const [name,data] of [['position',positions],['normal',normals],['color',colors]])
      geo.setAttribute(name,new THREE.Float32BufferAttribute(data,3));
    if(finish)geo.setAttribute('finishPair',new THREE.Uint8BufferAttribute(pairs,2,true));
    geo.setIndex(indices);return geo;
  }
  return {add,geometry};
}
const vehicleBodies=new Map();
function coachwork(paint){
  const rubber='#161a20',chrome='#c7cbd0',glass='#244459';
  const {add,geometry}=colouredParts(c=>c===rubber?[222,0]:c===chrome?[55,208]:c===glass?[41,12]:c===paint?[87,6]:[129,32]);
  const block=(c,x,y,z,w,h,d,rx=0,ry=0)=>add(new THREE.BoxGeometry(w,h,d),c,x,y,z,rx,ry);
  const oval=(c,x,y,z,w,h,d)=>add(new THREE.SphereGeometry(1,14,8).scale(w,h,d),c,x,y,z);
  function line(c,r,...points){
    const curve=new THREE.CatmullRomCurve3(points.map(v=>new THREE.Vector3(...v)));
    add(new THREE.TubeGeometry(curve,points.length*2,r,5,false),c);
  }
  // Loft transverse profiles from the tail to the nose. The shoulder curls
  // down into the wheel openings instead of intersecting the tyre faces.
  function loft(rows,c){
    const verts=[],faces=[],n=rows[0].length;
    for(let j=0;j<rows.length;j++)for(let i=0;i<n;i++){
      verts.push(...rows[j][i]);
      if(j){
        const a=(j-1)*n+i,b=(j-1)*n+(i+1)%n;
        faces.push(a,a+n,b,b,a+n,b+n);
      }
    }
    const last=(rows.length-1)*n;
    for(let i=1;i<n-1;i++)faces.push(0,i,i+1,last,last+i+1,last+i);
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
    geo.setIndex(faces);geo.computeVertexNormals();add(geo,c);
  }
  const rows=[];
  for(let i=0;i<=64;i++){
    const z=(i-32)*.04,e=Math.abs(z/1.28),w=.572-.105*e**10;
    const t=.734-.072*e**2-.096*Math.max(0,z/1.28)**5;
    const arch=Math.abs(Math.abs(z)-.779);
    const y=arch<.274?.254+Math.sqrt(.274**2-arch**2):.193;
    const edge=[[0,t],[w*.62,t-.008],[w*.86,t-.03],[w*.972,t-.062],[w,t-.119],
      [w+.005,(t+y)*.5-.04],[w-.001,y+.029],[w-.045,y],[w-.12,y]];
    rows.push([...edge,...edge.slice(1).reverse().map(([x,h])=>[-x,h])].map(([x,h])=>[x,h,z]));
  }
  loft(rows,paint);
  block(rubber,0,.316,0,.948,.295,2.36);
  // Continuous dark glass, framed by raked pillars and a crowned roof.
  const cabin=[[-1.015,.48,.697],[-.66,.427,.968],[-.51,.41,1.024],[-.27,.405,1.045],
    [.126,.408,1.032],[.218,.417,1.005],[.684,.486,.706]];
  loft(cabin.map(([z,w,h])=>[[-.495,.65,z],[-.506,.701,z],[-w,h-.025,z],[-w*.86,h,z],
    [0,h+.016,z],[w*.86,h,z],[w,h-.025,z],[.506,.701,z],[.495,.65,z]]),glass);
  loft(cabin.slice(1,-1).map(([z,w,h])=>[[-w-.012,h-.024,z],[-w,h+.008,z],[0,h+.047,z],
    [w,h+.008,z],[w+.012,h-.024,z],[0,h-.02,z]]),paint);
  for(const s of [-1,1]){
    const v=(x,y,z)=>[s*x,y,z];
    line(paint,.026,v(.51,.683,-.989),v(.427,.96,-.631),v(.41,1.018,-.47),v(.413,1.014,.154),v(.443,.925,.315),v(.503,.686,.68));
    line(rubber,.027,v(.51,.709,-.175),v(.407,1.03,-.176));
    line(paint,.055,v(.5,.71,-.891),v(.42,.989,-.502));
    line(chrome,.009,v(.512,.705,-.939),v(.516,.724,-.23),v(.513,.719,.568));
    for(const [a,b] of [[-.71,-.472],[-.156,-.151],[.517,.453]])
      line('#111922',.008,v(.55,.662,a),v(.58,.574,a),v(.58,.424,b),v(.572,.249,b));
    for(const z of [-.5,-.03])oval(chrome,s*.582,.584,z,.013,.017,.074);
    block(rubber,s*.563,.224,0,.045,.064,1.065);
    line(rubber,.021,v(.493,.735,.458),v(.607,.78,.432));
    oval(paint,s*.626,.795,.434,.086,.05,.057);
    oval('#a4c1cc',s*.626,.795,.387,.067,.037,.013);
    for(const end of [-1,1]){
      const z=end*.779;
      const rim=(r,h,x,c)=>add(new THREE.CylinderGeometry(r,r,h,28),c,s*x,.252,z,0,0,Math.PI/2);
      rim(.241,.169,.515,rubber);
      rim(.162,.012,.603,'#50555c');
      rim(.118,.014,.612,'#252a30');
      add(new THREE.TorusGeometry(.151,.013,6,28),chrome,s*.614,.252,z,0,Math.PI/2);
      add(new THREE.TorusGeometry(.207,.042,10,32),rubber,s*.569,.252,z,0,Math.PI/2);
      for(let j=0;j<10;j++){
        const a=j*Math.PI/5;
        block(chrome,s*.624,.252+Math.cos(a)*.093,z+Math.sin(a)*.093,.016,.112,.02,a+.12);
      }
      rim(.046,.022,.63,chrome);rim(.025,.024,.633,rubber);
      const arch=[];
      for(let k=0;k<=12;k++)arch.push(v(.574,.245+.274*Math.sin(k*Math.PI/12),z+.274*Math.cos(k*Math.PI/12)));
      line(rubber,.016,...arch);
    }
    // Bumper corners, projector housings, rear light bar and running lights.
    oval(paint,0,.335,s*1.196,.543,.114,.146);
    oval(rubber,0,.241,s*1.19,.533,.055,.136);
    for(const end of [-1,1]){
      const front=end===1,h=front?.5:.562;
      oval(rubber,s*.388,h,end*1.25,.155,.065,.054);
      oval(front?'#dceef6':'#bc1416',s*.389,h,end*1.266,.139,.047,.05);
      line(front?'#ffffff':'#ff5740',.011,v(.268,h+.022,end*1.299),v(.415,h+.035,end*1.309),v(.531,h+.014,end*1.21));
    }
  }
  block(rubber,0,.434,1.289,.51,.195,.042);
  for(let i=0;i<6;i++)block('#53616a',0,.36+i*.031,1.315,.495,.011,.01);
  oval(chrome,0,.512,1.328,.041,.029,.012);
  for(const s of [-1,1])block('#efe8d3',0,.351,s*1.341,.261,.076,.013);
  const geo=geometry();geo.userData.vehicle=true;return geo;
}
function makeCar(color){
  if(!vehicleBodies.has(color))vehicleBodies.set(color,coachwork(color));
  const c=new THREE.Group();
  c.add(mesh(vehicleBodies.get(color),vehicleFinish(mat('#ffffff',{name:'coach',vertexColors:true,side:THREE.DoubleSide}),true)));
  c.add(flat(1.76,3.05,tyreContact,.047));
  return c;
}
function buildAmenityPark(g, rnd) {
  // 深绿草坪 + 弯道 + 树木 + 长椅
  const lawn = ground('grass',20,16,.04); g.add(lawn);
  // 十字小径
  g.add(ground('paving',2,14,.05));
  g.add(ground('paving',16,1.8,.053));
  // Stone fountain and two covered pergolas flank the footpath.
  drum(g,0,0,.06,2.28,2.13,.45,castleStone('#ac9783'),32);
  drum(g,0,0,.51,2.23,2.22,.18,castleStone(chalk),32);
  const basin=mat('#68939b',{roughness:.18});basin.bumpMap=lake;basin.bumpScale=.08;
  drum(g,0,0,.69,2.01,2.01,.03,basin,32);
  drum(g,0,0,.71,.47,.24,1.21,castleStone(chalk));
  drum(g,0,0,1.88,1.09,.28,.41,castleStone('#c4b596'),24);
  for(let k=0;k<14;k++){
    const a=k*Math.PI/7;
    const v=new THREE.Vector3(Math.sin(a),0,Math.cos(a));
    const at=(r,h)=>v.clone().multiplyScalar(r).setY(h);
    const arc=new THREE.QuadraticBezierCurve3(at(.88,2.21),at(1.37,2.33),at(1.64,.71));
    g.add(mesh(new THREE.TubeGeometry(arc,10,.023,4,false),basin,{cast:false}));
  }
  for(const dir of [-1,1]){
    for(const dx of [-1,1])for(const dz of [-1,1]){
      const x=dir*4.4+dx*1.47,z=dz*1.4;
      dressedPost(g,x,z,.51,2.77,.33);
      for(const t of [-1,1])detail(g,oak,x+t*.29,2.44,z,.11,.89,.13,-t*.76);
      panel(g,ashlar,chalk,x,1.46,z,.28,2.82,.28);
      panel(g,ashlar,'#706457',x,.37,z,.52,.69,.51);
    }
    hip(g,dir*4.4,2.89,0,4.26,4.17,1.34,1.21,'#434c49');
  }
  // 树木（公园自带，不依赖全局 fill）
  const spots = [[-6, -4], [6, -5], [-7, 4], [7, 3.5], [-3, 6], [4, 5.5], [-5, 0], [5, -1]];
  grove(g,spots.map(([lx,lz])=>({lx,lz,s:.85+rnd()*.35})));
  // 长椅
  const benchM = mat('#6b5344');
  for (const [x, z, ry] of [[-3.5, -2.2, 0], [3.5, 2.2, Math.PI / 2]]) {
    const b = new THREE.Group();
    b.add(box(1.6, 0.12, 0.45, benchM, 0, 0.45, 0));
    b.add(box(1.6, 0.45, 0.1, benchM, 0, 0.7, -0.2));
    for(const side of [-1,1]){
      b.add(box(.086,.46,.43,mat(iron),side*.59,.242,0));
      b.add(box(.074,.43,.076,mat(iron),side*.59,.668,-.19));
    }
    b.position.set(x, 0, z); b.rotation.y = ry; g.add(b);
  }
}

function buildAmenitySchool(g, rnd) {
  const brick=schoolBrick;
  const style={skin:brick,tint:'#c5aa95',frame:'#343b40',gap:.47,low:.77,high:.54,depth:.36};
  g.add(ground('paving',19.4,18,.073));
  for(let j=0;j<3;j++){
    pavilion(g,0,.12+3.14*j,-3.98,17.2,3.14,7.11,7,style,j===0?3:-1);
    panel(g,ashlar,chalk,0,3.17+3.14*j,-3.98,17.58,.22,7.42);
    pavilion(g,-6.34,.12+3.14*j,2.21,4.52,3.14,5.43,2,{...style,tint:'#faf0dd',skin:ashlar});
  }
  hip(g,-6.34,9.64,2.21,5.12,6.1,1.39,2.61,'#424b58',shingles);
  hip(g,0,9.64,-3.98,18.05,8,1.84,13.1,'#394551',shingles);
  // Open portico and a clock tower above the main stairwell.
  for(const k of [-1,1]){
    dressedPost(g,k*2.02,2.44,.34,3.19,.434,.564);
    fitting(g,'cream',k*2.93,.11,3.39,1.28);
    panel(g,ashlar,chalk,k*2.02,1.69,2.44,.42,3.22,.56);
    for(let j=0;j<3;j++)panel(g,ashlar,chalk,k*2.24,1.77+j*3.2,.14,.42,3.22,.66);
  }
  panel(g,ashlar,chalk,0,3.35,1.32,4.9,.34,3.35);
  panel(g,bronze,'#344453',0,3.59,1.32,5.09,.16,3.55);
  for(let j=0;j<4;j++)panel(g,ashlar,'#b3afa4',0,.14+j*.06,3-j*.36,4.89,.14,.42);
  panel(g,brick,'#ccad9b',0,10.77,-1.69,4.04,4.71,4.3);
  hip(g,0,13.22,-1.69,4.76,4.96,2.75,.43,'#324450',shingles);
  const face=mesh(new THREE.CircleGeometry(1.11,48),mat(chalk));face.position.set(0,11.3,.49);g.add(face);
  for(let k=0;k<12;k++){
    const a=k*Math.PI/6;
    detail(g,soot,.94*Math.sin(a),11.3+.94*Math.cos(a),.53,.053,.21,.06,-a);
  }
  detail(g,soot,.25,11.43,.58,.61,.081,.05,.46);
  detail(g,soot,-.32,11.56,.58,.87,.059,.05,-.67);
  grove(g,[{lx:6.84,lz:4,s:1.22},{lx:-7.11,lz:6.63,s:.84}]);
}
const schoolBrick=cladding('schoolBrick',masonry(10,24,'#d28a71','#d6c2a9',.257,'brick'),3.9);

// Close-cut turf with alternating mowing directions and wear at both goals.
const cutTurf=surface(512,(c,s)=>{
  const rand=mulberry(651);
  for(let j=0;j<12;j++){
    c.fillStyle=j%2?'#668749':'#789754';
    c.fillRect(j*s/12,0,s/12+1,s);
  }
  for(const x of [.064,.936]){
    const f=c.createRadialGradient(s*x,s*.5,0,s*x,s*.5,63);
    f.addColorStop(0,'#bda477ba');f.addColorStop(1,'#a4925400');
    c.fillStyle=f;c.fillRect(0,0,s,s);
  }
  for(let j=0;j<26000;j++){
    c.fillStyle=rand()<.54?'#2f412536':'#d4d89055';
    c.fillRect(rand()*s,rand()*s,.8,1+rand()*2);
  }
  patina(c,s,91,.74);
});
const runningTrack=surface(256,(c,s)=>{
  c.fillStyle='#a6543d';c.fillRect(0,0,s,s);
  grain(c,s,219,24500,.32);patina(c,s,116,1.2);
  const r=mulberry(280);
  for(let j=0;j<1700;j++){
    c.fillStyle=j%2?'#622c2350':'#e99c6b66';
    c.fillRect(s*r(),s*r(),1+r()*3,.61+r());
  }
});
function buildAmenitySports(g, rnd) {
  // Shaded bleachers with a steel cantilever, track and mesh-netted goals.
  for(let j=0;j<5;j++){
    const y=.28+.39*j,z=-5.72-j*.7;
    panel(g,ashlar,'#968e85',0,y/2,z,17.4,y,.72);
    for(let i=-14;i<=14;i++)if(i%7){
      detail(g,i%3?'#295564':'#e6ded2',i*.56,y+.1,z,.49,.14,.47);
      detail(g,i%3?'#295564':'#e6ded2',i*.56,y+.35,z-.21,.49,.49,.08);
    }
  }
  for(let j=-2;j<=2;j++){
    dressedPost(g,j*4.02,-8.81,.09,5.02,.246);
    detail(g,soot,j*4.02,2.56,-8.81,.19,5.11,.22);
    detail(g,soot,j*4.02,5.11,-7,.18,.23,4.49);
  }
  panel(g,bronze,'#344352',0,5.24,-7,17.42,.065,4.59);
  for(let i=0;i<36;i++){
    const x=(i-17.5)*.48;
    panel(g,bronze,shade('#526578',Math.sin(i*3.667)*.037),x,5.32,-7,.469,.088,4.59);
    panel(g,bronze,'#727f83',x+.232,5.4,-7,.038,.11,4.59);
  }
  for(const side of [-1,1]){
    for(let k=0;k<=22;k++)detail(g,chalk,side*9.43,1.1,-2.2+.2*k,.023,2.2,.018);
    for(let k=0;k<12;k++)detail(g,chalk,side*9.43,k*.2,0,.027,.018,4.4);
    for(let k=0;k<3;k++)detail(g,chalk,0,.059,side*(5.57+.76*k),19.6,.012,.06);
    for(const dir of [-1,1]){
      detail(g,soot,dir*10.52,4.1,side*6.9,.109,8.2,.109);
      for(let i=-2;i<=2;i++)panel(g,lantern,null,dir*10.52+i*.32,8.16,side*6.9,.295,.54,.25);
    }
  }
  const track=mat('#ffffff',{name:'track',roughness:.96});
  track.map=runningTrack;
  track.bumpMap=asphaltTex;track.bumpScale=.047;
  const oval=flat(24,16,track,.03);
  oval.geometry.attributes.uv.array.forEach((v,i,a)=>a[i]=v*6);
  g.add(oval);         // 外圈跑道底色
  const turf=mat('#ffffff',{name:'playingField',roughness:.94});
  turf.map=cutTurf;turf.bumpMap=cutTurf;turf.bumpScale=.017;
  g.add(flat(18,10,turf,.045));
  const line = mat('#f4f1ea');
  const mid = flat(17.5, 0.18, line, 0.055); g.add(mid);
  const circle = mesh(new THREE.RingGeometry(2.2, 2.4, 32), line, { cast: false });
  circle.rotation.x = -Math.PI / 2; circle.position.y = 0.055; g.add(circle);
  for (const [x, z, w, d] of [[-8.7, 0, 0.18, 10], [8.7, 0, 0.18, 10], [0, -5, 17.5, 0.18], [0, 5, 17.5, 0.18]]) {
    const ln = flat(w, d, line, 0.055); ln.position.set(x, 0.055, z); g.add(ln);
  }
  const post = mat('#eceff1');
  for (const s of [-1, 1]) {
    g.add(box(0.18, 2.2, 0.18, post, s * 8.5, 1.1, -2.2));
    g.add(box(0.18, 2.2, 0.18, post, s * 8.5, 1.1, 2.2));
    g.add(box(0.18, 0.18, 4.4, post, s * 8.5, 2.2, 0));
  }
}



// Local front faces +Z. Reuse the street's textured masonry and instanced trim.
function civicBuilding(g,kind){
  const cream='#fff0d0',ink='#25383d',red='#b83125',green='#24654f',glass='#355665',gold='#e9b458';
  const trim=(...a)=>detail(g,...a);
  const wall=(x,y,z,w,h,d,c,m=ashlar)=>panel(g,m,c,x,y,z,w,h,d);
  const round=(x,y,z,r,h,c,top=r)=>{
    const part=mesh(new THREE.CylinderGeometry(top,r,h,24),mat(c));
    part.position.set(x,y,z);g.add(part);
  };
  const level=(x,y,z,w,h,d,count,c,m=ashlar,door=-1)=>{
    pavilion(g,x,y,z,w,h,d,count,{skin:m,tint:c,frame:ink,gap:.42,low:.56,high:.44,depth:.32},door);
    wall(x,y+h,z,w+.36,.22,d+.36,cream);
  };
  function fascia(x,y,z,w,c){
    trim(c,x,y,z,w,1.14,.28);
    for(const sign of [-1,1])trim(gold,x,y+sign*.53,z+.154,w,.043,.06);
    const canvas=document.createElement('canvas');canvas.width=768;canvas.height=128;
    const ctx=canvas.getContext('2d');
    ctx.font='bold 90px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillStyle='#ffefd0';ctx.fillText([...kind].join(' '),384,66);
    const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;
    const letters=mesh(new THREE.PlaneGeometry(5.7,.95),new THREE.MeshBasicMaterial({map:tex,transparent:true}),{cast:false,receive:false});
    letters.position.set(x,y,z+.15);g.add(letters);
  }
  function awning(w,z,c){
    const n=Math.round(w/.64);
    for(let i=0;i<n;i++){
      const x=(i+.5-n/2)*w/n,t=i%2?cream:c;
      const cloth=box(w/n,.09,2.1,mat(t),x,3.14,z+1);
      cloth.rotation.x=.27;g.add(cloth);
      trim(t,x,2.7,z+2,w/n,.36,.09);
    }
  }
  function storefront(w,c,tint,m){
    level(0,.11,-1,w,4.35,8,5,tint,m,2);
    fascia(0,3.96,3.15,w+.18,c);
    for(const x of [-1,1]){
      trim(c,x*(w/2-.14),1.8,3.08,.27,3.4,.26);
      dressedPost(g,x*(w/2-.14),3.08,.14,3.39,.28);
    }
  }
  g.add(ground('paving',19,18,.065));
  // Keep the central aisle and emergency bays open.
  for(const side of [-1,1]){
    if(kind==='消防局')fitting(g,'bollard',side*5.85-2,.092,5.39,1.14);
    if(kind==='邮局'||kind==='书店'||kind==='天文台')fitting(g,'cream',side*2.11,.093,5.06,.93);
    if(kind==='医院'||kind==='剧院')fitting(g,'topiary',side*5.43,.091,6.2,1.28);
    if(kind==='博物馆'){
      panel(g,ashlar,cream,side*6.6,.69,7.12,.69,.96,.69);
      dressedPost(g,side*6.6,7.12,.39,1.26,.62);
      fitting(g,'lamp',side*6.6,1.26,7.12,1.27);
    }
    if(kind==='游泳馆')fitting(g,'bollard',side*1.72,.09,7.18,.86);
  }
  switch(kind){
    case '消防局':{
      wall(-2,2.83,-1,11.8,5.6,10,'#b56043',sandBrick);
      for(const x of [-5.8,-2,1.8]){
        trim(ink,x,2.14,4.06,3.49,4.16,.16);
        for(let i=0;i<15;i++)trim(i===8||i===9?glass:red,x,.31+i*.257,4.2,3.18,.239,.12);
        for(const sign of [-1,1])trim(cream,x+sign*1.1,2.49,4.29,.075,.59,.08);
        trim(gold,x,.59,4.32,3.15,.11,.07);
      }
      fascia(-2,4.96,4.21,11.98,red);
      for(let i=0;i<3;i++)level(6,.1+i*3.45,-1.5,4,3.45,9,2,'#cf775e',sandBrick,i===0?0:-1);
      hip(g,6,10.63,-1.5,4.8,9.6,1.6,1,ink,shingles);
      for(let i=0;i<2;i++)trim(ink,4.25+i*.76,5.26,3.42,.07,10.4,.12);
      for(let i=1;i<=27;i++)trim(ink,4.63,i*.38,3.42,.8,.065,.11);
      break;
    }
    case '杂货店':{
      const produce=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.158,1),mat('#fff'),72);
      const matrix=new THREE.Matrix4(),tone=new THREE.Color();
      let idx=0;
      storefront(10,green,'#e7ca91',cedar);
      hip(g,0,4.68,-1,11.24,9.2,2.5,4.5,'#975337');
      awning(10,3.2,green);
      for(const sign of [-1,1])for(let j=0;j<3;j++){
        const x=sign*(1.7+j*1.45);
        trim('#99683e',x,.53,5.5,1.35,.9,1.15);
        for(let i=0;i<3;i++)trim('#51372a',x,.32+i*.26,6.09,1.3,.045,.04);
        for(const dx of [-.62,.62])trim('#c78f56',x+dx,.54,6.097,.085,.97,.085);
        for(let i=0;i<12;i++){
          produce.setMatrixAt(idx,matrix.makeTranslation(x+(i%4-1.5)*.29,1.02+(i%3)*.04,5.2+Math.floor(i/4)*.32));
          produce.setColorAt(idx++,tone.set([red,gold,'#82a244'][j]));
        }
      }
      produce.receiveShadow=true;g.add(produce);
      break;
    }
    case '书店':
      storefront(11,'#47342e','#ddae7a',sandBrick);
      level(0,4.57,-1,11,3.75,8,3,'#d4a07b',sandBrick);
      hip(g,0,8.49,-1,11.8,8.6,1.7,7,'#47525c',shingles);
      for(const s of [-1,1]){
        const x=s*3.24;
        trim('#503322',x,1.66,3.3,3.53,2.8,.35);
        for(let j=0;j<4;j++){
          trim('#be915e',x,.29+j*.66,3.61,3.5,.09,.42);
          for(let i=0;i<16;i++){
            const h=.36+(i*7+j*5)%6*.04;
            trim([red,cream,green,gold,glass][(i*3+j)%5],x+(i-7.5)*.204,.34+j*.66+h/2,3.56,.184,h,.24);
          }
        }
        trim(gold,x,5.08,3.25,3.5,.21,.32);
      }
      break;
    case '超市':
      storefront(17,'#246c7d','#eee8d8',renderCoat);
      wall(0,5,-1,17.3,1,8.28,'#f7ebcf');
      trim('#ed982a',0,5.43,-1,17.6,.23,8.6);
      trim('#266977',0,3.19,4.58,17.5,.25,3.35);
      for(const x of [-8,-3,3,8]){trim(ink,x,1.6,6,.16,3.2,.16);dressedPost(g,x,6,.1,3.07,.2)}
      for(let i=0;i<5;i++){
        const x=3.6+i*.85;
        for(let j=0;j<4;j++)trim('#bac9c6',x,.55+j*.13,6.7,.78,.05,.92);
        for(const s of [-1,1])trim(ink,x+s*.31,.54,7.12,.065,.96,.065);
        trim('#f09632',x,1.06,7.12,.8,.1,.1);
      }
      break;
    case '医院':
      for(let i=0;i<3;i++)level(0,.1+i*3.24,-2,16,3.24,9,7,'#e5f1ef',renderCoat,i? -1:3);
      for(const x of [-5.9,5.9])wall(x,4.8,2.66,1.2,9.45,.62,'#83b6b1');
      wall(0,7.17,2.72,3.3,6,.89,cream);
      for(const w of [.75,2.55])trim(red,0,8.1,3.26,w,3.3-w,.21);
      wall(0,3.27,4.69,8,.3,4.8,cream);
      fascia(0,3.58,6.98,8.1,'#177b7b');
      for(const x of [-3.6,3.6])round(x,1.6,6.5,.17,3.14,cream);
      break;
    case '邮局':
      storefront(12,green,'#bc7960',sandBrick);
      hip(g,0,4.72,-1,13,9,2.7,7.8,'#405a53',shingles);
      trim(green,0,5.63,3.43,5.96,1.94,.21);
      for(const s of [-1,1]){
        const x=s*3.75;
        round(x,1.03,5.66,.54,1.9,green);
        round(x,2.08,5.66,.72,.28,green,.52);
        round(x,.22,5.66,.63,.27,ink);
        trim(ink,x,1.67,6.18,.61,.17,.12);
        trim(cream,x,1.12,6.19,.45,.53,.09);
        trim(cream,s*1.4,5.93,3.58,3,.13,.12,s*.36);
        trim(cream,s*1.93,5.08,3.58,1.82,.11,.12,-s*.36);
      }
      break;
    case '剧院':
      wall(0,4.5,-2,15,9,10,'#833644',sandBrick);
      for(let i=-4;i<=4;i++){
        const h=7.5-.65*Math.abs(i);
        trim('#572333',i*1.6,4+h/2,3.24,1.56,h,.64);
        trim(gold,i*1.6,4+h/2,3.6,.17,h,.2);
        trim(i%2?glass:'#7a3439',i*1.56,1.66,3.1,1.42,3,.14);
      }
      trim('#8a2434',0,3.56,4.96,14,.64,4.21);
      fascia(0,4.22,7.12,14,'#902336');
      for(let i=-15;i<=15;i++)trim('#ffe6a0',i*.44,3.52,7.12,.16,.16,.15);
      trim('#a72c39',0,.11,5.68,4,.07,6);
      break;
    case '博物馆':
      level(0,1.02,-2,15,5.85,9,5,cream,ashlar,2);
      for(let i=0;i<6;i++)wall(0,.15+i*.16,4.5,16-i*.23,.19,8-i*.95,'#d9c8b1');
      for(const x of [-6.6,-4,-1.47,1.47,4,6.6]){
        round(x,3.81,5.55,.39,5.66,cream,.32);
        for(const y of [1.15,6.39])wall(x,y,5.55,1,.35,1,cream);
      }
      wall(0,6.96,.1,16.3,.89,12.36,cream);
      fascia(0,6.99,6.31,6.6,ink);
      for(let i=0;i<23;i++)wall(0,7.45+i*.106,5.8,15.9-i*.69,.11,.56,'#efdbbc');
      for(const s of [-1,1])trim(cream,s*4,8.65,6.13,8.8,.31,.72,-s*.3);
      hip(g,0,7.41,-.3,16,12.4,2.48,.8,'#635744',shingles);
      break;
    case '咖啡馆':
      storefront(9,'#633d32','#c78b5f',cedar);
      hip(g,0,4.7,-1,10.1,9.1,2.1,4,'#614233');
      wall(-3.2,5.9,-3,1.06,3,1.1,'#a4644c',sandBrick);
      for(const x of [-4,4]){
        round(x,1.55,5.65,.06,3,ink);
        round(x,3.23,5.65,2.22,.86,'#c88545',.13);
        round(x,1,5.65,1.05,.13,'#895333');
        for(const s of [-1,1]){
          for(const t of [-1,1]){
            for(const u of [-1,1])trim(ink,x+s*1.36+u*.24,.37,5.65+t*.26,.046,.63,.046,u*.116);
            trim(ink,x+s*1.65,.89,5.65+t*.26,.05,.97,.054,-s*.105);
          }
          for(let j=-2;j<=2;j++)trim('#bd8152',x+s*1.36,.68,5.65+j*.146,.64,.086,.127);
          for(let j=0;j<3;j++)trim('#ad6d46',x+s*(1.65+j*.02),1+j*.124,5.65,.08,.1,.66);
        }
      }
      break;
    case '天文台':{
      level(0,.12,-1,12,4.52,10,5,'#e3e6e4',ashlar,2);
      round(0,5.14,-1,5.16,1.09,ink);
      const dome=mesh(new THREE.SphereGeometry(5,40,20,0,Math.PI*2,0,Math.PI/2),mat('#94b1c0',{metalness:.36,roughness:.41}));
      dome.position.set(0,5.58,-1);g.add(dome);
      for(let j=0;j<16;j++){
        const a=(j+.5)*Math.PI/32;
        trim(ink,0,5.59+5*Math.sin(a),-1+5*Math.cos(a),1.17,.55,.54);
      }
      const scope=mesh(new THREE.CylinderGeometry(.58,.48,4,20),mat('#50616b'));
      scope.rotation.x=1;scope.position.set(0,8.87,3.93);g.add(scope);
      fascia(0,4.24,4.18,7.1,'#244663');
      break;
    }
    case '游泳馆':
      level(0,.12,-2.3,16,4.65,10,7,'#74baba',renderCoat,3);
      for(let i=-7;i<=7;i++){
        const a=i*.13;
        const h=9.45*Math.cos(a)-5;
        trim('#326475',9.45*Math.sin(a),4.69+h/2,2.78,1.31,h,.17);
        trim('#d6f6ec',9.45*Math.sin(a),4.69+h/2,2.92,.095,h,.19);
        trim(i%2?'#378b9d':'#60b1ba',9.45*Math.sin(a),-.36+9.45*Math.cos(a),-2,1.3,.26,11,-a);
        trim('#b5e7ea',9.45*Math.sin(a),-.36+9.45*Math.cos(a),3.5,1.3,.29,.28,-a);
      }
      fascia(0,4.26,3.55,8,'#216784');
      for(const x of [-5,5]){
        wall(x,.19,5.8,6,.28,4,cream);
        trim('#399ebb',x,.35,5.8,5.6,.08,3.6);
        for(let j=-2;j<=2;j++)trim('#b5e7ea',x+j,.41,5.9,.52,.03,.055);
      }
      break;
    case '花店':
      storefront(9,'#9c5364','#ebcfb5',renderCoat);
      awning(9,3.16,'#bc6d81');
      for(let j=-8;j<=8;j++){
        const h=2.69-Math.abs(j)*.29;
        trim('#60897f',j*.52,4.56+h/2,3.02,.53,h,.12);
        trim(cream,j*.52,4.56+h/2,3.13,.074,h,.09);
      }
      for(const s of [-1,1]){
        trim('#8fb7af',s*2.3,5.97,-1,5.46,.22,8,-s*.52);
        for(let i=0;i<6;i++)trim(cream,s*2.3,6.12,3-i*1.6,5.49,.14,.13,-s*.52);
        for(let j=0;j<5;j++){
          const x=s*(1.6+j*1.32),z=5.68+(j%2)*1.19;
          round(x,.51,z,.38,.84,'#a96049',.59);
          for(let k=0;k<7;k++){
            const u=x+Math.sin(k*2.4)*.42,v=z+Math.cos(k*2.4)*.43,h=1.16+k%3*.25;
            trim(green,u,h/2,v,.065,h,.06);
            trim('#4c8547',u+.1,h-.32,v,.34,.14,.25,.65);
            trim('#2c6841',u-.1,h-.27,v,.31,.15,.25,-.65);
            const bloom=['#da536b','#ffb31b','#ffefe1','#a477c8'][j%4];
            for(let t=0;t<5;t++){
              const a=t*1.257;
              trim(bloom,u+.132*Math.sin(a),h+.132*Math.cos(a),v,.16,.17,.18,a);
            }
            trim('#ffd080',u,h,v+.08,.135,.14,.16);
          }
        }
      }
      break;
  }
}

const facilities = {公园:buildAmenityPark,商场:buildAmenityMall,学校:buildAmenitySchool,运动场:buildAmenitySports};
export function model(plot, person) {
  const g=new THREE.Group(), rnd=mulberry(hashStr(plot.id)+11);
  const type=person ? classifyByFollowers(person.followers) : null;
  if(person){
    const L={hut:8,shack:10,cottage:13,townhouse:16,house:17,villa:20,mansion:24,estate:34,palace:48}[type];
    g.userData.style=type;
    if(plot.id.toLowerCase()==='sujing110')g.userData.originalPosts=true;
    const trees=[];
    buildLot(g,{...person,type,L,isMe:plot.owner},rnd,trees,L,L);
    const seed=hashStr(plot.id);
    if(type!=='estate'&&type!=='palace')frontage(g,L,type,seed);
    if(type==='townhouse'||type==='house'){
      const side=type==='house'?Math.sign(g.userData.wing):seed%2?1:-1;
      trees.push({lx:side*(L/2-2.48),lz:L/2-2.73,s:.83+(seed%14)*.015});
    }
    // Keep expanded crowns inside the measured lot without rescaling the home.
    for(const tree of trees){
      const edge=L/2-2.97*tree.s;
      tree.lx=THREE.MathUtils.clamp(tree.lx,-edge,edge);
      tree.lz=THREE.MathUtils.clamp(tree.lz,-edge,edge);
    }
    const safe=trees.filter(({lx,lz,s})=>!blocksEntry(g,lx,lz,2.2*s));
    grove(g,safe);
  }else{
    const kind=plot.facility||plot.id;
    if(facilities[kind])facilities[kind](g,rnd);
    else civicBuilding(g,kind);
  }
  flushFacades(g);
  finishDetails(g);
  flushWindows(g);
  const bounds=new THREE.Box3().setFromObject(g), size=bounds.getSize(new THREE.Vector3());
  // Decorative light must not move a house or enlarge its collision footprint.
  if(g.userData.lightPools){
    g.add(...g.userData.lightPools);
    delete g.userData.lightPools;
  }
  const longest=Math.max(size.x,size.z);
  const limit=type==="palace" ? 25 : 20.5;
  const scale=person ? Math.min(1,limit/longest) : Math.min(1.22,19/longest);
  g.scale.setScalar(scale);
  g.position.set(-(bounds.max.x+bounds.min.x)*scale/2,0,9.6-bounds.max.z*scale);
  const root=new THREE.Group();
  root.add(g); root.rotation.y=plot.turn*Math.PI/2;
  root.position.set(plot.x,0,plot.z);
  root.userData.footprint=[size.x*scale/2+.19,size.z*scale/2+.23,9.6-size.z*scale/2];
  root.userData.mall=(plot.facility||plot.id)==='商场';
  root.userData.moat=type==='palace'||type==='estate';
  if(person){
    // The verge is part of the scenery, outside the road navigation mask.
    root.userData.entryWidth=type==='palace'?0:type==='estate'?2.19:Math.max(1,g.userData.walkWidth*scale);
    root.userData.house=TYPE_CN[type];
    root.userData.door=g.localToWorld(g.userData.door.clone());
  }
  return root;
}
export function release(root){
  renderFx.revision++;
  const shared=new Set(matCache.values());
  const disposed=new Set();
  root.traverse(o=>{
    if(!o.isMesh)return;
    if(o.isInstancedMesh)o.dispose();
    if(roofs.delete(o)){o.geometry=levels.get(o).full;levels.delete(o)}
    verges.delete(o);
    const {roofKey,vehicle,fitting}=o.geometry.userData;
    if(roofKey)releaseCourses(o.geometry);
    else if(!vehicle&&!fitting&&!grassLevels.includes(o.geometry))o.geometry.dispose();
    const m=o.material;
    if(m!==poolMaterial&&m!==contactMat&&m!==tyreContact&&!shared.has(m)&&!disposed.has(m)){
      if(m.map && !commonMaps.has(m.map) && ![paveTex,stoneTex].includes(m.map))m.map.dispose();
      m.dispose(); disposed.add(m);
    }
  });
}
