// GET /api/pdf?slug=<slug>&portafolio=lar|greystar  -> devuelve el PDF de respaldo guardado
import { resolveIdentity } from "../_roles.js";
function slugify(s){ return (s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,''); }

export async function onRequestGet({ request, env }) {
  const se = await resolveIdentity(request, env);
  if (!se) return new Response("No autorizado", { status: 401 });
  if (!env.AUDIT_KV) return new Response("Sin almacenamiento", { status: 500 });
  const u = new URL(request.url);
  const slug = u.searchParams.get("slug") || "";
  const portafolio = u.searchParams.get("portafolio") === "greystar" ? "greystar" : "lar";
  const pref = portafolio === "greystar" ? "greystar/" : "";
  // acceso: comité o el BM de ese edificio
  if (!(se.scope === "ALL" || slugify(se.scope) === slug)) return new Response("Sin acceso", { status: 403 });
  const rec = await env.AUDIT_KV.get(pref + "pdf/" + slug + ".json", { type: "json" });
  if (!rec || !rec.b64) return new Response("No hay informe PDF para este edificio", { status: 404 });
  const bin = atob(rec.b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  const nombre = (rec.name || ("informe_" + slug + ".pdf")).replace(/[^\w.\-]+/g, "_");
  return new Response(arr, { status: 200, headers: { "Content-Type": "application/pdf", "Content-Disposition": 'inline; filename="' + nombre + '"' } });
}
