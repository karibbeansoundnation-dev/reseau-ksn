// Liste de l'annuaire, lue dans le Google Sheet « Annuaire KSN (public) ».
// Seul l'onglet « Annuaire » est publié sur le web (CSV) : il ne contient ni téléphone ni e-mail.
// Une fiche n'apparaît que si la colonne « Publier » vaut OUI.
//
// Réglage facultatif dans Vercel > Settings > Environment Variables :
//   ANNUAIRE_CSV_URL   adresse CSV de l'onglet publié (sinon celle ci-dessous)
//
// La réponse est gardée 5 minutes par Vercel, puis relue en arrière-plan : une modification
// du Sheet apparaît sur le site en quelques minutes. Si le Sheet ne répond pas, la page
// garde la liste déjà présente dans reseau.html.

const CSV_PAR_DEFAUT = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vSzflT-7gk9p14a7vNIB86EwncJJMFDvhfRNNVuXX_hwFduzeEjcFKdPXxVkVK4LuqfHoaE5OjRrrkL/pub?gid=2026024338&single=true&output=csv';

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’']/g, ' ');

// Lecture d'un CSV (guillemets, virgules et retours à la ligne dans les cellules)
function lireCsv(texte) {
  const lignes = [];
  let ligne = [], cellule = '', entre = false;
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i];
    if (entre) {
      if (c === '"') { if (texte[i + 1] === '"') { cellule += '"'; i++; } else entre = false; }
      else cellule += c;
    } else if (c === '"') entre = true;
    else if (c === ',') { ligne.push(cellule); cellule = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && texte[i + 1] === '\n') i++;
      ligne.push(cellule); cellule = '';
      if (ligne.some((x) => x !== '')) lignes.push(ligne);
      ligne = [];
    } else cellule += c;
  }
  ligne.push(cellule);
  if (ligne.some((x) => x !== '')) lignes.push(ligne);
  return lignes;
}

// Secours quand les colonnes « Filtre … » sont vides (nouvelle personne) : l'équipe peut les corriger dans le Sheet.
const SECTEURS = [
  ['Artiste, création', /\bartiste\b|\bauteur|\bcompositeur|\bcompositrice|\bchanteu|\brappeu|\bbeatmaker|\bdanseu|\binterpr|\bproducer\b|\btopliner|\bphotograph|\bvideaste|\bgraphiste|\bcreateur|\bcreatrice/],
  ['Production, label, édition', /\bproduct(eur|rice|ion)\b|\blabel|\bedit(eur|rice|ion)|\bdistribution|\bpublish/],
  ['Management, booking, projets', /\bmanag|\bbooker|\bbooking|\bchef(fe)? de projet|\bchargee? de projet|\bprojets?\b|\bday to day|\baccompagnement d/],
  ['Direction artistique, communication', /\bdirect(eur|rice) artistique|\bdirection artistique|\bda\b|\bcommunication|\bcommunity|\bcommuniquant|\bmarketing|\bstyl|\bpromotion|\bpromo\b|\battachee? de presse|\brelations presse/],
  ['Technique, son, image', /\bing(e|enieur)?\b.*\bson|\bingeson|\bson\b|\bmonteu|\bcadre|\bvideo|\binfograph|\breal\b|\brealisat|\bregie/],
  ['Média, journalisme', /\bmedia|\bjournalis|\bchroniqueu|\bredacteur|\bradio/],
  ['Événementiel', /\bevenement|\borga\b|\borganis|\bfestival|\bevents?\b|\bhotesse/],
  ['Administration, juridique', /\badministr|\bjuridi|\blegal|\bdroit|\bgestion/],
  ['Culture, formation, médiation', /\bformat(eur|rice|ion)|\bmediat|\bcultur|\bdoctorant|\betudiant|\benseign/],
];
const secteursDe = (roles) => {
  const n = norm(roles);
  const trouves = SECTEURS.filter(([, r]) => r.test(n)).map(([l]) => l);
  return trouves.length ? trouves : ['Autre'];
};
const origines = (territoire) => {
  const n = norm(territoire);
  const o = [];
  if (n.includes('martinique')) o.push('Martinique');
  if (n.includes('guadeloupe')) o.push('Guadeloupe');
  if (n.includes('guyane')) o.push('Guyane');
  if (/\bparis\b|ile de france|\bidf\b/.test(n)) o.push('Paris et Île-de-France');
  if (/hexagone|rennes|cergy|bretagne|\boise\b/.test(n)) o.push('Reste de l\'Hexagone');
  return o.length ? o : ['Ailleurs'];
};

// Texte sûr : sans caractères de contrôle, longueur bornée (l'affichage se fait en texte, jamais en HTML)
const propre = (s, max) => String(s || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max);
const lienSur = (s) => {
  const v = propre(s, 300);
  return /^https:\/\/[^\s"<>]+$/.test(v) ? v : '';
};
const liste = (s) => propre(s, 400).split('|').map((x) => x.trim()).filter(Boolean);

function fiches(csv) {
  const lignes = lireCsv(csv.replace(/^﻿/, ''));
  if (lignes.length < 2) return null;
  const entetes = lignes[0].map((e) => norm(e).trim());
  const col = (nom) => entetes.indexOf(nom);
  const c = {
    publier: col('publier'), nom: col('nom'), territoire: col('territoire'), roles: col('roles'),
    secteurs: col('secteurs'), structure: col('structure'), lien: col('lien'),
    filtreT: col('filtre territoires'), filtreS: col('filtre secteurs'),
  };
  if (c.publier < 0 || c.nom < 0) return null;       // colonnes déplacées ou renommées : on ne touche à rien
  const val = (l, i) => (i >= 0 ? l[i] || '' : '');

  return lignes.slice(1)
    .filter((l) => norm(val(l, c.publier)).trim() === 'oui' && propre(val(l, c.nom), 120))
    .slice(0, 1000)
    .map((l) => {
      const roles = propre(val(l, c.roles), 800);
      const territoire = propre(val(l, c.territoire), 120);
      const filtreS = liste(val(l, c.filtreS));
      const secteurs = filtreS.length ? filtreS : secteursDe(roles);
      const filtreT = liste(val(l, c.filtreT));
      const affiche = propre(val(l, c.secteurs), 200)
        || secteurs.filter((s) => s !== 'Autre').join(' · ');
      return {
        nom: propre(val(l, c.nom), 120),
        territoire,
        roles,
        secteursAffiche: affiche,
        secteurs,
        origines: filtreT.length ? filtreT : origines(territoire),
        structure: propre(val(l, c.structure), 120),
        lien: lienSur(val(l, c.lien)),
      };
    })
    .sort((a, b) => norm(a.nom).localeCompare(norm(b.nom), 'fr'));
}

module.exports = async (req, res) => {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false });
  }
  try {
    const reponse = await fetch(process.env.ANNUAIRE_CSV_URL || CSV_PAR_DEFAUT, { signal: AbortSignal.timeout(8000) });
    if (!reponse.ok) throw new Error(`Google Sheets : ${reponse.status}`);
    const liste = fiches(await reponse.text());
    if (!liste || liste.length === 0) throw new Error('Feuille vide ou colonnes modifiées');
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=86400');
    return res.status(200).json({ ok: true, total: liste.length, fiches: liste });
  } catch (erreur) {
    console.error('Annuaire :', erreur.message);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({ ok: false });
  }
};

module.exports.fiches = fiches;
