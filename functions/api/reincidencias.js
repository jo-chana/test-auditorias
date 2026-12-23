// POST /api/reincidencias  { action, ... }
//  action = 'propose'  (BM o comité): propone cambiar la categoría de una reincidencia -> queda pendiente
//  action = 'approve' | 'reject'  (solo auditor/Emilio): resuelve el pendiente
import { resolveIdentity } from "../_roles.js";

function json(o, s = 200) { return new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json" } }); }
function slugify(s){ return (s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,''); }
function esAprobador(se){ return !!(se && (se.aprobador===true || /emilio|emerino/i.test((se.user||'')))); }

export async function onRequestPost({ request, env }) {
  const se = await resolveIdentity(request, env);
  if (!se) return json({ ok:false, error:"No autorizado" }, 401);
  if (!env.AUDIT_KV) return json({ ok:false, error:"Falta el binding AUDIT_KV" }, 500);
  const KV = env.AUDIT_KV;

  let b; try { b = await request.json(); } catch(e){ return json({ ok:false, error:"JSON inválido" }, 400); }
  const action = b && b.action;
  const portafolio = (b && b.portafolio === "greystar") ? "greystar" : "lar";
  const pref = portafolio === "greystar" ? "greystar/" : "";
  const pendKey = pref + "reinc_pending.json";
  const ovKey = pref + "reinc_overrides.json";
  const slug = (b && b.slug) || "";
  const key = (b && b.key) || "";
  if (!action) return json({ ok:false, error:"Falta action" }, 400);

  if (action === "propose") {
    if (!slug || !key) return json({ ok:false, error:"Faltan slug/key" }, 400);
    // acceso: comité (ALL) o el BM de ese edificio
    if (!(se.scope === "ALL" || slugify(se.scope) === slug)) return json({ ok:false, error:"Sin acceso a ese edificio" }, 403);
    let pend = (await KV.get(pendKey, { type:"json" })) || [];
    pend = pend.filter(p => !(p.slug === slug && p.key === key)); // una propuesta vigente por reincidencia
    pend.push({ slug, key, espacio: b.espacio || "", hallazgo: b.hallazgo || "", from: b.from || "", to: b.to || "", bm: se.user || "", ts: Date.now(), portafolio });
    await KV.put(pendKey, JSON.stringify(pend));
    return json({ ok:true, estado:"pendiente" });
  }

  if (action === "approve" || action === "reject") {
    if (!esAprobador(se)) return json({ ok:false, error:"Solo el auditor puede aprobar o rechazar" }, 403);
    if (!slug || !key) return json({ ok:false, error:"Faltan slug/key" }, 400);
    let pend = (await KV.get(pendKey, { type:"json" })) || [];
    const found = pend.find(p => p.slug === slug && p.key === key);
    pend = pend.filter(p => !(p.slug === slug && p.key === key));
    await KV.put(pendKey, JSON.stringify(pend));
    if (action === "approve") {
      const to = (b && b.to) || (found && found.to) || "";
      if (!to) return json({ ok:false, error:"Falta la categoría a aprobar" }, 400);
      let ov = (await KV.get(ovKey, { type:"json" })) || {};
      if (!ov[slug]) ov[slug] = {};
      ov[slug][key] = to;
      await KV.put(ovKey, JSON.stringify(ov));
    }
    return json({ ok:true });
  }
  return json({ ok:false, error:"Acción desconocida" }, 400);
}
