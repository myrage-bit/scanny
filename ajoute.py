#!/usr/bin/env python3
"""Ajoute des cartes à cards.json : python3 ajoute.py nouvelles.json

nouvelles.json : liste de cartes {id, t, h, d, x, l, w, q, r, [iw, s, fin]}
  t thème, h titre, d repère, x accroche (200 caractères max), l explication qui s'ouvre au toucher
  (400 à 1 000 caractères, paragraphes séparés par \\n), w titre exact de l'article Wikipédia FR,
  iw article où prendre l'image si w n'en a pas,
  q question, r [bonne réponse, fausse, fausse], s source https (actu), fin AAAA-MM-JJ (actu).
L'image est prise sur l'article. Les cartes « vieux » ne passent plus dans le fil, mais restent dans les acquis. Les actus dépassées depuis plus de 60 jours sont retirées.
"""
import datetime, json, sys, time, urllib.error, urllib.parse, urllib.request

THEMES = {'Histoire', 'Espace', 'Innovation', 'Nature', 'Culture', 'Actu'}


def images(titres):
    u = 'https://fr.wikipedia.org/w/api.php?' + urllib.parse.urlencode({
        'action': 'query', 'format': 'json', 'formatversion': 2, 'redirects': 1, 'titles': '|'.join(titres),
        'prop': 'pageimages', 'piprop': 'thumbnail', 'pithumbsize': 960, 'pilimit': 50})
    for _ in range(10):
        try:
            q = json.load(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'scanny-cards/1.0'})))['query']
            break
        except urllib.error.HTTPError as e:
            if e.code != 429:
                raise
            time.sleep(min(30, int(e.headers.get('Retry-After') or 5) + 1))
    else:
        sys.exit('Wikipédia refuse les requêtes, réessayer plus tard')
    vrai = {r['from']: r['to'] for r in q.get('redirects', [])}
    im = {p['title']: p['thumbnail']['source'].split('?')[0] for p in q['pages'] if 'thumbnail' in p}
    return {t: im.get(vrai.get(t, t)) for t in titres}


d = json.load(open('cards.json'))
neuves = json.load(open(sys.argv[1]))
deja = {c['id'] for c in d['cartes']} | {c['w'] for c in d['cartes'] if 'fin' not in c and not c.get('vieux')}
titres = sorted({c.get('iw', c['w']) for c in neuves})
im = {}
for k in range(0, len(titres), 50):
    im.update(images(titres[k:k + 50]))
bonnes = []
for c in neuves:
    pb = [m for ok, m in [
        (c['id'] not in deja, 'id déjà pris'), (c['w'] not in deja or 'fin' in c, 'sujet déjà traité'), (c['t'] in THEMES, 'thème inconnu'),
        (len(c['x']) <= 200, 'accroche trop longue'), (400 <= len(c.get('l', '')) <= 1000, 'explication absente, trop courte ou trop longue'), (len(c['h']) <= 42, 'titre trop long'), (len(set(c['r'])) == 3, '3 réponses différentes'),
        (im.get(c.get('iw', c['w'])), "pas d'image"), (c['t'] != 'Actu' or (c.get('fin') and c.get('s', '').startswith('https://')), 'actu sans source ou date de fin')] if not ok]
    if pb:
        print('REFUSÉE', c['id'], ', '.join(pb))
        continue
    i = im[c.pop('iw', c['w'])]
    c['i'] = i.replace('/960px-', '/500px-') if i.lower().endswith('.png') and '.svg' not in i else i
    bonnes.append(c)
    deja |= {c['id'], c['w']}
vieux = (datetime.date.today() - datetime.timedelta(days=60)).isoformat()
d['cartes'] = [c for c in d['cartes'] if c.get('fin', '9') > vieux] + bonnes
d['maj'] = datetime.date.today().isoformat()
json.dump(d, open('cards.json', 'w'), ensure_ascii=False, indent=0)
print(len(bonnes), 'ajoutées,', len(d['cartes']), 'au total')
