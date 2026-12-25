from pathlib import Path
from shutil import copyfile
from hashlib import sha256
site=Path('.test/d1/site')
site.mkdir(parents=True,exist_ok=True)
files=['app.js','debug-log.js','street-rules.js','models.js','three.module.js']
for name in files:copyfile(name,site/name)
revision=sha256((site/'app.js').read_bytes()).hexdigest()[:16]
page=Path('index.html').read_text().replace('<title>','<meta name="street-d1" content="1"><title>')
(site/'index.html').write_text(page.replace('src="app.js"',f'src="app.js?v={revision}"'))
assert set(f.name for f in site.iterdir())==set(files+['index.html'])
