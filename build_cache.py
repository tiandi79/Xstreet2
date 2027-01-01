"""Build immutable browser assets from the files staged for x-street-2."""
from hashlib import sha256
from pathlib import Path
import argparse
import re

SITE = Path(__file__).resolve().parent / '.test/d1/site'
# Dependencies first. Only these files may ever receive the immutable header.
ASSETS = (
    'three.module.js', 'street-rules.js', 'debug-log.js', 'models.js',
    'assets/models/Kaya_clean.glb', 'assets/models/Kaya_purple.glb', 'assets/three/BufferGeometryUtils.js',
    'assets/three/GLTFLoader.js', 'kaya.js', 'battle-card.js', 'battle-soldier.js',
    'street-npc.js', 'neighbors.js', 'battle.js', 'street-animals.js', 'tram.js', 'rogue-models.js', 'rogue-collision.js', 'roguelike.js', 'app.js',
)
PREFIX = 'street-static'
ENTRY = re.compile(r'(<script type="module" src=")(?:(?:\./)?app\.js(?:\?[^"]*)?|/street-static/app\.[0-9a-f]+\.js)(">)')


def write(path, content):
    if not path.exists() or path.read_bytes() != content:
        path.write_bytes(content)


def build(site):
    index = site / 'index.html'
    html = index.read_text(encoding='utf8')
    if '<meta name="street-d1" content="1">' not in html:
        raise ValueError('Missing street-d1 on the staged homepage')
    output = site / PREFIX
    output.mkdir(exist_ok=True)
    urls = {}

    def link(match):
        original = match[2]
        dep = (source.parent / original).resolve().relative_to(site).as_posix()
        if dep not in urls:
            raise ValueError(f'Unversioned dependency {dep} in {source.name}')
        return match[1] + urls[dep] + match[1]

    for path in ASSETS:
        source = site / path
        data = source.read_bytes()
        if source.suffix == '.js':
            # Covers ES imports, dynamic import() and the runtime GLB URL.
            data = re.sub(r"""(['"])(\.{1,2}/[^'"\s]+\.(?:js|glb))\1""",
                          link, data.decode('utf8')).encode('utf8')
        digest = sha256(data).hexdigest()[:24]
        name = f'{source.stem}.{digest}{source.suffix}'
        urls[path] = f'/{PREFIX}/{name}'
        write(output / name, data)

    html, count = ENTRY.subn(lambda m: m[1]+urls['app.js']+m[2], html)
    if count != 1:
        raise ValueError('Expected one versioned app entry')
    write(index, html.encode('utf8'))
    # Only prune previous generated versions. Leave unrelated files alone.
    for old in output.iterdir():
        if re.fullmatch(r'.+\.[a-f0-9]{24}\.(js|glb)', old.name) and '/'+PREFIX+'/'+old.name not in urls.values():
            old.unlink()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--site', type=Path, default=SITE)
    build(parser.parse_args().site.resolve())
