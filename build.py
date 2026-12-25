"""Run with python3 build.py to regenerate the standalone local edition."""
import json,re
from pathlib import Path
root=Path(__file__).parent
read=lambda f:(root/f).read_text(encoding='utf8')
three,exports=read('three.module.js').rsplit('export {',1)
names=[x.strip().split(' as ') for x in exports.split('}')[0].split(',') if x.strip()]
lib='const T=(()=>{'+three+'\nreturn {'+','.join(x[-1]+':'+x[0] for x in names)+'}})();'
models=read('models.js').replace("import * as THREE from './three.module.js';","const THREE=T;").replace('export function','function').replace('export const renderFx','const renderFx')
app=read('app.js').split('const $=',1)[1]
app='const $='+re.sub(r'const \[data,plots\].*',lambda _: 'const [data,plots]='+json.dumps([json.loads(read(n+'.json')) for n in ('data','plots')],ensure_ascii=False)+';',app,count=1)
app=read('debug-log.js').replace('export function','function')+read('street-rules.js').split('export {')[0]+app
js=lib+'\nconst {classifyByFollowers,model,release,ground,cityBackdrop,renderFx}=(()=>{'+models+'\nreturn {classifyByFollowers,model,release,ground,cityBackdrop,renderFx}})();\n'+app
# The file edition already embeds the whole module inline.
page=re.sub(r" script-src 'self' 'sha256-[^']+';", "", read('index.html'),count=1).replace("default-src 'self';","default-src 'none'; script-src 'unsafe-inline';").replace('src="app.js">','>'+js.replace('</script','<\\/script'))
(root/'街区2.html').write_text(page,encoding='utf8')
