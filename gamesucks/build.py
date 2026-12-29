"""Run this after adding or changing a tip:  python3 build.py

The .md files are the real library. This copies them into the three things made from them:
library.json (what the site's script reads), llms.txt (what an AI reads first), and the tips written
straight into index.html, so an AI that can't run scripts still sees them.
"""
import html, json, re
from pathlib import Path

HERE = Path(__file__).parent
URL = 'https://blakekruse.com/gamesucks/'
ABOUT = {'AGENTS.md': 'Instructions: how to use the library and how to draft a tip. Read this first.',
         'INDEX.md': 'One line per tip: file, field, what the user would notice, the trick.',
         'TEMPLATE.md': 'Blank tip to copy.', 'README.md': 'The front page for people.'}

def esc(s): return html.escape(s, quote=True)

def parse(path, text):
    head, body = re.match(r'---\n(.*?)\n---\n(.*)', text, re.S).groups()
    tip, key = {'path': path, 'symptoms': []}, ''
    for line in head.split('\n'):
        item, pair = re.match(r'\s+-\s+"?(.*?)"?\s*$', line), re.match(r'(\w+):\s*(.*)$', line)
        if item and key == 'symptoms': tip['symptoms'].append(item[1])
        elif pair:
            key = pair[1]
            if pair[2]: tip[key] = pair[2]
    one = re.search(r'\*\*In one sentence:\*\*\s*(.*)', body)
    tip['one'] = one[1] if one else ''
    tip['origin'] = body.split('## Who used it')[1] if '## Who used it' in body else ''
    return tip

def status(t):  # same wording as status() in index.html
    by, cold = t.get('approved_by', ''), t.get('cold_test', '').lower()
    return ['Approved by ' + esc(by) if by and by != 'nobody yet' else '<b>Draft</b>, nobody has approved it',
            'Passed the cold test' if cold.startswith('passed') else
            '<b>Failed</b> the cold test: AIs already know it' if cold.startswith('failed') else 'Cold test not run',
            'Origin confirmed by its developer' if re.search(r'\|\s*confirmed\s*\|', t['origin']) else
            'Origin worked out by fans' if 'worked out by fans' in t['origin'] else 'Origin is a rumor']

def card(t):
    items = status(t) + [f'<a href="{URL}{esc(t["path"])}">Plain text file</a>']
    return (f'<div class="tip"><h3><a href="#tip-{esc(t["id"])}">{esc(t["title"])}</a></h3><q>{esc((t["symptoms"] or [""])[0])}</q>'
            f'<p>{esc(t["one"])}</p><ul class="st">' + ''.join(f'<li>{s}</li>' for s in items) + '</ul></div>')

paths = sorted((p.relative_to(HERE).as_posix() for p in HERE.rglob('*.md')), key=lambda p: ('/' in p, p))
files = [{'path': p, 'text': (HERE / p).read_text()} for p in paths]
tips = [parse(f['path'], f['text']) for f in files if f['path'].startswith('tips/')]
(HERE / 'library.json').write_text('[\n' + ',\n'.join(json.dumps(f, ensure_ascii=False, separators=(',', ':')) for f in files) + '\n]\n')

out = ['# Game Sucks', '', '> A library of specific, clever tricks from real game projects, written so an AI can find the right one for a problem and fit it to the user\'s code. Every file below is plain text.', '',
       '## Start here', ''] + [f'- [{p}]({URL}{p}): {ABOUT[p]}' for p in ABOUT] + ['', '## Tips', '']
for t in tips:
    out += [f'- [{t["title"]}]({URL}{t["path"]}): {t["one"]} Users say: ' + '; '.join(f'"{s}"' for s in t['symptoms']) + f'. Approved by: {t.get("approved_by", "nobody yet")}. Cold test: {t.get("cold_test", "not run")}.']
out += ['', '## Tests', ''] + [f'- [{f["path"]}]({URL}{f["path"]})' for f in files if f['path'].startswith('tests/')]
(HERE / 'llms.txt').write_text('\n'.join(out) + '\n')

page = (HERE / 'index.html').read_text()
name = lambda t: esc(t['id'].replace('-', ' ').capitalize())
for mark, new in {'side': ''.join(f'<a href="#tip-{esc(t["id"])}">{name(t)}</a>' for t in tips),
                  'tries': ''.join(f'<button>{esc(s)}</button>' for s in [s for t in tips for s in t['symptoms'][1:3]][:3]),
                  'count': f'{len(tips)} {"tip" if len(tips) == 1 else "tips"} so far',
                  'tips': ''.join(map(card, tips))}.items():
    page, n = re.subn(rf'<!--{mark}-->.*?<!--/{mark}-->', lambda m: f'<!--{mark}-->{new}<!--/{mark}-->', page, flags=re.S)
    assert n == 1, mark
(HERE / 'index.html').write_text(page)
print(len(tips), 'tips,', len(files), 'files')
