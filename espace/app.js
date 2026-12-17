// Espace Adhérent KSN. Le client Supabase est fourni de l'extérieur, ce qui permet de
// jouer les mêmes écrans contre une base de test (tests/espace.html).

import {
  OUVERTES, STATUTS, h, ok, jour, instant, aujourdhui, euros, liste, enCours, refus, message,
  zoneMessage, formulaire, champ, coche, choix, panneau, action, enregistrer,
} from './outils.js';
import { annuaire, messages, forum, sujet } from './reseau.js';
import { subventions, ressources, evenements } from './vie.js';
import { contenus, peutSaisir } from './saisie.js';

const HELLOASSO = 'https://www.helloasso.com/associations/ksn-karibbean-sound-nation/adhesions/adhesion-ksn';

// ---------------------------------------------------------------- application

export function demarrer(client, racine, { retour = `${location.origin}/espace/` } = {}) {
  let session = null;
  let tour = 0;

  const moi = () => session.user.id;
  const aller = (route) => { if (location.hash === route) afficher(); else location.hash = route; };

  // ---------- données

  async function maFiche() {
    return ok(await client.from('profiles').select('*').eq('owner_id', moi()).eq('kind', 'person').maybeSingle());
  }
  async function mesAdhesions() {
    return ok(await client.from('memberships').select('*').eq('user_id', moi()).order('created_at', { ascending: false }));
  }
  async function listesDe(fiche) {
    if (!fiche) return { territoires: [], domaines: [], metiers: [], details: null };
    const lire = async (table, colonne) => ok(await client.from(table).select('*').eq('profile_id', fiche.id)).map((l) => l[colonne]);
    return {
      territoires: await lire('profile_territories', 'territory_id'),
      domaines: await lire('profile_sectors', 'sector_id'),
      metiers: await lire('profile_professions', 'profession_id'),
      details: ok(await client.from('profile_details').select('*').eq('profile_id', fiche.id).maybeSingle()),
    };
  }
  const referentiel = async (table) => ok(await client.from(table).select('*').eq('active', true).order('position'));

  // ---------- écrans sans compte

  const connexion = () => panneau('Se connecter',
    formulaire('Se connecter', async (f) => {
      ok(await client.auth.signInWithPassword({ email: f.get('email').trim(), password: f.get('mdp') }));
    },
    champ('email', 'E-mail', { type: 'email', autocomplete: 'email', required: true }),
    champ('mdp', 'Mot de passe', { type: 'password', autocomplete: 'current-password', required: true })),
    h('p', { class: 'liens' }, h('a', { href: '#/inscription' }, 'Créer un compte'),
      h('a', { href: '#/oubli' }, 'Mot de passe oublié')));

  const inscription = () => panneau('Créer un compte',
    h('p', {}, 'Le compte est gratuit. Il permet de gérer votre fiche et, si vous le souhaitez, de demander une adhésion.'),
    formulaire('Créer mon compte', async (f, form) => {
      ok(await client.auth.signUp({
        email: f.get('email').trim(), password: f.get('mdp'), options: { emailRedirectTo: retour },
      }));
      form.reset();
      return 'Si cette adresse n’a pas encore de compte, un e-mail de confirmation vient d’y partir.';
    },
    champ('email', 'E-mail', { type: 'email', autocomplete: 'email', required: true },
      'Utilisez la même adresse pour payer votre cotisation sur HelloAsso.'),
    champ('mdp', 'Mot de passe (8 caractères au moins)', { type: 'password', autocomplete: 'new-password', minlength: 8, required: true }),
    coche('accord', ['J’accepte que KSN conserve ces informations pour gérer mon compte (',
      h('a', { href: '/mentions-legales.html' }, 'données personnelles'), ').'], { required: true })),
    h('p', { class: 'liens' }, h('a', { href: '#/connexion' }, 'J’ai déjà un compte')));

  const oubli = () => panneau('Mot de passe oublié',
    formulaire('Recevoir le lien', async (f) => {
      ok(await client.auth.resetPasswordForEmail(f.get('email').trim(), { redirectTo: retour }));
      return 'Si un compte existe, le lien vient de partir.';
    }, champ('email', 'E-mail', { type: 'email', autocomplete: 'email', required: true })),
    h('p', { class: 'liens' }, h('a', { href: '#/connexion' }, 'Retour à la connexion')));

  const nouveauMotDePasse = () => formulaire('Changer le mot de passe', async (f, form) => {
    ok(await client.auth.updateUser({ password: f.get('nouveau') }));
    form.reset();
    return 'Mot de passe modifié.';
  }, champ('nouveau', 'Nouveau mot de passe', { type: 'password', autocomplete: 'new-password', minlength: 8, required: true }));

  // ---------- tableau de bord

  async function accueil(ctx) {
    const fiche = await maFiche();
    const adhesions = await mesAdhesions();
    const { territoires, domaines, metiers, details } = await listesDe(fiche);
    const active = adhesions.find(enCours);
    const demande = adhesions.find((a) => OUVERTES.includes(a.status));
    const badges = fiche ? ok(await client.rpc('profile_badges', { p_profile: fiche.id })) || [] : [];
    const remplis = fiche ? [fiche.full_name, fiche.headline, fiche.commune, territoires.length,
      domaines.length, metiers.length, details?.bio, details?.skills?.length].filter(Boolean).length : 0;
    const completion = Math.round((remplis / 8) * 100);

    const etapes = [
      ['Compte créé', true, null],
      ['Fiche professionnelle remplie', !!fiche, '#/fiche'],
      ['Adhésion demandée (facultatif)', !!(active || demande), '#/adhesion'],
      ['Adhésion active', !!active, '#/adhesion'],
    ];
    const prenom = fiche?.full_name.split(' ')[0];

    const nouvelles = (ok(await client.rpc('my_conversations')) || []).filter((c) => c.unread).length;
    const prochain = ok(await client.from('events').select('*').eq('published', true).order('starts_at'))
      .find((e) => new Date(e.starts_at) >= new Date());
    const aide = ctx.membre ? ok(await client.from('grants').select('*').eq('published', true).order('deadline'))
      .find((g) => g.deadline && String(g.deadline).slice(0, 10) >= aujourdhui()) : null;
    const tuile = (route, nom, texte) => h('a', { class: 'panneau tuile', href: route },
      h('strong', {}, nom), h('span', {}, texte));

    return [
      h('h1', {}, prenom ? `Bonjour ${prenom}` : 'Bienvenue'),
      !active && !demande && panneau('Vous avez déjà adhéré ?',
        h('p', {}, 'Créez votre fiche, puis envoyez la demande avec votre formule : l’équipe retrouve votre paiement et ouvre votre accès. Ne payez pas une seconde fois.')),
      !active && panneau('Votre parcours', h('ol', { class: 'etapes' }, etapes.map(([nom, faite, route]) =>
        h('li', { class: faite ? 'faite' : null },
          h('span', {}, nom), faite ? h('span', { class: 'etat' }, 'Fait') : route && h('a', { href: route }, 'Continuer'))))),
      h('div', { class: 'cartes' },
        tuile('#/messages', 'Messagerie', nouvelles ? `${nouvelles} conversation(s) à lire` : 'Écrire aux professionnels du réseau'),
        tuile('#/subventions', 'Subventions et aides', aide ? `Prochaine échéance : ${jour(aide.deadline)}, ${aide.title}` : 'Appels à projets et échéances'),
        tuile('#/ressources', 'Ressources', 'Fiches pratiques et modèles de contrats'),
        tuile('#/evenements', 'Événements', prochain ? `${prochain.title}, ${instant(prochain.starts_at, prochain.tz)}` : 'Talks, ateliers, soirées adhérents'),
        tuile('#/annuaire', 'Annuaire', 'Trouver un métier, un territoire'),
        tuile('#/forum', 'Forum', 'Questions et entraide entre membres')),
      h('div', { class: 'cartes' },
        panneau('Mon adhésion',
          h('p', {}, active ? `Active jusqu’au ${jour(active.ends_on)}.`
            : demande ? `${STATUTS[demande.status]}.`
              : adhesions.length ? 'Pas d’adhésion en cours.' : 'Vous n’avez pas encore d’adhésion.'),
          badges.length > 0 && h('p', { class: 'badges' }, badges.map((b) => h('span', { class: 'badge' }, b))),
          h('a', { class: 'btn btn-sm', href: '#/adhesion' }, active ? 'Voir' : demande ? 'Suivre' : 'Adhérer')),
        panneau('Ma fiche',
          h('p', {}, !fiche ? 'Pas encore de fiche.'
            : fiche.status === 'published' ? 'Validée par l’équipe.'
              : fiche.status === 'hidden' ? 'Masquée par l’équipe.' : 'En cours de vérification par l’équipe.'),
          fiche && h('p', {}, `Complétée à ${completion} %.`),
          fiche && h('progress', { max: 100, value: completion, 'aria-label': 'Complétion de la fiche' }),
          h('a', { class: 'btn btn-sm', href: '#/fiche' }, fiche ? 'Modifier' : 'Créer ma fiche'))),
    ];
  }

  // ---------- ma fiche

  async function ficheVue() {
    const fiche = await maFiche();
    const actuel = await listesDe(fiche);
    const [territoires, domaines, metiers] = [
      await referentiel('territories'), await referentiel('sectors'), await referentiel('professions')];
    const d = actuel.details || {};

    const form = formulaire('Enregistrer', async (f) => {
      const publics = {
        full_name: f.get('nom').trim(),
        stage_name: f.get('scene').trim() || null,
        headline: f.get('role').trim() || null,
        commune: f.get('commune').trim() || null,
      };
      let id = fiche?.id;
      if (id) ok(await client.from('profiles').update(publics).eq('id', id));
      else {
        id = ok(await client.from('profiles').insert({ ...publics, owner_id: moi() }).select('id').single()).id;
      }
      ok(await client.from('profile_details').upsert({
        profile_id: id,
        bio: f.get('bio').trim() || null,
        skills: liste(f.get('competences')),
        genres: liste(f.get('genres')),
        languages: liste(f.get('langues')),
        links: f.get('liens').split('\n').map((x) => x.trim()).filter((x) => /^https:\/\//.test(x)),
        available: f.get('disponible') === 'on',
      }));
      for (const [table, colonne, nom] of [
        ['profile_territories', 'territory_id', 'territoire'],
        ['profile_sectors', 'sector_id', 'domaine'],
        ['profile_professions', 'profession_id', 'metier']]) {
        ok(await client.from(table).delete().eq('profile_id', id));
        const lignes = f.getAll(nom).map((v) => ({ profile_id: id, [colonne]: Number(v) }));
        if (lignes.length) ok(await client.from(table).insert(lignes));
      }
      if (!fiche) { aller('#/'); return ''; }
      return 'Fiche enregistrée.';
    },
    h('h2', {}, 'Visible de tous'),
    h('p', { class: 'aide' }, 'Pas d’e-mail, de téléphone ni de lien dans ces champs : la mise en relation passe par KSN.'),
    champ('nom', 'Prénom et nom *', { valeur: fiche?.full_name, required: true, minlength: 2, maxlength: 120, autocomplete: 'name' }),
    champ('scene', 'Nom d’artiste ou de structure', { valeur: fiche?.stage_name, maxlength: 120 }),
    champ('role', 'Ce que vous faites, en une phrase', { valeur: fiche?.headline, maxlength: 400 }),
    champ('commune', 'Commune', { valeur: fiche?.commune, maxlength: 80 }),
    choix('Territoires', 'territoire', territoires, actuel.territoires),
    choix('Domaines d’activité', 'domaine', domaines, actuel.domaines),
    choix('Métiers', 'metier', metiers, actuel.metiers),
    h('h2', {}, 'Réservé aux adhérents'),
    champ('bio', 'Présentation', { valeur: d.bio, lignes: 6, maxlength: 3000 }),
    champ('competences', 'Compétences, séparées par des virgules', { valeur: d.skills?.join(', ') }),
    champ('genres', 'Genres musicaux, séparés par des virgules', { valeur: d.genres?.join(', ') }),
    champ('langues', 'Langues parlées, séparées par des virgules', { valeur: d.languages?.join(', ') }),
    champ('liens', 'Liens professionnels, un par ligne', { valeur: d.links?.join('\n'), lignes: 3 }, 'Adresses commençant par https://'),
    coche('disponible', 'Je suis disponible pour des collaborations', { checked: !!d.available }));

    return [
      h('h1', {}, 'Ma fiche'),
      !fiche && panneau(null, h('p', {}, 'Vous figurez déjà dans l’annuaire KSN ? Remplissez la fiche avec le même nom : l’équipe réunira les deux.')),
      panneau(null, form),
    ];
  }

  // ---------- mon adhésion

  async function adhesionVue() {
    const fiche = await maFiche();
    const adhesions = await mesAdhesions();
    const formules = await referentiel_formules();
    const offres = ok(await client.rpc('launch_offers_on_sale')) || [];
    const active = adhesions.find(enCours);
    const demande = adhesions.find((a) => OUVERTES.includes(a.status));
    const nomDe = (a) => formules.find((f) => f.id === a.plan_id)?.name || 'Adhésion';
    const fin = active && String(active.ends_on).slice(0, 10);
    const bientot = fin && (new Date(fin) - new Date(aujourdhui())) / 864e5 <= 30;

    const suivi = demande && panneau(`${nomDe(demande)} · ${STATUTS[demande.status]}`,
      demande.status === 'demande' && h('p', {}, 'Votre demande est reçue. L’équipe la valide sous 14 jours. Rien à payer pour le moment.'),
      demande.status === 'attente_paiement' && [
        h('p', {}, `Votre demande est validée. Réglez ${euros(demande.amount_cents)} sur HelloAsso avec l’adresse ${session.user.email}. Votre accès est activé sous 72 h après le paiement.`),
        h('a', { class: 'btn', href: HELLOASSO, target: '_blank', rel: 'noopener' }, 'Payer ma cotisation')],
      demande.status === 'payee_attente_validation' && h('p', {}, 'Votre paiement est reçu. L’équipe termine la validation.'),
      formules.find((f) => f.id === demande.plan_id)?.needs_proof
        && h('p', {}, 'Envoyez votre carte étudiante ou votre certificat de scolarité à contact@reseau-ksn.fr.'));

    let demander = null;
    if (!demande && (!active || bientot)) {
      if (!fiche) {
        demander = panneau('Adhérer', h('p', {}, 'Créez d’abord votre fiche : l’équipe doit savoir qui demande.'),
          h('a', { class: 'btn btn-sm', href: '#/fiche' }, 'Créer ma fiche'));
      } else {
        const ecole = champ('ecole', 'Établissement ou formation *', {});
        const lancement = offres[0] && coche('lancement', `Avec le statut ${offres[0].name} (jusqu’au ${jour(offres[0].ends_on)})`, { checked: true });
        const form = formulaire('Envoyer ma demande', async (f) => {
          const code = f.get('formule');
          ok(await client.rpc('request_membership', {
            p_plan: code,
            p_launch: f.get('lancement') === 'on' && !!offres[0]?.plan_codes.includes(code),
            p_school: f.get('ecole') || null,
          }));
          aller('#/adhesion');
        },
        h('fieldset', { class: 'formules' }, h('legend', {}, 'Formule'),
          formules.filter((p) => p.active).map((p, i) => h('label', {},
            h('input', { type: 'radio', name: 'formule', value: p.code, checked: i === 0 }),
            h('span', {}, h('strong', {}, `${p.name} · ${euros(p.price_cents)} pour ${p.duration_months} mois`),
              h('details', {}, h('summary', {}, 'Voir les avantages'),
                h('ul', {}, p.benefits.map((b) => h('li', {}, b.label,
                  b.status === 'a_venir' && h('em', {}, ' (à venir)'))))))))),
        ecole, lancement);
        const ajuster = () => {
          const p = formules.find((x) => x.code === form.elements.formule.value);
          ecole.hidden = !p?.needs_school;
          ecole.querySelector('input').required = !!p?.needs_school;
          if (lancement) lancement.hidden = !offres[0].plan_codes.includes(p?.code);
        };
        form.addEventListener('change', ajuster);
        ajuster();
        demander = panneau(active ? 'Renouveler' : 'Adhérer', form);
      }
    }

    return [
      h('h1', {}, 'Mon adhésion'),
      active && panneau(`${nomDe(active)} · Active`,
        h('p', {}, `Du ${jour(active.starts_on)} au ${jour(active.ends_on)}.`)),
      suivi,
      demander,
      adhesions.length > 0 && panneau('Historique', h('ul', { class: 'historique' }, adhesions.map((a) =>
        h('li', {}, `${nomDe(a)} · ${a.status === 'active' && !enCours(a) && String(a.ends_on).slice(0, 10) < aujourdhui() ? 'Expirée' : STATUTS[a.status]}`,
          a.ends_on && ` · jusqu’au ${jour(a.ends_on)}`)))),
    ];
  }

  const referentiel_formules = async () => ok(await client.from('membership_plans').select('*').order('position'));

  // ---------- paramètres

  function parametres() {
    const zone = zoneMessage();
    return [
      h('h1', {}, 'Paramètres'),
      panneau('Mot de passe', nouveauMotDePasse()),
      panneau('Mes données',
        h('p', {}, 'Téléchargez tout ce que l’Espace Adhérent conserve à votre sujet.'),
        action('Télécharger mes données', async () => {
          const donnees = ok(await client.rpc('export_my_data'));
          enregistrer(JSON.stringify(donnees, null, 2), 'mes-donnees-ksn.json', 'application/json');
        }, { confirmer: false, discret: true, zone }), zone),
      panneau('Supprimer mon compte',
        h('p', {}, 'Votre fiche et vos accès seront effacés. Les paiements restent dans la comptabilité de l’association, sans lien avec votre compte. C’est définitif.'),
        formulaire('Supprimer définitivement', async (f) => {
          if (f.get('mot') !== 'SUPPRIMER') throw refus('Écrivez SUPPRIMER pour confirmer.');
          ok(await client.rpc('delete_my_account'));
          await client.auth.signOut({ scope: 'local' });
        }, champ('mot', 'Écrivez SUPPRIMER', { required: true, autocomplete: 'off' }))),
    ];
  }

  // ---------- gestion (équipe)

  async function gestion() {
    const file = ok(await client.rpc('admin_queue'));
    const zone = zoneMessage();
    const faire = (nom, args) => async () => { ok(await client.rpc(nom, args)); afficher(); };
    const publier = (id, status) => async () => { ok(await client.from('profiles').update({ status }).eq('id', id)); afficher(); };

    const inviter = async (f, form) => {
      const prenom = String(f.get('inv-prenom') || '').trim();
      const email = String(f.get('inv-email') || '').trim();
      const { data } = await client.auth.getSession();
      const r = await fetch('/api/invitation', {
        method: 'POST',
        headers: { 'content-type': 'application/json', Authorization: `Bearer ${data.session?.access_token || ''}` },
        body: JSON.stringify({ prenom, email }),
      }).catch(() => null);
      if (!r || !r.ok) {
        throw refus(!r ? 'Pas de connexion au serveur. Réessayez.'
          : r.status === 403 || r.status === 401 ? 'Réservé à l’équipe adhésions.'
          : r.status === 400 ? 'Vérifiez le prénom et l’adresse e-mail.'
          : 'L’envoi a échoué. Réessayez dans un instant.');
      }
      form.reset();
      return `Invitation envoyée à ${email}.`;
    };

    return [
      h('h1', {}, 'Gestion'),
      zone,
      panneau('Inviter un nouvel adhérent',
        h('p', { class: 'aide' }, 'Une fois le paiement vérifié sur HelloAsso, envoyez à la personne le mail qui l’invite à créer son compte. Utilisez l’adresse e-mail du paiement : c’est elle qui rattache l’adhésion au compte.'),
        formulaire('Envoyer l’invitation', inviter,
          champ('inv-prenom', 'Prénom', { required: true, autocomplete: 'off' }),
          champ('inv-email', 'Adresse e-mail du paiement HelloAsso', { type: 'email', required: true, autocomplete: 'off' }))),
      panneau(`Demandes d’adhésion (${file.adhesions.length})`,
        h('p', { class: 'aide' }, 'Valider n’envoie pas encore d’e-mail : prévenez la personne, ou ajoutez-la à la liste Brevo « Adhérents validés ».'),
        file.adhesions.map((a) => h('div', { class: 'dossier' },
          h('p', {}, h('strong', {}, a.nom || a.email), h('br'), a.email, h('br'),
            `${a.formule}${a.lancement ? ' · offre de lancement' : ''}${a.montant ? ` · ${euros(a.montant)}` : ''}`, h('br'),
            STATUTS[a.statut], a.ecole && ` · ${a.ecole}`),
          !(a.justificatif_requis && !a.justificatif_ok) && formulaire('Déjà payé : activer à cette date', async (f) => {
            ok(await client.rpc('admin_activate_from', { p_id: a.id, p_paid_on: f.get(`paye-${a.id}`) }));
            afficher();
          }, champ(`paye-${a.id}`, 'Payé avant l’ouverture de l’espace, le', { type: 'date', required: true, max: aujourdhui() })),
          h('div', { class: 'actions' },
            a.justificatif_requis && !a.justificatif_ok
              ? action('Justificatif vérifié', faire('admin_confirm_proof', { p_membership: a.id }), { zone })
              : [
                a.statut === 'demande' && action('Valider la demande', faire('admin_validate_membership', { p_id: a.id }), { zone }),
                a.statut === 'payee_attente_validation'
                  ? action('Valider et activer', faire('admin_validate_membership', { p_id: a.id }), { zone })
                  : action('Paiement reçu : activer', faire('admin_validate_membership', { p_id: a.id, p_paid_elsewhere: true }), { zone, discret: a.statut === 'demande' })],
            action('Annuler', faire('admin_set_membership_status', { p_id: a.id, p_status: 'annulee', p_reason: 'depuis la gestion' }), { zone, discret: true }))))),
      panneau(`Fiches à vérifier (${file.fiches.length})`,
        file.fiches.map((f) => h('div', { class: 'dossier' },
          h('p', {}, h('strong', {}, f.nom), h('br'), f.email, f.role && [h('br'), f.role],
            f.doublon && [h('br'), h('em', {}, 'Ce nom figure déjà dans l’annuaire.')]),
          h('div', { class: 'actions' },
            f.doublon && action('Réunir les deux fiches', faire('admin_merge_profile', { p_new: f.id, p_existing: f.doublon }), { zone }),
            action('Publier', publier(f.id, 'published'), { zone, discret: !!f.doublon }),
            action('Masquer', publier(f.id, 'hidden'), { zone, discret: true }))))),
    ];
  }

  // ---------- routage

  const VISITEUR = { '#/connexion': connexion, '#/inscription': inscription, '#/oubli': oubli };
  // [écran, nom dans le menu (rien = pas d'entrée), entrée mise en avant, réservé à]
  const ROUTES = {
    '': [accueil, 'Accueil'],
    annuaire: [annuaire, 'Annuaire'],
    messages: [messages, 'Messagerie'],
    forum: [forum, 'Forum'],
    sujet: [sujet, null, 'forum'],
    subventions: [subventions, 'Subventions'],
    ressources: [ressources, 'Ressources'],
    evenements: [evenements, 'Événements'],
    fiche: [ficheVue, 'Ma fiche'],
    adhesion: [adhesionVue, 'Mon adhésion'],
    parametres: [parametres, 'Paramètres'],
    gestion: [gestion, 'Gestion', null, (c) => c.equipe],
    contenus: [contenus, 'Contenus', null, (c) => peutSaisir(c.roles)],
  };

  async function afficher() {
    const moment = ++tour;
    const poser = (...contenu) => { if (moment === tour) racine.replaceChildren(...contenu.flat(2).filter(Boolean)); };
    if (!session) {
      poser(h('div', { class: 'entree' }, h('h1', {}, 'Espace Adhérent'), (VISITEUR[location.hash] || connexion)()));
      return;
    }
    try {
      const roles = ok(await client.from('admin_roles').select('role').eq('user_id', moi())).map((r) => r.role);
      const a = (...voulus) => roles.some((r) => r === 'super_admin' || voulus.includes(r));
      const ctx = {
        client, moi, aller, afficher, roles,
        membre: (await mesAdhesions()).some(enCours),
        equipe: a('adhesions'),
        moderation: a('moderateur'),
        editorial: a('editorial'),
      };
      ctx.acces = ctx.membre || ctx.moderation;

      let [nom = '', ...reste] = location.hash.replace(/^#\/?/, '').split('/');
      if (!ROUTES[nom] || (ROUTES[nom][3] && !ROUTES[nom][3](ctx))) nom = '';
      const [ecran, , parent] = ROUTES[nom];
      const courant = parent || nom;

      const menu = h('div', { class: 'menu', role: 'navigation', 'aria-label': 'Espace Adhérent' });
      const bascule = h('button', { type: 'button', class: 'bascule', 'aria-expanded': 'false' },
        `Menu · ${ROUTES[courant][1]}`);
      bascule.addEventListener('click', () => {
        bascule.setAttribute('aria-expanded', String(menu.classList.toggle('ouvert')));
      });
      menu.append(bascule, ...Object.entries(ROUTES)
        .filter(([, [, titre, , qui]]) => titre && (!qui || qui(ctx)))
        .map(([r, [, titre]]) => h('a', { href: `#/${r}`, 'aria-current': r === courant ? 'page' : null }, titre)),
      h('button', { type: 'button', class: 'sortie', onclick: () => client.auth.signOut() }, 'Se déconnecter'));

      const contenu = await ecran(ctx, ...reste);
      poser(h('div', { class: 'grille' }, menu, h('div', { class: 'contenu' }, contenu)));
    } catch (erreur) {
      poser(h('div', { class: 'entree' }, panneau('Impossible de charger la page',
        h('p', {}, message(erreur)), h('button', { type: 'button', class: 'btn btn-sm', onclick: afficher }, 'Réessayer'))));
    }
  }

  let connu = null;
  client.auth.onAuthStateChange((evenement, nouvelle) => {
    session = nouvelle;
    const id = nouvelle?.user?.id ?? null;
    if (evenement === 'PASSWORD_RECOVERY') location.hash = '#/parametres';
    if (id !== connu) {
      connu = id;
      if (!id) location.hash = '#/connexion';
      setTimeout(afficher, 0);   // jamais d'appel à Supabase depuis ce rappel
    }
  });
  window.addEventListener('hashchange', () => { afficher(); window.scrollTo(0, 0); });

  racine.replaceChildren(h('p', { class: 'attente' }, 'Chargement…'));
  client.auth.getSession().then(({ data }) => {
    session = data.session;
    connu = session?.user?.id ?? null;
    afficher();
  });
}
