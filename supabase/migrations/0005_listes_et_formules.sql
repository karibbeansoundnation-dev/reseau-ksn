-- Valeurs de départ. Tout est modifiable ensuite depuis le back-office.

insert into public.settings (key, value, label) values
  ('validation_avant_paiement', 'true', 'La demande est validée avant le paiement'),
  ('activation_automatique', 'false', 'Activer dès le paiement, sans validation'),
  ('acceptation_entre_adherents', 'false', 'Exiger une acceptation entre adhérents'),
  ('delai_activation_heures', '72', 'Délai annoncé pour activer un accès'),
  ('limite_nouvelles_conversations_par_jour', '20', 'Prises de contact par jour'),
  ('limite_messages_par_heure', '60', 'Messages privés par heure'),
  ('limite_publications_par_heure', '20', 'Publications du forum par heure'),
  ('delai_publication_nouveau_compte_heures', '24', 'Attente avant de publier (compte neuf)'),
  ('liens_max_par_message', '3', 'Liens autorisés par message du forum'),
  ('version_charte_forum', '1', 'Version de la charte à accepter');

insert into public.territories (name, main, position) values
  ('Martinique', true, 1), ('Guadeloupe', true, 2), ('Guyane', true, 3),
  ('Saint-Martin', false, 4), ('Saint-Barthélemy', false, 5),
  ('Paris et Île-de-France', false, 6), ('Reste de l''Hexagone', false, 7),
  ('Diaspora caribéenne', false, 8), ('Ailleurs', false, 9);

-- les domaines de l'annuaire actuel
insert into public.sectors (name, position) values
  ('Artiste, création', 1), ('Production, label, édition', 2),
  ('Management, booking, projets', 3), ('Direction artistique, communication', 4),
  ('Technique, son, image', 5), ('Événementiel', 6), ('Média, journalisme', 7),
  ('Culture, formation, médiation', 8), ('Administration, juridique', 9), ('Autre', 10);

insert into public.professions (name, position)
select name, row_number() over () from unnest(array[
  'Artistes', 'Auteurs-compositeurs', 'Beatmakers', 'Producteurs', 'Labels',
  'Éditeurs musicaux', 'Managers', 'Bookeurs', 'Distributeurs', 'Attachés de presse',
  'Professionnels du marketing', 'Administrateurs de production',
  'Organisateurs d''événements', 'Promoteurs', 'Ingénieurs du son', 'Techniciens',
  'Studios d''enregistrement', 'Réalisateurs', 'Photographes', 'Graphistes', 'Médias',
  'Institutions', 'Associations', 'Organismes de formation', 'Prestataires de services'
]) as name;

-- « a_venir » : l'avantage ne doit pas être présenté comme acquis tant qu'il n'existe pas.
insert into public.membership_plans
  (code, name, audience, price_cents, helloasso_tier, needs_school, needs_proof, position, benefits)
select code, name, audience, price, tier, school, school, position, '[
  {"label": "Soirée adhérents trimestrielle", "status": "actif"},
  {"label": "Newsletter mensuelle", "status": "a_venir"},
  {"label": "Annuaire professionnel complet", "status": "a_venir"},
  {"label": "Messagerie professionnelle", "status": "a_venir"},
  {"label": "Forum des membres", "status": "a_venir"},
  {"label": "Calendrier des subventions et appels à projets", "status": "a_venir"},
  {"label": "Fiches pratiques et contrats types", "status": "a_venir"},
  {"label": "Fiche professionnelle enrichie et badge « Membre KSN »", "status": "a_venir"},
  {"label": "Actualités professionnelles", "status": "a_venir"},
  {"label": "Réductions auprès des partenaires", "status": "a_venir"}
]'::jsonb
from (values
  ('fanmi', 'Fanmi', 'individual', 4000, 'Fanmi · Adhésion annuelle', false, 1),
  ('fanmi_jeunes', 'Fanmi Jeunes', 'student', 2000, 'Fanmi Jeunes · Adhésion étudiante', true, 2),
  ('poto_mitan', 'Poto-mitan', 'structure', 8000, 'Poto-mitan · Adhésion structure', false, 3)
) as v(code, name, audience, price, tier, school, position);

-- Intitulé provisoire. Le tarif HelloAsso correspondant reste à renseigner.
insert into public.launch_offers
  (name, badge_name, page_title, starts_on, ends_on, plan_codes, duration_months)
values ('Pionnier·e', 'Pionnier·e KSN', 'Ils ont lancé le réseau',
        '2026-12-20', '2027-01-31', '{fanmi}', 12);

insert into public.forum_categories (name, description, position, writers) values
  ('Présentations', 'Les nouveaux membres se présentent.', 1, 'membres'),
  ('Entraide administrative', 'Sacem, droits, contrats, statuts.', 2, 'membres'),
  ('Financements et subventions', 'Questions sur les dispositifs et retours d''expérience.', 3, 'membres'),
  ('Opportunités', 'Appels à candidatures, prestataires, collaborations.', 4, 'membres'),
  ('Production, édition et distribution', null, 5, 'membres'),
  ('Spectacle vivant et événementiel', null, 6, 'membres'),
  ('Communication et marketing', null, 7, 'membres'),
  ('Martinique', 'Sujets locaux.', 8, 'membres'),
  ('Guadeloupe', 'Sujets locaux.', 9, 'membres'),
  ('Guyane', 'Sujets locaux.', 10, 'membres'),
  ('Annonces KSN', 'Les annonces officielles du réseau.', 11, 'equipe'),
  ('Idées et retours', 'Vos propositions pour le réseau.', 12, 'membres');
