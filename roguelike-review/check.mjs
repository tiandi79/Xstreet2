import {createRequire} from 'node:module'
import fs from 'node:fs'
const {chromium}=createRequire(import.meta.url)('playwright')
const manual=process.env.MANUAL==="1"
const browser=await chromium.launch({headless:!manual,executablePath:process.env.CHROME||'/opt/google/chrome/chrome',args:['--no-sandbox','--enable-unsafe-swiftshader']})
try{
const page=await browser.newPage({viewport:{width:1500,height:900}})
page.on('pageerror',e=>console.log(e.message))
await page.route('**/*',async route=>{
 const url=new URL(route.request().url())
 if(url.hostname!=='127.0.0.1')return route.abort()
 const name=url.pathname.slice(1)
 if(!name)return route.fulfill({body:fs.readFileSync('index.html','utf8').replace('street-d1','local-mode'),contentType:'text/html'})
 if(manual||!['app.js','roguelike.js'].includes(name))return fs.existsSync(name)&&fs.statSync(name).isFile()?route.fulfill({path:name}):route.abort()
 let body=fs.readFileSync(name,'utf8')
 body=body.replace('const wanted=createWanted','window.game={renderer,scene,camera};const wanted=createWanted')
 .replace('advance();hud();',`advance();hud();
 window.review=()=>{
 const disposed=new Set()
 window.allDisposed=()=>disposed.size===assets.size&&root.parent===null

 board();if(!car)throw Error('boarding')
 board();if(car)throw Error('leaving car')
 step(1/60);pose()
 const out={sport:cars[0].g,gun}
 if(typeof models!=='undefined')for(let i=0;i<4;i++){
  const w=models.weapon(i);root.add(w);out['w'+i]=w
 }
 for(const type of ['car','patrol','rifle','heavy','captain','drone','boss']){
 spawn(type);const e=enemies.at(-1);out[type]=e.g;e.bar.removeFromParent()
 }
 choose(8);out.cat=cat;choose(9);out.crate=root.getObjectByName('crate')
 for(const asset of assets)asset.addEventListener('dispose',()=>disposed.add(asset))
 window.hideHero=()=>hero()?.setStreetPose(true,0);paused=true;for(const m of root.children)m.visible=false;return out
 };`)
 return route.fulfill({body,contentType:'text/javascript'})
})
await page.addInitScript(()=>{
 localStorage.setItem('xstreet2_debug_minute','900')
 addEventListener('street-ready',()=>window.readyForReview=true)
})
await page.goto('http://127.0.0.1:8189/',{waitUntil:'domcontentloaded'})
await page.waitForFunction(()=>window.readyForReview,null,{timeout:120000})
if(manual){
 await page.evaluate(()=>document.querySelector('#wanted').click())
 await page.waitForEvent('close',{timeout:0})
}else{
const stats=await page.evaluate(()=>{
 const {scene,camera,renderer}=game
 const env=scene.environment
 document.querySelector('#wanted').click()
 const models=review()
 const stats={}
 for(const [k,g] of Object.entries(models)){
 let n=0,f=0
 g.traverse(m=>{if(m.isMesh){n++;f+=(m.geometry.index?.count||m.geometry.attributes.position.count)/3}})
 stats[k]=[n,f]
 }
 window.snap=(items,d,y,h,aspect)=>{
 hideHero()
 for(const m of Object.values(models))m.visible=false
 for(const [k,x,z,a,b=0] of items){
 const m=models[k];m.visible=true;m.position.set(x,b,z-6);m.rotation.y=a
 }
 camera.position.set(0,h,d-6);camera.lookAt(0,y,-6);camera.fov=28;camera.aspect=aspect;camera.updateProjectionMatrix()
 renderer.setPixelRatio(1);renderer.setSize(1800,Math.round(1800/aspect))
 renderer.render(scene,camera);return renderer.domElement.toDataURL()
 }
 window.leave=()=>{document.querySelector('#rExit').click();return scene.environment===env&&allDisposed()}
 return stats
})
console.log(JSON.stringify(stats))
if(!process.env.BASELINE)for(const [name,...args] of [
 ['cars',[['sport',-2.44,0,2.42],['car',2.44,0,-2.42]],10,0.8,3.7,2.22],
 ['team',[['patrol',-2,0,.36],['rifle',-.85,0,.22],['heavy',.55,0,-.35],['captain',2,0,-.42],['drone',-.55,0,.3,1.46]],7.5,1.5,3.6,1.61],
 ['drone',[['drone',0,0,-.35]],2.93,1.12,2.65,1.73],
 ['boss',[['boss',0,0,-.29]],12.3,2.19,5.1,1.35],
 ['cat',[['cat',-.55,0,.68],['crate',.65,0,-.46]],3.3,.54,1.32,1.65],
 ['weapons',[['w0',-.63,0,1.23,.79],['w1',.59,0,1.23,.79],['w2',-.63,0,1.23,.294],['w3',.59,0,1.23,.294]],2.85,.54,1.12,1.93],
 ['rear',[['sport',0,0,.72]],6.5,.75,2.5,1.8]
]){
 if(process.argv.length>2&&!process.argv.slice(2).includes(name))continue
 const data=await page.evaluate(a=>snap(...a),args)
 fs.writeFileSync('roguelike-review/'+name+'.png',Buffer.from(data.split(',')[1],'base64'))
}
if(!await page.evaluate(()=>leave()))throw Error('exit cleanup failed')
console.log('restored and disposed')
}
}finally{await browser.close()}
