#!/usr/bin/env python3
"""Met à jour version.json (liste des fichiers du jeu + version).
Usage : python3 outils/publier.py 1.5.0 "Note 1" "Note 2" ...
"""
import json, os, sys, datetime
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)
v = json.load(open('version.json', encoding='utf-8')) if os.path.exists('version.json') else {'historique': []}
if len(sys.argv) > 1:
    ver, notes = sys.argv[1], sys.argv[2:]
    date = datetime.date.today().isoformat()
    v['version'], v['date'] = ver, date
    v['historique'] = [h for h in v.get('historique', []) if h['version'] != ver]
    v['historique'].insert(0, {'version': ver, 'date': date, 'notes': notes})
files = []
for dp, dn, fn in os.walk('jeu'):
    dn[:] = [d for d in dn if d != 'sons']
    for f in sorted(fn):
        p = os.path.join(dp, f).replace(os.sep, '/')
        files.append([p, os.path.getsize(p)])
v['fichiers'] = sorted(files)
ui = []
for p in ['index.html', 'manifest.webmanifest']:
    ui.append([p, os.path.getsize(p)])
for d in ['launcher', 'icons']:
    for f in sorted(os.listdir(d)):
        p = d + '/' + f
        ui.append([p, os.path.getsize(p)])
v['launcher_fichiers'] = ui
json.dump(v, open('version.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('version', v.get('version'), '-', len(files), 'fichiers', sum(f[1] for f in files) // 1024, 'Ko')
