// Entries stay on this origin. Never pass full API responses to the journal.
export function createJournal($){
  const key='street2.debug.v1',limit=80;
  const panel=$('debugPanel'),body=$('debugEntries');
  const clock=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',dateStyle:'short',timeStyle:'medium'});
  let memory=[],persistent=true;
  function read(){
    if(persistent)try{
      const list=JSON.parse(localStorage.getItem(key)||'[]');
      return Array.isArray(list)?list.filter(row=>row&&typeof row.raw==='string').slice(0,limit):[];
    }catch{persistent=false}
    return memory;
  }
  function draw(){
    const entries=read();
    $('debugInfo').textContent='上海时间 · 最新在前 · '+(persistent?'仅本机':'仅本页，存储不可用');
    body.replaceChildren();
    if(!entries.length){body.textContent='暂无记录。添加住户或更新资料后可在这里查看。';return}
    for(const row of entries){
      const item=document.createElement('article');
      const label=document.createElement('strong'),time=document.createElement('time');
      label.textContent=row.kind+'  '+JSON.stringify(row.raw);
      time.textContent=row.time;
      item.append(label,time);
      for(const [field,value] of Object.entries(row.details||{})){
        const line=document.createElement('div'),title=document.createElement('span'),text=document.createElement('span');
        title.textContent=field;text.textContent=value;
        if(field==='页面提示')line.className='logMessage';
        line.append(title,text);item.append(line);
      }
      body.append(item);
    }
  }
  function open(){
    draw();panel.showModal();body.scrollTop=0;
  }
  $('showDebug').onclick=$('addDebug').onclick=open;
  $('closeDebug').onclick=()=>panel.close();
  panel.onclick=e=>{
    const r=panel.getBoundingClientRect();
    if(e.target===panel&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))panel.close();
  };
  $('clearDebug').onclick=()=>{
    memory=[];
    try{localStorage.removeItem(key)}catch{persistent=false}
    draw();
  };
  window.addEventListener('storage',e=>{if(e.key===key&&panel.open)draw()});
  return function record(kind,raw,initial={}){
    const row={id:Date.now()+'-'+Math.random(),time:clock.format(new Date()),kind,raw,details:{}};
    let started=false;
    function update(fields){
      const entries=read();
      const i=entries.findIndex(e=>e.id===row.id);
      if(started&&i<0)return; // Cleared during a request.
      Object.assign(row.details,fields);
      if(started)entries[i]=row;
      else entries.unshift(row);
      started=true;
      memory=entries.slice(0,limit);
      if(persistent)try{localStorage.setItem(key,JSON.stringify(memory))}catch{persistent=false}
      if(panel.open)draw();
    }
    update(initial);
    return update;
  };
}
