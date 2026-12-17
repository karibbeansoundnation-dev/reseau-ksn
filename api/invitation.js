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

const TITRE = "'Anton','Arial Narrow',Arial,sans-serif";
const TEXTE = "'DM Sans',Arial,Helvetica,sans-serif";

function courriel(prenom, email) {
  const lien = `${SITE}/espace/#/inscription`;
  const p = (html, bas = 16) => `<p style="margin:0 0 ${bas}px;font-family:${TEXTE};font-size:16px;line-height:1.65;color:#062D32;">${html}</p>`;
  const contenu = `
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px;"><tr><td bgcolor="#F3E3BD" style="background-color:#F3E3BD;border:1px solid #E3B567;border-radius:30px;padding:6px 14px;font-family:${TEXTE};font-size:12px;font-weight:bold;letter-spacing:2px;color:#7A5A24;">ADHÉSION CONFIRMÉE</td></tr></table>
<h1 style="margin:0 0 22px;font-family:${TITRE};font-size:34px;line-height:1.1;font-weight:normal;text-transform:uppercase;letter-spacing:1px;color:#05434A;">Bienvenue dans KSN, ${echappe(prenom)}.</h1>
${p('Ton paiement sur HelloAsso est bien reçu et ton adhésion est validée.')}
${p('Il te reste une seule étape : créer ton compte sur l’espace adhérent. Tu y retrouveras l’annuaire, la messagerie, les ressources et les événements réservés aux membres.', 22)}
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;"><tr><td bgcolor="#E3B567" style="background-color:#E3B567;border-radius:40px;"><a href="${lien}" style="display:inline-block;padding:14px 28px;font-family:${TEXTE};font-size:14px;font-weight:bold;letter-spacing:1px;text-transform:uppercase;text-decoration:none;color:#062D32;">Créer mon compte</a></td></tr></table>
${p(`<strong>Utilise la même adresse e-mail que pour ton paiement</strong> (${echappe(email)}). C’est elle qui rattache ton adhésion à ton compte.`)}
${p('Tu recevras ensuite un mail de confirmation pour valider ton adresse. Pense à regarder tes courriers indésirables s’il tarde.')}
${p('Un souci ? Réponds simplement à ce mail ou écris à <a href="mailto:contact@reseau-ksn.fr" style="color:#05434A;">contact@reseau-ksn.fr</a>.', 22)}
${p('À très vite,<br>L’équipe KSN', 0)}`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#F3EAD6" style="width:100%;background-color:#F3EAD6;"><tr><td align="center" style="padding:24px 10px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">
<tr><td bgcolor="#05434A" style="background-color:#05434A;font-size:0;line-height:0;"><a href="${SITE}"><img src="${SITE}/assets/mail-entete.jpg" width="600" alt="Karibbean Sound Nation" style="display:block;width:100%;max-width:600px;height:auto;border:0;font-family:${TITRE};font-size:26px;line-height:1.4;color:#FBF3E3;"></a></td></tr>
<tr><td bgcolor="#E3B567" height="4" style="background-color:#E3B567;height:4px;font-size:0;line-height:0;">&nbsp;</td></tr>
<tr><td bgcolor="#FCF8EE" style="background-color:#FCF8EE;padding:34px 28px 32px;">${contenu}</td></tr>
<tr><td align="center" bgcolor="#05434A" style="background-color:#05434A;padding:26px 20px;">
<p style="margin:0 0 10px;font-family:${TEXTE};font-size:11px;font-weight:bold;letter-spacing:2px;line-height:2;text-transform:uppercase;color:#E3B567;">Connexion &middot; Transmission &middot; Rayonnement</p>
<p style="margin:0;font-family:${TEXTE};font-size:14px;line-height:1.6;color:#FBF3E3;"><a href="${SITE}" style="color:#FBF3E3;text-decoration:underline;">www.reseau-ksn.fr</a></p>
</td></tr></table></td></tr></table>`;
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
