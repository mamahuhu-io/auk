"""Validate built routes, local assets, fragments and search isolation."""
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit, unquote
import json

root = Path(__file__).resolve().parents[1]
dist = root / 'dist'
class Page(HTMLParser):
    def __init__(self, text):
        super().__init__(convert_charrefs=True)
        self.ids = set()
        self.links = []
        self.lang = None
        self.language_switch = None
        self.feed(text)
    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'html': self.lang = attrs.get('lang')
        if 'language-switch' in attrs.get('class', '').split():
            self.language_switch = attrs.get('href')
        if 'id' in attrs: self.ids.add(attrs['id'])
        for attr in ['href', 'src']:
            if attr in attrs: self.links.append((tag, attr, attrs[attr]))

pages = {p: Page(p.read_text()) for p in dist.rglob('*.html')}
errors = []
internal_phrases = [
    '依据本地仓库整理', 'Checked against the local repository',
    '本地预览未核验', 'verified by this local preview',
    '运行验收', '源码核对', '旧教程', 'earlier tutorials',
    'Reviewed historical topic', 'Where this topic lives now',
]
for path, page in pages.items():
    rendered = path.read_text()
    for phrase in internal_phrases:
        if phrase.lower() in rendered.lower():
            errors.append(f'{path.relative_to(dist)}: internal process copy {phrase}')
    for tag, attr, link in page.links:
        url = urlsplit(link)
        if url.scheme or url.netloc or not url.path and not url.fragment: continue
        if url.path.startswith(('/docs/legacy', '/en/docs/legacy', '/zh/docs/legacy')):
            errors.append(f'{path.relative_to(dist)}: public historical navigation {link}')
        target = dist / unquote(url.path).lstrip('/') if url.path.startswith('/') else path.parent / unquote(url.path)
        if not url.path: target = path
        if target.is_dir(): target = target / 'index.html'
        if not target.exists():
            errors.append(f'{path.relative_to(dist)}: missing {attr} {link}')
        elif url.fragment and target in pages and unquote(url.fragment) not in pages[target].ids:
            errors.append(f'{path.relative_to(dist)}: missing fragment {link}')
index = json.loads((dist / 'search-index.json').read_text())
for lang in ['zh', 'en']:
    expected = {str(p.relative_to(root / 'src/content' / lang).with_suffix('')) for p in (root / 'src/content' / lang).rglob('*.md') if 'legacy' not in p.parts}
    actual = {item['href'].removeprefix('/zh').removeprefix('/docs/').strip('/') for item in index if item['lang'] == lang}
    if actual != expected: errors.append('Incomplete canonical search index: ' + lang)
if any(item['legacy'] for item in index): errors.append('Search indexes superseded historical content')
if len({(item['lang'], item['href']) for item in index}) != len(index): errors.append('Duplicate canonical search records')
for lang in ['zh', 'en']:
    matches = [item for item in index if item['lang'] == lang and all(term in (item['title'] + ' ' + item['description'] + ' ' + item['text']).lower() for term in ['api', 'mocking'])]
    if len(matches) != 1 or not matches[0]['href'].endswith('/reference/feature-status/'):
        errors.append('Former Mocking title does not resolve uniquely to current feature status: ' + lang)
for page in ['index.html', 'en/index.html', 'features/index.html', 'download/index.html', 'docs/index.html', 'en/docs/index.html', 'zh/index.html', 'zh/docs/index.html', 'zh/features/index.html', 'zh/download/index.html', '404.html']:
    if not (dist / page).is_file(): errors.append('Missing page: ' + page)
# Canonical language paths and redirects must remain complete and direct.
for lang in ['en', 'zh']:
    prefix = '/zh' if lang == 'zh' else ''
    for item in [entry for entry in index if entry['lang'] == lang]:
        if not item['href'].startswith(prefix + '/docs/'):
            errors.append('Wrong language search path: ' + item['href'])
    for route in ['', 'features/', 'download/', 'docs/']:
        path = dist / (prefix.strip('/') + '/' + route).lstrip('/') / 'index.html'
        if path not in pages or pages[path].lang != ('zh-CN' if lang == 'zh' else 'en'):
            errors.append('Wrong rendered language: ' + str(path))
for item in index:
    path = dist / item['href'].strip('/') / 'index.html'
    if path not in pages or pages[path].lang != ('zh-CN' if item['lang'] == 'zh' else 'en'):
        errors.append('Wrong document language: ' + item['href'])
    if item['lang'] == 'en':
        redirect = dist / 'en' / item['href'].strip('/') / 'index.html'
        if redirect not in pages or not any(attr == 'href' and href == item['href'] for tag, attr, href in pages[redirect].links):
            errors.append('Old English guide must redirect directly: ' + str(redirect))
for route in ['', 'features/', 'download/', 'docs/']:
    path = dist / 'en' / route / 'index.html'
    if path not in pages or not any(attr == 'href' and href == '/' + route for tag, attr, href in pages[path].links):
        errors.append('Old English page must redirect directly: ' + str(path))
for path, page in pages.items():
    if page.lang:
        prefix = '/zh' if page.lang == 'zh-CN' else ''
        if path.name != '404.html':
            canonical = '/' + path.relative_to(dist).as_posix().removesuffix('index.html')
            alternate = canonical.removeprefix('/zh') if prefix else '/zh' + canonical
            if page.language_switch != alternate:
                errors.append('Language switch loses page location: ' + str(path))
        for tag, attr, href in page.links:
            if href.startswith('/en/'):
                errors.append('Canonical page links to obsolete English prefix: ' + str(path))
            if path.name != '404.html' and attr == 'href' and href.startswith(('/docs/', '/zh/docs/')) and href != page.language_switch:
                if not href.startswith(prefix + '/docs/'):
                    errors.append('Document link crosses language unexpectedly: ' + href)

if errors: raise SystemExit('\n'.join(errors))
print(f'Checked {len(pages)} pages, local links/assets/fragments and {len(index)} search records.')
