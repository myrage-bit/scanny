'use strict';
const PAUSE = 600, LU_MS = 2500, PAR_NIVEAU = 5, JOUR = 864e5, DELAIS = [3, 7, 30];
const THEMES = { Histoire: ['Histoire'], Espace: ['Astronautique'], Innovation: ['Technologies'], Nature: ['Biologie', 'Géographie'], Culture: ['Arts', 'Cinéma'], Actu: [] };
const $ = id => document.getElementById(id), fil = $('fil'), dessus = $('dessus');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const melange = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const jour = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Mémoire : lu[id] = { v: date de lecture, a: acquis, n: révisions réussies, r: date de la prochaine (0 = fini),
//   k: gardé, g: 1 plus comme ça, -1 moins comme ça, c: carte Wikipédia }
let M = { lu: {}, temps: {}, sess: 0, nb: 0, vu: 0, defi: null };
try { Object.assign(M, JSON.parse(localStorage.fil || '{}')); } catch {}
const range = () => {
  const vieux = Object.keys(M.lu).filter(i => M.lu[i].c && !M.lu[i].a && !M.lu[i].k).sort((a, b) => M.lu[a].v - M.lu[b].v);
  for (const i of vieux.slice(0, Math.max(0, vieux.length - 1500))) delete M.lu[i];
  try { localStorage.fil = JSON.stringify(M); } catch {}
};

let cartes = [], parId = {}, stock = [], wiki = [], montrees = new Set(), occupe = false, vue = 'fil';
const carte = id => parId[id] || M.lu[id]?.c;

/* ---------- Goûts ---------- */
// Chaque « Plus » ou « Moins » pèse sur le thème, et sur le portail pour Wikipédia. Rien ne disparaît tout à fait.
function poids() {
  const s = {};
  for (const i in M.lu) { const g = M.lu[i].g, c = g && carte(i); if (c) for (const k of [c.t, c.p]) if (k) s[k] = (s[k] || 0) + g; }
  return k => 1.6 ** Math.max(-3, Math.min(3, s[k] || 0));
}
// Mélange où un poids fort remonte
const trie = l => { const p = poids(); return l.map(c => [Math.random() ** (1 / (p(c.t) * (c.p ? p(c.p) : 1))), c]).sort((a, b) => b[0] - a[0]).map(x => x[1]); };
const pioche = (l, p) => { let x = Math.random() * l.reduce((n, k) => n + p(k), 0); return l.find(k => (x -= p(k)) < 0) || l[0]; };
const trieStock = l => { const tot = poids()('Actu') >= 1 ? l.filter(c => c.fin) : []; return [...tot, ...trie(l.filter(c => !tot.includes(c)))]; };
// Retire des cartes du fil et remet en jeu celles qui n'ont pas été lues
function retire(l) {
  for (const x of l) {
    const c = x.carte; x.remove();
    if (!c) continue;
    oeil.unobserve(x);
    if (!M.lu[c.id]) { montrees.delete(c.id); (parId[c.id] ? stock : wiki).push(c); }
  }
}
// Applique les goûts à la suite du fil, sous la carte qui vient d'être notée
function rejoue(e) {
  if (e.parentNode === fil) retire([...fil.children].slice([...fil.children].indexOf(e) + 1));
  stock = trieStock(stock); wiki = trie(wiki); remplit();
}

/* ---------- Wikipédia ---------- */
const EXCLUS = /^(Élections?|Championnat|Saison|Liste|Coupe|Grand Prix|Tour de France|Rue |Jeux olympiques)|\d{4}-\d{4}/;
function court(x) {
  x = x.replace(/\s+/g, ' ');
  for (let k = 0; k < 3; k++) x = x.replace(/ ?[([][^()[\]]*[)\]]/g, '');
  x = x.replace(/ ([,.])/g, '$1').trim();
  const ph = []; let cour = '';
  for (const m of x.split(/(?<=[.!?])\s+(?=[A-ZÀ-ÝŒ«])/)) {
    cour += (cour ? ' ' : '') + m;
    if (/(\b[A-Z]|av|apr|J\.-C|St|Dr|M|env|vol|p)\.$/.test(m)) continue;
    ph.push(cour); cour = '';
  }
  let r = '';
  for (const p of ph) { if (r && (r + p).length > 300) break; r += (r ? ' ' : '') + p; }
  return r.length > 420 ? r.slice(0, r.lastIndexOf(' ', 400)) + '…' : r;
}
let attente = 0;
async function chercheWiki() {
  if (Date.now() < attente) return;
  const p = poids(), t = pioche(Object.keys(THEMES).filter(t => THEMES[t].length), p), por = pioche(THEMES[t], p);
  const u = new URLSearchParams({ action: 'query', format: 'json', formatversion: 2, origin: '*', generator: 'search', gsrsearch: `incategory:"Article de qualité|Bon article" incategory:"Portail:${por}/Articles liés"`, gsrsort: 'random', gsrlimit: 12, gsrnamespace: 0, prop: 'extracts|pageimages', exintro: 1, explaintext: 1, exlimit: 12, piprop: 'thumbnail', pithumbsize: 960, pilimit: 12 });
  try {
    const r = await fetch('https://fr.wikipedia.org/w/api.php?' + u);
    if (!r.ok) throw r.status;
    for (const p of (await r.json()).query?.pages || []) {
      const id = 'w' + p.pageid, i = p.thumbnail;
      if (montrees.has(id) || M.lu[id] || !i || i.width < 480 || EXCLUS.test(p.title) || wiki.some(c => c.id === id)) continue;
      const x = court(p.extract || '');
      if (x.length < 90) continue;
      wiki.push({ id, t, p: por, h: p.title.replace(/ \([^)]*\)$/, ''), d: 'Wikipédia', x, w: p.title, i: i.source.split('?')[0] });
    }
    wiki = trie(wiki);
  } catch { attente = Date.now() + 15000; }
}

/* ---------- Fil ---------- */
const lienPhoto = i => { const m = i.match(/wikipedia\/(\w+)\/(?:thumb\/)?\w\/\w\w\/([^/]+)/); return m ? `https://${m[1] === 'commons' ? 'commons.wikimedia' : m[1] + '.wikipedia'}.org/wiki/File:${m[2]}` : i; };
const lien = c => /^https:\/\//.test(c.s || '') ? c.s : 'https://fr.wikipedia.org/wiki/' + encodeURIComponent(c.w.replace(/ /g, '_'));
const ico = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const COEUR = '<path d="M12 20.5C5.5 16 3 12.6 3 9a4.8 4.8 0 0 1 9-2.3A4.8 4.8 0 0 1 21 9c0 3.6-2.5 7-9 11.5z"/>';
const ICONES = {
  plus: ico(COEUR), moins: ico(COEUR + '<path class="f" d="m12.5 6.5-2.5 4 4 2.5-2.5 4"/>'),
  garde: ico('<path d="M6 3.5h12v17l-6-4.5-6 4.5z"/>'),
  lire: ico('<path d="M12 6.5C10 4.8 7 4.3 3 4.5v13.5c4-.2 7 .3 9 2 2-1.7 5-2.2 9-2V4.5c-4-.2-7 .3-9 2z"/><path class="f" d="M12 6.5V20"/>'),
};
function dessine(c) {
  const e = document.createElement('article');
  e.className = 'c'; e.dataset.id = c.id;
  const b = (attr, ic, nom, aide) => `<button ${attr} aria-label="${aide}">${ICONES[ic]}<span>${nom}</span></button>`;
  e.innerHTML = `<img alt="" loading="lazy" class="${/\.svg|\.gif/i.test(c.i) ? 's' : ''}" src="${esc(c.i)}"><div class="t"><p class="k">${esc(c.t)} · ${esc(c.d)}</p><h2>${esc(c.h)}</h2><p>${esc(c.x)} <b class="su">La suite</b></p></div><div class="cote">${b('data-g="1"', 'plus', 'Plus', 'Plus comme ça')}${b('data-g="-1"', 'moins', 'Moins', 'Moins comme ça')}${b(`data-k aria-pressed="${!!M.lu[c.id]?.k}"`, 'garde', 'Garder', 'Garder')}${b('data-l', 'lire', 'Lire', 'Lire la suite')}</div>`;
  e.querySelector('.t').onclick = e.querySelector('[data-l]').onclick = () => montre(e, c);
  e.querySelector('[data-k]').onclick = ev => { marque(c); const l = M.lu[c.id]; l.k = l.k ? 0 : 1; ev.currentTarget.setAttribute('aria-pressed', !!l.k); range(); };
  const gs = [...e.querySelectorAll('[data-g]')], etat = () => gs.forEach(b => b.setAttribute('aria-pressed', M.lu[c.id]?.g === +b.dataset.g));
  gs.forEach(b => b.onclick = () => { marque(c); const l = M.lu[c.id]; l.g = l.g === +b.dataset.g ? 0 : +b.dataset.g; etat(); range(); rejoue(e); }); etat();
  return e;
}
// L'explication monte par-dessus l'image, sans quitter l'appli. Un toucher la referme.
function montre(e, c) {
  if (e.classList.contains('ouvert')) return;
  marque(c);
  const f = document.createElement('div'), corps = x => x.split(/\n+/).filter(Boolean).map(p => `<p>${esc(p)}</p>`).join('');
  f.className = 'suite'; f.tabIndex = -1;
  f.innerHTML = `<div class="tx"><p class="k">${esc(c.t)} · ${esc(c.d)}</p><h2>${esc(c.h)}</h2><div class="co">${corps(c.l || c.x)}</div><p class="o">Texte d’après <a target="_blank" rel="noopener" href="${esc(lien(c))}">${c.s ? 'cette source' : 'Wikipédia'}</a>${c.s ? '' : ', CC BY-SA'} · <a target="_blank" rel="noopener" href="${esc(lienPhoto(c.i))}">Crédit photo</a></p></div><button class="fe">Fermer</button>`;
  f.onclick = ev => { if (!ev.target.closest('a')) replie(e); };
  e.append(f); f.offsetWidth; e.classList.add('ouvert'); f.focus({ preventScroll: true });
  if (!c.l && !c.s) intro(c).then(x => { if (x) f.querySelector('.co').innerHTML = corps(x); });
}
function replie(e) {
  const f = e.querySelector('.suite'); if (!f) return;
  e.classList.remove('ouvert'); f.classList.add('part'); setTimeout(() => f.remove(), 300);
}
// Cartes sans explication écrite : l'introduction complète de l'article
async function intro(c) {
  try {
    const u = new URLSearchParams({ action: 'query', format: 'json', formatversion: 2, origin: '*', redirects: 1, titles: c.w, prop: 'extracts', exintro: 1, explaintext: 1 });
    const x = (await (await fetch('https://fr.wikipedia.org/w/api.php?' + u)).json()).query.pages[0].extract || '';
    return x.length > 1800 ? x.slice(0, x.lastIndexOf('. ', 1800) + 1) || x : x;
  } catch { return ''; }
}
// Image refusée : on retente en plus petit, puis on laisse le fond noir
document.addEventListener('error', e => {
  const i = e.target; if (i.tagName !== 'IMG') return;
  if (!i.dataset.r) { i.dataset.r = 1; setTimeout(() => { i.src = i.src.replace(/\/\d+px-/, '/330px-'); }, 800); } else i.style.visibility = 'hidden';
}, true);
function marque(c) {
  if (M.lu[c.id]) return;
  M.lu[c.id] = { v: Date.now() }; M.nb++;
  if (!parId[c.id]) M.lu[c.id].c = c;
  range();
}
let minuterie;
const oeil = new IntersectionObserver(es => {
  for (const e of es) if (e.isIntersecting) {
    clearTimeout(minuterie);
    fil.querySelectorAll('.ouvert').forEach(o => o !== e.target && replie(o));
    const c = e.target.carte; if (!c) continue;
    minuterie = setTimeout(() => vue === 'fil' && dessus.hidden && !document.hidden && marque(c), LU_MS);
    if (fil.scrollHeight - e.target.offsetTop < fil.clientHeight * 6) remplit();
  }
}, { root: fil, threshold: .7 });
function ajoute(c) { montrees.add(c.id); const e = dessine(c); e.carte = c; fil.append(e); oeil.observe(e); }
async function remplit() {
  if (occupe) return; occupe = true;
  try {
    if (stock.length < 6 && wiki.length < 8) { const p = chercheWiki(); if (!stock.length) await p; }
    for (let n = 0; n < 6; n++) {
      const c = stock.shift() || wiki.shift();
      if (c) ajoute(c);
    }
    $('fin')?.remove();
    if (!stock.length && !wiki.length) {
      const e = document.createElement('article'); e.className = 'c page'; e.id = 'fin';
      e.innerHTML = '<div class="mi"><h2>Pas de réseau pour l’instant</h2><p>Tu as lu toutes les cartes de la semaine et Wikipédia ne répond pas.</p><div class="col"><button class="p">Réessayer</button></div></div>';
      e.querySelector('button').onclick = () => { attente = 0; remplit(); }; fil.append(e);
    }
  } finally { occupe = false; }
}
function relance() { retire([...fil.children]); fil.scrollTop = 0; stock = trieStock(stock); remplit(); }

/* ---------- Temps et pause ---------- */
const minutes = s => s < 60 ? 'moins d’une minute' : `${Math.round(s / 60)} min`;
setInterval(() => {
  if (document.hidden || vue !== 'fil' || !dessus.hidden) return;
  const n = Date.now(), j = jour();
  if (n - M.vu > 18e5) { M.sess = 0; M.nb = 0; }
  M.vu = n; M.sess++; M.temps[j] = (M.temps[j] || 0) + 1;
  if (M.sess % 5 === 0) range();
  avance();
  if (M.sess >= PAUSE) pause();
}, 1000);
function avance() { const p = Math.min(100, M.sess / PAUSE * 100); $('scan').firstChild.style.width = p + '%'; $('scan').setAttribute('aria-valuenow', Math.round(p)); }
function ouvre(html, cl = '') { if (cl !== 'd') son.pause(); dessus.className = 'page ' + cl; dessus.innerHTML = html; dessus.hidden = false; dessus.scrollTop = 0; }
const ferme = () => { dessus.hidden = true; dessus.replaceChildren(); };
function pause() {
  const h = new Date().getHours(), nb = M.nb;
  // Rappel de sauvegarde : une fois par mois, et au plus une fois par jour tant que ce n'est pas fait
  const sauve = lues().length >= 20 && Date.now() - (M.sauve || 0) > 30 * JOUR && M.rappel !== jour();
  if (sauve) M.rappel = jour();
  range(); ecranPause(h, nb, sauve);
}
function ecranPause(h, nb, sauve) {
  ouvre(`<div class="mi"><h1 class="gros">10 min</h1><p>Tu as lu ${nb} carte${nb > 1 ? 's' : ''}. Aujourd’hui, tu as passé ${minutes(M.temps[jour()] || 0)} ici.${h >= 22 || h < 5 ? ' Il est tard, ton réveil te dira merci.' : ''}</p><div class="col"><button class="p" id="b1">Tester ce que j’ai lu</button><button id="b2">J’arrête</button><button id="b3">Encore 10 minutes</button></div>${sauve ? '<p class="sub" style="margin-top:36px">Tes acquis ne sont que sur ce téléphone.</p><div class="col" style="margin-top:12px"><button id="b4">Les sauvegarder dans une note</button></div>' : ''}</div>`);
  if (sauve) $('b4').onclick = () => sauvegarde(() => ecranPause(h, nb, false));
  if (!aRevoir().length) $('b1').hidden = true;
  $('b1').onclick = () => quiz(choisit(aRevoir(), 5), finTest); $('b2').onclick = arrete; $('b3').onclick = reprend;
}
function reprend() { M.sess = 0; M.nb = 0; M.vu = Date.now(); range(); avance(); ferme(); va('fil'); relance(); }
function arrete() {
  M.sess = 0; M.nb = 0; range(); avance();
  ouvre(`<div class="mi"><h1>À plus tard</h1><p>Tu peux fermer l’appli. Tes cartes t’attendent.</p><div class="col"><button id="b1">Revenir au fil</button></div></div>`);
  $('b1').onclick = reprend;
}

/* ---------- Test ---------- */
const lues = () => Object.keys(M.lu).filter(carte);
const echeance = l => l.r ?? l.v + DELAIS[0] * JOUR; // acquis d'avant les révisions : 3 jours après la lecture
const due = i => { const l = M.lu[i], r = echeance(l); return !!l.a && r > 0 && r <= Date.now(); };
const aRevoir = () => lues().filter(i => !M.lu[i].a || due(i));
function note(id, ok) {
  const l = M.lu[id], d = due(id);
  if (!ok) { l.a = 0; delete l.n; delete l.r; return 'Raté. La carte reviendra plus tard.'; }
  if (l.a && !d) return 'Exact. La carte reste dans tes acquis.';
  l.n = l.a ? (l.n || 0) + 1 : 0; l.a = 1;
  l.r = l.n < DELAIS.length ? Date.now() + DELAIS[l.n] * JOUR : 0;
  return l.r ? `Exact. On te la repose dans ${DELAIS[l.n]} jours.` : 'Exact. Tu l’as retenue pour de bon.';
}
// Jusqu'à 3 révisions dues, puis les cartes récentes, celles de KITT avant celles de Wikipédia
function choisit(ids, n) {
  const f = melange(ids.filter(i => !due(i)).sort((a, b) => !!parId[b] - !!parId[a] || M.lu[b].v - M.lu[a].v).slice(0, n * 2));
  const d = ids.filter(due).sort((a, b) => echeance(M.lu[a]) - echeance(M.lu[b])).slice(0, Math.max(3, n - f.length));
  return melange([...d, ...f.slice(0, n - d.length)]);
}
function question(c) {
  if (c.q) return { q: c.q, b: c.r[0], r: melange(c.r) };
  const nom = s => s.replace(/ \([^)]*\)$/, ''), autres = melange([...new Set([...cartes, ...lues().map(carte)].filter(o => o.w !== c.w).sort((a, b) => (b.t === c.t) - (a.t === c.t)).slice(0, 12).map(o => nom(o.w)))]).slice(0, 2);
  return { q: 'Que montre cette image ?', b: nom(c.w), r: melange([nom(c.w), ...autres]), img: 1 };
}
function quiz(ids, fin) {
  let n = 0, bons = 0; const rates = [];
  const suite = () => {
    if (n >= ids.length) return fin(bons, ids.length, rates);
    const id = ids[n], c = carte(id), q = question(c);
    ouvre(`<div class="q"><p class="k">Question ${n + 1} sur ${ids.length}</p>${`<img alt="" src="${esc(c.i)}">`}<h2>${esc(q.q)}</h2><div class="col">${q.r.map(r => `<button>${esc(r)}</button>`).join('')}</div><p class="sub" id="rep" role="status"></p><div class="col"><button class="p" id="b1" hidden>${n + 1 < ids.length ? 'Suivante' : 'Voir le résultat'}</button></div></div>`);
    const bs = [...dessus.querySelector('.col').children];
    bs.forEach((b, i) => b.onclick = () => {
      const ok = q.r[i] === q.b;
      bs.forEach((o, k) => { o.disabled = true; if (q.r[k] === q.b) o.classList.add('bon'); }); if (!ok) b.classList.add('non');
      const mot = note(id, ok); ok ? bons++ : rates.push(id); range();
      $('rep').textContent = mot;
      $('b1').hidden = false; $('b1').onclick = () => { n++; suite(); }; $('b1').scrollIntoView({ block: 'nearest' });
    });
  };
  suite();
}
function bilan(b, t, rates, boutons) {
  ouvre(`<div class="mi"><h1 class="gros">${b}/${t}</h1><p>${b === t ? 'Sans faute.' : 'À revoir : ' + rates.map(i => esc(carte(i).h)).join(', ') + '.'}</p><div class="col">${boutons}</div></div>`);
}
function finTest(b, t, r) { bilan(b, t, r, '<button class="p" id="b1">J’arrête</button><button id="b2">Encore 10 minutes</button>'); $('b1').onclick = arrete; $('b2').onclick = reprend; }
function finLibre(b, t, r) { bilan(b, t, r, '<button class="p" id="b1">Voir mes niveaux</button>'); $('b1').onclick = () => { ferme(); va('acquis'); }; }

function vueTest() {
  const d = new Date(), dim = d.getDay() === 0, sem = lues().filter(i => Date.now() - M.lu[i].v < 7 * JOUR), rev = aRevoir(), nd = rev.filter(due).length, fait = M.defi?.j === jour();
  $('test').innerHTML = `<h1>Test</h1><p class="sub">${rev.length ? `${rev.length} carte${rev.length > 1 ? 's' : ''} à revoir${nd ? `, dont ${nd} révision${nd > 1 ? 's' : ''} d’acquis` : ''}` : 'Rien à revoir. Lis quelques cartes dans le fil.'}</p><div class="col"><button class="p" id="t1" ${rev.length ? '' : 'disabled hidden'}>${Math.min(5, rev.length)} question${rev.length > 1 ? 's' : ''} maintenant</button></div>
  <h1 style="margin-top:44px">Défi du dimanche</h1><p class="sub">10 questions sur ce que tu as lu dans la semaine, même tes acquis. Une erreur, et la carte repasse à revoir.</p>
  ${M.defi ? `<p class="gros" style="margin-top:22px">${M.defi.b}/${M.defi.t}</p><p class="sub">Dernier défi, le ${M.defi.j.split('-').reverse().slice(0, 2).join('/')}</p>` : ''}
  <div class="col"><button id="t2" ${dim && !fait && sem.length >= 5 ? '' : 'disabled hidden'}>Lancer le défi</button></div>${dim && !fait ? (sem.length < 5 ? '<p class="sub">Lis au moins 5 cartes pour le débloquer.</p>' : '') : `<p class="sub">Prochain défi dimanche.</p>`}`;
  $('t1').onclick = () => quiz(choisit(aRevoir(), 5), finLibre);
  $('t2').onclick = () => quiz(melange(sem).slice(0, 10), (b, t, r) => { M.defi = { j: jour(), b, t }; range(); finLibre(b, t, r); });
}

/* ---------- Acquis ---------- */
let filtre = 'tout', max = 60;
function vueAcquis() {
  const L = lues().sort((a, b) => M.lu[b].v - M.lu[a].v), ac = L.filter(i => M.lu[i].a && !due(i)), nb = {};
  for (const i of L) if (M.lu[i].a) nb[carte(i).t] = (nb[carte(i).t] || 0) + 1;
  const F = { tout: ['Tout', L], revoir: ['À revoir', aRevoir().sort((a, b) => M.lu[b].v - M.lu[a].v)], acquis: ['Acquises', ac], garde: ['Gardées', L.filter(i => M.lu[i].k)] }, liste = F[filtre][1];
  $('acquis').innerHTML = `<h1>${L.length} découverte${L.length > 1 ? 's' : ''}</h1><p class="sub">${ac.length} acquise${ac.length > 1 ? 's' : ''}, ${L.length - ac.length} à revoir. Aujourd’hui : ${minutes(M.temps[jour()] || 0)}.</p>
  <div>${Object.keys(THEMES).map(t => { const n = nb[t] || 0; return `<div class="l"><span>${t}</span><b>Niv. ${1 + Math.floor(n / PAR_NIVEAU)}</b></div><div class="j"><i style="width:${n % PAR_NIVEAU / PAR_NIVEAU * 100}%"></i></div>`; }).join('')}</div><p class="sub" style="font-size:15px;margin-top:12px">Un niveau toutes les ${PAR_NIVEAU} bonnes réponses.</p>
  <div class="f">${Object.entries(F).map(([k, [n]]) => `<button data-f="${k}" aria-pressed="${k === filtre}">${n}</button>`).join('')}</div>
  <div class="g">${liste.slice(0, max).map(i => { const c = carte(i), a = M.lu[i].a && !due(i); return `<button data-i="${esc(i)}" aria-label="${esc(c.h)}, ${a ? 'acquise' : 'à revoir'}"><img alt="" loading="lazy" src="${esc(c.i.replace(/\/\d+px-/, '/330px-'))}"><span class="${a ? 'ok' : ''}">${a ? '✓' : '?'}</span></button>`; }).join('')}</div>
  ${liste.length ? '' : '<p class="sub" style="margin-top:14px">Rien ici pour l’instant.</p>'}
  <div class="col">${liste.length > max ? '<button id="plus">En voir plus</button>' : ''}<button id="sauve">Sauvegarder ou restaurer</button></div>
  <p class="o">Musique : ${PISTES.map(p => p[1]).join(', ')}, par Kevin MacLeod (<a href="https://incompetech.com" target="_blank" rel="noopener">incompetech.com</a>), licence <a href="https://creativecommons.org/licenses/by/4.0/deed.fr" target="_blank" rel="noopener">CC BY 4.0</a>. Volume ajusté et fichiers compressés.</p>`;
  $('acquis').querySelectorAll('[data-f]').forEach(b => b.onclick = () => { filtre = b.dataset.f; max = 60; vueAcquis(); });
  $('acquis').querySelectorAll('[data-i]').forEach(b => b.onclick = () => { ouvre('<button class="x">Fermer</button>', 'd'); dessus.append(dessine(carte(b.dataset.i))); dessus.querySelector('.x').onclick = () => { ferme(); vueAcquis(); }; });
  if ($('plus')) $('plus').onclick = () => { max += 60; vueAcquis(); };
  $('sauve').onclick = () => sauvegarde();
}
function sauvegarde(retour = () => { ferme(); vueAcquis(); }) {
  ouvre(`<h1>Sauvegarde</h1><p class="sub">Tes acquis sont sur cet appareil seulement. Copie ce code dans une note, puis colle-le ici pour tout retrouver ailleurs.</p><textarea id="code" aria-label="Code de sauvegarde"></textarea><p class="sub" id="etat" role="status"></p><div class="col"><button class="p" id="b1">Copier</button><button id="b2">Restaurer le code collé</button><button id="b3">Fermer</button></div>`);
  $('code').value = JSON.stringify(M);
  $('b1').onclick = async () => { try { await navigator.clipboard.writeText(JSON.stringify(M)); M.sauve = Date.now(); range(); $('etat').textContent = 'Copié. Colle-le maintenant dans une note.'; } catch { $('code').select(); $('etat').textContent = 'Sélectionne le texte et copie-le.'; } };
  $('b2').onclick = () => { try { const d = JSON.parse($('code').value); if (!d.lu || typeof d.lu !== 'object') throw 0; M = { ...M, ...d }; range(); ferme(); vueAcquis(); } catch { $('etat').textContent = 'Ce code n’est pas valide.'; } };
  $('b3').onclick = retour;
}

/* ---------- Musique ---------- */
const PISTES = [['radio', 'Late Night Radio'], ['study', 'Study And Relax'], ['space', 'Space 1990'], ['dream', 'Dream Culture'], ['chill', 'Chill Wave'], ['gymno', 'Gymnopedie No. 1 (Satie)']];
const son = new Audio(); son.preload = 'none';
// iOS : se mêle à une musique déjà en cours et respecte le mode silencieux
try { navigator.audioSession.type = 'ambient'; } catch {}
let piles = [], titreMs;
function piste() {
  if (!piles.length) piles = melange(PISTES);
  const [f, t] = piles.pop();
  son.src = `musique/${f}.m4a`; son.dataset.t = t;
}
const montreSon = () => $('son').setAttribute('aria-pressed', !son.paused);
function joue(annonce) {
  if (!son.src) piste();
  son.play().then(() => {
    if (!annonce) return;
    $('titre').firstElementChild.textContent = son.dataset.t; $('titre').hidden = false;
    clearTimeout(titreMs); titreMs = setTimeout(() => $('titre').hidden = true, 5000);
  }).catch(() => {});
}
function reprendSon() { if (M.son && son.paused && vue === 'fil' && dessus.hidden && !document.hidden) joue(); }
son.onplay = son.onpause = montreSon;
son.onended = () => { piste(); joue(true); };
$('son').onclick = () => { M.son = son.paused ? 1 : 0; M.son ? joue(true) : son.pause(); if (!M.son) $('titre').hidden = true; range(); };
$('suivant').onclick = () => { piste(); joue(true); };
// iOS n'autorise le son qu'après un geste : il repart au premier toucher
document.addEventListener('click', e => { if (!e.target.closest('#son,#suivant')) reprendSon(); });
document.addEventListener('touchend', e => { if (!e.target.closest('#son,#suivant')) reprendSon(); }, { passive: true });
document.addEventListener('visibilitychange', () => document.hidden ? son.pause() : reprendSon());

/* ---------- Navigation et départ ---------- */
function va(v) {
  vue = v; $('son').hidden = v !== 'fil'; if (v !== 'fil') $('titre').hidden = true;
  for (const n of ['fil', 'acquis', 'test']) $(n).hidden = n !== v;
  document.querySelectorAll('nav button').forEach(b => b.dataset.v === v ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  if (v === 'acquis') vueAcquis(); if (v === 'test') vueTest();
}
document.querySelectorAll('nav button').forEach(b => b.onclick = () => va(b.dataset.v));
document.addEventListener('visibilitychange', () => document.hidden && range());
(async () => {
  va('fil'); avance();
  try { cartes = (await (await fetch('cards.json', { cache: 'no-cache' })).json()).cartes; } catch {}
  for (const c of cartes) parId[c.id] = c;
  const neuves = cartes.filter(c => !c.vieux && !M.lu[c.id] && !(c.fin && c.fin < jour()));
  stock = trieStock(neuves);
  remplit();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
