// Joue les migrations sur un vrai PostgreSQL (PGlite) puis tente chaque parcours,
// avec les rôles « visiteur » et « connecté » comme le ferait l'API de Supabase.
// Les numéros renvoient aux tests de la section 22 du cahier des charges.
import { PGlite } from 'https://cdn.jsdelivr.net/npm/@electric-sql/pglite@0.3.2/dist/index.js';

const MIGRATIONS = ['0001_socle', '0002_messagerie', '0003_forum', '0004_compte',
  '0005_listes_et_formules', '0006_annuaire_existant', '0007_gestion',
  '0008_vie_des_membres', '0009_invitations'];

const resultats = [];
let groupe = '';
const section = (nom) => { groupe = nom; };
const verifie = (nom, ok, detail = '') => resultats.push({ groupe, nom, ok: !!ok, detail });

const db = new PGlite();
const texte = (chemin) => fetch(chemin, { cache: 'no-store' }).then((r) => {
  if (!r.ok) throw new Error(`${chemin} : ${r.status}`);
  return r.text();
});

// ---- outils
const admin = (sql, params) => db.query(sql, params);
async function en(qui, sql, params) {
  const role = qui === 'serveur' ? 'service_role' : qui ? 'authenticated' : 'anon';
  await db.query("select set_config('request.jwt.claim.sub', $1, false)",
    [qui && qui !== 'serveur' ? qui : '']);
  await db.exec(`set role ${role}`);
  try { return await db.query(sql, params); }
  finally {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub', '', false)");
  }
}
const valeur = async (qui, sql, params) => Object.values((await en(qui, sql, params)).rows[0] ?? {})[0];
const nombre = async (qui, sql, params) => (await en(qui, sql, params)).rows.length;
async function refuse(nom, qui, sql, params, motif) {
  try {
    const r = await en(qui, sql, params);
    // un refus RLS sur update ou delete ne lève rien : aucune ligne n'est touchée
    const rien = /^\s*(update|delete)/i.test(sql) && r.affectedRows === 0;
    verifie(nom, rien, rien ? '' : 'a été accepté');
  } catch (e) {
    verifie(nom, !motif || motif.test(e.message), e.message);
  }
}

async function compte(email, { confirme = true } = {}) {
  const r = await admin(
    `insert into auth.users (email, email_confirmed_at, created_at)
     values ($1, ${confirme ? 'now()' : 'null'}, now() - interval '3 days') returning id`, [email]);
  return r.rows[0].id;
}
async function fiche(qui, nom, extra = 'person') {
  const r = await en(qui,
    'insert into profiles (owner_id, full_name, kind) values ($1, $2, $3) returning id',
    [qui, nom, extra]);
  return r.rows[0].id;
}
const publie = (equipe, id) => en(equipe, "update profiles set status = 'published' where id = $1", [id]);
let paiement = 0;
const payer = (email, tarif, centimes, id = `p${++paiement}`, etat = 'authorized') =>
  valeur('serveur', "select record_payment('helloasso', $1, $2, $3, $4, $5)",
    [id, email, centimes, tarif, etat]);
const statut = async (id) =>
  (await admin('select status from memberships where id = $1', [id])).rows[0].status;

async function adherent(equipe, email, nom, formule = 'fanmi', lancement = false) {
  const id = await compte(email);
  const f = await fiche(id, nom);
  await publie(equipe, f);
  const m = await valeur(id, 'select request_membership($1, $2)', [formule, lancement]);
  await en(equipe, 'select admin_validate_membership($1)', [m]);
  const tarif = (await admin('select helloasso_tier, price_cents from membership_plans where code = $1',
    [formule])).rows[0];
  await payer(email, tarif.helloasso_tier, tarif.price_cents);
  return { id, fiche: f, adhesion: m };
}
const expire = (id) => admin(
  "update memberships set starts_on = current_date - 400, ends_on = current_date - 5 where id = $1", [id]);

async function lancer() {
  section('Installation');
  await db.exec(await texte('supabase_stub.sql'));
  for (const m of MIGRATIONS) {
    try {
      await db.exec(await texte(`../supabase/migrations/${m}.sql`));
      verifie(`migration ${m}`, true);
    } catch (e) { verifie(`migration ${m}`, false, e.message); throw e; }
  }
  const sansRls = await admin(`select relname from pg_class c join pg_namespace n on n.oid = relnamespace
    where nspname = 'public' and relkind = 'r' and not relrowsecurity`);
  verifie('toutes les tables ont des règles d\'accès (RLS)', sansRls.rows.length === 0,
    sansRls.rows.map((r) => r.relname).join(', '));

  // équipe
  const equipe = await compte('equipe@exemple.test');
  await admin("insert into admin_roles values ($1, 'adhesions'), ($1, 'moderateur')", [equipe]);
  // dates réelles de l'offre, relevées avant de les déplacer pour les tests
  const bornes = (await admin(`select app.launch_open(o, date '2026-12-19') as avant,
    app.launch_open(o, date '2026-12-20') as debut, app.launch_open(o, date '2027-01-31') as fin,
    app.launch_open(o, date '2027-02-01') as apres from launch_offers o`)).rows[0];
  // la date du jour est fixée par la base : l'offre de lancement est ouverte pour les tests
  await admin('update launch_offers set starts_on = current_date - 1, ends_on = current_date + 30');

  section('1. Visiteur et annuaire public');
  verifie('les 82 fiches existantes sont reprises', await nombre(null, 'select id from profiles') === 82);
  const sansTerritoire = await admin(`select full_name from profiles p where not exists
    (select 1 from profile_territories t where t.profile_id = p.id)`);
  verifie('chaque fiche reprise garde son territoire', sansTerritoire.rows.length === 0,
    sansTerritoire.rows.map((r) => r.full_name).join(', '));
  verifie('aucun détail enrichi, adhésion, paiement ni journal visible',
    await nombre(null, 'select * from profile_details') === 0
    && await nombre(null, 'select * from memberships') === 0
    && await nombre(null, 'select * from payments') === 0
    && await nombre(null, 'select * from audit_logs') === 0);
  await refuse('un visiteur ne peut rien écrire', null,
    "insert into profiles (full_name) values ('Intrus')");

  section('2 et 3. Professionnel gratuit');
  const gratuit = await compte('gratuit@exemple.test');
  const ficheGratuit = await fiche(gratuit, 'Pro Gratuit');
  verifie('sa fiche attend la validation de l\'équipe',
    await valeur(gratuit, 'select status from profiles where id = $1', [ficheGratuit]) === 'pending');
  await refuse('il ne peut pas la publier lui-même', gratuit,
    "update profiles set status = 'published' where id = $1", [ficheGratuit], /administrateur/);
  await refuse('pas d\'e-mail dans un champ public', gratuit,
    "update profiles set headline = 'Écrivez à moi@exemple.test' where id = $1", [ficheGratuit], /coordonnees/);
  await refuse('pas de téléphone dans un champ public', gratuit,
    "update profiles set headline = '0696 12 34 56' where id = $1", [ficheGratuit], /coordonnees/);
  await publie(equipe, ficheGratuit);
  await refuse('il ne peut pas créer de fiche structure', gratuit,
    "insert into profiles (owner_id, full_name, kind) values ($1, 'Fausse structure', 'structure')", [gratuit]);

  section('4, 5 et 10. Adhésion Fanmi, prise de contact, réponse');
  const aime = await adherent(equipe, 'aime@exemple.test', 'Aimé Test');
  verifie('demande validée puis payée : adhésion active', await statut(aime.adhesion) === 'active');
  await en(aime.id, `insert into profile_details (profile_id, bio) values ($1, 'Bio réservée')`, [aime.fiche]);
  verifie('détails invisibles pour un professionnel gratuit',
    await nombre(gratuit, 'select * from profile_details') === 0);
  await refuse('un gratuit ne peut pas ouvrir de conversation', gratuit,
    "select start_conversation($1, 'echange', 'Bonjour')", [aime.fiche], /adhérents/);
  const conv = await valeur(aime.id, "select start_conversation($1, 'devis', 'Bonjour')", [ficheGratuit]);
  verifie('le gratuit reçoit une demande à accepter',
    await valeur(gratuit, 'select status from conversations where id = $1', [conv]) === 'demande'
    && await nombre(gratuit, "select * from notifications where kind = 'demande_contact'") === 1);
  const ecrit = 'insert into messages (conversation_id, author_id, body) values ($1, $2, $3)';
  await refuse('aucun message avant acceptation', gratuit, ecrit, [conv, gratuit, 'Trop tôt']);
  await en(gratuit, 'select answer_request($1, true)', [conv]);
  await en(gratuit, ecrit, [conv, gratuit, 'Avec plaisir']);
  verifie('il répond sans adhérer', await nombre(aime.id, 'select * from messages') === 2);
  verifie('l\'équipe ne lit pas les conversations privées',
    await nombre(equipe, 'select * from messages') === 0
    && await nombre(equipe, 'select * from conversations') === 0);

  section('6. Étudiant et justificatif');
  const etu = await compte('etudiant@exemple.test');
  await refuse('établissement obligatoire', etu, "select request_membership('fanmi_jeunes')", [], /Établissement/);
  const mEtu = await valeur(etu, "select request_membership('fanmi_jeunes', false, 'Lycée Test')");
  await refuse('pas de validation sans justificatif vérifié', equipe,
    'select admin_validate_membership($1)', [mEtu], /Justificatif/);
  await refuse('il ne peut pas valider son propre justificatif', etu,
    "insert into student_verifications (membership_id, status) values ($1, 'validee')", [mEtu]);
  await en(etu, "insert into student_verifications (membership_id, file_path) values ($1, 'prive/carte.pdf')", [mEtu]);
  verifie('le justificatif n\'est visible que de lui et de l\'équipe',
    await nombre(etu, 'select * from student_verifications') === 1
    && await nombre(aime.id, 'select * from student_verifications') === 0
    && await nombre(equipe, 'select * from student_verifications') === 1);
  await en(equipe, "update student_verifications set status = 'validee' where membership_id = $1", [mEtu]);
  await en(equipe, 'select admin_validate_membership($1)', [mEtu]);
  verifie('validé, il attend maintenant le paiement', await statut(mEtu) === 'attente_paiement');
  verifie('son paiement l\'active', await payer('etudiant@exemple.test',
    'Fanmi Jeunes · Adhésion étudiante', 2000) === 'active');

  section('7. Poto-mitan et ses deux fiches');
  const struct = await adherent(equipe, 'structure@exemple.test', 'Responsable Test', 'poto_mitan');
  const ficheStruct = await fiche(struct.id, 'Studio Test', 'structure');
  await en(struct.id, 'insert into organization_members (structure_id, person_id) values ($1, $2)',
    [ficheStruct, struct.fiche]);
  await en(struct.id, "update profiles set headline = 'Studio' where id = $1", [ficheStruct]);
  verifie('un seul compte, une adhésion, deux fiches reliées',
    await nombre(struct.id, 'select * from profiles where owner_id = $1', [struct.id]) === 2
    && await nombre(struct.id, 'select * from memberships') === 1);

  section('8, 9 et 14. Offre de lancement et expiration');
  const pion = await adherent(equipe, 'pion@exemple.test', 'Pionnière Test', 'fanmi', true);
  await en(pion.id, 'select set_launch_consent(true)');
  await expire(pion.adhesion);
  const badges = await valeur(null, 'select profile_badges($1)', [pion.fiche]);
  verifie('adhésion expirée : badge de lancement conservé, badge membre retiré',
    JSON.stringify(badges) === JSON.stringify(['Pionnier·e KSN']), JSON.stringify(badges));
  verifie('toujours présente sur la page des premiers membres',
    await nombre(null, 'select * from launch_members_public()') === 1);
  await refuse('fonctions payantes coupées', pion.id,
    "select start_conversation($1, 'echange', 'Bonjour')", [ficheGratuit], /adhérents/);
  verifie('ouverte du 20 décembre au 31 janvier inclus',
    !bornes.avant && bornes.debut && bornes.fin && !bornes.apres, JSON.stringify(bornes));
  await admin('update launch_offers set starts_on = current_date - 40, ends_on = current_date - 1');
  const tard = await compte('tard@exemple.test');
  await refuse('après la date limite, plus de souscription', tard,
    "select request_membership('fanmi', true)", [], /indisponible/);
  verifie('et le statut déjà obtenu reste',
    JSON.stringify(await valeur(null, 'select profile_badges($1)', [pion.fiche])).includes('Pionnier'));

  section('10 et 11. Paiements HelloAsso');
  const bis = await compte('bis@exemple.test');
  const mBis = await valeur(bis, "select request_membership('fanmi')");
  verifie('payé sans validation : en attente, pas actif',
    await payer('bis@exemple.test', 'Fanmi · Adhésion annuelle', 4000, 'ha-1') === 'attente_validation'
    && await statut(mBis) === 'payee_attente_validation');
  verifie('même notification deux fois : un seul paiement, une seule adhésion',
    await payer('bis@exemple.test', 'Fanmi · Adhésion annuelle', 4000, 'ha-1') === 'doublon'
    && (await admin("select * from payments where external_id = 'ha-1'")).rows.length === 1
    && (await admin('select * from memberships where user_id = $1', [bis])).rows.length === 1);
  await en(equipe, 'select admin_validate_membership($1)', [mBis]);
  verifie('validation d\'une adhésion payée : active', await statut(mBis) === 'active');
  verifie('remboursement : droits retirés',
    await payer('bis@exemple.test', 'Fanmi · Adhésion annuelle', 4000, 'ha-1', 'refunded') === 'rembourse'
    && await statut(mBis) === 'remboursee');
  verifie('e-mail inconnu : paiement gardé à rapprocher',
    await payer('autre@exemple.test', 'Fanmi · Adhésion annuelle', 4000) === 'a_rapprocher');
  await compte('nonconfirme@exemple.test', { confirme: false });
  verifie('adresse non confirmée : pas de rattachement automatique',
    await payer('nonconfirme@exemple.test', 'Fanmi · Adhésion annuelle', 4000) === 'a_rapprocher');
  verifie('montant insuffisant : à vérifier à la main',
    await payer('gratuit@exemple.test', 'Poto-mitan · Adhésion structure', 100) === 'a_rapprocher');

  section('15. Tentatives de contournement');
  await refuse('un compte ne peut pas déclarer un paiement', gratuit,
    "select record_payment('helloasso', 'faux', 'gratuit@exemple.test', 4000, 'Fanmi · Adhésion annuelle', 'authorized')",
    [], /permission denied/);
  await refuse('ni créer une adhésion active', gratuit,
    `insert into memberships (user_id, plan_id, status, starts_on, ends_on)
     select $1, id, 'active', current_date, current_date + 365 from membership_plans limit 1`, [gratuit]);
  const mGratuit = await valeur(gratuit, "select request_membership('fanmi')");
  await refuse('ni activer sa demande', gratuit,
    "update memberships set status = 'active', starts_on = current_date, ends_on = current_date + 9 where id = $1",
    [mGratuit]);
  await refuse('ni la valider lui-même', gratuit, 'select admin_validate_membership($1)', [mGratuit], /Réservé/);
  await refuse('ni se donner un rôle', gratuit,
    "insert into admin_roles values ($1, 'super_admin')", [gratuit]);
  await refuse('ni activer un membre par la fonction interne', gratuit,
    'select app.activate($1)', [mGratuit], /permission denied/);
  await refuse('ni écrire dans le journal', gratuit,
    "insert into audit_logs (action) values ('faux')");
  await refuse('ni changer un réglage', gratuit,
    "update settings set value = 'true' where key = 'activation_automatique'");
  await refuse('ni modifier la fiche d\'un autre', gratuit,
    "update profiles set headline = 'Piraté' where id = $1", [aime.fiche]);
  const carole = await adherent(equipe, 'carole@exemple.test', 'Carole Test');
  await refuse('ni entrer dans la conversation d\'autrui', carole.id,
    'insert into conversation_participants (conversation_id, user_id) values ($1, $2)', [conv, carole.id]);
  const autreConv = await valeur(carole.id, "select start_conversation($1, 'echange', 'Salut')", [struct.fiche]);
  await refuse('ni y entrer en déplaçant sa propre ligne', carole.id,
    'update conversation_participants set conversation_id = $1 where conversation_id = $2 and user_id = $3',
    [conv, autreConv, carole.id], /permission denied/);

  await refuse('ni antidater un message pour échapper à l\'anti-spam', gratuit,
    "insert into messages (conversation_id, author_id, body, created_at) values ($1, $2, 'x', now() - interval '2 days')",
    [conv, gratuit], /permission denied/);
  const moderation = await compte('moderation@exemple.test');
  await admin("insert into admin_roles values ($1, 'moderateur')", [moderation]);
  await refuse('la modération ne suspend pas un compte entier', moderation,
    'insert into account_flags (user_id, suspended) values ($1, true)', [aime.id], /row-level security/);
  verifie('remboursement avant rapprochement : paiement inutilisable',
    await payer('inconnu@exemple.test', 'Fanmi · Adhésion annuelle', 4000, 'ha-9') === 'a_rapprocher'
    && await payer('inconnu@exemple.test', 'Fanmi · Adhésion annuelle', 4000, 'ha-9', 'refunded') === 'rembourse'
    && await valeur(equipe, "select admin_attach_payment(id, $1) from payments where external_id = 'ha-9'",
      [gratuit]) === 'paiement_non_valable');

  for (const [qui, nom] of [[null, 'un visiteur'], [gratuit, 'un compte ordinaire']]) {
    await refuse(`${nom} ne voit pas la file de gestion (et ses e-mails)`, qui, 'select admin_queue()', [], /Réservé/);
    await refuse(`${nom} ne peut pas valider un justificatif`, qui,
      'select admin_confirm_proof($1)', [mGratuit], /Réservé/);
    await refuse(`${nom} ne peut pas réunir des fiches`, qui,
      'select admin_merge_profile($1, $2)', [ficheGratuit, aime.fiche], /Réservé/);
    await refuse(`${nom} ne peut pas envoyer d'invitation à l'espace`, qui,
      "select admin_invite_member('a@exemple.test', 'Ana')", [], /Réservé|permission denied/);
  }
  await refuse('l\'équipe ne peut pas inviter une adresse invalide', equipe,
    "select admin_invite_member('pas-une-adresse', 'Ana')", [], /invalide/);
  await en(equipe, "select admin_invite_member('  Ana@Exemple.TEST ', ' Ana ')");
  verifie('une invitation de l\'équipe est écrite au journal (adresse en minuscules)',
    Number(await admin("select count(*) as n from audit_logs where action = 'invitation_espace' and target_id = 'ana@exemple.test' and details ->> 'prenom' = 'Ana'").then((r) => r.rows[0].n)) === 1);

  section('19. Messages entre adhérents et blocage');
  const pv = await valeur(aime.id, "select start_conversation($1, 'collaboration', 'On échange ?')", [carole.fiche]);
  verifie('entre adhérents, le fil est ouvert d\'emblée',
    await valeur(aime.id, 'select status from conversations where id = $1', [pv]) === 'ouverte');
  await en(carole.id, ecrit, [pv, carole.id, 'Oui']);
  await en(carole.id, 'insert into user_blocks values ($1, $2)', [carole.id, aime.id]);
  await refuse('la personne bloquée ne peut plus écrire', aime.id, ecrit, [pv, aime.id, 'Encore moi']);
  await en(carole.id, 'delete from user_blocks where blocker_id = $1', [carole.id]);
  await refuse('on ne peut pas écrire au nom d\'un autre', aime.id, ecrit, [pv, carole.id, 'Usurpation']);

  section('20 et 21. Forum');
  const cat = Number(await valeur(aime.id, "select id from forum_categories where name = 'Opportunités'"));
  await refuse('charte à accepter avant de publier', aime.id,
    "select create_thread($1, 'Premier sujet', 'Texte')", [cat], /impossible/);
  for (const u of [aime.id, carole.id]) {
    await en(u, 'insert into forum_charter_acceptances (user_id, version) values ($1, 1)', [u]);
  }
  const sujet = await valeur(aime.id, "select create_thread($1, 'Recherche studio', 'Qui connaît un studio ?')", [cat]);
  const rep = (await en(carole.id,
    'insert into forum_posts (thread_id, author_id, body) values ($1, $2, $3) returning id',
    [sujet, carole.id, 'Je te réponds'])).rows[0].id;
  await en(carole.id, 'insert into forum_mentions values ($1, $2)', [rep, aime.id]);
  verifie('réponse et mention notifient l\'auteur',
    await nombre(aime.id, "select * from notifications where kind = 'mention_forum'") === 1
    && await nombre(aime.id, "select * from notifications where kind = 'reponse_forum'") === 1);
  for (const [qui, nom] of [[null, 'visiteur'], [gratuit, 'professionnel gratuit']]) {
    verifie(`${nom} : aucun sujet ni message, même par son identifiant`,
      await nombre(qui, 'select * from forum_threads where id = $1', [sujet]) === 0
      && await nombre(qui, 'select * from forum_posts where thread_id = $1', [sujet]) === 0);
  }
  verifie('la page de présentation ne donne que des nombres',
    (await valeur(null, 'select forum_overview()')).sujets === 1);
  const annonces = Number(await valeur(aime.id, "select id from forum_categories where name = 'Annonces KSN'"));
  await refuse('annonces officielles réservées à l\'équipe', aime.id,
    "select create_thread($1, 'Fausse annonce', 'Texte')", [annonces], /impossible/);
  await refuse('trop de liens : refusé', aime.id,
    'insert into forum_posts (thread_id, author_id, body) values ($1, $2, $3)',
    [sujet, aime.id, 'http://a http://b http://c http://d']);
  await refuse('un membre ne déplace pas son message', carole.id,
    'update forum_posts set thread_id = $1 where id = $2', [sujet, rep], /permission denied/);

  section('22. Signalement et modération');
  await en(aime.id, "insert into forum_reports (post_id, reporter_id, reason) values ($1, $2, 'Hors sujet')",
    [rep, aime.id]);
  await refuse('un membre ne modère pas', aime.id,
    "select moderate_forum('message', $1, 'masquer')", [rep], /modération/);
  await en(equipe, "select moderate_forum('message', $1, 'masquer', 'Hors sujet')", [rep]);
  verifie('message masqué pour les autres membres',
    await nombre(aime.id, 'select * from forum_posts where id = $1', [rep]) === 0);
  verifie('action inscrite au journal',
    (await admin("select * from audit_logs where action = 'forum_masquer'")).rows.length === 1);

  await en(equipe, "select suspend_forum($1, now() + interval '7 days', 'Rappel à la charte')", [carole.id]);
  await refuse('suspension du forum : plus de publication', carole.id,
    'insert into forum_posts (thread_id, author_id, body) values ($1, $2, $3)', [sujet, carole.id, 'Encore']);
  verifie('mais l\'adhésion reste active',
    (await valeur(null, 'select profile_badges($1)', [carole.fiche])).includes('Membre KSN'));

  section('23. Adhésion expirée');
  await expire(aime.adhesion);
  verifie('plus d\'accès au forum', await nombre(aime.id, 'select * from forum_threads') === 0);
  verifie('ses messages restent signés pour les membres',
    await nombre(carole.id, 'select * from author_cards(array[$1]::uuid[])', [aime.id]) === 1);
  verifie('historique privé toujours lisible', await nombre(aime.id, 'select * from messages') >= 3);
  await refuse('mais il n\'écrit plus dans les fils qu\'il a ouverts', aime.id,
    ecrit, [pv, aime.id, 'Après expiration']);
  await refuse('et n\'en ouvre plus', aime.id,
    "select start_conversation($1, 'echange', 'Bonjour')", [carole.fiche], /adhérents/);

  section('17. Données personnelles');
  const donnees = await valeur(gratuit, 'select export_my_data()');
  verifie('export de ses seules données', donnees.compte.email === 'gratuit@exemple.test'
    && donnees.fiches.length === 1 && donnees.messages_envoyes.length === 1);
  await en(carole.id, 'select delete_my_account()');
  verifie('compte et fiche supprimés, paiement conservé sans lien',
    (await admin('select * from auth.users where id = $1', [carole.id])).rows.length === 0
    && (await admin('select * from profiles where id = $1', [carole.fiche])).rows.length === 0
    && (await admin('select * from memberships where id = $1 and user_id is null', [carole.adhesion])).rows.length === 1);

  section('25. Subventions, ressources, événements');
  const redac = await compte('redac@exemple.test');
  await admin("insert into admin_roles values ($1, 'editorial')", [redac]);
  const dina = await adherent(equipe, 'dina@exemple.test', 'Dina Test');
  const eloi = await adherent(equipe, 'eloi@exemple.test', 'Éloi Test');
  const aide = await valeur(redac, `insert into grants (title, funder, deadline, published)
    values ('Aide de test', 'Organisme de test', current_date + 20, true) returning id`);
  const brouillon = await valeur(redac, "insert into grants (title, funder) values ('Brouillon', 'X') returning id");
  await en(redac, `insert into resources (title, category, kind, file_path, published)
    values ('Fiche', 'Test', 'Guide', 'a/fiche.pdf', true)`);
  await en(redac, "insert into storage.objects (bucket_id, name) values ('ressources', 'a/fiche.pdf')");
  await en(redac, "insert into storage.objects (bucket_id, name) values ('ressources', 'b/cache.pdf')");
  for (const [qui, nom] of [[null, 'un visiteur'], [gratuit, 'un compte sans adhésion']]) {
    verifie(`${nom} ne voit ni aide, ni ressource, ni fichier`,
      await nombre(qui, 'select * from grants') === 0 && await nombre(qui, 'select * from resources') === 0
      && await nombre(qui, 'select * from storage.objects') === 0);
  }
  verifie('un adhérent voit l\'aide publiée, pas le brouillon',
    await nombre(dina.id, 'select * from grants') === 1);
  verifie('un adhérent ne lit que le fichier d\'une ressource publiée',
    await nombre(dina.id, 'select * from storage.objects') === 1);
  await refuse('un adhérent ne publie pas d\'aide', dina.id,
    "insert into grants (title, funder) values ('x', 'y')", [], /row-level/);
  await refuse('un adhérent ne dépose pas de fichier', dina.id,
    "insert into storage.objects (bucket_id, name) values ('ressources', 'z.pdf')", [], /row-level/);
  await refuse('un adhérent ne modifie pas une ressource', dina.id, "update resources set title = 'x'");
  await en(dina.id, "insert into grant_tracking values ($1, $2, 'preparation')", [dina.id, aide]);
  verifie('le suivi d\'un dossier est strictement personnel',
    await nombre(eloi.id, 'select * from grant_tracking') === 0
    && await nombre(redac, 'select * from grant_tracking') === 0);
  await refuse('on ne suit pas une aide invisible', dina.id,
    "insert into grant_tracking values ($1, $2, 'depose')", [dina.id, brouillon], /row-level/);

  const soiree = await valeur(redac, `insert into events (title, kind, starts_at, capacity, published)
    values ('Soirée de test', 'Soirée', now() + interval '10 days', 1, true) returning id`);
  verifie('un visiteur ne voit pas les événements de l\'espace', await nombre(null, 'select * from events') === 0);
  await refuse('sans adhésion, pas d\'inscription', gratuit, 'select register_event($1)', [soiree], /adhérents/);
  await refuse('pas d\'inscription en écrivant directement dans la table', dina.id,
    "insert into event_registrations (event_id, user_id, status) values ($1, $2, 'inscrit')", [soiree, dina.id], /row-level/);
  verifie('la première personne est inscrite',
    await valeur(dina.id, 'select register_event($1)', [soiree]) === 'inscrit');
  verifie('la suivante est en liste d\'attente',
    await valeur(eloi.id, 'select register_event($1)', [soiree]) === 'attente');
  verifie('personne ne voit l\'inscription des autres', await nombre(eloi.id, 'select * from event_registrations') === 1);
  await refuse('on n\'annule pas l\'inscription d\'autrui', eloi.id,
    'delete from event_registrations where user_id = $1', [dina.id]);
  await en(dina.id, 'delete from event_registrations where user_id = $1', [dina.id]);
  verifie('une place libérée revient à la liste d\'attente',
    await valeur(eloi.id, 'select status from event_registrations') === 'inscrit');

  await en(dina.id, "select start_conversation($1, 'echange', 'Bonjour Éloi')", [eloi.fiche]);
  verifie('chacun ne liste que ses conversations',
    await nombre(eloi.id, 'select * from my_conversations()') === 1
    && await nombre(redac, 'select * from my_conversations()') === 0);
  verifie('la demande apparaît non lue chez son destinataire seulement',
    await valeur(eloi.id, 'select unread from my_conversations()') === true
    && await valeur(dina.id, 'select unread from my_conversations()') === false);

  const ancien = await compte('ancien@exemple.test');
  await fiche(ancien, 'Ancien Adhérent');
  const mAncien = await valeur(ancien, "select request_membership('fanmi', false)");
  await refuse('on ne s\'active pas soi-même', ancien,
    'select admin_activate_from($1, current_date - 30)', [mAncien], /Réservé/);
  await refuse('pas de date de paiement à venir', equipe,
    'select admin_activate_from($1, current_date + 5)', [mAncien], /incorrecte/);
  await en(equipe, 'select admin_activate_from($1, current_date - 30)', [mAncien]);
  const dates = (await admin(`select status, starts_on = current_date - 30 as debut,
    ends_on = ((current_date - 30) + interval '12 months')::date - 1 as fin from memberships where id = $1`, [mAncien])).rows[0];
  verifie('adhésion déjà payée : douze mois à partir du paiement',
    dates.status === 'active' && dates.debut && dates.fin, JSON.stringify(dates));

  section('24. Vocabulaire');
  const mots = await admin(`select string_agg(t, ' ') as tout from (
    select name || ' ' || badge_name || ' ' || page_title as t from launch_offers
    union all select name || ' ' || benefits::text from membership_plans
    union all select label || ' ' || value::text from settings) x`);
  verifie('aucun « fondateur » dans les libellés', !/fondat/i.test(mots.rows[0].tout));
}

function affiche(erreur) {
  window.resultats = resultats;
  const ko = resultats.filter((r) => !r.ok).length + (erreur ? 1 : 0);
  document.title = ko ? `ÉCHEC ${ko}` : `OK ${resultats.length}`;
  document.getElementById('bilan').textContent =
    `${resultats.length - resultats.filter((r) => !r.ok).length} réussis sur ${resultats.length}` +
    (erreur ? ` · arrêt : ${erreur.message}` : '');
  const zone = document.getElementById('resultats');
  let dernier = '', liste;
  for (const r of resultats) {
    if (r.groupe !== dernier) {
      dernier = r.groupe;
      zone.appendChild(Object.assign(document.createElement('h2'), { textContent: r.groupe }));
      liste = zone.appendChild(document.createElement('ul'));
    }
    liste.appendChild(Object.assign(document.createElement('li'), {
      textContent: `${r.ok ? 'OK' : 'ÉCHEC'} · ${r.nom}${r.ok ? '' : ' : ' + r.detail}`,
      className: r.ok ? '' : 'ko',
    }));
  }
}

lancer().then(() => affiche(), (e) => { console.error(e); affiche(e); });
