// Ce que l'adhésion ouvre au quotidien : subventions, ressources, événements.
import {
  h, ok, jour, instant, aujourdhui, selecteur, champ, panneau, vide, action, zoneMessage,
  agenda, lienSur, reserve, message,
} from './outils.js';

export const SUIVI = [
  ['', 'Je ne suis pas ce dispositif'], ['a_etudier', 'À étudier'], ['eligibilite', 'Éligibilité à vérifier'],
  ['preparation', 'Dossier en préparation'], ['depose', 'Dossier déposé'], ['attente', 'En attente de réponse'],
  ['accorde', 'Accordé'], ['refuse', 'Refusé'],
];
const joursAvant = (date) => Math.round((new Date(String(date).slice(0, 10)) - new Date(aujourdhui())) / 864e5);
const echeance = (g) => {
  if (!g.deadline) return 'Sans date limite annoncée';
  const n = joursAvant(g.deadline);
  return n < 0 ? `Clos depuis le ${jour(g.deadline)}`
    : `Date limite : ${jour(g.deadline)} (${n === 0 ? 'aujourd’hui' : `dans ${n} jour${n > 1 ? 's' : ''}`})`;
};

// ---------------------------------------------------------------- subventions et agenda des aides

export async function subventions(ctx) {
  const titre = h('h1', {}, 'Subventions et aides');
  if (!ctx.membre && !ctx.editorial) return [titre, reserve('Le calendrier des subventions et appels à projets')];
  const { client } = ctx;
  const toutes = ok(await client.from('grants').select('*').eq('published', true).order('deadline'));
  const suivi = ok(await client.from('grant_tracking').select('*').eq('user_id', ctx.moi()));
  const ouvertes = toutes.filter((g) => !g.deadline || joursAvant(g.deadline) >= 0);
  const closes = toutes.filter((g) => g.deadline && joursAvant(g.deadline) < 0);
  const datees = ouvertes.filter((g) => g.deadline);

  const detail = (g) => {
    const zone = zoneMessage();
    const menu = selecteur(`suivi-${g.id}`, 'Mon suivi', SUIVI, suivi.find((s) => s.grant_id === g.id)?.status || '');
    menu.querySelector('select').addEventListener('change', async (e) => {
      try {
        ok(e.target.value
          ? await client.from('grant_tracking').upsert({ user_id: ctx.moi(), grant_id: g.id, status: e.target.value })
          : await client.from('grant_tracking').delete().eq('user_id', ctx.moi()).eq('grant_id', g.id));
        zone.dire('Suivi enregistré.');
      } catch (erreur) { zone.dire(message(erreur), true); }
    });
    const rubrique = (nom, v) => v && [h('h3', {}, nom), h('p', { class: 'texte' }, v)];
    return h('div', { class: 'panneau', id: `aide-${g.id}` },
      h('h2', {}, g.title),
      h('p', {}, h('strong', {}, g.funder), g.amount && ` · ${g.amount}`),
      h('p', {}, h('span', { class: 'badge' }, echeance(g))),
      g.description && h('p', { class: 'texte' }, g.description),
      h('details', {}, h('summary', {}, 'Conditions et pièces à fournir'),
        rubrique('Pour qui', g.beneficiaries),
        rubrique('Territoires', g.territories),
        rubrique('Conditions', g.conditions),
        rubrique('Pièces à fournir', g.documents),
        g.opens_on && h('p', {}, `Ouverture : ${jour(g.opens_on)}`)),
      h('p', { class: 'liens' }, lienSur(g.url, 'Site officiel'),
        h('span', { class: 'aide' }, `Vérifié le ${jour(g.checked_on)}`)),
      h('div', { class: 'ksn-form' }, menu), zone);
  };

  return [
    titre,
    h('p', { class: 'aide' }, 'Vérifiez toujours les conditions sur le site officiel avant de déposer un dossier.'),
    panneau('Agenda des échéances',
      datees.length === 0 && vide('Aucune échéance à venir pour le moment.'),
      datees.map((g) => h('div', { class: 'ligne' },
        h('span', {}, h('strong', {}, jour(g.deadline)), ' · ', g.title,
          joursAvant(g.deadline) <= 14 && h('span', { class: 'badge' }, 'Bientôt')),
        h('button', { type: 'button', class: 'discret', onclick: () => agenda(`Date limite : ${g.title}`, g.deadline, { journee: true }) }, 'Ajouter à mon agenda')))),
    ouvertes.map(detail),
    closes.length > 0 && h('details', {}, h('summary', {}, `Appels clos (${closes.length})`), closes.map(detail)),
  ];
}

// ---------------------------------------------------------------- ressources

export async function ressources(ctx) {
  const titre = h('h1', {}, 'Ressources');
  if (!ctx.membre && !ctx.editorial) return [titre, reserve('La bibliothèque de fiches pratiques et de modèles')];
  const { client } = ctx;
  const toutes = ok(await client.from('resources').select('*').eq('published', true).order('updated_on', { ascending: false }));
  const categories = [...new Set(toutes.map((r) => r.category))].sort();
  const liste = h('div', {});
  const zone = zoneMessage();

  const ouvrir = (r) => action('Ouvrir le document', async () => {
    const { signedUrl } = ok(await client.storage.from('ressources').createSignedUrl(r.file_path, 120, { download: true }));
    location.assign(signedUrl);
  }, { confirmer: false, discret: true, zone });

  const filtres = h('form', { class: 'ksn-form filtres', onsubmit: (e) => e.preventDefault() },
    champ('recherche', 'Rechercher', { type: 'search' }),
    selecteur('categorie', 'Catégorie', [['', 'Toutes'], ...categories.map((c) => [c, c])]));
  const montrer = () => {
    const q = filtres.elements.recherche.value.toLowerCase();
    const c = filtres.elements.categorie.value;
    const trouvees = toutes.filter((r) => (!c || r.category === c) && `${r.title} ${r.description || ''}`.toLowerCase().includes(q));
    liste.replaceChildren(...(trouvees.length ? trouvees.map((r) => panneau(null,
      h('p', {}, h('strong', {}, r.title), h('span', { class: 'badge' }, r.kind)),
      r.description && h('p', { class: 'texte' }, r.description),
      h('p', { class: 'aide' }, [r.category, r.author, r.version && `version ${r.version}`, `mis à jour le ${jour(r.updated_on)}`].filter(Boolean).join(' · ')),
      h('div', { class: 'actions' }, r.file_path && ouvrir(r), lienSur(r.url, 'Consulter en ligne'))))
      : [panneau(null, vide(toutes.length ? 'Rien ne correspond à cette recherche.' : 'Aucun document pour le moment. Les premiers arrivent bientôt.'))]));
  };
  filtres.addEventListener('input', montrer);
  montrer();
  return [titre, toutes.length > 0 && panneau(null, filtres), zone, liste,
    h('p', { class: 'aide' }, 'Les modèles de contrats sont des bases de travail : faites relire un contrat important.')];
}

// ---------------------------------------------------------------- événements

export async function evenements(ctx) {
  const { client } = ctx;
  const tous = ok(await client.from('events').select('*').eq('published', true).order('starts_at'));
  const miennes = ok(await client.from('event_registrations').select('*').eq('user_id', ctx.moi()));
  const prises = ok(await client.rpc('event_places')) || [];
  const zone = zoneMessage();
  const aVenir = tous.filter((e) => new Date(e.starts_at) >= new Date());
  const passes = tous.filter((e) => new Date(e.starts_at) < new Date()).reverse();
  const refaire = (faire) => async () => { ok(await faire()); ctx.afficher(); };

  const carte = (e, passe) => {
    const mienne = miennes.find((r) => r.event_id === e.id);
    const restantes = e.capacity && e.capacity - Number(prises.find((p) => p.event_id === e.id)?.taken || 0);
    return panneau(e.title,
      h('p', {}, h('span', { class: 'badge' }, e.kind),
        mienne && h('span', { class: 'badge' }, mienne.status === 'inscrit' ? 'Vous êtes inscrit·e' : 'Liste d’attente')),
      h('p', {}, h('strong', {}, instant(e.starts_at, e.tz)), ` · heure de ${e.tz.split('/')[1].replace('_', ' ')}`,
        e.place && [h('br'), e.place]),
      e.description && h('p', { class: 'texte' }, e.description),
      e.speakers && h('p', {}, `Intervenants : ${e.speakers}`),
      e.program && h('details', {}, h('summary', {}, 'Programme'), h('p', { class: 'texte' }, e.program)),
      e.conditions && h('p', { class: 'aide' }, e.conditions),
      !passe && e.capacity && h('p', { class: 'aide' }, restantes > 0 ? `${restantes} place(s) restante(s)` : 'Complet : inscription en liste d’attente.'),
      !passe && h('div', { class: 'actions' },
        mienne ? action('Annuler mon inscription', refaire(() => client.from('event_registrations').delete().eq('event_id', e.id).eq('user_id', ctx.moi())), { discret: true, zone })
          : ctx.membre && action('Je participe', refaire(() => client.rpc('register_event', { p_event: e.id })), { confirmer: false, zone }),
        lienSur(e.url, 'Billetterie'),
        h('button', { type: 'button', class: 'discret', onclick: () => agenda(e.title, e.starts_at, { lieu: e.place || '' }) }, 'Ajouter à mon agenda')));
  };

  return [
    h('h1', {}, 'Événements'),
    zone,
    aVenir.length ? aVenir.map((e) => carte(e, false)) : panneau(null, vide('Aucun événement annoncé pour le moment.')),
    passes.length > 0 && h('details', {}, h('summary', {}, `Événements passés (${passes.length})`), passes.map((e) => carte(e, true))),
  ];
}
