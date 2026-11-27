"""Check application website URLs against the local static site, without network access."""
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit, unquote
import re

website = Path(__file__).resolve().parents[1]
repo = website.parent
class IDs(HTMLParser):
    def __init__(self, text):
        super().__init__()
        self.ids = set()
        self.feed(text)
    def handle_starttag(self, tag, attrs):
        self.ids.update(value for key, value in attrs if key == 'id')

files = [repo / 'README.md']
for source in ['packages/auk-common/src', 'packages/auk-cli/src', 'packages/auk-desktop/src-tauri/src']:
    files.extend(p for p in (repo / source).rglob('*') if p.suffix in {'.vue', '.ts', '.rs'} and '__tests__' not in p.parts)
errors = []
checked = []
for path in files:
    text = path.read_text()
    if 'https://auk.mamahuhu.dev' in text:
        errors.append(f'{path.relative_to(repo)}: obsolete docs domain')
    for match in re.finditer(r'https://auk\.mamahuhu\.io[^\s"\x27`<>)]*', text):
        url = urlsplit(match[0])
        if url.path in ['/github', '/twitter', '/discord', '/linkedin'] or url.path.startswith('/en/'):
            errors.append(f'{path.relative_to(repo)}: obsolete website URL {match[0]}')
        if not url.path.startswith('/docs/'):
            continue
        target = website / 'dist' / url.path.strip('/') / 'index.html'
        if not target.is_file():
            errors.append(f'{path.relative_to(repo)}: missing local target {match[0]}')
        elif url.fragment and unquote(url.fragment) not in IDs(target.read_text()).ids:
            errors.append(f'{path.relative_to(repo)}: missing fragment {match[0]}')
        checked.append(match[0])
if errors:
    raise SystemExit('\n'.join(errors))
print(f'Checked {len(checked)} application/README documentation links, {len(set(checked))} unique targets; all local routes and fragments exist. No obsolete docs domains or social shortcuts.')
