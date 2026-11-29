/* Funciones compartidas: encabezado, pie, datos (Supabase o locales), utilidades */
(function () {
  const S = window.SITE;
  const L = S.local;
  const backend = !!(S.supabaseUrl && S.supabaseAnonKey);
  const SB = backend && window.supabase ? window.supabase.createClient(S.supabaseUrl, S.supabaseAnonKey) : null;

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = (n) => "$" + Number(n || 0).toLocaleString("es-MX", { maximumFractionDigits: 2 });
  const fmtDur = (m) => (m < 60 ? m + " min" : Math.floor(m / 60) + " h" + (m % 60 ? " " + (m % 60) + " min" : ""));
  const pad = (n) => String(n).padStart(2, "0");
  const DAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
  /* Fechas locales de CDMX (UTC-6 fijo) */
  const isoLocal = (d = new Date()) => new Date(d.getTime() - 6 * 3600e3).toISOString().slice(0, 10);
  const hhmmLocal = (d) => new Date(new Date(d).getTime() - 6 * 3600e3).toISOString().slice(11, 16);
  const fmtDate = (s, opt = { weekday: "long", day: "numeric", month: "long" }) =>
    new Date((s.length === 10 ? s + "T12:00:00" : s)).toLocaleDateString("es-MX", { timeZone: "America/Mexico_City", ...opt });
  const qs = (k) => new URLSearchParams(location.search).get(k);

  function toast(msg, ms = 3200) {
    let t = $("#toast");
    if (!t) { t = document.createElement("div"); t.id = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
    t.textContent = msg; t.classList.add("on");
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("on"), ms);
  }

  /** Llama a una Edge Function de Supabase */
  async function fn(name, { method = "POST", body, query, auth = false } = {}) {
    if (!backend) throw new Error("El sistema de reservas aún no está conectado.");
    let token = S.supabaseAnonKey;
    if (auth && SB) { const { data } = await SB.auth.getSession(); token = data.session?.access_token || token; }
    const url = S.supabaseUrl + "/functions/v1/" + name + (query ? "?" + new URLSearchParams(query) : "");
    const r = await fetch(url, {
      method, headers: { "Content-Type": "application/json", apikey: S.supabaseAnonKey, Authorization: "Bearer " + token },
      body: body ? JSON.stringify(body) : undefined,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.error || "Error " + r.status); e.status = r.status; throw e; }
    return j;
  }

  /* ---------------- Datos: de Supabase si está conectado, si no, locales ---------------- */
  const cache = {};
  async function q(key, run, fallback) {
    if (key in cache) return cache[key];
    if (!SB) return (cache[key] = fallback);
    try { const { data, error } = await run(SB); if (error) throw error; return (cache[key] = data); }
    catch (e) { console.warn("Datos locales para", key, e); return (cache[key] = fallback); }
  }
  const data = {
    async settings() {
      const r = await q("settings", (db) => db.from("business_settings").select("*").eq("id", 1).single(), null);
      return r ? { nombre: r.name, whatsapp: r.whatsapp, instagram: r.instagram, direccion: r.address || L.direccion,
        mapsQuery: r.maps_query, recompensa: r.reward_text, politica: r.booking_policy, paso: r.slot_step_min } : L;
    },
    async services() {
      const r = await q("services", (db) => db.from("services").select("*").eq("active", true).order("sort"), null);
      return r ? r.map((s) => ({ id: s.id, key: s.slug, cat: s.category, n: s.name, d: s.description, p: Number(s.price), min: s.duration_min,
        desde: s.price_from, porUna: s.per_nail, top: s.featured, look: s.look || ["#E9B8C6", "#C98597", "plain"], img: s.image_url })) :
        L.servicios.map((s) => ({ ...s, key: s.id }));
    },
    async addons() {
      const r = await q("addons", (db) => db.from("addons").select("*").eq("active", true).order("sort"), null);
      return r ? r.map((a) => ({ id: a.id, n: a.name, p: Number(a.price), min: a.duration_min })) : L.complementos;
    },
    async hours() {
      const r = await q("hours", (db) => db.from("business_hours").select("*").order("dow"), null);
      if (!r) return L.horario;
      const h = [null, null, null, null, null, null, null];
      r.forEach((x) => { h[x.dow] = x.closed ? null : [String(x.open_time).slice(0, 5), String(x.close_time).slice(0, 5)]; });
      return h;
    },
    async gallery() {
      const r = await q("gallery", (db) => db.from("gallery").select("*").eq("active", true).order("sort").order("created_at", { ascending: false }), null);
      return r && r.length ? r.map((g) => ({ n: g.title, f: g.filter, img: g.image_url, before: g.before_url })) : L.galeria;
    },
    async promos() {
      const r = await q("promos", (db) => db.from("promotions").select("*").eq("active", true).order("sort"), null);
      return r ? r.map((p) => ({ t: p.title, d: p.description, v: p.valid_text })) : L.promociones;
    },
    async reviews() {
      const r = await q("reviews", (db) => db.from("reviews").select("*").eq("approved", true).order("created_at", { ascending: false }).limit(9), null);
      return r ? r.map((x) => ({ nombre: x.name, texto: x.text, estrellas: x.stars })) : L.resenas;
    },
  };

  /* ---------------- Uña ilustrada (hasta que haya fotos reales) ---------------- */
  let uid = 0;
  function nailSVG(look, count = 3) {
    const [c1, c2, k] = look || ["#E9B8C6", "#C98597", "plain"], id = "n" + uid++;
    const P = "M50 6C74 6 86 40 86 78V128Q86 136 78 136H22Q14 136 14 128V78C14 40 26 6 50 6Z";
    const flat = ["glitter", "line", "dots", "flower", "french"].includes(k);
    let deco = "";
    if (k === "french") deco = `<path d="M14 60C14 30 30 6 50 6S86 30 86 60C64 44 36 44 14 60Z" fill="#fff"/>`;
    if (k === "line") deco = `<path d="M14 92L86 56" stroke="#C6A15B" stroke-width="5"/>`;
    if (k === "dots") deco = `<g fill="${c2}"><circle cx="50" cy="40" r="5"/><circle cx="50" cy="66" r="5"/><circle cx="50" cy="92" r="5"/></g>`;
    if (k === "flower") deco = `<g fill="${c2}">${[0, 72, 144, 216, 288].map((a) => `<circle cx="${(50 + 11 * Math.cos(a * Math.PI / 180)).toFixed(1)}" cy="${(68 + 11 * Math.sin(a * Math.PI / 180)).toFixed(1)}" r="8"/>`).join("")}</g><circle cx="50" cy="68" r="5" fill="#C6A15B"/>`;
    if (k === "glitter") { let s = ""; for (let i = 0; i < 16; i++) s += `<circle cx="${20 + ((i * 37) % 62)}" cy="${16 + ((i * 53) % 112)}" r="${1.5 + (i % 3)}"/>`; deco = `<g fill="#E3C98E">${s}</g>`; }
    const one = (x, h) => `<g transform="translate(${x} ${140 - h}) scale(1 ${h / 140})"><g clip-path="url(#c${id})"><path d="${P}" fill="${k === "french" ? c1 : `url(#g${id})`}"/>${deco}</g><path d="M28 34C33 20 42 14 50 14" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none" opacity=".6"/></g>`;
    const xs = count === 3 ? [[0, 118], [92, 140], [184, 124]] : [[0, 140]];
    const W = count === 3 ? 276 : 100;
    return `<svg viewBox="-4 -4 ${W + 8} 158" role="img" aria-label="Ilustración de uñas"><defs><linearGradient id="g${id}" x1="0" y1="0" x2="${k === "ombre" ? 0 : 1}" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${flat ? c1 : c2}"/></linearGradient><clipPath id="c${id}"><path d="${P}"/></clipPath></defs><ellipse cx="${W / 2}" cy="146" rx="${W / 2}" ry="5" fill="#73564D" opacity=".12"/>${xs.map(([x, h]) => one(x, h)).join("")}</svg>`;
  }
  const pic = (o, c) => (o.img ? `<img src="${esc(o.img)}" alt="${esc(o.n)}" loading="lazy">` : nailSVG(o.look, c));
  const priceTxt = (s) => (s.desde ? "Desde " : "") + money(s.p) + (s.porUna ? " por uña" : "");
  const svcCard = (s) => `<article class="card"><div class="sw">${pic(s, 3)}</div><h3>${esc(s.n)}</h3><p>${esc(s.d)}</p>
    <div class="meta"><span class="price">${esc(priceTxt(s))}</span><span class="dur">${s.porUna ? "≈ " + s.min + " min por uña" : "≈ " + fmtDur(s.min)}</span></div>
    <a class="btn sm" href="reservar.html?s=${encodeURIComponent(s.key)}">Reservar</a></article>`;

  /* ---------------- Encabezado, pie y botones flotantes ---------------- */
  const WA_ICON = `<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.4-.7-2.8-1.1-4.6-4-4.8-4.2-.1-.2-1.1-1.5-1.1-2.9s.7-2.1 1-2.4c.3-.3.6-.3.8-.3h.6c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .5l-.4.6-.4.4c-.1.2-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.4 2.4 1.5.3.1.5.1.6-.1l.9-1c.2-.3.4-.2.6-.1l2 1c.3.1.5.2.5.3.1.1.1.6-.1 1.2Z"/></svg>`;
  const IG_ICON = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor"/></svg>`;
  const PAGES = [["index.html", "Inicio"], ["servicios.html", "Servicios"], ["galeria.html", "Galería"], ["reservar.html", "Reservar"], ["fidelidad.html", "Mi tarjeta"], ["contacto.html", "Contacto"]];

  async function layout({ admin = false } = {}) {
    const st = await data.settings();
    const here = (location.pathname.split("/").pop() || "index.html");
    const wa = (t) => (st.whatsapp ? "https://wa.me/" + st.whatsapp + "?text=" + encodeURIComponent(t) : "contacto.html");
    const ig = st.instagram ? "https://instagram.com/" + encodeURIComponent(st.instagram) : "galeria.html";
    const head = document.createElement("header");
    head.className = "top";
    head.innerHTML = `<div class="bar"><a class="logo" href="index.html"><i></i><span>${esc(st.nombre)}</span></a>
      ${admin ? `<span class="small" style="margin-left:auto">Panel administrativo</span>` :
      `<nav class="main" aria-label="Secciones">${PAGES.map(([h, t]) => `<a href="${h}"${h === here ? ' aria-current="page"' : ""}>${t}</a>`).join("")}</nav>
      <a class="btn sm" href="reservar.html">Agendar mi cita</a>`}</div>`;
    document.body.prepend(head);
    const foot = document.createElement("footer");
    foot.className = "foot";
    foot.innerHTML = `<p>${esc(st.nombre)} · ${new Date().getFullYear()}</p>
      <p>Tus datos se usan solo para gestionar tus citas y, si lo aceptas, enviarte recordatorios. <a href="contacto.html#privacidad">Aviso de privacidad</a></p>
      ${admin ? "" : `<p><a href="admin.html">Acceso para el personal</a></p>`}`;
    document.body.appendChild(foot);
    if (!admin) {
      document.body.insertAdjacentHTML("beforeend",
        (here !== "reservar.html" ? `<div class="mbar"><a class="btn" href="reservar.html">Agendar mi cita</a></div>` : "") +
        `<a class="fab" href="${esc(wa("¡Hola! Quiero información sobre sus servicios."))}" ${st.whatsapp ? 'target="_blank" rel="noopener"' : ""} aria-label="Escribir por WhatsApp" style="color:#fff">${WA_ICON.replace('width="20" height="20"', 'width="30" height="30"')}</a>`);
    }
    document.title = document.title.replace("Nombre del Salón", st.nombre);
    return { st, wa, ig };
  }

  window.App = { S, L, SB, backend, $, $$, esc, money, fmtDur, pad, DAYS, isoLocal, hhmmLocal, fmtDate, qs, toast, fn, data,
    nailSVG, pic, priceTxt, svcCard, layout, WA_ICON, IG_ICON };
})();
