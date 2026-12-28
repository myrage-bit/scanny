/* Coquille publique de KITT : aucune donnée personnelle ici.
   Le lien privé (#s=<identifiant du script>&k=<clé>) reste sur le téléphone ; la page et les données
   viennent du script Google du propriétaire, qui vérifie la clé à chaque appel. */
{
const $ = id => document.getElementById(id);
const lire = k => { try { return localStorage.getItem(k) } catch (e) { return null } };
const garder = (k, v) => { try { localStorage.setItem(k, v) } catch (e) {} };
const acces = texte => {
  const p = new URLSearchParams(String(texte).split('#')[1] || ''), s = p.get('s'), k = p.get('k');
  return /^[\w-]{20,200}$/.test(s || '') && /^[\w-]{32,200}$/.test(k || '') ? { s, k } : null;
};
let a = acces(location.hash);
if (a) garder('kitt-acces', JSON.stringify(a));
else { try { a = JSON.parse(lire('kitt-acces')) } catch (e) {} }

async function appel(corps) {
  let r;
  // Une lecture ratée est retentée deux fois ; une écriture jamais, pour ne pas noter une tâche en double
  const essais = corps.outil === 'update_doc' ? 1 : 3;
  for (let i = 1; !r; i++) {
    // text/plain : requête simple, la seule que les scripts Google acceptent depuis un autre site
    try { r = await fetch(`https://script.google.com/macros/s/${a.s}/exec`, { method: 'POST', credentials: 'omit', cache: 'no-store', body: JSON.stringify({ ...corps, cle: a.k }) }).then(x => x.json()) }
    catch (e) {
      if (i >= essais) throw { code: 'server_unavailable', message: `réseau : ${e.name} ${e.message}` };
      await new Promise(ok => setTimeout(ok, i * 1200));
    }
  }
  if (r.erreur) throw { code: r.erreur.code, message: r.erreur.message };
  return r.ok;
}

/* Voix de l'iPhone, avec la même interface que celle de Claude */
function voix() {
  const sy = window.speechSynthesis; if (!sy) return null;
  let suivre = () => {};
  return {
    onState: f => { suivre = f }, stop: () => sy.cancel(),
    speak: texte => new Promise((ok, ko) => {
      sy.cancel();
      const phrases = String(texte).match(/[^.!?\n]+[.!?\n]*/g) || [], v = sy.getVoices().find(x => /^fr/i.test(x.lang));
      if (!phrases.length) return ok();
      const fin = raison => { suivre({ state: 'idle', reason: raison }); raison === 'completed' ? ok() : ko({ code: raison }) };
      phrases.forEach((ph, i) => {
        const u = new SpeechSynthesisUtterance(ph); u.lang = 'fr-FR'; if (v) u.voice = v;
        if (!i) u.onstart = () => suivre({ state: 'speaking' });
        if (i === phrases.length - 1) u.onend = () => fin('completed');
        u.onerror = e => fin(/cancel|interrupt/.test(e.error) ? 'viewer_stopped' : 'failed');
        sy.speak(u);
      });
    })
  };
}

function ouvrir(p) {
  window.KITT_SOLO = true;
  window.claude = { use: async n => n === 'mcp' ? { callTool: async (serveur, outil, entree) => ({ payload: await appel({ action: 'outil', serveur, outil, entree }) }) } : n === 'tts' ? voix() : null };
  const tete = document.head.querySelectorAll('meta[name^="apple-"],meta[name="mobile-web-app-capable"],meta[name="theme-color"],meta[name="robots"],meta[name="referrer"],link[rel]');
  const page = p.page.replace('<script src="avatar.js"></script>', () => '<script>' + p.avatar + '</script>')
    .replace('<title>', () => [...tete].map(e => e.outerHTML).join('') + '<title>');
  document.open(); document.write(page); document.close();
}

async function demarrer() {
  $('encore').hidden = true; $('etat').textContent = 'KITT démarre…';
  if (!a) { $('etat').textContent = 'Il me faut ton lien privé, une seule fois.'; $('lien').hidden = false; return }
  let p = null; try { p = JSON.parse(lire('kitt-page')) } catch (e) {}
  const neuf = appel({ action: 'page', version: p && p.version }).then(x => { if (x.page) { garder('kitt-page', JSON.stringify(x)); return x } return p });
  if (p && p.page) { neuf.catch(() => {}); return ouvrir(p) } // affichage immédiat ; une nouvelle version sert à l'ouverture suivante
  try { p = await neuf } catch (e) {
    $('etat').textContent = e.code === 'cle' ? 'Ce lien n\'est plus valable. Colle le nouveau.' : `Je n'arrive pas à joindre ton script Google. (${e.message || e})`;
    $('lien').hidden = e.code !== 'cle'; $('encore').hidden = e.code === 'cle';
    return;
  }
  try { ouvrir(p) } catch (e) { $('etat').textContent = `La page est arrivée mais ne s'affiche pas. (${e.message || e})`; $('encore').hidden = false }
}
$('encore').addEventListener('click', demarrer);
$('lien').addEventListener('submit', e => {
  e.preventDefault(); const n = acces($('colle').value);
  if (!n) { $('etat').textContent = 'Ce lien est incomplet : copie-le en entier.'; return }
  a = n; garder('kitt-acces', JSON.stringify(a)); $('lien').hidden = true; $('etat').textContent = 'KITT démarre…'; demarrer();
});
demarrer();
}
