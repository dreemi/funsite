"""Run this after adding or changing a project:  python3 build.py   (needs: pip install markdown)

Each file in projects/ is one project page. This writes them all into index.html (from template.html)
and into llms.txt, which is what an AI reads.  Settings at the top of a project file:
  title, type, order, date, short, made_with, status   plain words
  play: link | button text        source: link to the code
  pic: name in img/ | caption     one line per picture, the first is the main one
  hold: why                       keeps the page out when run as:  python3 build.py --public
"""
import html, re, sys
from pathlib import Path
import markdown
HERE = Path(__file__).parent
URL = 'https://blakekruse.com/gamesucks/'
esc = lambda s: html.escape(s, quote=True)
TYPES = ['Games', 'Websites', 'Tools', 'Minecraft', 'Art']

def load(p):
    _, head, body = p.read_text().split('---\n', 2)
    d = {'id': p.stem, 'body': body.strip(), 'pics': []}
    for l in head.strip().split('\n'):
        k, v = l.split(':', 1); v = v.strip()
        if k == 'pic': d['pics'].append([x.strip() for x in v.split('|')])
        else: d[k] = v
    return d
PROJ = sorted((load(p) for p in (HERE / 'projects').glob('*.md')), key=lambda d: int(d['order']))
if '--public' in sys.argv: PROJ = [d for d in PROJ if 'hold' not in d]

img = lambda n, alt, cls='pic': f'<img class="{cls}" src="img/{n}.webp" alt="{esc(alt)}" loading="lazy">'
def md(t):
    h = markdown.markdown(t, extensions=['tables', 'sane_lists'])
    h = h.replace('<table>', '<div class="wrap"><table>').replace('</table>', '</table></div>')
    return re.sub(r'<a href="http', '<a target="_blank" rel="noopener" href="http', h)
def blank(d):
    says = "He's busy sitting on that box" if d['id'] == 'nup' else 'No pictures yet'
    return f'<div class="nopic"><svg aria-hidden="true"><use href="#pad"/></svg>{says}</div>'
def card(d):
    w = ' '.join([d['title'], d['type'], d['short'], d.get('made_with', ''), d['date'], d['status'], re.sub(r'[#*|<>()\[\]-]', ' ', d['body'])]).lower()
    top = img(d['pics'][0][0], '') if d['pics'] else blank(d)
    return (f'<div class="card" data-t="{d["type"]}" data-w="{esc(re.sub(chr(92)+"s+", " ", w))}">{top}<div><h3><a href="#{d["id"]}">{esc(d["title"])}</a></h3>'
            f'<p>{esc(d["short"])}</p><small>{d["date"]} · {esc(d["status"])}</small></div></div>')

def page(d):
    body = md(d['body'])
    if '<!--demo-->' in body:
        trees = re.sub(r'<(/?)h2', r'<\1h3', md((HERE / 'trees.md').read_text()))
        body = body.replace('<!--demo-->', '').replace('<h2>The far trees</h2>', '<h2 id="trees">The far trees</h2><div class="info"><h2>See the trick work</h2><div id="demo"></div></div>').replace('<!--trees-->', trees)
    n = 0
    heads = re.findall(r'<h2(?: id="\w+")?>(.*?)</h2>(?!<div id="demo")', body)
    toc = ''
    if len(heads) > 2:  # the demo box's own title isn't a chapter
        toc = '<div class="toc"><p>Contents</p><ol>' + ''.join(f'<li><button data-toc="{i}">{h}</button></li>' for i, h in enumerate(heads)) + '</ol></div>'
    facts = [('Type', {'Games': 'Game', 'Websites': 'Website', 'Tools': 'Tool'}.get(d['type'], d['type'])), ('Made', d['date']), ('Made with', d.get('made_with')), ('Status', d['status'])]
    if d.get('source'): facts.append(('Code', f'<a target="_blank" rel="noopener" href="{d["source"]}">On GitHub</a>'))
    if d['id'] == 'nup': pic = '<button id="n-pose" class="nup" type="button" aria-label="Nup, the mascot"><img class="holo" src="nup-hologram.webp" alt="" draggable="false"><img class="smile" src="nup-mix.webp" alt="" draggable="false"></button>'
    elif d['pics']: pic = f'<button class="main-pic" data-pic="0" aria-label="See the pictures">{img(d["pics"][0][0], d["pics"][0][1], "")}</button><p class="cap">{esc(d["pics"][0][1])}</p>'
    else: pic = f'<div style="margin:0 3px">{blank(d)}</div>'
    go = ''
    if d.get('play'):
        l, t = d['play'].split(' | '); go = f'<a class="go" target="_blank" rel="noopener" href="{l}">{esc(t)}</a>'
    box = (f'<div class="info"><h2>{esc(d["title"])}</h2>{pic}<dl class="facts">' + ''.join(f'<dt>{a}</dt><dd>{b if b.startswith("<a") else esc(b)}</dd>' for a, b in facts if b) + f'</dl>{go}</div>')
    th = ''.join(f'<button data-pic="{i}" data-src="img/{n}.webp" title="{esc(c)}">{img(n, c)}</button>' for i, (n, c) in enumerate(d['pics']))
    first, _, rest = body.partition('<h2')
    rest = '<h2' + rest if rest else ''
    strip = f'<h2 class="shows">Pictures</h2><div class="thumbs">{th}</div>' if len(d['pics']) > 1 else ''
    if d['id'] == 'storm':  # a long page, so its pictures come before the trees
        a, b = rest.split('<h2 id="trees">'); rest = a + strip.replace(' class="shows"', '') + '<h2 id="trees">' + b; strip = ''
        toc = toc.replace(f'<li><button data-toc="{len(heads)-1}">', f'<li><button data-toc="{len(heads)-1}">Pictures</button></li><li><button data-toc="{len(heads)}">')
    pics = ''
    if d['pics']:
        n0, c0 = d['pics'][0]
        pics = (f'<div class="pics"><figure class="big"><div class="stage">{img(n0, c0, "")}</div><figcaption><span>{esc(c0)}</span>' +
                ('<button data-step="-1">Back</button><button data-step="1">Next</button>' if len(d['pics']) > 1 else '') + f'</figcaption></figure><div class="thumbs">{th}</div></div>')
    return f'<section class="proj" id="p-{d["id"]}"><h1>{esc(d["title"])}</h1><div class="page">{box}<div class="md">{first}{toc}{rest}{strip}</div></div>{pics}</section>'

nav = ''
for t in TYPES:
    l = [d for d in PROJ if d['type'] == t]
    if l: nav += f'<h2>{t}</h2><div>' + ''.join(f'<a href="#{d["id"]}">{esc(d["title"])}</a>' for d in l) + '</div>'
f = next(d for d in PROJ if d['id'] == 'arckit')  # the first one in the box Nup sits on
out = {'NAV': nav, 'COUNT': f'{len(PROJ)} projects so far', 'CARDS': ''.join(map(card, PROJ)), 'PROJECTS': '\n'.join(map(page, PROJ)),
       'FIELDS': ''.join(f'<button data-f="{k}" aria-pressed="{str(k == "all").lower()}">{n}</button>' for k, n in [('all', 'All')] + [(t, t) for t in TYPES if any(d['type'] == t for d in PROJ)]),
       'FEAT': f'<a href="#{f["id"]}">{img(f["pics"][0][0], "")}</a><p><b>{esc(f["title"])}</b><span>{esc(f["short"])}</span></p><button>Show me another</button>'}
s = (HERE / 'template.html').read_text()
for k, v in out.items():
    assert s.count('{{' + k + '}}') == 1, k
    s = s.replace('{{' + k + '}}', v)
(HERE / 'index.html').write_text(s)
t = ['# Game Sucks', '', '> Things Blake Kruse makes: games, websites, tools and more. All of it is below as plain text.']
for d in PROJ:
    t += ['', f'## {d["title"]}', '', f'{d["type"]}, {d["date"]}. {d["status"]}.' + (f' Made with {d["made_with"]}.' if d.get('made_with') else ''), f'Page: {URL}#{d["id"]}']
    if d.get('play'): t.append('Try it: ' + d['play'].split(' | ')[0])
    if d.get('source'): t.append('Code: ' + d['source'])
    b = re.sub(r'\]\(#(\w[\w-]*)\)', rf']({URL}#\1)', d['body']).replace('<!--demo-->\n\n', '').replace('<!--trees-->', re.sub(r'^## ', '### ', (HERE / 'trees.md').read_text().strip(), flags=re.M))
    t += ['', re.sub(r'^(#+) ', r'#\1 ', b, flags=re.M)] + [f'- Picture: {URL}img/{n}.webp ({c})' for n, c in d['pics']]
(HERE / 'llms.txt').write_text('\n'.join(t) + '\n')
print(len(PROJ), 'projects,', len(s) // 1024, 'KB page')
