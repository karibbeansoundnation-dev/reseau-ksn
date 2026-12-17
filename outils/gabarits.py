#!/usr/bin/env python3
"""Recopie l'en-tête, le pied de page et les balises communes dans toutes les pages.

Le site reste fait de pages HTML ordinaires : ce script ne remplace que ce qui se
trouve entre les repères <!--tete-->, <!--entete--> et <!--pied-->.
À lancer après toute modification ci-dessous :  python3 outils/gabarits.py
"""
import re
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
SITE = 'https://www.reseau-ksn.fr/'
VERSION = '20261217b'
FORMULAIRE = 'https://docs.google.com/forms/d/e/1FAIpQLSeMUiCK9j-1dovOmoLcfOuLYrcoKJemXE-Xy8l3xBTi8yRPUw/viewform'

PAGES = ['index.html', 'ksn.html', 'reseau.html', 'actions.html', 'partenariats.html',
         'nous-rejoindre.html', 'actus.html', 'contact.html', 'newsletter.html', 'mentions-legales.html']
MENU = [('ksn.html', 'Le projet'), ('reseau.html', 'Le réseau'), ('actions.html', 'Nos actions'),
        ('partenariats.html', 'Partenariats'), ('nous-rejoindre.html', 'Adhésion')]


def courant(href, page):
    return ' aria-current="page"' if href == page else ''


def tete(page, titre, description):
    url = SITE + ('' if page == 'index.html' else page)
    return f'''<meta name="theme-color" content="#FFFFFF">
<link rel="canonical" href="{url}">
<meta property="og:type" content="website">
<meta property="og:locale" content="fr_FR">
<meta property="og:site_name" content="Karibbean Sound Nation">
<meta property="og:title" content="{titre}">
<meta property="og:description" content="{description}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{SITE}assets/mail-entete.jpg">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/png" href="assets/favicon.png">
<link rel="apple-touch-icon" href="assets/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wdth,wght@75..100,400..700&display=swap">
<link rel="stylesheet" href="css/style.css?v={VERSION}">
<script>document.documentElement.classList.add('js');</script>
<!-- Statistiques de visites Vercel (sans cookie) -->
<script>window.va=window.va||function(){{(window.vaq=window.vaq||[]).push(arguments);}};</script>
<script defer src="/_vercel/insights/script.js"></script>'''


def entete(page):
    liens = '\n'.join(f'          <li><a href="{h}"{courant(h, page)}>{t}</a></li>' for h, t in MENU)
    return f'''<a class="evitement" href="#contenu">Aller au contenu</a>
<header class="entete">
  <div class="page">
    <a class="marque" href="index.html"><img src="assets/logo-mark-120.png" width="38" height="36" alt=""><b>KSN<small>Karibbean Sound Nation</small></b></a>
    <nav class="menu" id="menu" aria-label="Navigation principale">
      <ul class="menu-liens">
{liens}
      </ul>
      <div class="menu-plus">
        <ul>
          <li><a href="actus.html">Actualités</a></li>
          <li><a href="contact.html">Contact</a></li>
          <li><a href="/espace/">Espace adhérent</a></li>
        </ul>
        <a class="btn" href="nous-rejoindre.html#demande">Devenir membre</a>
      </div>
    </nav>
    <div class="entete-actions">
      <a class="lien-espace" href="/espace/">Espace adhérent</a>
      <a class="btn btn-sm" href="nous-rejoindre.html#demande">Devenir membre</a>
    </div>
    <button class="ouvrir" type="button" data-menu aria-expanded="false" aria-controls="menu"><span>Menu</span></button>
  </div>
</header>'''


def pied():
    return f'''<footer class="pied">
  <div class="page">
    <div class="pied-colonnes">
      <div>
        <img class="pied-logo" src="assets/logo-mark-120.png" width="48" height="45" alt="">
        <p><b>Karibbean Sound Nation</b></p>
        <p class="petit">Réseau professionnel de l'industrie musicale antillo-guyanaise.<br>Association loi 1901 basée en Martinique.</p>
      </div>
      <div>
        <h4>Le site</h4>
        <ul>
          <li><a href="ksn.html">Le projet</a></li>
          <li><a href="reseau.html">Le réseau</a></li>
          <li><a href="actions.html">Nos actions</a></li>
          <li><a href="partenariats.html">Partenariats</a></li>
          <li><a href="actus.html">Actualités et agenda</a></li>
        </ul>
      </div>
      <div>
        <h4>Participer</h4>
        <ul>
          <li><a href="nous-rejoindre.html">Adhésion</a></li>
          <li><a href="/espace/">Espace adhérent</a></li>
          <li><a href="{FORMULAIRE}" target="_blank" rel="noopener">Référencement gratuit</a></li>
          <li><a href="newsletter.html">Newsletter</a></li>
          <li><a href="contact.html">Nous écrire</a></li>
        </ul>
      </div>
      <div>
        <h4>Contact et documents</h4>
        <ul>
          <li><a href="mailto:contact@reseau-ksn.fr">contact@reseau-ksn.fr</a></li>
          <li><a href="partenariats.html#documents">Documents de l'association</a></li>
          <li><a href="mentions-legales.html">Mentions légales</a></li>
          <li><a href="mentions-legales.html#donnees">Données personnelles</a></li>
        </ul>
      </div>
    </div>
    <p class="signature"><span>Faire filière.</span> <span>Faire ensemble.</span></p>
    <p class="petit pied-fin">© 2026 Karibbean Sound Nation · Martinique, Guadeloupe, Guyane, Paris</p>
  </div>
</footer>'''


def remplacer(texte, nom, contenu, page):
    motif = re.compile(rf'<!--{nom}-->.*?<!--/{nom}-->', re.S)
    if len(motif.findall(texte)) != 1:
        raise SystemExit(f'{page} : repère « {nom} » absent ou en double')
    return motif.sub(lambda _: f'<!--{nom}-->\n{contenu}\n<!--/{nom}-->', texte)


for page in PAGES:
    chemin = RACINE / page
    t = chemin.read_text(encoding='utf-8')
    titre = re.search(r'<title>(.*?)</title>', t, re.S).group(1)
    description = re.search(r'<meta name="description" content="(.*?)">', t, re.S).group(1)
    t = remplacer(t, 'tete', tete(page, titre, description), page)
    t = remplacer(t, 'entete', entete(page), page)
    t = remplacer(t, 'pied', pied(), page)
    t = re.sub(r'js/main\.js\?v=\w+', f'js/main.js?v={VERSION}', t)
    chemin.write_text(t, encoding='utf-8')

plan = ''.join(f'  <url><loc>{SITE}{"" if p == "index.html" else p}</loc></url>\n' for p in PAGES)
(RACINE / 'sitemap.xml').write_text(
    f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{plan}</urlset>\n', encoding='utf-8')
print(f'{len(PAGES)} pages et sitemap.xml mis à jour')
