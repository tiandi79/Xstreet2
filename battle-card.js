// Never draw an external image directly onto the download canvas. Read back
// a small isolated copy first so an unsafe or broken portrait only loses its icon.
function safeFace(img){
  if(!img?.naturalWidth)return null;
  try{
    const tile=document.createElement('canvas');
    tile.width=tile.height=112;
    const c=tile.getContext('2d',{willReadFrequently:true});
    const side=Math.min(img.naturalWidth,img.naturalHeight);
    c.drawImage(img,(img.naturalWidth-side)/2,(img.naturalHeight-side)/2,side,side,0,0,112,112);
    c.getImageData(0,0,1,1);
    return tile;
  }catch{return null}
}

export async function saveBattleCard({title,rank,total,kills,killer,reason,house,portrait,nickname,signal}){
  const faces=new Map();
  const users=new Set([killer,house,...kills].filter(Boolean));
  // Reuse the same-origin portrait proxy and its in-flight requests.
  await Promise.all([...users].map(user=>new Promise(resolve=>{
    if(!user.avatar_url)return resolve();
    const done=()=>{
      signal.removeEventListener('abort',done);
      clearTimeout(timer);
      img.onload=img.onerror=null;
      faces.set(user,safeFace(img));
      resolve();
    };
    const img=portrait(user,document.createDocumentFragment(),done);
    const timer=setTimeout(done,1600);
    signal.addEventListener('abort',done,{once:true});
    img.onerror=done;
    if(img.complete&&img.naturalWidth)done();
  })));
  if(signal.aborted)return;
  const canvas=document.createElement('canvas');
  canvas.width=900;canvas.height=1141;
  const c=canvas.getContext('2d');
  const ink='#092d32',gold='#ffc957',mint='#8defcf',paper='#f6f6e9';
  const accent=rank===1?gold:mint;
  function panel(x,y,w,h,color,r=0){
    c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=color;c.fill();
  }
  function text(str,x,y,size,color,width=780,weight=700){
    c.font=weight+' '+size+'px system-ui, sans-serif';
    c.textBaseline='middle';c.fillStyle=color;
    const chars=Array.from(String(str));
    if(c.measureText(str).width>width){
      while(chars.length&&c.measureText(chars.join('')+'…').width>width)chars.pop();
      str=chars.join('')+'…';
    }
    c.fillText(str,x,y);
    return x+c.measureText(str).width;
  }
  function person(user,x,y,w,diameter=48){
    const r=diameter/2,icon=faces.get(user),name=nickname(user);
    c.save();c.beginPath();c.arc(x+r,y,r,0,Math.PI*2);c.clip();
    if(icon)c.drawImage(icon,x,y-r,diameter,diameter);
    else{
      c.fillStyle='#14695c';c.fillRect(x,y-r,diameter,diameter);
      c.textAlign='center';text(Array.from(name)[0].toUpperCase(),x+r,y,24,'white',diameter);
    }
    c.restore();
    return text(name,x+diameter+12,y,25,ink,w-diameter-12);
  }

  if(rank===1){
    const roast=new Image();
    const svg=new XMLSerializer().serializeToString(document.getElementById('victoryRoast'));
    roast.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
    await roast.decode();
    if(signal.aborted)return;
    const bg=c.createLinearGradient(0,0,0,1141);
    bg.addColorStop(0,'#703615');bg.addColorStop(.35,'#421e18');bg.addColorStop(1,'#20151b');
    panel(0,0,900,1141,bg);
    const foil=c.createLinearGradient(0,0,900,1141);
    ['#ffce59','#fff2ae','#c57521','#ffea98','#e89327'].forEach((color,i)=>foil.addColorStop(i/4,color));
    c.strokeStyle=foil;
    for(const inset of [10,22]){
      c.lineWidth=inset===10?6:2;
      c.beginPath();c.roundRect(inset,inset,900-inset*2,1141-inset*2,32);c.stroke();
    }
    c.drawImage(roast,515,28,340,204);
    text('X中文街区2',56,81,36,gold);
    text('单人战绩',300,81,23,paper);
    const shine=c.createLinearGradient(0,132,0,180);
    shine.addColorStop(0,'#fff9c8');shine.addColorStop(1,'#ffb52e');
    text(title,53,160,46,'#842705',473,900);
    text(title,53,156,46,shine,473,900);
  }else{
    panel(0,0,900,1141,ink);
    // Concentric final-zone rings and a street junction.
    c.save();c.translate(754,133);c.rotate(-.33);
    c.strokeStyle='#205053';c.lineWidth=3;
    for(const r of [56,95,136,178,220]){
      c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.stroke();
    }
    for(let i=0;i<2;i++){
      panel(-235,-9,470,18,'#205053');c.rotate(Math.PI/2);
    }
    c.beginPath();c.arc(0,0,15,0,Math.PI*2);c.fillStyle=accent;c.fill();c.restore();
    text('X中文街区2',56,65,44,accent);
    text('单人战绩',345,67,25,paper);
    text(title,52,165,61,'white',790,900);
  }
  panel(48,240,804,702,paper,32);
  panel(48,240,804,160,accent,32);
  panel(48,360,804,40,accent);
  text('排名',88,315,28,ink);
  text('#'+rank,176,317,80,ink,175,900);
  text('/ '+total,338,326,29,ink);
  panel(449,278,2,82,'#092d3244');
  text('淘汰人数',509,315,28,ink);
  text(String(kills.length),698,317,80,ink,120,900);
  text(rank===1?'最终结果':'击败者',86,457,26,'#506963');
  if(killer)person(killer,259,457,525,58);
  else text(rank===1?'最后的幸存者':reason,259,457,30,ink);
  panel(86,509,728,2,'#d4ded2');
  text('已淘汰的邻居',86,554,26,'#506963');
  if(!kills.length)text('本局未淘汰邻居',86,638,30,ink);
  kills.forEach((user,i)=>person(user,86+369*(i%2),611+52*Math.floor(i/2),353,44));
  panel(86,854,728,2,'#d4ded2');
  if(house){
    text('在',86,898,26,ink);
    const end=person(house,135,898,530,46);
    text('家门口',end+12,898,26,ink);
  }
  text('访问下方网址，立即来一局',56,995,32,accent);
  text('x2.tiandiyoyo.com',52,1064,72,'white',798,900);

  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  if(signal.aborted)return;
  if(!blob)throw new Error('PNG encoding failed');
  const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download='street2-chicken-'+Date.now()+'.png';
  document.body.append(link);
  try{link.click()}finally{
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
}
