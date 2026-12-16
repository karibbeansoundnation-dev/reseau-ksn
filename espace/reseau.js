// Le réseau : annuaire, messagerie, forum.
import {
  h, ok, instant, formulaire, champ, selecteur, panneau, vide, action, zoneMessage, lienSur, reserve,
} from './outils.js';

const MOTIFS = [
  ['collaboration', 'Collaboration artistique'], ['prestataire', 'Recherche de prestataire'],
  ['opportunite', 'Opportunité professionnelle'], ['devis', 'Demande de devis'],
  ['partenariat', 'Partenariat'], ['booking', 'Booking'], ['financement', 'Recherche de financement'],
  ['echange', 'Échange professionnel'], ['autre', 'Autre'],
];
const motif = (code) => MOTIFS.find(([c]) => c === code)?.[1] || code;
const normal = (t) => (t || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

// ---------------------------------------------------------------- annuaire

export async function annuaire(ctx, id) {
  if (id) return unProfil(ctx, id);
  const { client } = ctx;
  const fiches = ok(await client.from('profiles').select('*').eq('status', 'published').order('full_name'));
  const territoires = ok(await client.from('territories').select('*').order('position'));
  const domaines = ok(await client.from('sectors').select('*').order('position'));
  const lienT = ok(await client.from('profile_territories').select('*'));
  const lienD = ok(await client.from('profile_sectors').select('*'));
  const noms = (liens, table, cle, fiche) => liens.filter((l) => l.profile_id === fiche)
    .map((l) => table.find((x) => x.id === l[cle])?.name).filter(Boolean);
  const lignes = fiches.map((f) => {
    const t = noms(lienT, territoires, 'territory_id', f.id);
    const d = noms(lienD, domaines, 'sector_id', f.id);
    return { f, t, d, texte: normal([f.full_name, f.stage_name, f.headline, f.commune, ...t, ...d].join(' ')) };
  });

  const resultats = h('div', { class: 'cartes' });
  const compte = h('p', { class: 'aide', role: 'status' });
  let limite = 24;
  const plus = h('button', { type: 'button', class: 'btn btn-sm btn-outline' }, 'Voir plus');
  const filtres = h('form', { class: 'ksn-form filtres', onsubmit: (e) => e.preventDefault() },
    champ('recherche', 'Rechercher', { type: 'search', placeholder: 'Nom, métier, commune' }),
    selecteur('territoire', 'Territoire', [['', 'Tous'], ...territoires.map((x) => [x.name, x.name])]),
    selecteur('domaine', 'Domaine', [['', 'Tous'], ...domaines.map((x) => [x.name, x.name])]));

  const montrer = () => {
    const q = normal(filtres.elements.recherche.value);
    const t = filtres.elements.territoire.value;
    const d = filtres.elements.domaine.value;
    const trouves = lignes.filter((l) => l.texte.includes(q) && (!t || l.t.includes(t)) && (!d || l.d.includes(d)));
    compte.textContent = `${trouves.length} fiche${trouves.length > 1 ? 's' : ''}`;
    resultats.replaceChildren(...trouves.slice(0, limite).map(({ f, t: lieux, d: secteurs }) =>
      h('a', { class: 'panneau fiche', href: `#/annuaire/${f.id}` },
        h('strong', {}, f.full_name),
        h('span', {}, f.headline || secteurs.join(' · ')),
        h('span', { class: 'aide' }, lieux.join(' · ')))));
    plus.hidden = trouves.length <= limite;
  };
  filtres.addEventListener('input', () => { limite = 24; montrer(); });
  plus.addEventListener('click', () => { limite += 24; montrer(); });
  montrer();
  return [h('h1', {}, 'Annuaire'), panneau(null, filtres), compte, resultats, plus];
}

async function unProfil(ctx, id) {
  const { client } = ctx;
  const f = ok(await client.from('profiles').select('*').eq('id', id).maybeSingle());
  if (!f) return [h('h1', {}, 'Fiche introuvable'), h('a', { href: '#/annuaire' }, 'Retour à l’annuaire')];
  const d = ok(await client.from('profile_details').select('*').eq('profile_id', id).maybeSingle());
  const badges = ok(await client.rpc('profile_badges', { p_profile: id })) || [];
  const territoires = ok(await client.from('territories').select('*'));
  const lieux = ok(await client.from('profile_territories').select('*').eq('profile_id', id))
    .map((l) => territoires.find((x) => x.id === l.territory_id)?.name);

  let contact = null;
  if (f.owner_id !== ctx.moi()) {
    if (!ctx.membre) contact = reserve('La prise de contact');
    else if (!f.owner_id) {
      contact = panneau('Contacter', h('p', {}, 'Cette personne n’a pas encore activé son compte. Demandez à l’équipe KSN de faire le lien : contact@reseau-ksn.fr.'));
    } else {
      contact = panneau('Contacter', formulaire('Envoyer', async (v) => {
        const conversation = ok(await client.rpc('start_conversation', {
          p_profile: id, p_reason: v.get('motif'), p_body: v.get('texte'),
        }));
        ctx.aller(`#/messages/${conversation}`);
      },
      selecteur('motif', 'Motif', MOTIFS, 'echange'),
      champ('texte', 'Votre message', { lignes: 5, required: true, maxlength: 4000 })));
    }
  }

  const rubrique = (titre, valeur) => valeur && [h('h3', {}, titre), h('p', { class: 'texte' }, valeur)];
  return [
    h('a', { href: '#/annuaire' }, '← Annuaire'),
    h('h1', {}, f.full_name),
    panneau(null,
      badges.length > 0 && h('p', { class: 'badges' }, badges.map((b) => h('span', { class: 'badge' }, b))),
      f.stage_name && h('p', {}, h('strong', {}, f.stage_name)),
      f.headline && h('p', {}, f.headline),
      h('p', { class: 'aide' }, [f.commune, ...lieux].filter(Boolean).join(' · ')),
      d ? [
        rubrique('Présentation', d.bio),
        rubrique('Compétences', d.skills?.join(', ')),
        rubrique('Genres musicaux', d.genres?.join(', ')),
        rubrique('Langues', d.languages?.join(', ')),
        d.available && h('p', {}, h('span', { class: 'badge' }, 'Disponible pour des collaborations')),
        d.links?.length > 0 && [h('h3', {}, 'Liens'), h('ul', { class: 'historique' }, d.links.map((l) => h('li', {}, lienSur(l, l))))],
      ] : !ctx.membre && h('p', { class: 'aide' }, 'La présentation détaillée est réservée aux adhérents.')),
    contact,
  ];
}

// ---------------------------------------------------------------- messagerie

export async function messages(ctx, id) {
  const { client } = ctx;
  const conversations = ok(await client.rpc('my_conversations')) || [];
  const c = id && conversations.find((x) => x.id === id);
  if (!c) {
    return [
      h('h1', {}, 'Messagerie'),
      panneau(null,
        conversations.length === 0 && vide('Aucune conversation. Pour écrire à quelqu’un, ouvrez sa fiche dans l’annuaire.'),
        conversations.map((x) => h('a', { class: 'ligne', href: `#/messages/${x.id}` },
          h('span', {}, h('strong', {}, x.other_name), ' · ', motif(x.reason),
            x.status === 'demande' && !x.from_me && h('span', { class: 'badge' }, 'Demande à traiter'),
            x.unread && h('span', { class: 'badge' }, 'Nouveau')),
          h('span', { class: 'aide' }, `${instant(x.last_at)} · ${(x.last_body || '').slice(0, 90)}`)))),
      ctx.membre && h('a', { class: 'btn btn-sm', href: '#/annuaire' }, 'Écrire à quelqu’un'),
    ];
  }

  const fil = ok(await client.from('messages').select('*').eq('conversation_id', c.id).order('created_at'));
  const bloque = ok(await client.from('user_blocks').select('*').eq('blocker_id', ctx.moi()))
    .some((b) => b.blocked_id === c.other_user);
  ok(await client.from('conversation_participants').update({ last_read_at: new Date().toISOString() })
    .eq('conversation_id', c.id).eq('user_id', ctx.moi()));
  const zone = zoneMessage();
  const refaire = (faire) => async () => { ok(await faire()); ctx.afficher(); };

  let pied;
  if (c.status === 'demande' && !c.from_me) {
    pied = panneau('Demande de contact', h('p', {}, 'Acceptez pour pouvoir répondre.'),
      h('div', { class: 'actions' },
        action('Accepter', refaire(() => client.rpc('answer_request', { p_conversation: c.id, p_accept: true })), { confirmer: false, zone }),
        action('Refuser', refaire(() => client.rpc('answer_request', { p_conversation: c.id, p_accept: false })), { discret: true, zone })));
  } else if (c.can_send) {
    pied = panneau(null, formulaire('Envoyer', async (v) => {
      ok(await client.from('messages').insert({ conversation_id: c.id, author_id: ctx.moi(), body: v.get('texte') }));
      ctx.afficher();
    }, champ('texte', 'Votre réponse', { lignes: 3, required: true, maxlength: 4000 })));
  } else {
    pied = panneau(null, h('p', { class: 'aide' },
      c.status === 'demande' ? 'En attente de réponse à votre demande.'
        : c.status === 'refusee' ? 'Cette demande a été refusée.'
          : bloque ? 'Vous avez bloqué ce contact.' : 'Vous ne pouvez plus écrire dans cette conversation.'));
  }

  return [
    h('a', { href: '#/messages' }, '← Messagerie'),
    h('h1', {}, c.other_name),
    h('p', { class: 'aide' }, motif(c.reason), c.other_profile && [' · ', h('a', { href: `#/annuaire/${c.other_profile}` }, 'Voir la fiche')]),
    h('div', { class: 'fil' }, fil.map((m) => h('div', { class: `bulle${m.author_id === ctx.moi() ? ' moi' : ''}` },
      h('p', { class: 'texte' }, m.body),
      h('span', { class: 'aide' }, instant(m.created_at)),
      m.author_id !== ctx.moi() && h('button', {
        type: 'button', class: 'discret', onclick: async (e) => {
          const { error } = await client.rpc('report_message', { p_message: m.id, p_reason: 'Signalé depuis la conversation' });
          e.target.textContent = error ? 'Échec du signalement' : 'Signalé à la modération';
          e.target.disabled = true;
        },
      }, 'Signaler')))),
    pied,
    zone,
    c.other_user && h('div', { class: 'actions' }, bloque
      ? action('Débloquer', refaire(() => client.from('user_blocks').delete().eq('blocker_id', ctx.moi()).eq('blocked_id', c.other_user)), { discret: true, zone })
      : action('Bloquer ce contact', refaire(() => client.from('user_blocks').insert({ blocker_id: ctx.moi(), blocked_id: c.other_user })), { discret: true, zone })),
  ];
}

// ---------------------------------------------------------------- forum

async function charte(ctx) {
  const { client } = ctx;
  const reglages = ok(await client.from('settings').select('*').in('key', ['version_charte_forum', 'charte_forum']));
  const version = Number(reglages.find((r) => r.key === 'version_charte_forum')?.value ?? 1);
  const mienne = ok(await client.from('forum_charter_acceptances').select('*').eq('user_id', ctx.moi()));
  if (mienne.some((a) => a.version >= version)) return null;
  const regles = reglages.find((r) => r.key === 'charte_forum')?.value || [];
  const zone = zoneMessage();
  return panneau('Charte du forum',
    h('ul', { class: 'historique' }, regles.map((r) => h('li', {}, r))),
    h('p', { class: 'aide' }, 'À accepter avant votre première publication.'),
    action('J’accepte la charte', async () => {
      ok(await client.from('forum_charter_acceptances').insert({ user_id: ctx.moi(), version }));
      ctx.afficher();
    }, { confirmer: false, zone }), zone);
}

export async function forum(ctx, id) {
  const { client } = ctx;
  if (!ctx.acces) {
    const n = ok(await client.rpc('forum_overview'));
    return [h('h1', {}, 'Forum des membres'),
      n.sujets > 0 && h('p', {}, `${n.sujets} sujet(s), ${n.membres_actifs_30_jours} membre(s) actif(s) ces 30 derniers jours.`),
      reserve('Le forum')];
  }
  const categories = ok(await client.from('forum_categories').select('*').eq('active', true).order('position'));
  const categorie = categories.find((x) => String(x.id) === id);
  const requete = client.from('forum_threads').select('*');
  const sujets = ok(await (categorie ? requete.eq('category_id', categorie.id) : requete).order('last_post_at', { ascending: false }));
  const ligne = (s) => h('a', { class: 'ligne', href: `#/sujet/${s.id}` },
    h('span', {}, h('strong', {}, s.title), s.pinned && h('span', { class: 'badge' }, 'Épinglé'),
      s.solved_post_id && h('span', { class: 'badge' }, 'Résolu')),
    h('span', { class: 'aide' }, `${categories.find((x) => x.id === s.category_id)?.name} · ${instant(s.last_post_at)}`));

  if (!categorie) {
    return [h('h1', {}, 'Forum des membres'),
      panneau('Catégories', categories.map((x) => h('a', { class: 'ligne', href: `#/forum/${x.id}` },
        h('strong', {}, x.name), x.description && h('span', { class: 'aide' }, x.description)))),
      panneau('Derniers sujets', sujets.length ? sujets.slice(0, 8).map(ligne) : vide('Aucun sujet pour le moment. Ouvrez le premier dans une catégorie.'))];
  }

  const aAccepter = await charte(ctx);
  const equipeSeule = categorie.writers === 'equipe' && !ctx.equipe;
  return [
    h('a', { href: '#/forum' }, '← Forum'),
    h('h1', {}, categorie.name),
    panneau(null, sujets.length ? [...sujets].sort((a, b) => b.pinned - a.pinned).map(ligne) : vide('Aucun sujet dans cette catégorie.')),
    equipeSeule ? h('p', { class: 'aide' }, 'Seule l’équipe KSN publie ici.')
      : aAccepter || panneau('Nouveau sujet', formulaire('Publier', async (v) => {
        const sujet = ok(await client.rpc('create_thread', { p_category: categorie.id, p_title: v.get('titre'), p_body: v.get('texte') }));
        ctx.aller(`#/sujet/${sujet}`);
      },
      champ('titre', 'Titre', { required: true, minlength: 3, maxlength: 160 }),
      champ('texte', 'Message', { lignes: 5, required: true, maxlength: 10000 }),
      h('p', { class: 'aide' }, 'Un compte créé depuis moins de 24 heures ne peut pas encore publier.'))),
  ];
}

export async function sujet(ctx, id) {
  const { client } = ctx;
  if (!ctx.acces) return [h('h1', {}, 'Forum des membres'), reserve('Le forum')];
  const s = ok(await client.from('forum_threads').select('*').eq('id', id).maybeSingle());
  if (!s) return [h('h1', {}, 'Sujet introuvable'), h('a', { href: '#/forum' }, 'Retour au forum')];
  const posts = ok(await client.from('forum_posts').select('*').eq('thread_id', id).order('created_at'));
  const auteurs = ok(await client.rpc('author_cards', { p_users: posts.map((p) => p.author_id).filter(Boolean) })) || [];
  const qui = (u) => auteurs.find((a) => a.user_id === u);
  const zone = zoneMessage();
  const refaire = (faire) => async () => { ok(await faire()); ctx.afficher(); };
  const aAccepter = await charte(ctx);

  return [
    h('a', { href: `#/forum/${s.category_id}` }, '← Retour'),
    h('h1', {}, s.title),
    zone,
    posts.map((p) => panneau(null,
      h('p', {}, h('strong', {}, qui(p.author_id) ? h('a', { href: `#/annuaire/${qui(p.author_id).profile_id}` }, qui(p.author_id).full_name) : 'Membre'),
        h('span', { class: 'aide' }, ` · ${instant(p.created_at)}${p.edited_at ? ' · modifié' : ''}${p.hidden ? ' · masqué' : ''}`),
        s.solved_post_id === p.id && h('span', { class: 'badge' }, 'Solution')),
      h('p', { class: 'texte' }, p.body),
      h('div', { class: 'actions' },
        p.author_id === ctx.moi()
          ? action('Supprimer', refaire(() => client.from('forum_posts').delete().eq('id', p.id)), { discret: true, zone })
          : action('Signaler', async () => {
            ok(await client.from('forum_reports').insert({ post_id: p.id, reporter_id: ctx.moi(), reason: 'Signalé depuis le sujet' }));
            zone.dire('Message signalé à la modération.');
          }, { discret: true, zone }),
        ctx.moderation && !p.hidden && action('Masquer', refaire(() => client.rpc('moderate_forum', { p_target: 'message', p_id: p.id, p_action: 'masquer' })), { discret: true, zone })))),
    s.locked ? h('p', { class: 'aide' }, 'Ce sujet est verrouillé.')
      : aAccepter || panneau(null, formulaire('Répondre', async (v) => {
        ok(await client.from('forum_posts').insert({ thread_id: id, author_id: ctx.moi(), body: v.get('texte') }));
        ctx.afficher();
      }, champ('texte', 'Votre réponse', { lignes: 4, required: true, maxlength: 10000 }))),
  ];
}
