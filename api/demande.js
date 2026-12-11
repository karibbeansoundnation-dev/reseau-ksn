// Reçoit une demande d'adhésion (sans paiement) : prévient KSN par e-mail
// et ajoute la personne à la liste Brevo « Adhésion en attente ».
// Réglages dans Vercel > Settings > Environment Variables :
//   BREVO_API_KEY        obligatoire (ne jamais l'écrire dans le code)
//   BREVO_LISTE_ATTENTE  facultatif, numéro de la liste Brevo
//   BREVO_EXPEDITEUR     facultatif, adresse d'expéditeur validée dans Brevo
//   KSN_EMAIL            facultatif, adresse qui reçoit les demandes

const LIMITES = { prenom: 80, nom: 80, email: 120, telephone: 30, activite: 80, territoire: 60, projet: 1000 };
const LIBELLES = { prenom: 'Prénom', nom: 'Nom', email: 'E-mail', telephone: 'Téléphone', activite: 'Activité', territoire: 'Territoire', projet: 'Projet' };

const echappe = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false });
  }

  const cle = process.env.BREVO_API_KEY;
  if (!cle) {
    console.error('BREVO_API_KEY manquante dans les réglages Vercel');
    return res.status(503).json({ ok: false });
  }

  const recu = req.body && typeof req.body === 'object' ? req.body : {};
  // Champ piège invisible : seuls les robots le remplissent.
  if (recu.site) return res.status(200).json({ ok: true });

  const d = {};
  for (const [champ, max] of Object.entries(LIMITES)) d[champ] = String(recu[champ] || '').trim().slice(0, max);

  const complet = d.prenom && d.nom && d.activite && d.territoire && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email) && recu.accord === true;
  if (!complet) return res.status(400).json({ ok: false });

  const destinataire = process.env.KSN_EMAIL || 'contact@reseau-ksn.fr';
  const brevo = (chemin, corps) => fetch('https://api.brevo.com/v3' + chemin, {
    method: 'POST',
    headers: { 'api-key': cle, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(corps)
  });

  // 1. Ajout à la liste « en attente » (peut déclencher le mail automatique dans Brevo)
  // En cas d'échec, la raison est écrite dans l'e-mail reçu par KSN.
  const aLaMain = 'À ajouter à la main dans la liste Brevo « Adhésion en attente ».';
  let suivi = `${aLaMain} Raison : le numéro de liste (BREVO_LISTE_ATTENTE) n'est pas réglé dans Vercel.`;
  // Tolère « 7 », « #7 » ou « n° 7 ».
  const liste = Number(String(process.env.BREVO_LISTE_ATTENTE || '').replace(/\D/g, ''));
  if (liste) {
    try {
      const r = await brevo('/contacts', { email: d.email, attributes: { PRENOM: d.prenom, NOM: d.nom }, listIds: [liste], updateEnabled: true });
      if (r.ok) {
        suivi = 'Déjà ajouté·e à la liste Brevo « Adhésion en attente ».';
      } else {
        const detail = await r.json().catch(() => ({}));
        console.error('Brevo contacts', r.status, detail.code);
        suivi = `${aLaMain} Raison : Brevo a refusé l'ajout à la liste n° ${liste} (erreur ${r.status}${detail.message ? ' : ' + echappe(String(detail.message)) : ''}).`;
      }
    } catch (e) {
      console.error('Brevo contacts', e.message);
      suivi = `${aLaMain} Raison : Brevo n'a pas répondu.`;
    }
  }

  // 2. E-mail à KSN
  const lignes = Object.keys(LIMITES)
    .map((champ) => `<tr><td style="padding:6px 14px 6px 0;color:#4A6468;vertical-align:top;">${LIBELLES[champ]}</td><td style="padding:6px 0;color:#062D32;">${echappe(d[champ] || 'non renseigné').replace(/\n/g, '<br>')}</td></tr>`)
    .join('');

  try {
    const r = await brevo('/smtp/email', {
      sender: { name: 'Site KSN', email: process.env.BREVO_EXPEDITEUR || destinataire },
      to: [{ email: destinataire }],
      replyTo: { email: d.email, name: `${d.prenom} ${d.nom}` },
      subject: `Demande d'adhésion : ${d.prenom} ${d.nom}`,
      htmlContent: `<div style="font-family:Arial,sans-serif;font-size:15px;"><h2 style="color:#05434A;">Nouvelle demande d'adhésion</h2><table cellpadding="0" cellspacing="0">${lignes}</table><p style="margin-top:18px;">${suivi}</p><p>Pour répondre à cette personne, répondez à ce message.</p></div>`
    });
    if (!r.ok) {
      console.error('Brevo e-mail', r.status);
      return res.status(502).json({ ok: false });
    }
  } catch (e) {
    console.error('Brevo e-mail', e.message);
    return res.status(502).json({ ok: false });
  }

  return res.status(200).json({ ok: true });
};
