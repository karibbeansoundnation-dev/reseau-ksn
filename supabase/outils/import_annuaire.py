"""Reprend les fiches de reseau.html dans la base.

À lancer depuis la racine du dépôt : python3 -I supabase/outils/import_annuaire.py
Les identifiants sont calculés à partir du nom : relancer le script ne crée pas de doublon.
"""
import html
import re
import uuid

SOURCE = 'reseau.html'
SORTIE = 'supabase/migrations/0006_annuaire_existant.sql'


def sql(texte):
    return "'" + texte.replace("'", "''") + "'"


def champ(motif, fiche):
    trouve = re.search(motif, fiche, re.S)
    return html.unescape(trouve.group(1)).strip() if trouve else ''


page = open(SOURCE, encoding='utf-8').read()
fiches = re.findall(r'<li class="membre-card.*?</li>', page, re.S)
lignes = ['-- Généré par supabase/outils/import_annuaire.py : ne pas modifier à la main.',
          f'-- {len(fiches)} fiches reprises de reseau.html, sans aucune coordonnée.', '']
vus = set()

for fiche in fiches:
    nom = champ(r'class="membre-nom">(.*?)<', fiche)
    role = champ(r'class="membre-role">(.*?)<', fiche)
    ident = uuid.uuid5(uuid.NAMESPACE_URL, 'https://www.reseau-ksn.fr/annuaire/' + nom.lower())
    assert nom and ident not in vus, f'nom vide ou en double : {nom!r}'
    vus.add(ident)
    lignes.append(
        'insert into public.profiles (id, full_name, headline, status) values '
        f"('{ident}', {sql(nom)}, {sql(role) if role else 'null'}, 'published') "
        'on conflict (id) do nothing;')
    for table, colonne, liste, attribut in (
            ('profile_territories', 'territory_id', 'territories', 'data-origines'),
            ('profile_sectors', 'sector_id', 'sectors', 'data-secteurs')):
        valeurs = [html.unescape(v) for v in champ(attribut + r'="([^"]*)"', fiche).split('|') if v]
        if valeurs:
            lignes.append(
                f'insert into public.{table} (profile_id, {colonne}) '
                f"select '{ident}', id from public.{liste} "
                f"where name in ({', '.join(map(sql, valeurs))}) on conflict do nothing;")

open(SORTIE, 'w', encoding='utf-8').write('\n'.join(lignes) + '\n')
print(len(fiches), 'fiches écrites dans', SORTIE)
