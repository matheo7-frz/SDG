#!/usr/bin/env python3
"""Met à jour version.json (liste des fichiers du jeu + version).
Usage : python3 outils/publier.py 1.5.0 "Note 1" "Note 2" ...
"""
import json, os, sys, datetime
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)
v = json.load(open('version.json', encoding='utf-8')) if os.path.exists('version.json') else {'historique': []}
if len(sys.argv) > 1 and sys.argv[1] == '--auto':
    a, b, c = (v.get('version', '1.0.0').split('.') + ['0', '0'])[:3]
    sys.argv = [sys.argv[0], f'{a}.{b}.{int(c) + 1}', 'Mise à jour des sons du jeu.']
if len(sys.argv) > 1:
    ver, notes = sys.argv[1], sys.argv[2:]
    date = datetime.date.today().isoformat()
    v['version'], v['date'] = ver, date
    v['historique'] = [h for h in v.get('historique', []) if h['version'] != ver]
    v['historique'].insert(0, {'version': ver, 'date': date, 'notes': notes})
# liste des sons déposés (un fichier audio par dossier)
AUDIO = ('.mp3', '.ogg', '.wav', '.m4a', '.webm')
VIDEO = ('.mp4', '.mov', '.mkv', '.avi', '.m4v', '.flac', '.aac')
sons = []
# une vidéo (ou un format pas lu par le jeu) déposée dans un dossier de son : on garde seulement le son, en mp3
import shutil, subprocess
if os.path.isdir('jeu/sons') and shutil.which('ffmpeg'):
    for d in sorted(os.listdir('jeu/sons')):
        p = os.path.join('jeu/sons', d)
        if not os.path.isdir(p): continue
        for f in sorted(os.listdir(p)):
            if f.lower().endswith(VIDEO):
                src = os.path.join(p, f)
                dst = os.path.join(p, os.path.splitext(f)[0] + '.mp3')
                r = subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-vn', '-ac', '2', '-ar', '44100', '-b:a', '160k', dst])
                if r.returncode == 0 and os.path.exists(dst): os.remove(src); print('converti en mp3 :', dst)
# noms de fichiers simples (sans espaces ni crochets) pour que le téléchargement marche partout
import re, unicodedata
if os.path.isdir('jeu/sons'):
    for d in sorted(os.listdir('jeu/sons')):
        p = os.path.join('jeu/sons', d)
        if not os.path.isdir(p): continue
        for f in os.listdir(p):
            if not f.lower().endswith(AUDIO): continue
            base, ext = os.path.splitext(f)
            safe = re.sub(r'[^A-Za-z0-9_-]+', '-', unicodedata.normalize('NFD', base).encode('ascii', 'ignore').decode()).strip('-') or 'son'
            if safe + ext.lower() != f: os.rename(os.path.join(p, f), os.path.join(p, safe + ext.lower())); print('renommé :', f, '->', safe + ext.lower())
if os.path.isdir('jeu/sons'):
    for d in sorted(os.listdir('jeu/sons')):
        p = os.path.join('jeu/sons', d)
        if not os.path.isdir(p): continue
        aud = sorted(f for f in os.listdir(p) if f.lower().endswith(AUDIO))
        if aud: sons.append({'dossier': d, 'fichier': aud[0]})
    json.dump(sons, open('jeu/sons/sons.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
# skins 3D : jeu/skins/boutique/<Nom>/ (payants) et jeu/skins/casier/<Nom>/ (gratuits)
SKIN = ('.fbx', '.glb')
def lire_skin(base, d, rangee):
    p = os.path.join(base, d)
    if not os.path.isdir(p): return None
    fs = sorted(f for f in os.listdir(p) if f.lower().endswith(SKIN))
    if not fs: return None
    rel = os.path.relpath(p, 'jeu/skins').replace(os.sep, '/')
    e = {'id': rangee + '_' + d, 'dossier': rel, 'fichier': fs[0], 'nom': d[:24], 'prix': 1200 if rangee == 'boutique' else 0, 'rarete': 'épique', 'rangee': rangee}
    info = os.path.join(p, 'info.txt')
    if os.path.exists(info):
        for line in open(info, encoding='utf-8', errors='ignore'):
            if '=' not in line: continue
            k, val = [x.strip() for x in line.split('=', 1)]
            k = k.lower()
            if k == 'prix' and rangee == 'boutique':
                try: e['prix'] = max(100, int(val))
                except ValueError: pass
            elif k in ('rarete', 'rareté'): e['rarete'] = val.lower()
            elif k == 'nom' and val: e['nom'] = val[:24]
            elif k == 'description': e['description'] = val[:120]
    return e
if os.path.isdir('jeu/skins'):
    skins = []
    for rangee in ('boutique', 'casier'):
        base = os.path.join('jeu/skins', rangee)
        if os.path.isdir(base):
            for d in sorted(os.listdir(base)):
                e = lire_skin(base, d, rangee)
                if e: skins.append(e)
    json.dump(skins, open('jeu/skins/skins.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
files = []
for dp, dn, fn in os.walk('jeu'):
    for f in sorted(fn):
        if f == 'LISEZ-MOI.txt': continue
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
