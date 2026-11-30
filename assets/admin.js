/* Panel administrativo privado — citas, clientas, servicios, fidelidad, contenido e integraciones */
{
const { $, $$, esc, money, fmtDur, pad, DAYS, isoLocal, hhmmLocal, fmtDate, toast, fn, SB, backend, S } = App;
const app = $("#app");
let me = null, staff = null, svcAll = [], addAll = [], tab = "resumen";
const TZ = "-06:00";
const dayStart = (d) => `${d}T00:00:00${TZ}`;
const addDays = (d, n) => isoLocal(new Date(new Date(dayStart(d)).getTime() + n * 86400e3 + 12 * 3600e3));
const ST = { pendiente: "Por confirmar", confirmada: "Confirmada", completada: "Completada", cancelada: "Cancelada", no_asistio: "No asistió" };
const badge = (s) => `<span class="badge ${s}">${ST[s] || s}</span>`;
const isOwner = () => staff?.role === "owner";
const siteBase = () => location.href.split("#")[0].replace(/admin\.html.*$/, "");
const waTo = (phone, text) => `https://wa.me/52${phone}?text=${encodeURIComponent(text)}`;
const fail = (e) => { console.error(e); toast(e?.message || "Ocurrió un error"); };

/* ---------- Avisos a la clienta por WhatsApp (mensaje listo, se envía con un toque) ---------- */
const salonName = () => $(".logo span")?.textContent || "el salón";
function waMsg(kind, a, extra = {}) {
  const n = (a.clients?.name || "").split(" ")[0];
  const when = `${fmtDate(a.starts_at)} a las ${hhmmLocal(a.starts_at)}`;
  const svc = svcName(a.service_id);
  const t = {
    confirmada: `¡Hola, ${n}! ✨ Tu cita en ${salonName()} está CONFIRMADA:\n• ${svc}\n• ${when}\n\nTe esperamos. Si necesitas cambiarla, avísanos por aquí con anticipación.`,
    recordatorio: `¡Hola, ${n}! 💅 Te recordamos tu cita de mañana en ${salonName()}:\n• ${svc}\n• ${when}\n\n¿Nos confirmas tu asistencia?`,
    cancelada: `Hola, ${n}. Tu cita en ${salonName()} del ${when} quedó cancelada. Si quieres agendar otro día: ${siteBase()}reservar.html`,
    reprogramada: `¡Hola, ${n}! Tu cita en ${salonName()} quedó cambiada a:\n• ${svc}\n• ${when}\n\nCualquier duda, escríbenos por aquí.`,
    gracias: `¡Gracias por tu visita, ${n}! 💕 Ya tienes ${extra.stamps ?? ""} de 10 sellos en tu tarjeta de fidelidad${extra.link ? `: ${extra.link}` : "."}`,
  }[kind];
  return waTo(a.clients?.phone, t);
}
/** Muestra un diálogo con el botón para avisar a la clienta (el navegador bloquea abrir WhatsApp sin un toque) */
async function notify(kind, a, extra) {
  const label = { confirmada: "confirmación", recordatorio: "recordatorio", cancelada: "cancelación", reprogramada: "cambio de horario", gracias: "agradecimiento" }[kind];
  const d = $("#dlg");
  $("#dlgTitle").textContent = "Avisar a la clienta";
  $("#dlgBody").innerHTML = `<p>¿Le envías el mensaje de ${label} a <b>${esc(a.clients?.name || "")}</b>?</p>
    <a class="btn" style="width:100%" target="_blank" rel="noopener" href="${esc(waMsg(kind, a, extra))}" id="waGo">Abrir WhatsApp con el mensaje</a>`;
  $("#dlgErr").textContent = ""; $("#dlgOk").textContent = "Listo";
  $("#waGo").onclick = () => setTimeout(() => d.open && d.close(), 300);
  d.showModal();
  await new Promise((r) => d.addEventListener("close", r, { once: true }));
}
const must = ({ data, error }) => { if (error) throw error; return data; };

/* ---------- Diálogo reutilizable ---------- */
function dialog(title, html, ok = "Guardar", onOpen) {
  const d = $("#dlg"); $("#dlgTitle").textContent = title; $("#dlgBody").innerHTML = html; $("#dlgErr").textContent = ""; $("#dlgOk").textContent = ok;
  return new Promise((res) => {
    const form = $("#dlgForm");
    const done = (v) => { form.removeEventListener("submit", sub); d.removeEventListener("close", cls); res(v); };
    const sub = (e) => { if (e.submitter?.value === "ok") { e.preventDefault(); done(new FormData(form)); d.close(); } };
    const cls = () => done(null);
    form.addEventListener("submit", sub); d.addEventListener("close", cls, { once: true });
    d.showModal(); onOpen && onOpen(d);
  });
}
const sure = (title, text, ok = "Sí, continuar") => dialog(title, `<p>${esc(text)}</p>`, ok).then((r) => !!r);

/* ---------- Sesión ---------- */
async function start() {
  await App.layout({ admin: true });
  if (!backend || !SB) {
    app.innerHTML = `<div class="loginbox panel"><h2>Panel sin conectar</h2><p>Para usar el panel, llena <b>supabaseUrl</b> y <b>supabaseAnonKey</b> en <span class="mono">assets/config.js</span> y sigue la guía de instalación (README).</p><a class="btn ghost" href="index.html">Volver al sitio</a></div>`;
    return;
  }
  const { data } = await SB.auth.getSession();
  if (data.session) return enter(data.session.user);
  loginView();
}
function loginView(msg = "") {
  app.innerHTML = `<div class="loginbox panel"><h2>Acceso para el personal</h2>
    <form id="lg"><div><label for="em">Correo</label><input id="em" type="email" autocomplete="username" required></div>
    <div><label for="pw">Contraseña</label><input id="pw" type="password" autocomplete="current-password" required></div>
    <p class="err" id="lgErr">${esc(msg)}</p><button class="btn" type="submit">Entrar</button>
    <button class="btn ghost sm" type="button" id="forgot">Olvidé mi contraseña</button></form></div>`;
  $("#lg").onsubmit = async (e) => {
    e.preventDefault();
    const { data, error } = await SB.auth.signInWithPassword({ email: $("#em").value.trim(), password: $("#pw").value });
    if (error) {
      const m = (error.message || "").toLowerCase();
      $("#lgErr").textContent = m.includes("not confirmed") ? "El correo de este usuario no está confirmado. En Supabase › Authentication › Users confírmalo o vuelve a crearlo con «Auto Confirm User»."
        : m.includes("invalid login") ? "Correo o contraseña incorrectos."
        : m.includes("api key") || m.includes("apikey") || m.includes("fetch") ? "No hay conexión con Supabase: revisa supabaseUrl y supabaseAnonKey en assets/config.js."
        : "No se pudo iniciar sesión: " + error.message;
      return;
    }
    enter(data.user);
  };
  $("#forgot").onclick = async () => {
    const em = $("#em").value.trim(); if (!em) { $("#lgErr").textContent = "Escribe tu correo primero."; return; }
    await SB.auth.resetPasswordForEmail(em, { redirectTo: location.href.split("#")[0] });
    $("#lgErr").textContent = "Si el correo existe, te enviamos un enlace para restablecerla.";
  };
}
async function enter(user) {
  me = user;
  const { data } = await SB.from("staff").select("role,name").eq("user_id", user.id).maybeSingle();
  if (!data) { await SB.auth.signOut(); return loginView("Este usuario no tiene permiso de administración."); }
  staff = data;
  [svcAll, addAll] = await Promise.all([
    SB.from("services").select("*").order("sort").then(must), SB.from("addons").select("*").order("sort").then(must)]);
  shell();
}
SB?.auth.onAuthStateChange((ev) => {
  if (ev === "PASSWORD_RECOVERY") setTimeout(async () => {
    const r = await dialog("Nueva contraseña", `<label for="np">Contraseña nueva (mínimo 8 caracteres)</label><input id="np" name="np" type="password" minlength="8" required>`);
    if (r) { const { error } = await SB.auth.updateUser({ password: r.get("np") }); toast(error ? error.message : "Contraseña actualizada"); }
  }, 300);
});

/* ---------- Estructura ---------- */
const TABS = [["resumen", "Resumen"], ["agenda", "Agenda"], ["clientas", "Clientas"], ["servicios", "Servicios"], ["fidelidad", "Fidelidad"], ["contenido", "Contenido"], ["config", "Configuración"]];
function shell() {
  app.innerHTML = `<div class="adm"><nav class="side" aria-label="Módulos">${TABS.map(([k, v]) => `<a href="#${k}" data-tab="${k}">${v}</a>`).join("")}
    <a href="#" id="logout">Cerrar sesión</a><span class="small" style="padding:8px 14px">${esc(staff.name || me.email)} · ${isOwner() ? "Propietaria" : "Personal"}</span></nav><section id="view"></section></div>`;
  $("#logout").onclick = async (e) => { e.preventDefault(); await SB.auth.signOut(); location.hash = ""; loginView(); };
  window.addEventListener("hashchange", route); route();
}
function route() {
  const h = location.hash.slice(1);
  if (h.startsWith("config-google")) { toast({ "config-google-ok": "Google Calendar conectado", "config-google-error": "No se pudo conectar Google Calendar", "config-google-cancelado": "Conexión cancelada" }[h] || ""); history.replaceState(null, "", "#config"); }
  tab = TABS.some(([k]) => k === location.hash.slice(1)) ? location.hash.slice(1) : "resumen";
  $$(".side [data-tab]").forEach((a) => (a.dataset.tab === tab ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  if (scanner) { scanner.stop().catch(() => {}); scanner = null; }
  const v = $("#view"); v.onclick = v.onchange = v.onsubmit = null; v.innerHTML = `<p class="small">Cargando…</p>`;
  ({ resumen, agenda, clientas, servicios, fidelidad, contenido, config })[tab](v).catch((e) => { v.innerHTML = `<div class="panel"><p class="err">${esc(e.message || e)}</p></div>`; });
}
const svcName = (id) => svcAll.find((s) => s.id === id)?.name || "Servicio";

/* ================= RESUMEN ================= */
async function resumen(v) {
  const today = isoLocal(), now = new Date().toISOString(), from90 = new Date(Date.now() - 90 * 86400e3).toISOString();
  const monthStart = `${today.slice(0, 7)}-01T00:00:00${TZ}`;
  const [hoy, pend, man, cl, full, done, fut] = await Promise.all([
    SB.from("appointments").select("*, clients(name,phone)").gte("starts_at", dayStart(today)).lt("starts_at", dayStart(addDays(today, 1))).neq("status", "cancelada").order("starts_at").then(must),
    SB.from("appointments").select("*, clients(name,phone)").eq("status", "pendiente").gte("starts_at", now).order("starts_at").limit(20).then(must),
    SB.from("appointments").select("*, clients(name,phone,consent_reminders)").in("status", ["pendiente", "confirmada"]).gte("starts_at", dayStart(addDays(today, 1))).lt("starts_at", dayStart(addDays(today, 2))).order("starts_at").then(must),
    SB.from("clients").select("id", { count: "exact", head: true }),
    SB.from("loyalty_cards").select("client_id, clients(name,phone)").eq("stamps", 10).then(must),
    SB.from("appointments").select("client_id,service_id,starts_at,price_final,price_estimate,paid, clients(name,phone,consent_reminders)").eq("status", "completada").gte("starts_at", from90).order("starts_at", { ascending: false }).then(must),
    SB.from("appointments").select("client_id").in("status", ["pendiente", "confirmada"]).gte("starts_at", now).then(must),
  ]);
  const income = done.filter((a) => a.paid && new Date(a.starts_at) >= new Date(monthStart)).reduce((t, a) => t + Number(a.price_final ?? a.price_estimate ?? 0), 0);
  const top = Object.entries(done.reduce((m, a) => ((m[a.service_id] = (m[a.service_id] || 0) + 1), m), {})).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const hasFuture = new Set(fut.map((a) => a.client_id)), seen = new Set(), maint = [];
  for (const a of done) {
    if (seen.has(a.client_id)) continue; seen.add(a.client_id);
    const days = svcAll.find((s) => s.id === a.service_id)?.maintenance_days;
    if (!days || hasFuture.has(a.client_id)) continue;
    const due = new Date(new Date(a.starts_at).getTime() + days * 86400e3);
    if (due.getTime() <= Date.now() + 2 * 86400e3) maint.push({ ...a, due });
  }
  const maxTop = top[0]?.[1] || 1;
  v.innerHTML = `<h2>Hola, ${esc((staff.name || "").split(" ")[0] || "bienvenida")}</h2>
    <div class="tiles">
      <div class="tile"><b>${hoy.length}</b><span>Citas hoy</span></div>
      <div class="tile"><b>${pend.length}</b><span>Por confirmar</span></div>
      <div class="tile"><b>${cl.count ?? 0}</b><span>Clientas</span></div>
      <div class="tile"><b>${full.length}</b><span>Recompensas por canjear</span></div>
      <div class="tile"><b>${money(income)}</b><span>Ingresos del mes (pagados)</span></div>
      <div class="tile"><b>${maint.length}</b><span>Requieren mantenimiento</span></div>
    </div>
    <div class="panel"><h3>Hoy · ${esc(fmtDate(today))}</h3><div class="rows">${hoy.map((a) => `<div class="rw"><span class="tm">${hhmmLocal(a.starts_at)}–${hhmmLocal(a.ends_at)}</span><div class="who"><b>${esc(a.clients?.name)}</b><div>${esc(svcName(a.service_id))}</div></div>${badge(a.status)}</div>`).join("") || `<p class="small">Sin citas hoy.</p>`}</div>
      <a class="btn ghost sm" href="#agenda" style="margin-top:10px">Abrir agenda</a></div>
    <div class="panel"><h3>Por confirmar</h3><div class="rows">${pend.map((a) => `<div class="rw"><span class="tm">${esc(fmtDate(a.starts_at, { day: "numeric", month: "short" }))} ${hhmmLocal(a.starts_at)}</span><div class="who"><b>${esc(a.clients?.name)}</b><div>${esc(svcName(a.service_id))} · ${esc(a.clients?.phone)}</div></div><div class="acts"><button class="btn xs" data-confirm="${a.id}">Confirmar</button></div></div>`).join("") || `<p class="small">Nada pendiente.</p>`}</div></div>
    <div class="panel"><h3>Recordatorios para mañana</h3><p class="small">Un toque abre WhatsApp con el mensaje listo. Las clientas sin permiso de recordatorios aparecen marcadas.</p>
      <div class="rows">${man.map((a) => `<div class="rw"><span class="tm">${hhmmLocal(a.starts_at)}</span><div class="who"><b>${esc(a.clients?.name)}</b> ${badge(a.status)}<div>${esc(svcName(a.service_id))}${a.clients?.consent_reminders ? "" : " · sin permiso de recordatorios"}</div></div><div class="acts"><a class="btn xs" target="_blank" rel="noopener" href="${esc(waMsg("recordatorio", a))}">Recordar</a></div></div>`).join("") || `<p class="small">No hay citas mañana.</p>`}</div></div>
    <div class="panel"><h3>Servicios más solicitados (90 días)</h3>${top.map(([id, n]) => `<div style="margin-bottom:10px"><div style="display:flex;justify-content:space-between;font-size:14px"><span>${esc(svcName(id))}</span><b>${n}</b></div><div style="height:8px;background:var(--pink);border-radius:9px"><div style="height:100%;width:${(n / maxTop) * 100}%;background:var(--gold);border-radius:9px"></div></div></div>`).join("") || `<p class="small">Aún no hay citas completadas.</p>`}</div>
    <div class="panel"><h3>Clientas que requieren mantenimiento</h3><p class="small">Según el intervalo de cada servicio y sin cita próxima. Envía mensaje solo a quien aceptó recordatorios.</p>
      <div class="rows">${maint.map((a) => `<div class="rw"><span class="tm">${esc(fmtDate(a.due.toISOString(), { day: "numeric", month: "short" }))}</span><div class="who"><b>${esc(a.clients?.name)}</b><div>Última: ${esc(svcName(a.service_id))}</div></div><div class="acts">${a.clients?.consent_reminders ? `<a class="btn xs" target="_blank" rel="noopener" href="${esc(waTo(a.clients.phone, `¡Hola, ${a.clients.name.split(" ")[0]}! Ya es momento del mantenimiento de tus uñas. ¿Te apartamos un horario? Reserva aquí: ${siteBase()}reservar.html`))}">WhatsApp</a>` : `<span class="small">Sin consentimiento</span>`}</div></div>`).join("") || `<p class="small">Nadie por ahora.</p>`}</div></div>
    <div class="panel"><h3>Recompensas disponibles</h3><div class="rows">${full.map((c) => `<div class="rw"><span class="tm">10/10</span><div class="who"><b>${esc(c.clients?.name)}</b><div>${esc(c.clients?.phone)}</div></div><div class="acts"><a class="btn xs" href="#fidelidad" data-open-card="${c.client_id}">Abrir</a></div></div>`).join("") || `<p class="small">Ninguna.</p>`}</div></div>`;
  v.onclick = async (e) => {
    const c = e.target.closest("[data-confirm]"); if (c) { try { await fn("admin-appointment", { auth: true, body: { action: "status", id: c.dataset.confirm, status: "confirmada" } }); toast("Cita confirmada");
      const a = pend.find((x) => x.id === c.dataset.confirm); if (a) await notify("confirmada", a); resumen(v); } catch (er) { fail(er); } }
    const o = e.target.closest("[data-open-card]"); if (o) sessionStorage.setItem("openCard", o.dataset.openCard);
  };
}

/* ================= AGENDA ================= */
let agDate = isoLocal();
async function agenda(v) {
  const d = agDate, from = dayStart(d), to = dayStart(addDays(d, 1));
  const week = Array.from({ length: 7 }, (_, i) => addDays(isoLocal(), i));
  const [list, blocks, wk] = await Promise.all([
    SB.from("appointments").select("*, clients(name,phone,card_token,consent_reminders)").gte("starts_at", from).lt("starts_at", to).order("starts_at").then(must),
    SB.from("blocks").select("*").lt("starts_at", to).gt("ends_at", from).order("starts_at").then(must),
    SB.from("appointments").select("starts_at").in("status", ["pendiente", "confirmada"]).gte("starts_at", dayStart(week[0])).lt("starts_at", dayStart(addDays(week[6], 1))).then(must),
  ]);
  const perDay = wk.reduce((m, a) => { const k = isoLocal(new Date(a.starts_at)); m[k] = (m[k] || 0) + 1; return m; }, {});
  const acts = (a) => {
    const b = (act, t, cls = "") => `<button class="btn xs ${cls}" data-act="${act}" data-id="${a.id}">${t}</button>`;
    const out = [];
    if (a.status === "pendiente") out.push(b("confirmar", "Confirmar"));
    if (a.status === "confirmada" || a.status === "pendiente") out.push(b("completar", "Completar"), b("noshow", "No asistió", "ghost"));
    if (a.status === "completada" && !a.paid) out.push(b("pagada", "Marcar pagada"));
    if (a.status !== "completada") out.push(b("mover", "Reprogramar", "ghost"));
    if (a.status === "pendiente" || a.status === "confirmada") out.push(b("cancelar", "Cancelar", "danger"));
    if (a.status === "confirmada") out.push(b("avisar", "Recordar por WhatsApp", "ghost"));
    if (a.reference_path) out.push(b("foto", "Foto", "ghost"));
    if (a.google_sync_error) out.push(b("resync", "Reintentar Google", "ghost"));
    return out.join("");
  };
  v.innerHTML = `<h2>Agenda</h2>
    <div class="days">${week.map((x) => `<button type="button" data-day="${x}" aria-pressed="${x === d}">${esc(fmtDate(x, { weekday: "short", day: "numeric" }))}<small>${perDay[x] || 0} ${perDay[x] === 1 ? "cita" : "citas"}</small></button>`).join("")}</div>
    <div class="toolbar"><button class="btn xs ghost" data-nav="-1" aria-label="Día anterior">←</button><input type="date" id="agD" value="${d}" aria-label="Fecha"><button class="btn xs ghost" data-nav="1" aria-label="Día siguiente">→</button>
      <button class="btn xs ghost" data-nav="0">Hoy</button><span style="flex:1"></span><button class="btn sm" id="newA">Nueva cita</button><button class="btn sm ghost" id="newB">Bloquear horario</button></div>
    <div class="panel"><h3>${esc(fmtDate(d))}</h3><div class="rows">${list.map((a) => `<div class="rw"><span class="tm">${hhmmLocal(a.starts_at)}–${hhmmLocal(a.ends_at)}</span>
      <div class="who"><b>${esc(a.clients?.name)}</b> ${badge(a.status)} ${a.paid ? `<span class="badge">Pagada</span>` : ""}<div>${esc(svcName(a.service_id))}${a.nail_count > 1 ? ` × ${a.nail_count}` : ""}${a.addon_ids?.length ? " + " + a.addon_ids.map((x) => esc(addAll.find((y) => y.id === x)?.name || "")).join(", ") : ""} · ${money(a.price_final ?? a.price_estimate)}</div>
      <div><a href="${esc(waTo(a.clients?.phone, `¡Hola, ${(a.clients?.name || "").split(" ")[0]}!`))}" target="_blank" rel="noopener">${esc(a.clients?.phone)}</a>${a.comments ? " · " + esc(a.comments) : ""}${a.google_sync_error ? ` · <span class="warn">Google sin sincronizar</span>` : a.google_event_id ? " · En Google Calendar" : ""}</div></div>
      <div class="acts">${acts(a)}</div></div>`).join("") || `<p class="small">Sin citas este día.</p>`}</div></div>
    <div class="panel"><h3>Horarios bloqueados</h3><div class="rows">${blocks.map((b) => `<div class="rw"><span class="tm">${hhmmLocal(b.starts_at)}–${hhmmLocal(b.ends_at)}</span><div class="who"><b>${esc(b.reason || "Bloqueado")}</b></div><div class="acts"><button class="btn xs danger" data-unblock="${b.id}">Quitar</button></div></div>`).join("") || `<p class="small">Ninguno.</p>`}</div></div>`;

  const reload = () => agenda(v);
  $("#agD").onchange = (e) => { agDate = e.target.value || isoLocal(); reload(); };
  $("#newA").onclick = () => newAppt().then((ok) => ok && reload());
  $("#newB").onclick = () => newBlock().then((ok) => ok && reload());
  v.onclick = async (e) => {
    const day = e.target.closest("[data-day]"); if (day) { agDate = day.dataset.day; return reload(); }
    const nav = e.target.closest("[data-nav]"); if (nav) { agDate = nav.dataset.nav === "0" ? isoLocal() : addDays(agDate, +nav.dataset.nav); return reload(); }
    const ub = e.target.closest("[data-unblock]"); if (ub) { if (await sure("Quitar bloqueo", "El horario volverá a estar disponible.")) { try { must(await SB.from("blocks").delete().eq("id", ub.dataset.unblock)); reload(); } catch (er) { fail(er); } } return; }
    const b = e.target.closest("[data-act]"); if (!b) return;
    const a = list.find((x) => x.id === b.dataset.id); if (!a) return;
    const call = (body) => fn("admin-appointment", { auth: true, body: { id: a.id, ...body } });
    try {
      if (b.dataset.act === "confirmar") { await call({ action: "status", status: "confirmada" }); toast("Confirmada"); await notify("confirmada", a); }
      if (b.dataset.act === "cancelar") { if (!(await sure("Cancelar cita", `Se cancelará la cita de ${a.clients?.name} y se quitará de Google Calendar.`, "Cancelar cita"))) return; await call({ action: "status", status: "cancelada" }); toast("Cita cancelada"); await notify("cancelada", a); }
      if (b.dataset.act === "noshow") { await call({ action: "status", status: "no_asistio" }); toast("Registrada como inasistencia"); }
      if (b.dataset.act === "pagada") { await call({ action: "paid", paid: true }); toast("Marcada como pagada"); }
      if (b.dataset.act === "avisar") { await notify("recordatorio", a); return; }
      if (b.dataset.act === "resync") { await call({ action: "resync" }); toast("Sincronización reintentada"); }
      if (b.dataset.act === "foto") { const { data } = await SB.storage.from("references").createSignedUrl(a.reference_path, 300); if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener"); else toast("La clienta no llegó a subir la foto"); return; }
      if (b.dataset.act === "completar") {
        const r = await dialog("Completar cita", `<p>${esc(a.clients?.name)} · ${esc(svcName(a.service_id))}</p>
          <label for="pf">Total cobrado</label><input id="pf" name="pf" type="number" min="0" step="1" inputmode="decimal" value="${Number(a.price_estimate ?? 0)}">
          <label class="check"><input type="checkbox" name="paid" checked> Pagado</label>
          <label class="check"><input type="checkbox" name="stamp" checked> Agregar sello de fidelidad</label>`, "Completar");
        if (!r) return;
        await call({ action: "status", status: "completada", paid: r.get("paid") === "on", price_final: r.get("pf") });
        if (r.get("stamp") === "on") {
          if (r.get("paid") !== "on") toast("Completada. El sello solo se agrega a citas pagadas.");
          else { const { data: card, error } = await SB.rpc("stamp_visit", { p_appointment: a.id }); toast(error ? "Completada. Sello: " + error.message : "Completada y sello agregado");
            if (!error) await notify("gracias", a, { stamps: card?.stamps, link: a.clients?.card_token ? `${siteBase()}fidelidad.html?c=${a.clients.card_token}` : "" }); }
        } else toast("Cita completada");
      }
      if (b.dataset.act === "mover") { const nw = await reschedule(a); if (!nw) return; toast("Cita reprogramada");
        const { data: upd } = await SB.from("appointments").select("*").eq("id", a.id).single(); await notify("reprogramada", { ...a, ...(upd || {}) }); }
      reload();
    } catch (er) { fail(er); }
  };
}
async function slotPicker(d, body) {
  const box = $("#slotBox", d), date = $("[name=date]", d), time = $("[name=time]", d);
  const load = async () => {
    if (!date.value) return;
    box.innerHTML = `<span class="small">Buscando horarios libres…</span>`;
    try {
      const r = await fn("admin-appointment", { auth: true, body: { action: "slots", date: date.value, ...body() } });
      box.innerHTML = r.closed ? `<span class="small">Día cerrado (puedes escribir la hora manualmente).</span>` :
        r.slots.length ? r.slots.map((t) => `<button type="button" data-t="${t}" aria-pressed="${t === time.value}">${t}</button>`).join("") : `<span class="small">Sin horarios libres.</span>`;
      if (!r.googleOk) box.insertAdjacentHTML("beforeend", `<span class="small warn">No se pudo consultar Google Calendar.</span>`);
    } catch (e) { box.innerHTML = `<span class="err">${esc(e.message)}</span>`; }
  };
  box.onclick = (e) => { const b = e.target.closest("[data-t]"); if (b) { time.value = b.dataset.t; $$("button", box).forEach((x) => x.setAttribute("aria-pressed", x === b)); } };
  date.onchange = load; d._reloadSlots = load; load();
}
const svcOptions = (sel) => svcAll.filter((s) => s.active).map((s) => `<option value="${s.id}"${s.id === sel ? " selected" : ""}>${esc(s.name)} · ${money(s.price)}</option>`).join("");
const addChecks = (sel = []) => `<div class="mini">${addAll.filter((a) => a.active).map((a) => `<label><input type="checkbox" name="addon" value="${a.id}"${sel.includes(a.id) ? " checked" : ""}>${esc(a.name)}</label>`).join("")}</div>`;
async function reschedule(a) {
  const body = (d) => () => ({ service_id: $("[name=svc]", d).value, addon_ids: $$("[name=addon]:checked", d).map((x) => x.value), nail_count: +$("[name=qty]", d).value || 1, ignore: a.id });
  let dlg;
  const r = await dialog("Reprogramar cita", `<p>${esc(a.clients?.name)}</p>
    <label>Servicio</label><select name="svc">${svcOptions(a.service_id)}</select>
    <label>Uñas con diseño (solo nail art)</label><input name="qty" type="number" min="1" max="10" value="${a.nail_count}">
    <span class="lbl">Complementos</span>${addChecks(a.addon_ids)}
    <div class="row2"><div><label>Fecha</label><input name="date" type="date" required value="${isoLocal(new Date(a.starts_at))}"></div><div><label>Hora</label><input name="time" type="time" required value="${hhmmLocal(a.starts_at)}"></div></div>
    <div class="slots" id="slotBox"></div>`, "Guardar cambios", (d) => { dlg = d; slotPicker(d, body(d)); $("[name=svc]", d).onchange = () => d._reloadSlots(); });
  if (!r) return false;
  await fn("admin-appointment", { auth: true, body: { action: "reschedule", id: a.id, date: r.get("date"), time: r.get("time"), service_id: r.get("svc"), addon_ids: r.getAll("addon"), nail_count: +r.get("qty") || 1 } });
  return true;
}
async function newAppt(prefill = {}) {
  const body = (d) => () => ({ service_id: $("[name=svc]", d).value, addon_ids: $$("[name=addon]:checked", d).map((x) => x.value), nail_count: +$("[name=qty]", d).value || 1 });
  const r = await dialog("Nueva cita", `<div class="row2"><div><label>Teléfono</label><input name="phone" type="tel" inputmode="numeric" required value="${esc(prefill.phone || "")}"></div><div><label>Nombre</label><input name="name" required value="${esc(prefill.name || "")}"></div></div>
    <label>Servicio</label><select name="svc">${svcOptions()}</select>
    <label>Uñas con diseño (solo nail art)</label><input name="qty" type="number" min="1" max="10" value="1">
    <span class="lbl">Complementos</span>${addChecks()}
    <div class="row2"><div><label>Fecha</label><input name="date" type="date" required value="${agDate}"></div><div><label>Hora</label><input name="time" type="time" required></div></div>
    <div class="slots" id="slotBox"></div>
    <label>Comentarios</label><input name="comments" maxlength="500">`, "Crear cita", (d) => {
      slotPicker(d, body(d)); $("[name=svc]", d).onchange = () => d._reloadSlots();
      $("[name=phone]", d).onchange = async (e) => { const p = e.target.value.replace(/\D/g, "").slice(-10); if (p.length !== 10) return; const { data } = await SB.from("clients").select("name").eq("phone", p).maybeSingle(); if (data) $("[name=name]", d).value = data.name; };
    });
  if (!r) return false;
  try {
    await fn("admin-appointment", { auth: true, body: { action: "create", phone: r.get("phone"), name: r.get("name"), service_id: r.get("svc"), addon_ids: r.getAll("addon"), nail_count: +r.get("qty") || 1, date: r.get("date"), time: r.get("time"), comments: r.get("comments") } });
    toast("Cita creada"); return true;
  } catch (e) { fail(e); return false; }
}
async function newBlock() {
  const r = await dialog("Bloquear horario", `<label>Fecha</label><input name="date" type="date" required value="${agDate}">
    <div class="row2"><div><label>Desde</label><input name="a" type="time" required value="14:00"></div><div><label>Hasta</label><input name="b" type="time" required value="15:00"></div></div>
    <label>Motivo</label><input name="reason" placeholder="Comida, curso, día personal…">`, "Bloquear");
  if (!r) return false;
  const s = `${r.get("date")}T${r.get("a")}:00${TZ}`, e = `${r.get("date")}T${r.get("b")}:00${TZ}`;
  if (e <= s) { toast("La hora final debe ser posterior"); return false; }
  try { must(await SB.from("blocks").insert({ starts_at: s, ends_at: e, reason: r.get("reason") || "" })); toast("Horario bloqueado"); return true; } catch (er) { fail(er); return false; }
}

/* ================= CLIENTAS ================= */
async function clientas(v, openId) {
  v.innerHTML = `<h2>Clientas</h2><div class="toolbar"><input type="search" id="cq" placeholder="Buscar por nombre o teléfono" aria-label="Buscar clienta" style="flex:1"><button class="btn sm" id="cNew">Nueva cita</button></div><div class="panel"><div class="rows" id="cList"></div></div><div id="cDet"></div>`;
  const search = async () => {
    const t = $("#cq").value.trim();
    let q = SB.from("clients").select("id,name,phone,created_at").order("created_at", { ascending: false }).limit(50);
    if (t) q = /^\d+$/.test(t) ? q.ilike("phone", `%${t}%`) : q.ilike("name", `%${t.replace(/[%_]/g, "")}%`);
    const list = must(await q);
    $("#cList").innerHTML = list.map((c) => `<div class="rw"><span class="tm">${esc(c.phone)}</span><div class="who"><b>${esc(c.name)}</b><div>Desde ${esc(fmtDate(c.created_at, { month: "short", year: "numeric" }))}</div></div><div class="acts"><button class="btn xs" data-c="${c.id}">Ver ficha</button></div></div>`).join("") || `<p class="small">Sin resultados.</p>`;
  };
  let tm; $("#cq").oninput = () => { clearTimeout(tm); tm = setTimeout(search, 250); };
  $("#cNew").onclick = () => newAppt();
  $("#cList").onclick = (e) => { const b = e.target.closest("[data-c]"); if (b) detail(b.dataset.c); };
  async function detail(id) {
    const [c, card, ap] = await Promise.all([
      SB.from("clients").select("*").eq("id", id).single().then(must),
      SB.from("loyalty_cards").select("*").eq("client_id", id).maybeSingle().then(must),
      SB.from("appointments").select("*").eq("client_id", id).order("starts_at", { ascending: false }).limit(30).then(must)]);
    const link = `${siteBase()}fidelidad.html?c=${c.card_token}`;
    const last = ap.find((a) => a.status === "completada");
    const days = last && svcAll.find((s) => s.id === last.service_id)?.maintenance_days;
    $("#cDet").innerHTML = `<div class="panel"><h3>${esc(c.name)}</h3>
      <p><a href="${esc(waTo(c.phone, `¡Hola, ${c.name.split(" ")[0]}!`))}" target="_blank" rel="noopener">${esc(c.phone)}</a> · Tarjeta: <b>${card?.stamps ?? 0}/10</b> (ciclo ${card?.cycle ?? 1})
      · Última visita: ${last ? esc(fmtDate(last.starts_at, { day: "numeric", month: "short", year: "numeric" })) : "—"} · Próximo mantenimiento: ${days ? esc(fmtDate(new Date(new Date(last.starts_at).getTime() + days * 864e5).toISOString(), { day: "numeric", month: "short" })) : "—"}</p>
      <div class="ctas" style="margin:8px 0 16px"><button class="btn xs" id="cpLink">Copiar enlace de tarjeta</button><a class="btn xs ghost" target="_blank" rel="noopener" href="${esc(waTo(c.phone, `¡Hola, ${c.name.split(" ")[0]}! Esta es tu tarjeta de fidelidad de ${$(".logo span")?.textContent || ""}: ${link}`))}">Enviar tarjeta por WhatsApp</a><a class="btn xs ghost" href="#fidelidad" id="toCard">Sellos</a></div>
      <form id="cForm"><div class="fgrid"><div><label>Nombre</label><input name="name" value="${esc(c.name)}" required></div>
      <div><label>Preferencia de diseño</label><input name="design_pref" value="${esc(c.design_pref || "")}"></div>
      <div class="wide"><label>Notas internas</label><textarea name="notes">${esc(c.notes || "")}</textarea></div>
      <label class="check wide"><input type="checkbox" name="consent" ${c.consent_reminders ? "checked" : ""}> Acepta recordatorios por WhatsApp${c.consent_at ? ` (desde ${esc(fmtDate(c.consent_at, { day: "numeric", month: "short", year: "numeric" }))})` : ""}</label></div>
      <button class="btn sm" type="submit">Guardar ficha</button></form>
      <h3 style="margin-top:20px">Historial</h3><div class="rows">${ap.map((a) => `<div class="rw"><span class="tm">${esc(fmtDate(a.starts_at, { day: "numeric", month: "short", year: "2-digit" }))}</span><div class="who"><b>${esc(svcName(a.service_id))}</b><div>${money(a.price_final ?? a.price_estimate)}${a.design_pref ? " · " + esc(a.design_pref) : ""}</div></div>${badge(a.status)}</div>`).join("") || `<p class="small">Sin citas.</p>`}</div></div>`;
    $("#cpLink").onclick = async () => { try { await navigator.clipboard.writeText(link); toast("Enlace copiado"); } catch (_) { dialog("Enlace de la tarjeta", `<p class="mono">${esc(link)}</p>`, "Listo"); } };
    $("#toCard").onclick = () => sessionStorage.setItem("openCard", c.id);
    $("#cForm").onsubmit = async (e) => {
      e.preventDefault(); const f = new FormData(e.target), consent = f.get("consent") === "on";
      try { must(await SB.from("clients").update({ name: f.get("name"), design_pref: f.get("design_pref") || null, notes: f.get("notes") || null, consent_reminders: consent, consent_at: consent ? (c.consent_at || new Date().toISOString()) : null }).eq("id", c.id)); toast("Ficha guardada"); } catch (er) { fail(er); }
    };
    $("#cDet").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  await search();
  if (openId) detail(openId);
}

/* ================= SERVICIOS ================= */
async function servicios(v) {
  svcAll = must(await SB.from("services").select("*").order("sort"));
  addAll = must(await SB.from("addons").select("*").order("sort"));
  const sForm = (s) => `<form class="panel" data-svc="${s.id || ""}"><div class="fgrid">
    <div class="wide"><label>Nombre</label><input name="name" required value="${esc(s.name || "")}"></div>
    <div class="wide"><label>Descripción</label><textarea name="description">${esc(s.description || "")}</textarea></div>
    <div><label>Categoría</label><select name="category"><option value="basicos"${s.category === "basicos" ? " selected" : ""}>Básicos</option><option value="especial"${s.category === "especial" ? " selected" : ""}>Especializados</option></select></div>
    <div><label>Precio ($)</label><input name="price" type="number" min="0" step="1" required value="${s.price ?? ""}"></div>
    <div><label>Duración (min)</label><input name="duration_min" type="number" min="5" step="5" required value="${s.duration_min ?? 60}"></div>
    <div><label>Mantenimiento (días)</label><input name="maintenance_days" type="number" min="1" value="${s.maintenance_days ?? ""}" placeholder="Sin recordatorio"></div>
    <div><label>Orden</label><input name="sort" type="number" value="${s.sort ?? 0}"></div>
    <div><label>Foto (URL, opcional)</label><input name="image_url" value="${esc(s.image_url || "")}"></div></div>
    <div class="mini" style="margin:12px 0"><label><input type="checkbox" name="price_from" ${s.price_from ? "checked" : ""}>Precio "desde"</label><label><input type="checkbox" name="per_nail" ${s.per_nail ? "checked" : ""}>Se cobra por uña</label>
    <label><input type="checkbox" name="featured" ${s.featured ? "checked" : ""}>Destacado en inicio</label><label><input type="checkbox" name="active" ${s.active !== false ? "checked" : ""}>Activo</label></div>
    <button class="btn sm" type="submit">${s.id ? "Guardar" : "Crear servicio"}</button></form>`;
  v.innerHTML = `<h2>Servicios y precios</h2><p class="small">Los cambios se reflejan al momento en la página. Desactiva un servicio en vez de borrarlo para conservar el historial.</p>
    ${svcAll.map(sForm).join("")}<details class="panel"><summary style="cursor:pointer;font-weight:500">Agregar servicio nuevo</summary>${sForm({ category: "basicos", active: true })}</details>
    <h2 style="margin-top:28px">Complementos</h2><div class="panel"><div class="rows">${[...addAll, {}].map((a) => `<form class="rw" data-add="${a.id || ""}" style="grid-template-columns:minmax(0,2fr) repeat(2,minmax(70px,1fr)) auto"><input name="name" placeholder="Nuevo complemento" value="${esc(a.name || "")}" aria-label="Nombre" required><input name="price" type="number" min="0" value="${a.price ?? ""}" aria-label="Precio" placeholder="$" required><input name="duration_min" type="number" min="0" step="5" value="${a.duration_min ?? 15}" aria-label="Minutos"><div class="acts"><label class="check" style="margin:0"><input type="checkbox" name="active" ${a.active !== false ? "checked" : ""}>Activo</label><button class="btn xs" type="submit">${a.id ? "Guardar" : "Agregar"}</button></div></form>`).join("")}</div></div>`;
  v.onsubmit = async (e) => {
    e.preventDefault(); const f = new FormData(e.target), chk = (k) => f.get(k) === "on";
    try {
      if (e.target.dataset.svc !== undefined) {
        const row = { name: f.get("name"), description: f.get("description"), category: f.get("category"), price: +f.get("price"), duration_min: +f.get("duration_min"),
          maintenance_days: f.get("maintenance_days") ? +f.get("maintenance_days") : null, sort: +f.get("sort") || 0, image_url: f.get("image_url") || null,
          price_from: chk("price_from"), per_nail: chk("per_nail"), featured: chk("featured"), active: chk("active") };
        if (e.target.dataset.svc) must(await SB.from("services").update(row).eq("id", e.target.dataset.svc));
        else must(await SB.from("services").insert({ ...row, slug: row.name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) + "-" + Date.now().toString(36).slice(-4) }));
      } else {
        const row = { name: f.get("name"), price: +f.get("price"), duration_min: +f.get("duration_min") || 0, active: chk("active") };
        if (e.target.dataset.add) must(await SB.from("addons").update(row).eq("id", e.target.dataset.add)); else must(await SB.from("addons").insert(row));
      }
      toast("Guardado"); servicios(v);
    } catch (er) { fail(er); }
  };
}

/* ================= FIDELIDAD ================= */
let scanner = null;
async function fidelidad(v) {
  const full = must(await SB.from("loyalty_cards").select("client_id, clients(name,phone)").eq("stamps", 10));
  v.innerHTML = `<h2>Tarjetas de fidelidad</h2>
    <div class="panel"><h3>Registrar visita</h3><p class="small">Escanea el código QR que muestra la clienta en su teléfono, o búscala por teléfono.</p>
      <div class="toolbar"><button class="btn sm" id="scan">Escanear QR</button><button class="btn sm ghost" id="stopScan" hidden>Detener cámara</button>
      <input type="search" id="fq" inputmode="numeric" placeholder="Teléfono de 10 dígitos" aria-label="Teléfono" style="max-width:220px"><button class="btn sm ghost" id="fFind">Buscar</button></div>
      <div id="reader"></div><details><summary class="small" style="cursor:pointer">Pegar código manualmente</summary><div class="toolbar" style="margin-top:8px"><input id="qrTxt" placeholder="LC1|…" style="flex:1"><button class="btn xs" id="qrGo">Validar</button></div></details></div>
    <div id="fRes"></div>
    <div class="panel"><h3>Recompensas listas para canjear</h3><div class="rows">${full.map((c) => `<div class="rw"><span class="tm">10/10</span><div class="who"><b>${esc(c.clients?.name)}</b><div>${esc(c.clients?.phone)}</div></div><div class="acts"><button class="btn xs" data-cid="${c.client_id}">Abrir</button></div></div>`).join("") || `<p class="small">Ninguna.</p>`}</div></div>`;
  const stop = async () => { if (scanner) { try { await scanner.stop(); } catch (_) {} scanner = null; } $("#stopScan").hidden = true; $("#reader").innerHTML = ""; };
  $("#scan").onclick = async () => {
    if (!window.Html5Qrcode) return toast("No se pudo cargar el lector de QR");
    await stop(); scanner = new Html5Qrcode("reader"); $("#stopScan").hidden = false;
    try { await scanner.start({ facingMode: "environment" }, { fps: 10, qrbox: 230 }, async (txt) => { await stop(); open({ qr: txt }); }); }
    catch (e) { stop(); toast("No se pudo abrir la cámara. Revisa los permisos del navegador."); }
  };
  $("#stopScan").onclick = stop;
  $("#qrGo").onclick = () => open({ qr: $("#qrTxt").value.trim() });
  $("#fFind").onclick = async () => {
    const p = $("#fq").value.replace(/\D/g, "").slice(-10); if (p.length !== 10) return toast("Escribe 10 dígitos");
    const { data } = await SB.from("clients").select("id").eq("phone", p).maybeSingle(); if (!data) return toast("No hay clienta con ese teléfono");
    open({ client_id: data.id });
  };
  v.onclick = (e) => { const b = e.target.closest("[data-cid]"); if (b) open({ client_id: b.dataset.cid }); };
  async function open(q) {
    const box = $("#fRes"); box.innerHTML = `<div class="panel"><p class="small">Validando…</p></div>`;
    let r; try { r = await fn("loyalty-scan", { auth: true, body: q }); } catch (e) { box.innerHTML = `<div class="panel"><p class="err">${esc(e.message)}</p></div>`; return; }
    const stamps = r.card?.stamps ?? 0, K = { bienvenida: "Bienvenida", visita: "Visita", canje: "Canje", ajuste: "Corrección" };
    box.innerHTML = `<div class="panel"><h3>${esc(r.client.name)} · ${stamps}/10</h3>
      <div style="height:10px;background:var(--pink);border-radius:9px;margin-bottom:14px"><div style="height:100%;width:${stamps * 10}%;background:var(--gold);border-radius:9px"></div></div>
      ${stamps >= 10 ? `<button class="btn sm" id="redeem">Canjear recompensa</button>` : ""}
      <h3 style="margin-top:14px">Visitas recientes</h3><div class="rows">${r.appointments.map((a) => `<div class="rw"><span class="tm">${esc(fmtDate(a.starts_at, { day: "numeric", month: "short" }))}</span><div class="who"><b>${esc(a.services?.name || "")}</b><div>${badge(a.status)} ${a.paid ? "Pagada" : "Sin pagar"}</div></div><div class="acts">${a.stamped ? `<span class="badge">Con sello</span>` : a.eligible ? `<button class="btn xs" data-stamp="${a.id}" ${stamps >= 10 ? "disabled" : ""}>Agregar sello</button>` : `<span class="small">Debe estar completada y pagada</span>`}</div></div>`).join("") || `<p class="small">Sin citas.</p>`}</div>
      ${isOwner() ? `<button class="btn xs ghost" id="adjust" style="margin-top:12px">Corregir sellos</button>` : ""}
      <h3 style="margin-top:18px">Historial de la tarjeta</h3><ul class="hist">${r.events.map((e) => `<li><span>${K[e.kind] || e.kind} ${e.delta > 0 ? "+" + e.delta : e.delta} · ciclo ${e.cycle}${e.note ? " · " + esc(e.note) : ""}</span><span>${esc(fmtDate(e.created_at, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }))}</span></li>`).join("")}</ul></div>`;
    box.onclick = async (e) => {
      const s = e.target.closest("[data-stamp]");
      if (s) { const { error } = await SB.rpc("stamp_visit", { p_appointment: s.dataset.stamp }); toast(error ? error.message : "Sello agregado"); return open({ client_id: r.client.id }); }
      if (e.target.id === "redeem") { if (!(await sure("Canjear recompensa", `${r.client.name} recibirá su recompensa y la tarjeta empezará de nuevo.`, "Canjear"))) return; const { error } = await SB.rpc("redeem_reward", { p_client: r.client.id }); toast(error ? error.message : "Recompensa canjeada"); return open({ client_id: r.client.id }); }
      if (e.target.id === "adjust") {
        const f = await dialog("Corregir sellos", `<p class="small">Queda registrado en el historial con tu usuario.</p><label>Sellos a sumar (+) o restar (−)</label><input name="d" type="number" min="-10" max="10" required value="1"><label>Motivo</label><input name="n" required minlength="5">`, "Aplicar");
        if (!f) return; const { error } = await SB.rpc("adjust_stamps", { p_client: r.client.id, p_delta: +f.get("d"), p_note: f.get("n") }); toast(error ? error.message : "Corrección registrada"); open({ client_id: r.client.id });
      }
    };
  }
  const pre = sessionStorage.getItem("openCard"); if (pre) { sessionStorage.removeItem("openCard"); open({ client_id: pre }); }
}

/* ================= CONTENIDO ================= */
async function contenido(v) {
  const [gal, pro, rev] = await Promise.all([SB.from("gallery").select("*").order("sort").order("created_at", { ascending: false }).then(must),
    SB.from("promotions").select("*").order("sort").then(must), SB.from("reviews").select("*").order("created_at", { ascending: false }).then(must)]);
  const FL = { manicura: "Manicura", pedicura: "Pedicura", gel: "Gel", acrilico: "Acrílico", nailart: "Nail art", temporada: "Temporada" };
  v.innerHTML = `<h2>Contenido del sitio</h2>
    <div class="panel"><h3>Galería</h3><form id="gUp"><div class="fgrid"><div><label>Foto</label><input name="file" type="file" accept="image/*" required></div><div><label>Foto del "antes" (opcional)</label><input name="before" type="file" accept="image/*"></div>
      <div><label>Título</label><input name="title" required></div><div><label>Categoría</label><select name="filter">${Object.entries(FL).map(([k, x]) => `<option value="${k}">${x}</option>`).join("")}</select></div></div><button class="btn sm" type="submit">Subir foto</button></form>
      <div class="thumbs" style="margin-top:16px">${gal.map((g) => `<figure><img src="${esc(g.image_url)}" alt="${esc(g.title)}" loading="lazy"><figcaption><b>${esc(g.title)}</b><span class="small">${FL[g.filter] || g.filter}${g.before_url ? " · antes/después" : ""}</span>
        <label class="check"><input type="checkbox" data-gact="${g.id}" ${g.active ? "checked" : ""}>Visible</label><button class="btn xs danger" data-gdel="${g.id}">Eliminar</button></figcaption></figure>`).join("") || `<p class="small">Aún no hay fotos: la página muestra ilustraciones de muestra.</p>`}</div></div>
    <div class="panel"><h3>Promociones</h3><div class="rows">${[...pro, {}].map((p) => `<form class="rw" data-pro="${p.id || ""}" style="grid-template-columns:minmax(0,1fr)"><div class="fgrid"><div><label>Título</label><input name="title" required value="${esc(p.title || "")}" placeholder="Nueva promoción"></div><div class="wide"><label>Descripción</label><input name="description" value="${esc(p.description || "")}"></div><div><label>Vigencia</label><input name="valid_text" value="${esc(p.valid_text || "")}" placeholder="Válido hasta…"></div></div>
      <div class="acts" style="justify-content:flex-start"><label class="check"><input type="checkbox" name="active" ${p.active !== false ? "checked" : ""}>Visible</label><button class="btn xs" type="submit">${p.id ? "Guardar" : "Agregar"}</button>${p.id ? `<button class="btn xs danger" type="button" data-pdel="${p.id}">Eliminar</button>` : ""}</div></form>`).join("")}</div></div>
    <div class="panel"><h3>Reseñas</h3><p class="small">Captura solo opiniones reales de clientas, con su permiso para publicarlas.</p>
      <form id="rNew"><div class="fgrid"><div><label>Nombre como aparecerá</label><input name="name" required placeholder="Ana G."></div><div><label>Estrellas</label><select name="stars">${[5, 4, 3, 2, 1].map((n) => `<option>${n}</option>`).join("")}</select></div><div class="wide"><label>Opinión</label><textarea name="text" required></textarea></div></div><button class="btn sm" type="submit">Agregar reseña</button></form>
      <div class="rows" style="margin-top:12px">${rev.map((r) => `<div class="rw"><span class="tm">${"★".repeat(r.stars)}</span><div class="who"><b>${esc(r.name)}</b><div>${esc(r.text)}</div></div><div class="acts"><label class="check"><input type="checkbox" data-ract="${r.id}" ${r.approved ? "checked" : ""}>Publicada</label><button class="btn xs danger" data-rdel="${r.id}">Eliminar</button></div></div>`).join("")}</div></div>`;
  const re = () => contenido(v);
  const upload = async (file) => {
    if (file.size > 10 * 1024 * 1024) throw new Error("La foto debe pesar menos de 10 MB");
    const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
    const path = `${crypto.randomUUID()}.${ext}`;
    must(await SB.storage.from("gallery").upload(path, file, { contentType: file.type, cacheControl: "31536000" }));
    return SB.storage.from("gallery").getPublicUrl(path).data.publicUrl;
  };
  $("#gUp").onsubmit = async (e) => {
    e.preventDefault(); const f = new FormData(e.target), btn = e.target.querySelector("button"); btn.disabled = true;
    try { const url = await upload(f.get("file")); const before = f.get("before")?.size ? await upload(f.get("before")) : null;
      must(await SB.from("gallery").insert({ title: f.get("title"), filter: f.get("filter"), image_url: url, before_url: before })); toast("Foto publicada"); re(); }
    catch (er) { fail(er); btn.disabled = false; }
  };
  $("#rNew").onsubmit = async (e) => { e.preventDefault(); const f = new FormData(e.target);
    try { must(await SB.from("reviews").insert({ name: f.get("name"), text: f.get("text"), stars: +f.get("stars"), approved: true })); toast("Reseña agregada"); re(); } catch (er) { fail(er); } };
  v.onchange = async (e) => {
    const g = e.target.dataset.gact, r = e.target.dataset.ract;
    try { if (g) must(await SB.from("gallery").update({ active: e.target.checked }).eq("id", g)); if (r) must(await SB.from("reviews").update({ approved: e.target.checked }).eq("id", r)); if (g || r) toast("Actualizado"); } catch (er) { fail(er); }
  };
  v.onsubmit = async (e) => {
    if (!e.target.dataset.pro && e.target.dataset.pro !== "") return; e.preventDefault(); const f = new FormData(e.target);
    const row = { title: f.get("title"), description: f.get("description"), valid_text: f.get("valid_text"), active: f.get("active") === "on" };
    try { if (e.target.dataset.pro) must(await SB.from("promotions").update(row).eq("id", e.target.dataset.pro)); else must(await SB.from("promotions").insert(row)); toast("Guardado"); re(); } catch (er) { fail(er); }
  };
  v.onclick = async (e) => {
    const t = e.target.closest("[data-gdel],[data-pdel],[data-rdel]"); if (!t) return;
    if (!(await sure("Eliminar", "Esta acción no se puede deshacer.", "Eliminar"))) return;
    try {
      if (t.dataset.gdel) { const g = gal.find((x) => x.id === t.dataset.gdel); must(await SB.from("gallery").delete().eq("id", g.id));
        const names = [g.image_url, g.before_url].filter(Boolean).map((u) => u.split("/gallery/").pop()); if (names.length) await SB.storage.from("gallery").remove(names); }
      if (t.dataset.pdel) must(await SB.from("promotions").delete().eq("id", t.dataset.pdel));
      if (t.dataset.rdel) must(await SB.from("reviews").delete().eq("id", t.dataset.rdel));
      toast("Eliminado"); re();
    } catch (er) { fail(er); }
  };
}

/* ================= CONFIGURACIÓN E INTEGRACIONES ================= */
async function config(v) {
  const [st, hrs, team, log] = await Promise.all([SB.from("business_settings").select("*").eq("id", 1).single().then(must),
    SB.from("business_hours").select("*").order("dow").then(must), SB.from("staff").select("*").then(must),
    SB.from("audit_log").select("at,action,entity,entity_id,actor").order("at", { ascending: false }).limit(40).then(must)]);
  const own = isOwner(), dis = own ? "" : "disabled";
  const ACT = { insert: "Alta", update: "Cambio", delete: "Baja" };
  v.innerHTML = `<h2>Configuración</h2>${own ? "" : `<p class="small">Solo la propietaria puede modificar esta sección.</p>`}
    <div class="panel"><h3>Google Calendar</h3><div id="gStat" class="small">Revisando conexión…</div></div>
    <div class="panel"><h3>Instagram</h3><div id="iStat" class="small">Revisando conexión…</div></div>
    <div class="panel"><h3>WhatsApp</h3><p class="small">Asistente y recordatorios automáticos por WhatsApp Cloud API: <b>pendiente (siguiente fase)</b>. Mientras tanto los botones de la página abren un chat normal con el número configurado abajo.</p></div>
    <form class="panel" id="stF"><h3>Datos del negocio</h3><fieldset ${dis} style="border:0;padding:0;margin:0"><div class="fgrid">
      <div><label>Nombre del salón</label><input name="name" required value="${esc(st.name)}"></div>
      <div><label>WhatsApp (52 + 10 dígitos)</label><input name="whatsapp" inputmode="numeric" pattern="52\\d{10}|521\\d{10}|" value="${esc(st.whatsapp)}"></div>
      <div><label>Instagram (sin @)</label><input name="instagram" value="${esc(st.instagram)}"></div>
      <div class="wide"><label>Dirección</label><input name="address" value="${esc(st.address)}"></div>
      <div><label>Búsqueda en Google Maps</label><input name="maps_query" value="${esc(st.maps_query)}"></div>
      <div><label>Recompensa de la tarjeta</label><input name="reward_text" required value="${esc(st.reward_text)}"></div>
      <div class="wide"><label>Política de reservación</label><textarea name="booking_policy">${esc(st.booking_policy)}</textarea></div>
      <div><label>Intervalo entre horarios (min)</label><input name="slot_step_min" type="number" min="5" max="120" value="${st.slot_step_min}"></div>
      <div><label>Anticipación mínima (min)</label><input name="min_notice_min" type="number" min="0" value="${st.min_notice_min}"></div>
      <div><label>Reservar hasta (días)</label><input name="max_days_ahead" type="number" min="1" max="365" value="${st.max_days_ahead}"></div>
      <label class="check wide"><input type="checkbox" name="auto_confirm" ${st.auto_confirm ? "checked" : ""}> Confirmar automáticamente las citas de la página (si no, quedan "por confirmar")</label></div>
      <button class="btn sm" type="submit">Guardar</button></fieldset></form>
    <form class="panel" id="hrF"><h3>Horario de atención</h3><fieldset ${dis} style="border:0;padding:0;margin:0"><div class="rows">${[1, 2, 3, 4, 5, 6, 0].map((d) => { const h = hrs.find((x) => x.dow === d) || { closed: true };
      return `<div class="rw" style="grid-template-columns:110px repeat(2,minmax(0,140px)) auto"><span class="tm">${DAYS[d]}</span><input type="time" name="o${d}" value="${(h.open_time || "10:00").slice(0, 5)}" aria-label="Abre"><input type="time" name="c${d}" value="${(h.close_time || "20:00").slice(0, 5)}" aria-label="Cierra"><label class="check"><input type="checkbox" name="x${d}" ${h.closed ? "checked" : ""}>Cerrado</label></div>`; }).join("")}</div>
      <button class="btn sm" type="submit">Guardar horario</button></fieldset></form>
    <div class="panel"><h3>Personal con acceso</h3><div class="rows">${team.map((t) => `<div class="rw"><span class="tm">${t.role === "owner" ? "Propietaria" : "Personal"}</span><div class="who"><b>${esc(t.name || "—")}</b><div class="mono">${esc(t.user_id)}</div></div><div class="acts">${own && t.user_id !== me.id ? `<button class="btn xs danger" data-rm="${t.user_id}">Quitar acceso</button>` : ""}</div></div>`).join("")}</div>
      ${own ? `<p class="small">Para dar acceso: crea el usuario en Supabase › Authentication › Users, copia su UUID y agrégalo aquí.</p><form id="tmF" class="toolbar"><input name="uid" placeholder="UUID del usuario" required style="flex:2"><input name="name" placeholder="Nombre" required style="flex:1"><button class="btn sm" type="submit">Dar acceso</button></form>` : ""}</div>
    <div class="panel"><h3>Bitácora reciente</h3><ul class="hist">${log.map((l) => `<li><span>${ACT[l.action] || l.action} · ${esc(l.entity)}${l.actor ? "" : " · sistema"}</span><span>${esc(fmtDate(l.at, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }))}</span></li>`).join("")}</ul></div>`;

  $("#stF").onsubmit = async (e) => { e.preventDefault(); const f = new FormData(e.target);
    const row = Object.fromEntries(["name", "whatsapp", "instagram", "address", "maps_query", "reward_text", "booking_policy"].map((k) => [k, (f.get(k) || "").trim()]));
    row.whatsapp = row.whatsapp.replace(/\D/g, ""); row.instagram = row.instagram.replace(/^@/, "");
    Object.assign(row, { slot_step_min: +f.get("slot_step_min"), min_notice_min: +f.get("min_notice_min"), max_days_ahead: +f.get("max_days_ahead"), auto_confirm: f.get("auto_confirm") === "on", updated_at: new Date().toISOString() });
    try { must(await SB.from("business_settings").update(row).eq("id", 1)); toast("Datos guardados"); } catch (er) { fail(er); } };
  $("#hrF").onsubmit = async (e) => { e.preventDefault(); const f = new FormData(e.target);
    const rows = [0, 1, 2, 3, 4, 5, 6].map((d) => { const closed = f.get("x" + d) === "on"; return { dow: d, closed, open_time: closed ? null : f.get("o" + d), close_time: closed ? null : f.get("c" + d) }; });
    if (rows.some((r) => !r.closed && r.close_time <= r.open_time)) return toast("La hora de cierre debe ser posterior a la de apertura");
    try { must(await SB.from("business_hours").upsert(rows)); toast("Horario guardado"); } catch (er) { fail(er); } };
  if ($("#tmF")) $("#tmF").onsubmit = async (e) => { e.preventDefault(); const f = new FormData(e.target);
    try { must(await SB.from("staff").insert({ user_id: f.get("uid").trim(), name: f.get("name").trim(), role: "staff" })); toast("Acceso otorgado"); config(v); } catch (er) { fail(er); } };
  v.onclick = async (e) => { const b = e.target.closest("[data-rm]"); if (!b) return;
    if (await sure("Quitar acceso", "Esta persona ya no podrá entrar al panel.", "Quitar")) { try { must(await SB.from("staff").delete().eq("user_id", b.dataset.rm)); config(v); } catch (er) { fail(er); } } };

  // --- Google Calendar
  try {
    const g = await fn("google-oauth", { auth: true, body: { action: "status" } });
    $("#gStat").innerHTML = g.connected ? `<p>${g.working ? "✓ Conectado y funcionando" : `<span class="warn">Conectado, pero Google rechazó el acceso: vuelve a conectar.</span>`} · Calendario: <b>${esc(g.calendar_id)}</b>${g.connected_at ? ` · desde ${esc(fmtDate(g.connected_at, { day: "numeric", month: "short", year: "numeric" }))}` : ""}</p>
      <p class="small">Cada cita se crea, actualiza o borra en este calendario, y los eventos que ya tengas ahí bloquean esos horarios en la página.</p>
      ${own ? `<div class="ctas" style="margin:8px 0 0"><button class="btn xs" id="gCal">Elegir calendario</button><button class="btn xs ghost" id="gCon">Volver a conectar</button><button class="btn xs danger" id="gOff">Desconectar</button></div>` : ""}`
      : `<p>No conectado. Las reservas funcionan igual, pero sin enviarse a Google Calendar.</p>${own ? `<button class="btn sm" id="gCon">Conectar Google Calendar</button>` : ""}
        <p class="small" style="margin-top:10px">URI de redirección para Google Cloud Console:</p><p class="mono">${esc(g.redirect_uri)}</p>`;
    if ($("#gCon")) $("#gCon").onclick = async () => { try { location.href = (await fn("google-oauth", { auth: true, body: { action: "start" } })).url; } catch (er) { fail(er); } };
    if ($("#gOff")) $("#gOff").onclick = async () => { if (await sure("Desconectar Google", "Las citas dejarán de enviarse a Google Calendar.", "Desconectar")) { await fn("google-oauth", { auth: true, body: { action: "disconnect" } }).catch(fail); config(v); } };
    if ($("#gCal")) $("#gCal").onclick = async () => {
      try { const { items } = await fn("google-oauth", { auth: true, body: { action: "list_calendars" } });
        const r = await dialog("Calendario de citas", `<label>Calendario</label><select name="cal">${items.map((c) => `<option value="${esc(c.id)}"${c.id === g.calendar_id || (c.primary && g.calendar_id === "primary") ? " selected" : ""}>${esc(c.summary)}${c.primary ? " (principal)" : ""}</option>`).join("")}</select>`);
        if (r) { await fn("google-oauth", { auth: true, body: { action: "set_calendar", calendar_id: r.get("cal") } }); toast("Calendario actualizado"); config(v); } } catch (er) { fail(er); }
    };
  } catch (er) { $("#gStat").innerHTML = `<p class="err">${esc(er.message)}</p><p class="small">Revisa que la función google-oauth esté desplegada y sus secretos configurados.</p>`; }

  // --- Instagram
  try {
    const i = await fn("instagram-feed", { auth: true, body: { action: "status" } });
    const hook = `${S.supabaseUrl}/functions/v1/instagram-webhook`;
    $("#iStat").innerHTML = (i.connected ? `<p>${i.working === false ? `<span class="warn">Token conectado pero con error: ${esc(i.error || "")}</span>` : `✓ Conectado como <b>@${esc(i.username || "")}</b>`}</p>` : `<p>No conectado.</p>`) +
      `<p class="small">Respuestas automáticas: mensajes directos y comentarios con palabras clave (PRECIOS, CITA, DISEÑOS, HORARIO, ASESORA). El feed también aparece en la galería.</p>
      <p class="small">URL del webhook para el panel de Meta:</p><p class="mono">${esc(hook)}</p>
      ${own ? `<form id="igF" class="toolbar"><input name="t" placeholder="Token de acceso de Instagram (larga duración)" required style="flex:1"><button class="btn sm" type="submit">${i.connected ? "Actualizar token" : "Conectar"}</button>${i.connected ? `<button class="btn sm danger" type="button" id="igOff">Desconectar</button>` : ""}</form>` : ""}
      ${i.events?.length ? `<h3 style="margin-top:14px">Actividad reciente</h3><ul class="hist">${i.events.map((x) => `<li><span>${esc(x.kind)} · ${esc((x.text || "").slice(0, 60))}</span><span>${esc(fmtDate(x.at, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }))}</span></li>`).join("")}</ul>` : ""}`;
    if ($("#igF")) $("#igF").onsubmit = async (e) => { e.preventDefault(); try { const r = await fn("instagram-feed", { auth: true, body: { action: "connect", access_token: new FormData(e.target).get("t").trim() } }); toast("Instagram conectado: @" + r.username); config(v); } catch (er) { fail(er); } };
    if ($("#igOff")) $("#igOff").onclick = async () => { if (await sure("Desconectar Instagram", "Se detendrán las respuestas automáticas y el feed.", "Desconectar")) { await fn("instagram-feed", { auth: true, body: { action: "disconnect" } }).catch(fail); config(v); } };
  } catch (er) { $("#iStat").innerHTML = `<p class="err">${esc(er.message)}</p>`; }
}

start().catch(fail);
}
