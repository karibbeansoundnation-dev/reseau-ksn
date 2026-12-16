// Saisie des contenus par l'équipe : subventions, ressources, événements.
import {
  h, ok, jour, instant, aujourdhui, formulaire, champ, selecteur, coche, panneau, vide, action,
  zoneMessage, refus,
} from './outils.js';

const FUSEAUX = [['America/Martinique', 'Martinique'], ['America/Guadeloupe', 'Guadeloupe'],
  ['America/Cayenne', 'Guyane'], ['Europe/Paris', 'Paris']];

// L'heure saisie est celle du lieu de l'événement, pas celle de l'ordinateur de l'équipe.
const mur = (instantUtc, tz) => new Intl.DateTimeFormat('sv-SE', { timeZone: tz, dateStyle: 'short', timeStyle: 'short' })
  .format(new Date(instantUtc)).replace(' ', 'T');
export const versUtc = (saisie, tz) => {
  const suppose = new Date(`${saisie}:00Z`).getTime();
  return new Date(suppose - (new Date(`${mur(suppose, tz)}:00Z`).getTime() - suppose)).toISOString();
};

const lien = { type: 'url', pattern: 'https://.*', placeholder: 'https://' };

const TYPES = {
  subventions: {
    titre: 'Subventions', table: 'grants', role: 'editorial', tri: 'deadline',
    resume: (g) => `${g.funder} · ${g.deadline ? `limite ${jour(g.deadline)}` : 'sans date limite'}`,
    champs: (g) => [
      champ('title', 'Nom du dispositif *', { valeur: g.title, required: true }),
      champ('funder', 'Organisme *', { valeur: g.funder, required: true }),
      champ('description', 'Description', { valeur: g.description, lignes: 4 }),
      champ('amount', 'Montant', { valeur: g.amount, placeholder: 'Jusqu’à 5 000 €' }),
      champ('beneficiaries', 'Pour qui', { valeur: g.beneficiaries }),
      champ('territories', 'Territoires', { valeur: g.territories }),
      champ('conditions', 'Conditions', { valeur: g.conditions, lignes: 3 }),
      champ('documents', 'Pièces à fournir', { valeur: g.documents, lignes: 3 }),
      champ('opens_on', 'Ouverture', { type: 'date', valeur: g.opens_on?.slice(0, 10) }),
      champ('deadline', 'Date limite', { type: 'date', valeur: g.deadline?.slice(0, 10) }),
      champ('url', 'Page officielle', { ...lien, valeur: g.url }),
      champ('checked_on', 'Informations vérifiées le *', { type: 'date', required: true, valeur: g.checked_on?.slice(0, 10) || aujourdhui() }),
    ],
  },
  ressources: {
    titre: 'Ressources', table: 'resources', role: 'editorial', tri: 'updated_on',
    resume: (r) => `${r.category} · ${r.kind}`,
    champs: (r) => [
      champ('title', 'Titre *', { valeur: r.title, required: true }),
      champ('category', 'Catégorie *', { valeur: r.category, required: true, placeholder: 'Contrats, droits, financement…' }),
      selecteur('kind', 'Type', ['Fiche pratique', 'Modèle de contrat', 'Guide', 'Replay', 'Lien utile'].map((x) => [x, x]), r.kind),
      champ('description', 'Description', { valeur: r.description, lignes: 3 }),
      champ('author', 'Auteur ou source', { valeur: r.author }),
      champ('version', 'Version', { valeur: r.version }),
      champ('fichier', r.file_path ? 'Remplacer le fichier' : 'Fichier (10 Mo au plus)', { type: 'file', accept: '.pdf,.doc,.docx,.xls,.xlsx,.pptx,.png,.jpg,.jpeg' }),
      champ('url', 'Ou adresse en ligne', { ...lien, valeur: r.url }, 'Un fichier ou une adresse, au moins l’un des deux.'),
    ],
  },
  evenements: {
    titre: 'Événements', table: 'events', role: 'evenements', tri: 'starts_at',
    resume: (e) => `${e.kind} · ${instant(e.starts_at, e.tz)}`,
    champs: (e) => [
      champ('title', 'Titre *', { valeur: e.title, required: true }),
      champ('kind', 'Type *', { valeur: e.kind, required: true, placeholder: 'KSN Talk, atelier, soirée adhérents…' }),
      champ('starts_at', 'Date et heure *', { type: 'datetime-local', required: true, valeur: e.starts_at && mur(e.starts_at, e.tz) }),
      selecteur('tz', 'Heure de', FUSEAUX, e.tz),
      champ('place', 'Lieu ou lien de visioconférence', { valeur: e.place }),
      champ('territory', 'Territoire', { valeur: e.territory }),
      champ('description', 'Description', { valeur: e.description, lignes: 4 }),
      champ('speakers', 'Intervenants', { valeur: e.speakers }),
      champ('program', 'Programme', { valeur: e.program, lignes: 3 }),
      champ('capacity', 'Nombre de places', { type: 'number', min: 1, valeur: e.capacity }),
      champ('conditions', 'Tarif et conditions', { valeur: e.conditions }),
      champ('url', 'Billetterie', { ...lien, valeur: e.url }),
    ],
  },
};

export const peutSaisir = (roles) => Object.values(TYPES)
  .some((t) => roles.some((r) => [t.role, 'editorial', 'super_admin'].includes(r)));

export async function contenus(ctx, nom, id) {
  const permis = Object.entries(TYPES).filter(([, t]) => ctx.roles.some((r) => [t.role, 'editorial', 'super_admin'].includes(r)));
  const choisi = permis.find(([cle]) => cle === nom) || permis[0];
  if (!choisi) return [h('h1', {}, 'Contenus'), panneau(null, vide('Vous n’avez pas accès à la saisie des contenus.'))];
  const [cle, type] = choisi;
  const { client } = ctx;
  const lignes = ok(await client.from(type.table).select('*').order(type.tri, { ascending: false }));
  const courant = lignes.find((l) => l.id === id) || {};
  const zone = zoneMessage();
  const refaire = (faire) => async () => { ok(await faire()); ctx.aller(`#/contenus/${cle}`); };

  const form = formulaire(courant.id ? 'Enregistrer les changements' : 'Ajouter', async (f) => {
    const valeurs = {};
    for (const [k, v] of f.entries()) {
      if (k !== 'fichier' && k !== 'publier') valeurs[k] = String(v).trim() || null;
    }
    valeurs.published = f.get('publier') === 'on';
    if (cle === 'evenements') {
      valeurs.starts_at = versUtc(valeurs.starts_at, valeurs.tz);
      valeurs.capacity = valeurs.capacity ? Number(valeurs.capacity) : null;
    }
    if (cle === 'ressources') {
      valeurs.updated_on = aujourdhui();
      const fichier = f.get('fichier');
      if (fichier?.size) {
        const propre = fichier.name.normalize('NFD').replace(/[^\w.-]+/g, '-');
        valeurs.file_path = `${crypto.randomUUID()}/${propre}`;
        ok(await client.storage.from('ressources').upload(valeurs.file_path, fichier));
        if (courant.file_path) await client.storage.from('ressources').remove([courant.file_path]);
      } else if (!courant.file_path && !valeurs.url) {
        throw refus('Ajoutez un fichier ou une adresse en ligne.');
      }
    }
    ok(courant.id ? await client.from(type.table).update(valeurs).eq('id', courant.id)
      : await client.from(type.table).insert(valeurs));
    ctx.aller(`#/contenus/${cle}`);
  }, ...type.champs(courant), coche('publier', 'Visible par les adhérents', { checked: courant.id ? courant.published : true }));

  return [
    h('h1', {}, 'Contenus'),
    h('p', { class: 'onglets' }, permis.map(([c, t]) => h('a', { href: `#/contenus/${c}`, 'aria-current': c === cle ? 'page' : null }, t.titre))),
    zone,
    panneau(courant.id ? `Modifier : ${courant.title}` : 'Ajouter', form,
      courant.id && h('p', {}, h('a', { href: `#/contenus/${cle}` }, 'Annuler la modification'))),
    panneau(`En ligne et brouillons (${lignes.length})`,
      lignes.length === 0 && vide('Rien pour le moment.'),
      lignes.map((l) => h('div', { class: 'dossier' },
        h('p', {}, h('strong', {}, l.title), !l.published && h('span', { class: 'badge' }, 'Brouillon'), h('br'), type.resume(l)),
        h('div', { class: 'actions' },
          h('a', { class: 'btn btn-sm btn-outline', href: `#/contenus/${cle}/${l.id}` }, 'Modifier'),
          action('Supprimer', refaire(async () => {
            if (l.file_path) await client.storage.from('ressources').remove([l.file_path]);
            return client.from(type.table).delete().eq('id', l.id);
          }), { discret: true, zone }))))),
  ];
}
