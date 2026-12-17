// Envoie l'invitation à créer son compte sur l'espace adhérent, une fois le paiement HelloAsso validé.
// Appelée depuis l'écran « Gestion » de l'espace, par une personne connectée de l'équipe adhésions.
//
// Contrôle du droit : la base (fonction admin_invite_member) refuse toute personne hors équipe,
// avec le jeton de connexion de l'appelant. Aucune clé secrète Supabase n'est utilisée ici.
// Réglages dans Vercel > Settings > Environment Variables :
//   BREVO_API_KEY        obligatoire (ne jamais l'écrire dans le code)
//   BREVO_EXPEDITEUR     facultatif, adresse d'expéditeur validée dans Brevo (défaut : contact@reseau-ksn.fr)

// Ces deux valeurs sont publiques par nature (les droits sont appliqués dans la base).
const SUPABASE_URL = 'https://yfkexizimuwpublknnoq.supabase.co';
const SUPABASE_CLE = 'sb_publishable_916fkjeyfbtgRiq2Mji_Bw_L7ypgMkm';
const SITE = 'https://www.reseau-ksn.fr';

const echappe = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Habillage « refonte 2026 » : fond blanc, filets fins, coins à 4 px, pas d'ombre.
// Les couleurs sont celles du site (css/style.css). Instrument Sans se charge si le logiciel de messagerie
// le permet, sinon Arial prend le relais.
const NUIT = '#0A262C', PETROLE = '#0B5560', OR = '#80601F', OR_CLAIR = '#E3B567', BRUME = '#EFF3F3', GRIS = '#52646A', FILET = '#D5DCDD';
const POLICE = "'Instrument Sans',Arial,Helvetica,sans-serif";

const majuscule = (s) => s.charAt(0).toLocaleUpperCase('fr') + s.slice(1);

function courriel(prenom, email) {
  const lien = `${SITE}/espace/#/inscription`;
  const p = (html, bas = 16, couleur = NUIT) => `<p style="margin:0 0 ${bas}px;font-family:${POLICE};font-size:16px;line-height:1.6;color:${couleur};">${html}</p>`;
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;600;700&display=swap">
<title>Ton adhésion est confirmée</title></head>
<body style="margin:0;padding:0;background:${BRUME};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">Ton paiement est reçu. Il te reste une étape : créer ton compte sur l’espace adhérent.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${BRUME}" style="width:100%;background-color:${BRUME};"><tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#FFFFFF" style="width:100%;max-width:600px;background-color:#FFFFFF;border:1px solid ${FILET};border-radius:4px;">
<tr><td style="padding:22px 32px;border-bottom:1px solid ${FILET};">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td valign="middle" style="padding-right:12px;"><a href="${SITE}"><img src="${SITE}/assets/logo-mark-120.png" width="38" height="36" alt="" style="display:block;border:0;"></a></td>
<td valign="middle"><a href="${SITE}" style="text-decoration:none;"><span style="display:block;font-family:${POLICE};font-size:20px;font-weight:700;line-height:1.1;color:${NUIT};">KSN</span><span style="display:block;font-family:${POLICE};font-size:12px;line-height:1.3;color:${GRIS};">Karibbean Sound Nation</span></a></td>
</tr></table></td></tr>
<tr><td style="padding:36px 32px 12px;">
<p style="margin:0 0 14px;font-family:${POLICE};font-size:12px;font-weight:700;letter-spacing:2px;line-height:1.4;text-transform:uppercase;color:${OR};">Adhésion confirmée</p>
<h1 style="margin:0 0 22px;font-family:${POLICE};font-size:30px;font-weight:700;line-height:1.15;color:${NUIT};">Bienvenue dans KSN, ${echappe(majuscule(prenom))}.</h1>
${p('Ton paiement sur HelloAsso est bien reçu et ton adhésion est validée.')}
${p('Il te reste une seule étape : créer ton compte sur l’espace adhérent. Tu y retrouveras l’annuaire, la messagerie, les ressources et les événements réservés aux membres.', 26)}
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 28px;"><tr><td bgcolor="${NUIT}" style="background-color:${NUIT};border-radius:4px;"><a href="${lien}" style="display:inline-block;padding:16px 28px;font-family:${POLICE};font-size:15px;font-weight:600;line-height:1.2;text-decoration:none;color:#FFFFFF;">Créer mon compte</a></td></tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;"><tr><td bgcolor="${BRUME}" style="background-color:${BRUME};border-left:3px solid ${PETROLE};border-radius:4px;padding:16px 18px;">
<p style="margin:0 0 6px;font-family:${POLICE};font-size:15px;line-height:1.5;color:${NUIT};"><strong>Utilise la même adresse e-mail que pour ton paiement.</strong></p>
<p style="margin:0;font-family:${POLICE};font-size:15px;line-height:1.5;color:${GRIS};">C’est ${echappe(email)}. Elle rattache ton adhésion à ton compte.</p>
</td></tr></table>
${p('Tu recevras ensuite un mail de confirmation pour valider ton adresse. Pense à regarder tes courriers indésirables s’il tarde.', 16, GRIS)}
${p('Un souci ? Réponds simplement à ce mail ou écris à <a href="mailto:contact@reseau-ksn.fr" style="color:' + PETROLE + ';">contact@reseau-ksn.fr</a>.', 24, GRIS)}
</td></tr>
<tr><td style="padding:0 32px 34px;">
<p style="margin:0;font-family:${POLICE};font-size:16px;line-height:1.6;color:${NUIT};">À très vite,<br><strong>L’équipe KSN</strong></p>
</td></tr>
<tr><td bgcolor="${NUIT}" style="background-color:${NUIT};border-radius:0 0 3px 3px;padding:24px 32px;">
<p style="margin:0 0 8px;font-family:${POLICE};font-size:11px;font-weight:700;letter-spacing:2px;line-height:1.6;text-transform:uppercase;color:${OR_CLAIR};">Connexion &middot; Transmission &middot; Rayonnement</p>
<p style="margin:0;font-family:${POLICE};font-size:14px;line-height:1.5;color:#FFFFFF;"><a href="${SITE}" style="color:#FFFFFF;text-decoration:underline;">www.reseau-ksn.fr</a></p>
</td></tr></table>
</td></tr></table></body></html>`;
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false });
  }
  res.setHeader('Cache-Control', 'no-store');

  const cle = process.env.BREVO_API_KEY;
  if (!cle) {
    console.error('BREVO_API_KEY manquante dans les réglages Vercel');
    return res.status(503).json({ ok: false });
  }

  const jeton = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  if (!jeton) return res.status(401).json({ ok: false });

  const recu = req.body && typeof req.body === 'object' ? req.body : {};
  const prenom = String(recu.prenom || '').trim().slice(0, 80);
  const email = String(recu.email || '').trim().toLowerCase().slice(0, 120);
  if (!prenom || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ ok: false });

  // 1. La base vérifie que l'appelant est de l'équipe adhésions et écrit au journal.
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/admin_invite_member`, {
      method: 'POST',
      headers: { apikey: SUPABASE_CLE, Authorization: `Bearer ${jeton}`, 'content-type': 'application/json' },
      body: JSON.stringify({ p_email: email, p_prenom: prenom }),
      signal: AbortSignal.timeout(8000)
    });
    if (!r.ok) {
      const detail = await r.json().catch(() => ({}));
      const texte = String(detail.message || '');
      if (r.status === 401 || /Réservé|JWT/i.test(texte)) return res.status(403).json({ ok: false });
      if (/invalide/i.test(texte)) return res.status(400).json({ ok: false });
      console.error('Supabase invitation', r.status);
      return res.status(502).json({ ok: false });
    }
  } catch (e) {
    console.error('Supabase invitation', e.message);
    return res.status(502).json({ ok: false });
  }

  // 2. Envoi du mail
  try {
    const r = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': cle, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: 'KSN', email: process.env.BREVO_EXPEDITEUR || 'contact@reseau-ksn.fr' },
        to: [{ email, name: prenom }],
        replyTo: { email: 'contact@reseau-ksn.fr', name: 'KSN' },
        subject: 'Ton adhésion est confirmée : crée ton compte sur l’espace adhérent',
        htmlContent: courriel(prenom, email)
      }),
      signal: AbortSignal.timeout(10000)
    });
    if (!r.ok) {
      console.error('Brevo invitation', r.status);
      return res.status(502).json({ ok: false });
    }
  } catch (e) {
    console.error('Brevo invitation', e.message);
    return res.status(502).json({ ok: false });
  }

  return res.status(200).json({ ok: true });
};

module.exports.courriel = courriel;
