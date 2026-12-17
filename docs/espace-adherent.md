# Espace Adhérent KSN : état des lieux et plan

Au 11 décembre 2026. La base est installée sur le projet Supabase de KSN (migrations 0001 à 0006 ; 0007 et 0008 à exécuter).
Les premiers écrans (`espace/`) sont écrits et testés sur cet ordinateur contre une base d'essai.
**Rien n'est publié sur reseau-ksn.fr.**

## 1. Ce qui existe aujourd'hui

- Un site de pages fixes (HTML, CSS, JavaScript), sans framework, publié par Vercel à chaque `git push`.
- Une seule fonction serveur, `api/demande.js` : demande d'adhésion envoyée à KSN et liste Brevo.
- **Aucun compte utilisateur, aucune base de données, aucune page de connexion.**
- Un annuaire de 82 fiches écrites directement dans `reseau.html` (nom, territoires, domaines, rôle).
- Des paiements sur HelloAsso, sans lien automatique avec le site.
- Un dépôt GitHub **public** : aucune clé ni donnée privée ne doit y entrer.

## 2. Écarts avec le cahier des charges, à trancher

| Sujet | Cahier des charges | Réalité ou consigne précédente | Retenu en attendant |
| --- | --- | --- | --- |
| Comptes sur le site | Existent déjà | Aucun | À créer |
| Taille de l'annuaire | Environ 200 | 82 fiches en ligne | Les 82 sont reprises |
| Ordre du parcours | Paiement puis validation possible, 48 h | Demande, validation, paiement, accès sous 72 h | Le parcours actuel (réglable) |
| Soirée adhérents | Mensuelle | Trimestrielle | Trimestrielle |
| Couleurs | #204B56, #B49F77, #EEE9E3 | Le site utilise #05434A, #E3B567, #FBF3E3 | Celles du site |
| Offre de lancement | Pionnier·e, sans le mot « fondateur » | HelloAsso affiche « Rasin » et « membre fondateur » | Pionnier·e (modifiable) |

Autres décisions attendues du Bureau : catégorie statutaire et droit de vote de chaque formule,
nom définitif de l'offre de lancement, et faut-il revalider un renouvellement (aujourd'hui : oui).

## 3. Architecture proposée

- **Le site public ne change pas.** L'espace s'ajoutera sous `/espace/`, avec le même style.
- **Supabase** pour les comptes, la base, les fichiers privés, hébergé en Europe.
- **Droits appliqués dans la base** (Row Level Security) : masquer un bouton ne suffit jamais.
- **Fonctions Vercel** pour ce qui exige une clé secrète : HelloAsso, e-mails, rappels.
- Pas d'étape de compilation, pour rester simple à maintenir.

## 4. Risques

1. **Le 20 décembre.** La phase 1 complète ne sera pas en production à cette date. L'offre de
   lancement peut ouvrir sur HelloAsso avec le parcours manuel actuel.
2. **Paiement sans compte.** Aujourd'hui on paie sans avoir de compte : ces paiements devront être
   rapprochés à la main, puis les personnes invitées à créer leur compte avec le même e-mail.
3. **HelloAsso.** Sa documentation ne dit pas que les notifications sont signées. Le serveur devra
   redemander le paiement à l'API avant d'activer quoi que ce soit.
4. **E-mails.** L'envoi intégré à Supabase est très limité : il faudra brancher Brevo.
5. **Offre gratuite.** Supabase met un projet gratuit en pause après une semaine sans activité et ne
   fait pas de sauvegarde. Inacceptable une fois les adhérents inscrits.
6. **Vercel.** La formule gratuite est réservée à un usage non commercial. À vérifier dans leurs
   conditions pour une association qui encaisse des cotisations.
7. **Données personnelles.** Mentions légales, durées de conservation et registre RGPD à compléter
   avant l'ouverture.

## 5. État des fonctionnalités

| Fonctionnalité | État |
| --- | --- |
| Inscription, connexion, mot de passe | Écrans faits. **E-mails à brancher sur Brevo** |
| Tableau de bord, ma fiche, mon adhésion, paramètres | Écrans faits |
| Gestion : valider les demandes et les fiches, adhésions déjà payées | Écran fait, sans e-mail automatique |
| Gestion : inviter un nouvel adhérent (mail envoyé après paiement HelloAsso validé) | Fait (17 déc. 2026) : migration 0009, `api/invitation.js`, panneau en tête de l'écran Gestion. Exige `BREVO_API_KEY` dans Vercel |
| Annuaire, messagerie, forum | Écrans faits |
| Subventions et agenda des échéances, ressources, événements | Écrans faits, **contenus à saisir par l'équipe** |
| Saisie des contenus par l'équipe | Écran fait |
| Comptes, rôles, journal d'audit | Règles testées, rôles attribués par requête SQL |
| Annuaire (82 fiches, public et enrichi) | En base. Le site public lit encore `reseau.html` |
| Formules, statuts d'adhésion, offre Pionnier·e | En base. Réglages sans écran |
| Prise en compte d'un paiement, doublons, remboursement | Base testée. **HelloAsso non branché** |
| Messagerie et blocage | Écran fait, sans pièces jointes ni e-mails |
| Forum, modération | Écran fait (masquer un message). File des signalements, pièces jointes et résumés à faire |
| Export et suppression du compte | Base testée, à revérifier sur le vrai Supabase |
| Justificatif étudiant | Statut testé. Dépôt du fichier à faire |
| Reste du back-office (formules, statistiques, signalements) | À faire |
| Intégration HelloAsso, import CSV, rappels J-30, J-7, J-1 | À faire |
| Avantages partenaires, actualités, newsletter | Phase 2 |
| Recommandations, Mon réseau, rendez-vous, groupes, statistiques | Phase 3 |
| Documentation d'administration, variables d'environnement | Avec les écrans |

Ordre de la suite : connexion et fiche, puis adhésion et back-office des membres, puis HelloAsso,
puis messagerie et forum.

## 6. Coûts mensuels estimés (dollars)

Prix lus le 11 décembre 2026 sur [Supabase](https://supabase.com/pricing) (Pro dès 25 $) et
[Vercel](https://vercel.com/pricing) (Pro 20 $ par personne). Le prix payant de Brevo vient de
sources tierces : à confirmer.

| Comptes | Supabase | Vercel | Brevo | Total |
| --- | --- | --- | --- | --- |
| Essais, sans vrais membres | 0 | 0 | 0 | 0 |
| Environ 200 | 25 | 0 à 20 | 0 (300 e-mails par jour) | 25 à 45 |
| Environ 1 000 | 25 | 20 | environ 10 à 15 | 55 à 60 |
| Environ 5 000 | 25 et dépassements | 20 | à chiffrer selon les envois | 60 et plus |

Aucun service payant n'a été souscrit.

### Rester à 0 €

- Supabase gratuit, avec une tâche quotidienne (rappels de renouvellement) qui évite la mise en
  pause, et une copie hebdomadaire de la base hors du dépôt public. **Ni l'une ni l'autre ne sont
  encore construites.**
- Brevo gratuit : notifications du forum en résumé quotidien pour tenir sous 300 e-mails par jour.
- Photos compressées, justificatifs étudiants supprimés après vérification.
- Hébergement : les [conditions de Vercel](https://vercel.com/legal/terms) limitent la formule
  gratuite à un usage « personnel ou non commercial », sans définir ce dernier mot. À trancher avant
  l'ouverture : rester sur Vercel avec ce risque, ou passer sur
  [Cloudflare](https://developers.cloudflare.com/pages/platform/limits/) (conditions à relire,
  `api/demande.js` à adapter, DNS à changer chez OVH).

## 7. Ce qu'il faut faire de votre côté pour continuer

1. Créer un compte et un projet gratuit sur supabase.com, région **Europe (Paris)** de préférence.
2. Installer la base : copier `supabase/migrations/*.sql`, dans l'ordre, dans le « SQL Editor ».
3. Transmettre l'adresse du projet et la clé **publishable** (publiques par nature). Ne jamais
   copier la clé **secret** ni le mot de passe de la base dans une conversation.
4. Plus tard, pour HelloAsso : créer une clé d'API dans l'espace de l'association, et vérifier la
   durée de validité réglée sur chaque tarif.

## 8. Technique

- `supabase/migrations/` : la base, à exécuter dans l'ordre. Un fichier déjà exécuté ne se modifie
  plus : toute évolution passe par un nouveau fichier.
- `espace/` : les écrans. `tests/espace.html` les joue contre une base d'essai (`window.essai()`).
- Invitation après paiement : dans Gestion, « Inviter un nouvel adhérent » (prénom + adresse e-mail du paiement HelloAsso). La fonction `api/invitation.js` fait vérifier le droit par la base (`admin_invite_member`, équipe adhésions, avec le jeton de l'appelant, sans clé secrète Supabase), l'écrit au journal, puis envoie le mail par Brevo (expéditeur `BREVO_EXPEDITEUR`, sinon contact@reseau-ksn.fr). Le mail renvoie vers `/espace/#/inscription` et demande la même adresse que le paiement.
- Premier administrateur : `insert into public.admin_roles select id, 'super_admin' from
  auth.users where email = '…';` dans le SQL Editor.
- `supabase/outils/import_annuaire.py` : reprend les fiches de `reseau.html`. À relancer juste avant
  la mise en production si l'annuaire a changé.
- `tests/` : servir la racine du dépôt (`python3 -m http.server`) puis ouvrir `/tests/index.html`.
  Les migrations sont jouées sur un PostgreSQL dans le navigateur, avec une imitation minimale de
  Supabase. Cela ne remplace pas un essai sur le vrai projet.
- `.vercelignore` : empêche ces dossiers d'être servis par le site.
