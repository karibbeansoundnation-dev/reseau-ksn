// Joue le parcours complet en cliquant dans les écrans. window.essai() renvoie le résultat.
import { PGlite } from 'https://cdn.jsdelivr.net/npm/@electric-sql/pglite@0.3.2/dist/index.js';
import { fauxClient } from './faux-supabase.js';
import { demarrer } from '../espace/app.js';

const db = new PGlite();
const lire = (c) => fetch(c, { cache: 'no-store' }).then((r) => {
  if (!r.ok) throw new Error(`${c} : ${r.status}`);
  return r.text();
});
await db.exec(await lire('supabase_stub.sql'));
for (const m of ['0001_socle', '0002_messagerie', '0003_forum', '0004_compte',
  '0005_listes_et_formules', '0006_annuaire_existant', '0007_gestion', '0008_vie_des_membres', '0009_invitations']) {
  await db.exec(await lire(`../supabase/migrations/${m}.sql`));
}
const client = fauxClient(db);
window.db = db;   // pour préparer d'autres cas depuis la console
// ?demo : l'espace s'ouvre déjà connecté, avec des comptes fictifs, pour le visiter.
// Préparé avant l'affichage ; tout disparaît au rechargement de la page.
async function preparerDemo() {
  const compte = async (email, nom, role) => {
    await client.auth.signUp({ email, password: 'demo-locale' });
    await db.query('update auth.users set email_confirmed_at = now() where email = $1', [email]);
    await client.auth.signInWithPassword({ email, password: 'demo-locale' });
    const id = (await client.auth.getSession()).data.session.user.id;
    const { data } = await client.from('profiles')
      .insert({ owner_id: id, full_name: nom, headline: role }).select('id').single();
    return { id, fiche: data.id, email };
  };
  const adhesion = (c) => db.query(`insert into memberships (user_id, plan_id, status, starts_on, ends_on, amount_cents)
    select $1, id, 'active', current_date - 10, current_date + 355, price_cents from membership_plans where code = 'fanmi'`, [c.id]);

  const autre = await compte('personne.demo@exemple.test', 'Personne Fictive', 'Ingénieure du son (fiche inventée)');
  const vous = await compte('equipe.demo@exemple.test', 'Démo KSN', 'Compte inventé pour visiter');
  await adhesion(autre);
  await adhesion(vous);
  await db.query("insert into admin_roles values ($1, 'super_admin')", [vous.id]);
  await db.query("update profiles set status = 'published' where owner_id in ($1, $2)", [autre.id, vous.id]);
  await db.exec(`
    insert into grants (title, funder, amount, description, beneficiaries, documents, deadline, published) values
      ('Exemple : aide à la production', 'Organisme fictif', 'Jusqu’à 3 000 €', 'Texte inventé pour montrer la présentation d’une aide.', 'Artistes et structures', 'Budget, présentation du projet', current_date + 12, true),
      ('Exemple : aide à la mobilité', 'Organisme fictif', null, 'Seconde aide inventée.', null, null, current_date + 48, true);
    insert into resources (title, category, kind, description, url, published) values
      ('Exemple : contrat de prestation', 'Contrats', 'Modèle de contrat', 'Ligne inventée pour la démonstration.', 'https://www.reseau-ksn.fr', true),
      ('Exemple : préparer un dossier d’aide', 'Financement', 'Fiche pratique', 'Ligne inventée pour la démonstration.', 'https://www.reseau-ksn.fr', true);`);

  await client.auth.signOut();
  await client.auth.signInWithPassword({ email: autre.email, password: 'demo-locale' });
  await client.rpc('start_conversation', { p_profile: vous.fiche, p_reason: 'collaboration', p_body: 'Bonjour, ceci est un message inventé pour la démonstration.' });
  await client.from('forum_charter_acceptances').insert({ user_id: autre.id, version: 1 });
  const categorie = (await client.from('forum_categories').select('*').order('position')).data.find((c) => c.writers === 'membres');
  await client.rpc('create_thread', { p_category: categorie.id, p_title: 'Exemple de sujet', p_body: 'Message inventé pour la démonstration.' });
  await client.auth.signOut();

  await client.auth.signInWithPassword({ email: vous.email, password: 'demo-locale' });
  const nouveau = await db.query(`insert into auth.users (email, email_confirmed_at) values ('demande.demo@exemple.test', now()) returning id`);
  await db.query(`insert into memberships (user_id, plan_id, status, amount_cents)
    select $1, id, 'demande', price_cents from membership_plans where code = 'fanmi'`, [nouveau.rows[0].id]);
}
const demo = new URLSearchParams(location.search).has('demo');
if (demo) await preparerDemo();
location.hash = demo ? '#/' : '#/connexion';
demarrer(client, document.getElementById('app'));

const app = () => document.getElementById('app');
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function attendre(texte) {
  for (let i = 0; i < 100; i++) {
    if (app().textContent.includes(texte)) return;
    await pause(100);
  }
  throw new Error(`jamais affiché : « ${texte} » — à l'écran : ${app().textContent.slice(0, 400)}`);
}
const bouton = (texte, zone = app()) => {
  const b = [...zone.querySelectorAll('button, a')].find((e) => e.textContent.trim() === texte);
  if (!b) throw new Error(`bouton introuvable : ${texte}`);
  return b;
};
const remplir = (nom, valeur) => {
  const c = app().querySelector(`[name="${nom}"]`);
  c.value = valeur;
};
const cocher = (nom, libelle) => {
  const c = libelle
    ? [...app().querySelectorAll(`[name="${nom}"]`)].find((i) => i.parentElement.textContent.trim() === libelle)
    : app().querySelector(`[name="${nom}"]`);
  c.checked = true;
};
const aller = async (route, texte) => { location.hash = route; await attendre(texte); };
// premier clic : demande de confirmation ; second : exécution
const confirmer = (libelle) => {
  const b = bouton(libelle);
  b.click();
  b.click();
};

async function creerCompte(email, motDePasse) {
  await aller('#/inscription', 'Créer mon compte');
  remplir('email', email);
  remplir('mdp', motDePasse);
  cocher('accord');
  bouton('Créer mon compte').click();
  await attendre('un e-mail de confirmation vient d’y partir');
}
async function seConnecter(email, motDePasse) {
  await aller('#/connexion', 'Mot de passe oublié');
  remplir('email', email);
  remplir('mdp', motDePasse);
  bouton('Se connecter').click();
}
const confirmerAdresse = (email) =>
  db.query('update auth.users set email_confirmed_at = now() where email = $1', [email]);
const seDeconnecter = async () => { bouton('Se déconnecter').click(); await attendre('Mot de passe oublié'); };

window.essai = async () => {
  const faits = [];
  const note = (t) => faits.push(t);
  const secret = `essai-${Math.random().toString(36).slice(2)}`;

  await creerCompte('membre@exemple.test', secret);
  note('compte créé');
  await seConnecter('membre@exemple.test', secret);
  await attendre('Confirmez d’abord votre adresse');
  note('connexion refusée avant confirmation');
  await confirmerAdresse('membre@exemple.test');
  await seConnecter('membre@exemple.test', secret);
  await attendre('Votre parcours');
  note('connexion et tableau de bord');
  for (const route of ['subventions', 'ressources', 'forum']) await aller(`#/${route}`, 'Réservé aux adhérents');
  note('rubriques fermées sans adhésion');
  if (app().textContent.includes('Gestion')) throw new Error('Gestion visible sans rôle');

  await aller('#/adhesion', 'Créez d’abord votre fiche');
  await aller('#/fiche', 'Visible de tous');
  remplir('nom', 'Alice Hunel');
  remplir('role', 'Écrivez-moi : alice@exemple.test');
  bouton('Enregistrer').click();
  await attendre('Retirez adresse e-mail');
  note('coordonnées refusées dans un champ public');
  remplir('role', 'Communication');
  remplir('commune', 'Fort-de-France');
  remplir('bio', 'Présentation de test.');
  remplir('competences', 'Communication, accueil');
  remplir('liens', 'https://exemple.test');
  cocher('territoire', 'Martinique');
  cocher('domaine', 'Événementiel');
  cocher('metier', 'Prestataires de services');
  cocher('disponible');
  bouton('Enregistrer').click();
  await attendre('En cours de vérification');
  await attendre('Complétée à 100 %');
  note('fiche enregistrée, complétée à 100 %');

  await aller('#/fiche', 'Visible de tous');
  if (app().querySelector('[name="competences"]').value !== 'Communication, accueil') throw new Error('compétences perdues');
  remplir('commune', 'Le Lamentin');
  bouton('Enregistrer').click();
  await attendre('Fiche enregistrée.');
  note('fiche relue puis modifiée');

  await aller('#/adhesion', 'Envoyer ma demande');
  bouton('Envoyer ma demande').click();
  await attendre('L’équipe la valide sous 14 jours');
  note('demande d’adhésion envoyée');
  await seDeconnecter();

  await creerCompte('equipe@exemple.test', secret);
  await confirmerAdresse('equipe@exemple.test');
  await db.exec(`insert into admin_roles select id, 'super_admin' from auth.users where email = 'equipe@exemple.test'`);
  await seConnecter('equipe@exemple.test', secret);
  await attendre('Gestion');
  await aller('#/gestion', 'Demandes d’adhésion (1)');
  await attendre('Ce nom figure déjà dans l’annuaire');
  note('l’équipe voit la demande et le doublon');
  await attendre('Inviter un nouvel adhérent');
  const fetchReel = window.fetch;
  const envoyes = [];
  window.fetch = async (url, opt) => {
    if (String(url) !== '/api/invitation') return fetchReel(url, opt);
    envoyes.push({ corps: JSON.parse(opt.body), jeton: String(opt.headers.Authorization || '') });
    return new Response('{"ok":true}', { status: 200 });
  };
  remplir('inv-prenom', 'Ana');
  remplir('inv-email', 'ana@exemple.test');
  bouton('Envoyer l’invitation').click();
  await attendre('Invitation envoyée à ana@exemple.test');
  window.fetch = fetchReel;
  if (envoyes.length !== 1 || envoyes[0].corps.prenom !== 'Ana' || !/^Bearer .{20,}/.test(envoyes[0].jeton)) {
    throw new Error(`invitation mal envoyée : ${JSON.stringify(envoyes)}`);
  }
  note('l’équipe envoie l’invitation à l’espace (prénom, adresse et jeton transmis)');
  confirmer('Réunir les deux fiches');
  await attendre('Fiches à vérifier (0)');
  confirmer('Valider la demande');
  await attendre('En attente de paiement');
  note('fiches réunies, demande validée');
  await seDeconnecter();

  await seConnecter('membre@exemple.test', secret);
  await aller('#/adhesion', 'Payer ma cotisation');
  note('la personne voit le bouton de paiement');
  await seDeconnecter();

  await seConnecter('equipe@exemple.test', secret);
  await aller('#/gestion', 'Demandes d’adhésion (1)');
  confirmer('Paiement reçu : activer');
  await attendre('Demandes d’adhésion (0)');
  await seDeconnecter();

  await seConnecter('membre@exemple.test', secret);
  await aller('#/', 'Active jusqu’au');
  await attendre('Membre KSN');
  const fiches = (await db.query('select count(*)::int as n from profiles')).rows[0].n;
  if (fiches !== 82) throw new Error(`l'annuaire devrait garder 82 fiches, il en a ${fiches}`);
  note('adhésion active, badge, annuaire toujours à 82 fiches');

  await aller('#/subventions', 'Agenda des échéances');
  await aller('#/ressources', 'Aucun document pour le moment');
  await aller('#/evenements', 'Racines caribéennes');
  bouton('Je participe').click();
  await attendre('Vous êtes inscrit');
  note('adhérent : agenda des aides, ressources, inscription à un événement');
  await seDeconnecter();

  // l'équipe saisit une aide et une ressource
  await seConnecter('equipe@exemple.test', secret);
  await aller('#/contenus/subventions', 'Ajouter');
  remplir('title', 'Aide saisie par l’équipe');
  remplir('funder', 'Organisme de test');
  remplir('deadline', new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10));
  bouton('Ajouter').click();
  await attendre('En ligne et brouillons (1)');
  await aller('#/contenus/ressources', 'Ou adresse en ligne');
  remplir('title', 'Fiche saisie par l’équipe');
  remplir('category', 'Contrats');
  bouton('Ajouter').click();
  await attendre('Ajoutez un fichier ou une adresse');
  const depot = new DataTransfer();
  depot.items.add(new File(['essai'], 'modèle.pdf', { type: 'application/pdf' }));
  app().querySelector('[name="fichier"]').files = depot.files;
  bouton('Ajouter').click();
  await attendre('En ligne et brouillons (1)');
  await aller('#/contenus/evenements', 'Date et heure');
  remplir('title', 'Soirée de test');
  remplir('kind', 'Soirée adhérents');
  remplir('starts_at', '2027-03-15T19:00');
  bouton('Ajouter').click();
  await attendre('15 mars à 19:00');
  note('l’équipe saisit une aide, une ressource avec fichier, un événement à l’heure du lieu');
  await seDeconnecter();

  // l'adhérent les retrouve, suit l'aide, ouvre la fiche
  await seConnecter('membre@exemple.test', secret);
  await aller('#/subventions', 'Aide saisie par l’équipe');
  const suivi = app().querySelector('.panneau select');
  suivi.value = 'preparation';
  suivi.dispatchEvent(new Event('change', { bubbles: true }));
  await attendre('Suivi enregistré');
  await aller('#/ressources', 'Fiche saisie par l’équipe');
  bouton('Ouvrir le document').click();
  await attendre('Ressources');
  note('l’adhérent suit un dossier et ouvre un document');

  // annuaire, message, réponse, forum
  await pause(800);   // laisse finir l'affichage avant d'écrire directement dans la base
  await db.query("select set_config('request.jwt.claim.sub', '', false)");
  await db.query(`insert into profiles (owner_id, full_name) select id, 'Équipe Test' from auth.users where email = 'equipe@exemple.test'`);
  await db.query(`update profiles set status = 'published' where full_name = 'Équipe Test'`);
  const cible = (await db.query(`select id from profiles where full_name = 'Équipe Test'`)).rows[0].id;
  await aller('#/annuaire', '83 fiches');
  await aller(`#/annuaire/${cible}`, 'Votre message');
  remplir('texte', 'Bonjour, je cherche un renseignement.');
  bouton('Envoyer').click();
  await attendre('En attente de réponse à votre demande');
  await seDeconnecter();
  await seConnecter('equipe@exemple.test', secret);
  await aller('#/', '1 conversation(s) à lire');
  await aller('#/messages', 'Demande à traiter');
  app().querySelector('a.ligne').click();
  await attendre('Demande de contact');
  bouton('Accepter').click();
  await attendre('Votre réponse');
  remplir('texte', 'Avec plaisir.');
  bouton('Envoyer').click();
  await attendre('Avec plaisir.');
  note('annuaire, demande de contact, acceptation et réponse');
  await seDeconnecter();

  await seConnecter('membre@exemple.test', secret);
  await aller('#/forum', 'Catégories');
  app().querySelector('a.ligne').click();
  await attendre('Charte du forum');
  bouton('J’accepte la charte').click();
  await attendre('Nouveau sujet');
  remplir('titre', 'Question de test');
  remplir('texte', 'Qui connaît une salle de répétition ?');
  bouton('Publier').click();
  await attendre('Votre réponse');
  remplir('texte', 'Je précise : au Lamentin.');
  bouton('Répondre').click();
  await attendre('Je précise : au Lamentin.');
  note('forum : charte, sujet, réponse');

  await aller('#/parametres', 'Supprimer mon compte');
  note('parcours terminé');
  return faits;
};
window.pret = true;
