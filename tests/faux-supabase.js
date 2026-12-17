// Imite la partie de supabase-js qu'utilise l'application, au-dessus de PGlite avec les vraies
// migrations : les écrans sont ainsi essayés contre les vraies colonnes et les vraies règles.
export function fauxClient(db) {
  let session = null;
  const motsDePasse = new Map();
  const ecouteurs = [];
  const prevenir = (e) => ecouteurs.forEach((f) => f(e, session));

  // une requête à la fois : le rôle est un réglage de la connexion
  let file = Promise.resolve();
  const enTantQue = (travail) => {
    const suite = file.then(async () => {
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [session?.user.id ?? '']);
      await db.exec(`set role ${session ? 'authenticated' : 'anon'}`);
      try { return { data: JSON.parse(JSON.stringify(await travail())), error: null }; }
      catch (e) { return { data: null, error: { message: e.message, code: e.code } }; }
      finally { await db.exec('reset role'); }
    });
    file = suite.catch(() => {});
    return suite;
  };

  const brut = (colonne, v) => (colonne === 'links' ? JSON.stringify(v) : v);

  function from(table) {
    const q = { verbe: 'select', colonnes: '*', filtres: [], ordre: '', un: null, retour: false };
    const api = {
      select(c = '*') { q.colonnes = c; if (q.verbe !== 'select') q.retour = true; return api; },
      insert(v) { q.verbe = 'insert'; q.valeurs = [v].flat(); return api; },
      upsert(v) { q.verbe = 'upsert'; q.valeurs = [v].flat(); return api; },
      update(v) { q.verbe = 'update'; q.valeurs = [v]; return api; },
      delete() { q.verbe = 'delete'; return api; },
      eq(c, v) { q.filtres.push([c, v]); return api; },
      in(c, v) { q.dans = [c, v]; return api; },
      order(c, o = {}) { q.ordre = ` order by ${c}${o.ascending === false ? ' desc' : ''}`; return api; },
      single() { q.un = 'obligatoire'; return api; },
      maybeSingle() { q.un = 'facultatif'; return api; },
      then(ok, ko) { return executer().then(ok, ko); },
    };
    const executer = () => enTantQue(async () => {
      const p = [];
      const mettre = (v) => `$${p.push(v)}`;
      const ou = () => {
        const conditions = q.filtres.map(([c, v]) => `${c} = ${mettre(v)}`);
        if (q.dans) conditions.push(`${q.dans[0]} in (${q.dans[1].map(mettre).join(', ')})`);
        return conditions.length ? ` where ${conditions.join(' and ')}` : '';
      };
      let sql;
      if (q.verbe === 'select') sql = `select ${q.colonnes} from public.${table}${ou()}${q.ordre}`;
      else if (q.verbe === 'delete') sql = `delete from public.${table}${ou()}`;
      else if (q.verbe === 'update') {
        const poses = Object.entries(q.valeurs[0]).map(([c, v]) => `${c} = ${mettre(brut(c, v))}`);
        sql = `update public.${table} set ${poses.join(', ')}${ou()}`;
      } else {
        const colonnes = Object.keys(q.valeurs[0]);
        const lignes = q.valeurs.map((l) => `(${colonnes.map((c) => mettre(brut(c, l[c]))).join(', ')})`);
        sql = `insert into public.${table} (${colonnes.join(', ')}) values ${lignes.join(', ')}`;
        if (q.verbe === 'upsert') {
          const cles = table === 'grant_tracking' ? ['user_id', 'grant_id'] : [colonnes[0]];
          const reste = colonnes.filter((c) => !cles.includes(c)).map((c) => `${c} = excluded.${c}`);
          sql += ` on conflict (${cles.join(', ')}) do update set ${reste.join(', ')}`;
        }
      }
      if (q.retour) sql += ` returning ${q.colonnes}`;
      const { rows } = await db.query(sql, p);
      if (!q.un) return rows;
      if (!rows.length && q.un === 'obligatoire') throw new Error('aucune ligne');
      return rows[0] ?? null;
    });
    return api;
  }

  const rpc = (nom, args = {}) => enTantQue(async () => {
    const cles = Object.keys(args);
    const { rows } = await db.query(
      `select * from public.${nom}(${cles.map((c, i) => `${c} => $${i + 1}`).join(', ')})`,
      cles.map((c) => args[c]));
    const colonnes = rows[0] ? Object.keys(rows[0]) : [];
    return colonnes.length === 1 && colonnes[0] === nom ? rows[0][nom] : rows;
  });

  const erreur = (m) => ({ data: {}, error: { message: m } });
  const auth = {
    onAuthStateChange(f) { ecouteurs.push(f); return { data: { subscription: { unsubscribe() {} } } }; },
    async getSession() { await file; return { data: { session }, error: null }; },
    async signUp({ email, password }) {
      const { rows } = await db.query(
        `insert into auth.users (email, created_at) values ($1, now() - interval '3 days')
         on conflict (email) do nothing returning id`, [email]);
      if (rows.length) motsDePasse.set(email, password);
      return { data: {}, error: null };
    },
    async signInWithPassword({ email, password }) {
      const { rows } = await db.query('select * from auth.users where email = $1', [email]);
      if (!rows.length || motsDePasse.get(email) !== password) return erreur('Invalid login credentials');
      if (!rows[0].email_confirmed_at) return erreur('Email not confirmed');
      session = { access_token: 'jeton-d-essai-' + rows[0].id, user: { id: rows[0].id, email } };
      prevenir('SIGNED_IN');
      return { data: { session }, error: null };
    },
    async signOut() { session = null; prevenir('SIGNED_OUT'); return { error: null }; },
    async resetPasswordForEmail() { return { data: {}, error: null }; },
    async updateUser({ password }) { motsDePasse.set(session.user.email, password); return { data: {}, error: null }; },
  };

  const coffre = (bucket) => ({
    upload: (chemin) => enTantQue(async () => {
      await db.query('insert into storage.objects (bucket_id, name) values ($1, $2)', [bucket, chemin]);
      return { path: chemin };
    }),
    remove: (chemins) => enTantQue(async () => {
      for (const c of chemins) await db.query('delete from storage.objects where bucket_id = $1 and name = $2', [bucket, c]);
      return [];
    }),
    createSignedUrl: (chemin) => enTantQue(async () => {
      const { rows } = await db.query('select 1 from storage.objects where bucket_id = $1 and name = $2', [bucket, chemin]);
      if (!rows.length) throw new Error('Object not found');
      return { signedUrl: '#/ressources' };
    }),
  });

  return { from, rpc, auth, storage: { from: coffre } };
}
