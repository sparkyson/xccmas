"""Bundle the game scripts for index.html and optionally generate the browser test page."""
from pathlib import Path
import base64
import mimetypes
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
def bundle(names):
    sources = []
    for name in names:
        source = (ROOT/name).read_text()
        source = re.sub(r'^import .*?;\n', '', source, flags=re.MULTILINE)
        sources.append(re.sub(r'^export ', '', source, flags=re.MULTILINE))
    return '(() => {\n' + '\n'.join(sources) + '\n})();'

shared = ['data.js','crypto.js','vault.js']
script = bundle(shared + ['map.js','app.js'])
(ROOT/'assets/game.js').write_text(script)
(ROOT/'assets/builder.js').write_text(bundle(shared + ['builder.js']))
print('Built assets/game.js for index.html.')
if '--test' not in sys.argv:
    sys.exit(0)

html = (ROOT/'index.html').read_text()
css = (ROOT/'styles.css').read_text()
html = re.sub(r'<link rel="stylesheet" href="styles\.css(?:\?[^\"]*)?">', f'<style>{css}</style>', html)
html = re.sub(r'<script src="assets/game\.js(?:\?[^\"]*)?"></script>', lambda _: '<script>'+script+'</script>', html)
assets = set(re.findall(r'(?:assets|mockups)/[a-zA-Z0-9_./-]+\.(?:png|svg|jpe?g)', html))
for asset in sorted(assets, key=len, reverse=True):
    path = ROOT/asset
    if not path.is_file():
        raise SystemExit(f'Missing required asset: {asset}')
    mime = mimetypes.guess_type(path)[0] or 'application/octet-stream'
    uri = 'data:'+mime+';base64,'+base64.b64encode(path.read_bytes()).decode()
    html = re.sub(re.escape(asset) + r"(?:\?[^\"'\s>]*)?", lambda _:uri, html)
html = html.replace('<head>', '<head><base href="../">')
html = html.replace('<script>', '<script>window.MERRY_TEST=true;\n', 1)
checks = 'window.sampleReady.then(async () => {' + (ROOT/'tests/browser-checks.js').read_text() + '});'
html = html.replace('</body>', '<script>'+checks+'</script></body>')
target = ROOT/'tests/browser.html'
target.write_text(html)
print(f'Created {target.relative_to(ROOT)} ({len(html)/1024/1024:.1f} MB). Serve the repository and open /tests/browser.html to run the real-browser checks.')
