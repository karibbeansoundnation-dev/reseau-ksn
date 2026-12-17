// ============================================================
// KSN : scripts du site (menu, annuaire, actualités, formulaires, apparitions)
// ============================================================

// --- À PERSONNALISER ---------------------------------------
// Adresse de KSN (newsletter, contact, messages d'erreur) :
const KSN_EMAIL = "contact@reseau-ksn.fr";
// ------------------------------------------------------------

const racine = document.documentElement;
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Menu plein écran (sous 1100 px) : bouton, tap sur un lien, Échap
const boutonMenu = document.querySelector("[data-menu]");
const menu = document.getElementById('menu');
function setMenu(open) {
  if (!boutonMenu) return;
  racine.classList.toggle('menu-ouvert', open);
  boutonMenu.setAttribute('aria-expanded', String(open));
  boutonMenu.querySelector('span').textContent = open ? 'Fermer' : 'Menu';
}
boutonMenu?.addEventListener('click', () => setMenu(!racine.classList.contains('menu-ouvert')));
menu?.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && racine.classList.contains('menu-ouvert')) { setMenu(false); boutonMenu.focus(); }
});
window.addEventListener('pageshow', () => setMenu(false));   // retour arrière : le menu ne doit pas rester ouvert
window.matchMedia('(min-width: 1100px)').addEventListener('change', (e) => { if (e.matches) setMenu(false); });

// En-tête : filet dès que la page défile
const entete = document.querySelector('.entete');
const suivre = () => entete?.classList.toggle('fixe', window.scrollY > 16);
window.addEventListener('scroll', suivre, { passive: true });
suivre();

// Annuaire (page réseau) : recherche, filtres territoire et secteur, pastilles de territoire, filtres actifs,
// pages de 12 fiches (8 sur tablette, 5 sur téléphone). Sans JavaScript, toute la liste reste affichée.
const annuaire = document.querySelector('.annuaire');
if (annuaire) {
  const mqGrand = window.matchMedia('(min-width: 901px)');   // 3 colonnes
  const mqMoyen = window.matchMedia('(min-width: 601px)');   // 2 colonnes
  const parPage = () => (mqGrand.matches ? 12 : mqMoyen.matches ? 8 : 5);
  let taille = parPage();
  let cartes = [...annuaire.querySelectorAll('.membre-card')];
  const fSearch = document.getElementById('f-search');
  const fOrigine = document.getElementById('f-origine');
  const fSecteur = document.getElementById('f-secteur');
  const fForm = document.getElementById('f-form');
  const fToggle = document.getElementById('f-toggle');
  const fPanel = document.getElementById('f-panel');
  const fBadge = document.getElementById('f-badge');
  const fQuick = document.getElementById('f-quick');
  const fReset = document.getElementById('f-reset');
  const fActive = document.getElementById('f-active');
  const compte = document.getElementById('f-count');
  const vide = document.getElementById('f-empty');
  const pager = document.getElementById('pager');
  const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  // La recherche porte sur le nom, le territoire, le rôle et la structure, pas sur les secteurs (ceux-ci ont leur filtre).
  let textes = new Map();
  const indexer = () => {
    textes = new Map(cartes.map((c) => [c, norm(
      ['.membre-nom', '.membre-type', '.membre-role', '.membre-structure'].map((s) => c.querySelector(s)?.textContent || '').join(' ')
    )]));
  };
  indexer();
  let page = 1;

  const correspond = (c, q, o, s) =>
    (!q || textes.get(c).includes(q)) &&
    (!o || c.dataset.origines.split('|').includes(o)) &&
    (!s || c.dataset.secteurs.split('|').includes(s));

  // Rôles longs : 3 lignes puis « Lire la suite » (le bouton n'apparaît que si le texte est vraiment coupé)
  const preparer = (c) => {
    const role = c.querySelector('.membre-role');
    if (!role) return;
    role.classList.add('is-clamped');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'membre-more';
    b.textContent = 'Lire la suite';
    b.hidden = true;
    b.setAttribute('aria-expanded', 'false');
    b.addEventListener('click', () => {
      const ouvert = role.classList.toggle('is-open');
      b.textContent = ouvert ? 'Réduire' : 'Lire la suite';
      b.setAttribute('aria-expanded', String(ouvert));
    });
    role.after(b);
  };
  cartes.forEach(preparer);
  function mesurer() {
    cartes.forEach((c) => {
      if (c.hidden) return;
      const role = c.querySelector('.membre-role');
      const b = c.querySelector('.membre-more');
      if (!role || !b || role.classList.contains('is-open')) return;
      b.hidden = !(role.scrollHeight > role.clientHeight + 1);
    });
  }

  function bouton(texte, cible, { actif = false, desactive = false, label = '', classe = '' } = {}) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = texte;
    if (classe) b.className = classe;
    if (label) b.setAttribute('aria-label', label);
    if (actif) b.setAttribute('aria-current', 'page');
    if (desactive) b.disabled = true;
    else b.addEventListener('click', () => { page = cible; rendre(true); });
    return b;
  }

  function numeros(pages) {
    // 1 … page-1 page page+1 … dernière
    const sel = new Set([1, pages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pages));
    const liste = [...sel].sort((a, b) => a - b);
    const sortie = [];
    liste.forEach((n, i) => {
      if (i && n - liste[i - 1] === 2) sortie.push(n - 1);        // un seul numéro manquant : on l'affiche
      else if (i && n - liste[i - 1] > 2) sortie.push('…');
      sortie.push(n);
    });
    return sortie;
  }

  // Filtres actifs : une pastille par filtre, un clic la retire
  function pastilles(q, o, s) {
    const liste = [];
    if (q) liste.push({ texte: '« ' + fSearch.value.trim() + ' »', retirer: () => { fSearch.value = ''; } });
    if (o) liste.push({ texte: o, retirer: () => { fOrigine.value = ''; } });
    if (s) liste.push({ texte: s, retirer: () => { fSecteur.value = ''; } });
    const ul = fActive.querySelector('ul');
    ul.replaceChildren(...liste.map(({ texte, retirer }) => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = texte;
      b.setAttribute('aria-label', 'Retirer le filtre : ' + texte);
      b.addEventListener('click', () => { retirer(); page = 1; rendre(false); });
      li.append(b);
      return li;
    }));
    fActive.hidden = liste.length === 0;
    if (fReset) fReset.hidden = liste.length === 0;
  }

  function rendre(defiler) {
    const q = norm(fSearch?.value || '').trim();
    const o = fOrigine?.value || '', s = fSecteur?.value || '';
    const trouvees = cartes.filter((c) => correspond(c, q, o, s));
    const pages = Math.max(1, Math.ceil(trouvees.length / taille));
    page = Math.min(Math.max(page, 1), pages);
    const debut = (page - 1) * taille;
    const visibles = new Set(trouvees.slice(debut, debut + taille));
    cartes.forEach((c) => { c.hidden = !visibles.has(c); });

    const n = trouvees.length;
    if (compte) {
      const nombre = document.createElement('strong');
      nombre.textContent = String(n);
      compte.replaceChildren(nombre, n > 1 ? ' membres dans l’annuaire' : ' membre dans l’annuaire');
    }
    if (vide) vide.hidden = n > 0;

    // Barre de filtres : compteur sur le bouton, pastilles de territoire, filtres actifs
    const nbSelects = (o ? 1 : 0) + (s ? 1 : 0);
    if (fBadge) { fBadge.textContent = String(nbSelects); fBadge.hidden = nbSelects === 0; }
    fQuick?.querySelectorAll('[data-origine]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.origine === o)));
    if (fActive) pastilles(q, o, s);

    if (pager) {
      pager.replaceChildren();
      pager.hidden = pages < 2;
      if (pages > 1) {
        pager.append(bouton('Précédent', page - 1, { desactive: page === 1, classe: 'pager-nav' }));
        const nums = document.createElement('span');
        nums.className = 'pager-nums';
        numeros(pages).forEach((x) => {
          if (x === '…') {
            const e = document.createElement('span');
            e.textContent = '…';
            e.setAttribute('aria-hidden', 'true');
            nums.append(e);
          } else {
            nums.append(bouton(String(x), x, { actif: x === page, label: 'Page ' + x }));
          }
        });
        pager.append(nums);
        const info = document.createElement('span');
        info.className = 'pager-info';
        info.textContent = 'Page ' + page + ' sur ' + pages;
        pager.append(info);
        pager.append(bouton('Suivant', page + 1, { desactive: page === pages, classe: 'pager-nav' }));
      }
    }
    mesurer();
    if (defiler) document.getElementById('filtres')?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  }

  [fSearch, fOrigine, fSecteur].forEach((el) => el?.addEventListener('input', () => { page = 1; rendre(false); }));
  fForm?.addEventListener('submit', (e) => { e.preventDefault(); page = 1; rendre(true); fSearch.blur(); });

  // Boutons réservés à JavaScript : filtres repliables, territoires, réinitialiser
  if (fToggle && fPanel) {
    fPanel.hidden = true;
    fToggle.hidden = false;
    fToggle.addEventListener('click', () => {
      const ouvert = fPanel.hidden;
      fPanel.hidden = !ouvert;
      fToggle.setAttribute('aria-expanded', String(ouvert));
    });
  }
  if (fQuick) {
    fQuick.hidden = false;
    fQuick.querySelectorAll('[data-origine]').forEach((b) => b.addEventListener('click', () => {
      fOrigine.value = fOrigine.value === b.dataset.origine ? '' : b.dataset.origine;
      page = 1;
      rendre(false);
    }));
  }
  fReset?.addEventListener('click', () => {
    fSearch.value = ''; fOrigine.value = ''; fSecteur.value = '';
    page = 1;
    rendre(false);
  });

  // Le nombre de fiches par page suit le nombre de colonnes : on garde la même première fiche à l'écran
  const surChangement = () => {
    const nouvelle = parPage();
    if (nouvelle === taille) return;
    page = Math.floor(((page - 1) * taille) / nouvelle) + 1;
    taille = nouvelle;
    rendre(false);
  };
  mqGrand.addEventListener('change', surChangement);
  mqMoyen.addEventListener('change', surChangement);
  let attente = 0;
  window.addEventListener('resize', () => { cancelAnimationFrame(attente); attente = requestAnimationFrame(mesurer); });

  // Recherche lancée depuis l'accueil : reseau.html?q=… ou ?territoire=…
  const demande = new URLSearchParams(location.search);
  if (demande.get('q')) fSearch.value = demande.get('q');
  const t = demande.get('territoire');
  if (t && [...fOrigine.options].some((o) => o.value === t)) fOrigine.value = t;

  rendre(false);

  // Liste à jour : lue dans le Google Sheet de l'équipe via /api/annuaire.
  // Si elle ne répond pas (ou sans JavaScript), la liste écrite dans la page reste affichée.
  const fabriquer = (f) => {
    const li = document.createElement('li');
    li.className = 'membre-card';
    li.dataset.origines = f.origines.join('|');
    li.dataset.secteurs = f.secteurs.join('|');
    const nom = document.createElement('b');
    nom.className = 'membre-nom';
    nom.textContent = f.nom;
    if (f.structure) {
      const bloc = document.createElement('div');
      bloc.className = 'membre-id';
      const st = document.createElement('p');
      st.className = 'membre-structure';
      if (f.lien) {
        const a = document.createElement('a');
        a.href = f.lien;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = f.structure;
        st.append(a);
      } else st.textContent = f.structure;
      bloc.append(nom, st);
      li.append(bloc);
    } else li.append(nom);
    const corps = document.createElement('div');
    const role = document.createElement('p');
    role.className = 'membre-role';
    role.textContent = f.roles;
    corps.append(role);
    if (f.secteursAffiche) {
      const sect = document.createElement('p');
      sect.className = 'membre-secteurs';
      sect.textContent = f.secteursAffiche;
      corps.append(sect);
    }
    const type = document.createElement('span');
    type.className = 'membre-type';
    type.textContent = f.territoire;
    li.append(corps, type);
    return li;
  };
  fetch('/api/annuaire', { headers: { Accept: 'application/json' } })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (!d || !d.ok || !Array.isArray(d.fiches) || d.fiches.length === 0) return;
      cartes = d.fiches.map(fabriquer);
      annuaire.replaceChildren(...cartes);
      cartes.forEach(preparer);
      indexer();
      document.querySelectorAll('[data-nb-fiches]').forEach((el) => { el.textContent = String(cartes.length); });
      rendre(false);
    })
    .catch(() => {});
}

// Accueil : le nombre de fiches suit le Google Sheet (la valeur écrite dans la page reste en repli)
if (!annuaire && document.querySelector('[data-nb-fiches]')) {
  fetch('/api/annuaire', { headers: { Accept: 'application/json' } })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (d && d.ok && d.total > 0) document.querySelectorAll('[data-nb-fiches]').forEach((el) => { el.textContent = String(d.total); });
    })
    .catch(() => {});
}

// Actualités : filtre par catégorie
const puces = document.querySelectorAll('[data-filter]');
puces.forEach((puce) => puce.addEventListener('click', () => {
  const f = puce.dataset.filter;
  puces.forEach((p) => p.setAttribute('aria-pressed', String(p === puce)));
  document.querySelectorAll('.news[data-cat]').forEach((n) => { n.hidden = f !== 'all' && n.dataset.cat !== f; });
}));

// Demande d'adhésion (sans paiement) : envoyée à /api/demande, qui prévient KSN par e-mail
const formAdhesion = document.getElementById('form-adhesion');
formAdhesion?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const bouton = formAdhesion.querySelector('button[type="submit"]');
  const message = formAdhesion.querySelector('.form-message');
  const donnees = Object.fromEntries(new FormData(formAdhesion));
  donnees.accord = formAdhesion.elements.accord.checked;
  bouton.disabled = true;
  bouton.textContent = 'Envoi en cours';
  message.hidden = true;
  let ok = false;
  try {
    const reponse = await fetch('/api/demande', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(donnees)
    });
    ok = reponse.ok;
  } catch (_) { /* pas de réseau : message d'erreur ci-dessous */ }
  bouton.disabled = false;
  bouton.textContent = 'Envoyer ma demande';
  message.hidden = false;
  message.classList.toggle('erreur', !ok);
  if (ok) {
    formAdhesion.reset();
    message.textContent = "Votre demande est envoyée. Elle sera validée sous 14 jours, et vous n'avez rien à payer pour l'instant.";
  } else {
    message.textContent = "L'envoi n'a pas fonctionné. Réessayez, ou écrivez-nous à " + KSN_EMAIL + '.';
  }
});

// Newsletter → e-mail pré-rempli à l'équipe KSN (pas de service d'envoi branché)
document.getElementById('form-newsletter')?.addEventListener('submit', (e) => {
  e.preventDefault();
  const email = document.getElementById('n-email').value.trim();
  const body = `Bonjour KSN, merci de m'inscrire à la newsletter.\nMon e-mail : ${email}`;
  location.href = `mailto:${KSN_EMAIL}?subject=${encodeURIComponent('Inscription newsletter KSN')}&body=${encodeURIComponent(body)}`;
});

// Page Contact → e-mail pré-rempli à l'équipe KSN (pas de service d'envoi branché)
document.getElementById('form-contact')?.addEventListener('submit', (e) => {
  e.preventDefault();
  const nom = document.getElementById('c-nom').value.trim();
  const email = document.getElementById('c-email').value.trim();
  const sujet = document.getElementById('c-sujet').value;
  const message = document.getElementById('c-message').value.trim();
  const body = `${message}\n\n${nom}\n${email}`;
  location.href = `mailto:${KSN_EMAIL}?subject=${encodeURIComponent('Contact KSN : ' + sujet)}&body=${encodeURIComponent(body)}`;
});

// Page Partenariats → e-mail pré-rempli à l'équipe KSN (même principe que le contact)
document.getElementById('form-partenariat')?.addEventListener('submit', (e) => {
  e.preventDefault();
  const v = (id) => document.getElementById(id).value.trim();
  const body = `${v('p-message')}\n\n${v('p-nom')}\n${v('p-structure')} (${v('p-type')})\n${v('p-email')}`;
  location.href = `mailto:${KSN_EMAIL}?subject=${encodeURIComponent('Partenariat KSN : ' + v('p-structure'))}&body=${encodeURIComponent(body)}`;
});

// Apparitions discrètes : seulement ce qui est sous la première vue
if (!reduceMotion && 'IntersectionObserver' in window) {
  const io = new IntersectionObserver((vues) => vues.forEach((v) => {
    if (v.isIntersecting) { v.target.classList.add('vu'); io.unobserve(v.target); }
  }), { rootMargin: '0px 0px -8% 0px' });
  document.querySelectorAll('[data-apparait]').forEach((el) => {
    if (el.getBoundingClientRect().top > window.innerHeight) { el.classList.add('attend'); io.observe(el); }
  });
}
