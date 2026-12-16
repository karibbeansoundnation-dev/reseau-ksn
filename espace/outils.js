// Briques communes aux écrans.

export const OUVERTES = ['demande', 'attente_paiement', 'payee_attente_validation'];
export const STATUTS = {
  demande: 'Demande en cours de validation',
  attente_paiement: 'En attente de paiement',
  payee_attente_validation: 'Payée, en attente de validation',
  active: 'Active',
  expiree: 'Expirée',
  annulee: 'Annulée',
  remboursee: 'Remboursée',
  suspendue: 'Suspendue',
};

// Tout texte passe par des nœuds texte : rien de saisi par un membre n'est interprété.
export function h(balise, attrs = {}, ...enfants) {
  const el = document.createElement(balise);
  for (const [cle, v] of Object.entries(attrs)) {
    if (v === false || v === null || v === undefined) continue;
    if (cle.startsWith('on')) el.addEventListener(cle.slice(2), v);
    else if (cle === 'class') el.className = v;
    else el.setAttribute(cle, v === true ? '' : v);
  }
  el.append(...enfants.flat(3).filter((e) => e !== null && e !== undefined && e !== false && e !== ''));
  return el;
}

export const ok = ({ data, error }) => { if (error) throw error; return data; };
export const jour = (v) => new Date(`${String(v).slice(0, 10)}T12:00:00`)
  .toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
export const instant = (v, tz) => new Date(v).toLocaleString('fr-FR', {
  day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', ...(tz && { timeZone: tz }),
});
export const aujourdhui = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Martinique' }).format(new Date());
export const euros = (centimes) => `${(centimes / 100).toLocaleString('fr-FR')} €`;
export const liste = (texte) => texte.split(',').map((x) => x.trim()).filter(Boolean);
export const enCours = (a) => a.status === 'active'
  && String(a.starts_on).slice(0, 10) <= aujourdhui() && String(a.ends_on).slice(0, 10) >= aujourdhui();
export const refus = (texte) => Object.assign(new Error(texte), { code: 'P0001' });

export function message(erreur) {
  const m = erreur?.message || '';
  if (/Invalid login credentials/i.test(m)) return 'E-mail ou mot de passe incorrect.';
  if (/Email not confirmed/i.test(m)) return 'Confirmez d’abord votre adresse avec le lien reçu par e-mail.';
  if (/Password should|weak.?password|different from the old/i.test(m)) return 'Choisissez un autre mot de passe, d’au moins 8 caractères.';
  if (/rate limit|security purposes/i.test(m)) return 'Trop de tentatives. Patientez quelques minutes.';
  if (/not authorized|sending (confirmation|recovery)/i.test(m)) return 'L’e-mail n’a pas pu partir. Écrivez à contact@reseau-ksn.fr.';
  if (/pas_de_coordonnees_publiques/.test(m)) return 'Retirez adresse e-mail, téléphone et lien des champs visibles de tous.';
  if (/mime type|exceeded the maximum|Payload too large/i.test(m)) return 'Fichier refusé : PDF, Word, Excel, PowerPoint ou image, 10 Mo au plus.';
  if (erreur?.code === 'P0001') return m;
  console.error(erreur);
  return 'Une erreur est survenue. Réessayez.';
}

export function zoneMessage() {
  const zone = h('p', { class: 'form-message', role: 'status', 'aria-live': 'polite', hidden: true });
  zone.dire = (texte, erreur = false) => {
    zone.textContent = texte;
    zone.classList.toggle('erreur', erreur);
    zone.hidden = !texte;
  };
  return zone;
}

export function formulaire(libelle, envoyer, ...champs) {
  const zone = zoneMessage();
  const bouton = h('button', { class: 'btn', type: 'submit' }, libelle);
  const form = h('form', { class: 'ksn-form' }, ...champs, bouton, zone);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    bouton.disabled = true;
    zone.dire('');
    try {
      const reponse = await envoyer(new FormData(form), form);
      if (reponse) zone.dire(reponse);
    } catch (erreur) {
      zone.dire(message(erreur), true);
    }
    bouton.disabled = false;
  });
  return form;
}

export function champ(nom, libelle, attrs = {}, aide) {
  const { valeur, lignes, ...reste } = attrs;
  const saisie = lignes
    ? h('textarea', { id: `c-${nom}`, name: nom, rows: lignes, ...reste }, valeur || '')
    : h('input', { id: `c-${nom}`, name: nom, type: 'text', value: valeur ?? '', ...reste });
  return h('div', {}, h('label', { for: `c-${nom}` }, libelle), saisie, aide && h('p', { class: 'aide' }, aide));
}

export const selecteur = (nom, libelle, options, valeur, attrs = {}) => h('div', {},
  h('label', { for: `c-${nom}` }, libelle),
  h('select', { id: `c-${nom}`, name: nom, ...attrs },
    options.map(([v, texte]) => h('option', { value: v, selected: String(v) === String(valeur ?? '') }, texte))));

export const coche = (nom, libelle, attrs = {}) => h('div', { class: 'case' },
  h('input', { id: `c-${nom}`, name: nom, type: 'checkbox', ...attrs }),
  h('label', { for: `c-${nom}` }, libelle));

export const choix = (legende, nom, options, choisis) => h('fieldset', { class: 'choix' },
  h('legend', {}, legende),
  options.map((o) => h('label', {},
    h('input', { type: 'checkbox', name: nom, value: o.id, checked: choisis.includes(o.id) }),
    h('span', {}, o.name))));

export const panneau = (titre, ...contenu) => h('div', { class: 'panneau' }, titre && h('h2', {}, titre), ...contenu);
export const vide = (texte) => h('p', { class: 'vide' }, texte);

// Bouton à deux temps pour tout ce qui engage : le premier clic demande confirmation.
export function action(libelle, faire, { discret = false, confirmer = true, zone } = {}) {
  let arme = !confirmer;
  const b = h('button', { type: 'button', class: `btn btn-sm${discret ? ' btn-outline' : ''}` }, libelle);
  b.addEventListener('click', async () => {
    if (!arme) {
      arme = true;
      b.textContent = `Confirmer : ${libelle.toLowerCase()}`;
      return;
    }
    b.disabled = true;
    try { await faire(); } catch (erreur) { zone?.dire(message(erreur), true); }
    b.disabled = false;
  });
  return b;
}

export function enregistrer(contenu, nom, type) {
  const url = URL.createObjectURL(new Blob([contenu], { type }));
  h('a', { href: url, download: nom }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Fichier d'agenda : ouvre l'échéance dans le calendrier du téléphone ou de l'ordinateur.
export function agenda(titre, debut, { lieu = '', journee = false } = {}) {
  const net = (t) => String(t).replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');
  const horodatage = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const quand = journee
    ? `DTSTART;VALUE=DATE:${String(debut).slice(0, 10).replace(/-/g, '')}`
    : `DTSTART:${horodatage(new Date(debut))}\r\nDURATION:PT2H`;
  enregistrer(['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//KSN//Espace Adherent//FR', 'BEGIN:VEVENT',
    `UID:${crypto.randomUUID()}@reseau-ksn.fr`, `DTSTAMP:${horodatage(new Date())}`, quand,
    `SUMMARY:${net(titre)}`, `LOCATION:${net(lieu)}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n'),
  'ksn-agenda.ics', 'text/calendar');
}

export const lienSur = (url, texte) => (/^https:\/\//.test(url || '')
  ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, texte) : null);

export const reserve = (quoi) => panneau('Réservé aux adhérents',
  h('p', {}, `${quoi} fait partie de l’adhésion.`),
  h('a', { class: 'btn', href: '#/adhesion' }, 'Voir mon adhésion'));
