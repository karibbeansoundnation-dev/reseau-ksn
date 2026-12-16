#!/usr/bin/env python3
"""Dessine la carte de la Caraïbe de l'accueil et la place dans index.html.

Fond de carte : Natural Earth (domaine public), fichier ne_50m_admin_0_countries.geojson,
à télécharger depuis github.com/nvkelso/natural-earth-vector (dossier geojson).
    python3 outils/carte.py chemin/vers/ne_50m_admin_0_countries.geojson
"""
import json, math, re, sys
from pathlib import Path

LON0, LON1, LAT0, LAT1 = -89.5, -46.0, 0.9, 27.5      # cadre de la carte
L = 660
K = L / ((LON1 - LON0) * math.cos(math.radians(15)))   # pixels par degré de latitude
H = round((LAT1 - LAT0) * K)


def xy(lon, lat):
    return ((lon - LON0) * math.cos(math.radians(15)) * K, (LAT1 - lat) * K)


CARAIBE = set('ATG BHS BRB CUB DMA GRD HTI JAM DOM KNA LCA VCT TTO BLZ GUY SUR PRI AIA MSR VIR VGB CYM TCA ABW CUW SXM MAF BLM'.split())
KSN = [(-61.9, -60.7, 14.2, 15.0), (-62.0, -60.9, 15.7, 16.6), (-55.0, -51.3, 1.8, 6.0)]   # Martinique, Guadeloupe, Guyane


def couper(anneau):
    """Découpe un contour au cadre (Sutherland-Hodgman)."""
    for axe, borne, sens in ((0, -2, 1), (0, L + 2, -1), (1, -2, 1), (1, H + 2, -1)):
        sortie = []
        for i, b in enumerate(anneau):
            a = anneau[i - 1]
            da, db = (a[axe] - borne) * sens, (b[axe] - borne) * sens
            if (da >= 0) != (db >= 0):
                t = da / (da - db)
                sortie.append((a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])))
            if db >= 0:
                sortie.append(b)
        anneau = sortie
        if not anneau:
            break
    return anneau


def simplifier(points, tolerance=0.35):
    garde = [points[0]]
    for p in points[1:-1]:
        if math.dist(p, garde[-1]) >= tolerance * 2:
            garde.append(p)
    garde.append(points[-1])
    return garde


def dessiner(donnees):
    couches = {'voisin': [], 'caraibe': [], 'ksn': []}
    for f in json.loads(Path(donnees).read_text(encoding='utf-8'))['features']:
        code = f['properties']['ADM0_A3']
        g = f['geometry']
        polys = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
        for poly in polys:
            anneau = poly[0]
            lon = sum(p[0] for p in anneau) / len(anneau)
            lat = sum(p[1] for p in anneau) / len(anneau)
            couche = 'caraibe' if code in CARAIBE else 'voisin'
            if code == 'FRA' and any(a <= lon <= b and c <= lat <= d for a, b, c, d in KSN):
                couche = 'ksn'
            elif code == 'NLD' and -70 < lon < -62 and lat < 20:
                couche = 'caraibe'
            pts = couper([xy(*p[:2]) for p in anneau])
            if len(pts) < 3:
                continue
            pts = simplifier(pts)
            couches[couche].append('M' + 'L'.join(f'{x:.1f} {y:.1f}' for x, y in pts) + 'Z')
    return couches


# Les petites îles : un point et un nom rangé en colonne, du nord au sud
COLONNE = [('Anguilla', -63.05, 18.22), ('Saint-Martin', -63.06, 18.05), ('Saint-Barthélemy', -62.83, 17.90),
           ('Saint-Kitts-et-Nevis', -62.73, 17.30), ('Antigua-et-Barbuda', -61.80, 17.07), ('Montserrat', -62.19, 16.75),
           ('Guadeloupe', -61.55, 16.20), ('Dominique', -61.35, 15.42), ('Martinique', -61.02, 14.65),
           ('Sainte-Lucie', -60.98, 13.90), ('Barbade', -59.55, 13.17), ('Saint-Vincent', -61.20, 13.22),
           ('Grenade', -61.68, 12.12), ('Trinité-et-Tobago', -61.25, 10.45)]
# Les autres : nom posé près du pays (nom, point lon/lat ou None, position du nom lon/lat, alignement)
AUTRES = [('Bahamas', None, (-75.4, 25.6), 'start'), ('Turques-et-Caïques', (-71.8, 21.75), (-71.2, 22.4), 'start'),
          ('Cuba', None, (-79.8, 20.7), 'middle'), ('Îles Caïmans', (-81.25, 19.31), (-82.0, 18.2), 'middle'),
          ('Jamaïque', None, (-77.3, 16.7), 'middle'), ('Haïti', None, (-73.2, 17.2), 'middle'),
          ('Rép. dominicaine', None, (-69.9, 20.5), 'middle'), ('Porto Rico', None, (-66.5, 17.0), 'middle'),
          ('Îles Vierges', (-64.75, 18.35), (-65.3, 19.4), 'middle'), ('Aruba', (-69.98, 12.52), (-70.5, 13.0), 'end'),
          ('Curaçao', (-68.99, 12.17), (-69.3, 11.0), 'middle'), ('Bonaire', (-68.27, 12.18), (-67.8, 12.5), 'start'),
          ('Belize', None, (-87.8, 17.0), 'start'), ('Guyana', None, (-59.0, 4.6), 'middle'),
          ('Suriname', None, (-56.0, 3.2), 'middle'), ('Guyane', None, (-52.6, 6.4), 'middle')]
FORTS = {'Martinique', 'Guadeloupe', 'Guyane'}


def svg(donnees):
    c = dessiner(donnees)
    s = [f'<svg viewBox="0 0 {L} {H}" role="img" aria-label="Carte de la Caraïbe. La Martinique, la Guadeloupe et la Guyane, ancrages de KSN, sont mises en avant, avec un renvoi vers Paris.">']
    for nom in ('caraibe', 'ksn'):
        s.append(f'<path class="terre {nom}" d="{"".join(c[nom])}"/>')
    x_col = xy(-57.9, 0)[0]
    milieu = xy(0, 14.6)[1]
    for i, (nom, lon, lat) in enumerate(COLONNE):
        x, y = xy(lon, lat)
        ly = milieu + (i - (len(COLONNE) - 1) / 2) * 14.5
        fort = ' fort' if nom in FORTS else ''
        s.append(f'<path class="renvoi{fort}" d="M{x:.1f} {y:.1f}L{x_col - 5:.1f} {ly:.1f}"/>')
        s.append(f'<circle class="point{fort}" cx="{x:.1f}" cy="{y:.1f}" r="{4.5 if fort else 2.2}"/>')
        s.append(f'<text class="nom{fort}" x="{x_col:.1f}" y="{ly + 4:.1f}">{nom}</text>')
    for nom, point, (lon, lat), ancre in AUTRES:
        fort = ' fort' if nom in FORTS else ''
        if point:
            x, y = xy(*point)
            s.append(f'<circle class="point{fort}" cx="{x:.1f}" cy="{y:.1f}" r="2.2"/>')
        x, y = xy(lon, lat)
        s.append(f'<text class="nom{fort}" x="{x:.1f}" y="{y:.1f}" text-anchor="{ancre}">{nom}</text>')
    x, y = xy(-61.55, 16.2)
    s.append(f'<path class="liaison" d="M{x:.1f} {y:.1f}Q{x + 20:.1f} 60 {L - 70} 30"/>')
    s.append(f'<text class="nom paris" x="{L - 12}" y="24" text-anchor="end">Paris et diasporas ↗</text>')
    s.append('</svg>')
    return ''.join(s)


def figure(donnees):
    noms = sorted([n for n, *_ in COLONNE] + [n for n, *_ in AUTRES], key=lambda n: n.replace('Î', 'I'))
    return f'''<figure class="carte">
        {svg(donnees)}
        <figcaption>
          <p class="petit"><i class="cle" aria-hidden="true"></i>Les ancrages de KSN : Martinique, Guadeloupe, Guyane, avec Paris et les diasporas.</p>
          <p class="petit carte-liste">Sur la carte : {', '.join(noms).replace('Rép. dominicaine', 'République dominicaine')}.</p>
        </figcaption>
      </figure>'''


if __name__ == '__main__':
    page = Path(__file__).resolve().parent.parent / 'index.html'
    t = page.read_text(encoding='utf-8')
    t, n = re.subn(r'<figure class="(?:trace|carte)">.*?</figure>', lambda _: figure(sys.argv[1]), t, flags=re.S)
    if n != 1:
        raise SystemExit('figure introuvable dans index.html')
    page.write_text(t, encoding='utf-8')
    print(f'carte {L}×{H} placée dans index.html ({len(t) // 1024} Ko)')
