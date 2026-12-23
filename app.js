const db = supabase.createClient(KALI.SUPABASE_URL, KALI.SUPABASE_KEY);
const TZ = 'America/Asuncion', app = document.getElementById('app'), $ = s => document.querySelector(s);
let U = null, P = null, S = { tab: null, day: 0, open: null, reg: false };

const fmt = (d, o) => new Date(d).toLocaleString('es-PY', { timeZone: TZ, ...o });
const hh = d => fmt(d, { hour: '2-digit', minute: '2-digit', hour12: false });
const dd = d => fmt(d, { weekday: 'short', day: 'numeric', month: 'short' });
const dk = d => fmt(d, { year: 'numeric', month: '2-digit', day: '2-digit' });
const hoy = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ });
const gs = n => Number(n).toLocaleString('es-PY') + ' Gs';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const iso = ms => new Date(Date.now() + ms).toISOString();
const v = id => $('#' + id).value;
function toast(t) { const e = $('#toast'); e.textContent = t; e.style.display = 'block'; clearTimeout(toast.k); toast.k = setTimeout(() => e.style.display = 'none', 3200); }
async function call(fn, args, ok) { const { data, error } = await db.rpc(fn, args); if (error) { toast(error.message); return null; } if (ok) toast(ok); R(); return data; }

// ---------- sesión ----------
async function init() {
  const { data: { session } } = await db.auth.getSession();
  U = session?.user || null; P = null;
  if (U) P = (await db.from('perfiles').select('*').eq('id', U.id).single()).data;
  S.tab = null; R();
}
db.auth.onAuthStateChange(e => { if (e === 'SIGNED_OUT') { U = P = null; R(); } });
async function entrar() {
  const { error } = await db.auth.signInWithPassword({ email: v('em').trim(), password: v('pw') });
  if (error) return toast('No se pudo ingresar: ' + error.message); init();
}
async function registrar() {
  if (!v('nom').trim()) return toast('Ingresá tu nombre.');
  const { data, error } = await db.auth.signUp({ email: v('em').trim(), password: v('pw'), options: { data: { nombre: v('nom').trim(), telefono: v('tel').trim() } } });
  if (error) return toast(error.message);
  if (data.session) init(); else toast('Revisá tu correo para confirmar la cuenta y luego ingresá.');
}
const salir = () => db.auth.signOut();
const vLogin = () => `<div class="glass"><img class="logo" src="logo.png" alt="Kali Estudio"><p class="wel">${S.reg ? 'Creá tu cuenta en <b>Kali Estudio</b>' : 'Ingresá a <b>Kali Estudio</b>'}</p><div class="lf">
${S.reg ? '<label>Nombre y apellido</label><input id="nom"><label>Teléfono</label><input id="tel" type="tel">' : ''}
<label>Correo</label><input id="em" type="email"><label>Contraseña</label><input id="pw" type="password">
<p><button class="btn" onclick="${S.reg ? 'registrar()' : 'entrar()'}">${S.reg ? 'Crear cuenta' : 'Ingresar'}</button></p>
<p><button class="btn s" onclick="S.reg=!S.reg;R()">${S.reg ? 'Ya tengo cuenta' : 'Crear cuenta nueva'}</button></p></div></div>`;

// ---------- acciones ----------
const reservar = id => call('reservar_clase', { p_clase: id }, '¡Listo! Revisá tu reserva en Mis reservas.');
const cancelar = id => call('cancelar_reserva', { p_reserva: id }, 'Reserva cancelada. No se descuenta ninguna clase.');
const marcar = (id, e) => call('marcar_asistencia', { p_reserva: id, p_estado: e }, 'Asistencia registrada.');
const cancelClase = id => confirm('¿Cancelar esta clase? Se avisa a las alumnas y no pierden clases.') && call('cancelar_clase', { p_clase: id }, 'Clase cancelada.');
async function eliminar(id, serie) {
  const args = { p_clase: id, p_serie: serie };
  const { data: r, error } = await db.rpc('eliminar_clase', args);
  if (error) return toast(error.message);
  if (!r.clases) return toast('No se puede eliminar: ya tiene asistencia registrada.');
  let m = `Se va a eliminar ${r.clases === 1 ? '1 clase' : r.clases + ' clases'}. No se puede deshacer.`;
  if (r.alumnas) m += `\nReservas que se cancelan: ${r.alumnas}. Las alumnas no pierden clases.`;
  if (r.omitidas) m += `\nSe conservan ${r.omitidas} con asistencia registrada.`;
  if (!confirm(m)) return;
  S.open = null;
  call('eliminar_clase', { ...args, p_confirmar: true }, 'Eliminado.');
}
async function setRol(id, rol) { const { error } = await db.from('perfiles').update({ rol }).eq('id', id); toast(error ? error.message : 'Rol actualizado.'); }
async function setCfg(k, val) { const { error } = await db.from('configuracion').update({ valor: val }).eq('clave', k); toast(error ? error.message : 'Parámetro guardado.'); }
const pagar = () => call('registrar_pago', { p_alumna: v('pa'), p_plan: +v('pp'), p_monto: +v('pm'), p_metodo: v('pf') }, 'Pago registrado.');
const generar = () => call('generar_clases', { p_dias: 14 }, 'Clases generadas.');
async function nueva() {
  if (!v('nf') || !v('nh')) return toast('Completá fecha y hora.');
  const n = Math.max(1, +v('nr') || 1), rows = [];
  for (let i = 0; i < n; i++) { // -03:00 = hora de Paraguay (UTC-3 todo el año desde 2024)
    const d = new Date(v('nf') + 'T' + v('nh') + ':00-03:00'); d.setDate(d.getDate() + 7 * i);
    rows.push({ tipo_id: +v('nt'), profesora_id: v('np'), inicio: d.toISOString(), cupo: +v('nc') });
  }
  const { error } = await db.from('clases').insert(rows);
  if (error) return toast(error.message); toast(n > 1 ? n + ' clases semanales creadas.' : 'Clase creada.'); S.tab = 'agenda'; R();
}

// ---------- vistas: alumna ----------
const card = (c, r) => {
  const lib = c.cupo - c.ocupados; let a;
  if (c.estado !== 'activa') a = '<span class="tag wa">Cancelada</span>';
  else if (r) a = `<button class="btn o" onclick="cancelar(${r.id})">Cancelar${r.estado === 'espera' ? ' espera' : ''}</button>`;
  else if (new Date(c.inicio) < Date.now()) a = '<span class="m">Finalizada</span>';
  else a = `<button class="btn" onclick="reservar(${c.id})">${lib > 0 ? 'Reservar' : 'Lista de espera'}</button>`;
  return `<div class="c"><div class="row"><div><div class="t">${hh(c.inicio)} · ${esc(c.tipo)}</div><div class="m">${c.profesora ? 'con ' + esc(c.profesora) + ' · ' : ''}${lib > 0 ? lib + ' de ' + c.cupo + ' lugares libres' : 'Completa' + (c.en_espera ? ' · ' + c.en_espera + ' en espera' : '')}</div></div>${a}</div>
  <div class="bar"><i style="width:${Math.min(100, c.ocupados / c.cupo * 100)}%"></i></div>${r ? `<span class="tag ${r.estado === 'reservada' ? 'ok' : ''}">${r.estado === 'reservada' ? 'Reservada' : 'En espera'}</span>` : ''}</div>`;
};
async function aClases() {
  const [cl, rs, cr, mb] = await Promise.all([
    db.from('clases_cupos').select('*').gte('inicio', iso(-36e5)).lt('inicio', iso(8 * 864e5)).order('inicio'),
    db.from('reservas').select('id,clase_id,estado').in('estado', ['reservada', 'espera']),
    db.rpc('mis_creditos'),
    db.from('membresias').select('vence,planes(nombre)').gte('vence', hoy()).order('vence', { ascending: false }).limit(1)]);
  const mine = Object.fromEntries((rs.data || []).map(r => [r.clase_id, r])), list = cl.data || [], m = mb.data?.[0];
  const keys = [...new Set(list.map(c => dk(c.inicio)))]; if (S.day >= keys.length) S.day = 0;
  return `<div class="hero"><div class="m">Hola, ${esc(P.nombre.split(' ')[0] || '')}${m ? ' · ' + esc(m.planes?.nombre) + ' · vence el ' + m.vence.split('-').reverse().join('/') : ' · sin plan vigente'}</div>
  ${(cr.data ?? 0) >= 500 ? '<b>∞</b> clases ilimitadas' : `<b>${cr.data ?? 0}</b> clases disponibles`}<div class="m">Se descuentan al asistir; las reservadas pendientes ya están restadas.</div></div>
  <div class="tabs">${keys.map((k, i) => { const c = list.find(x => dk(x.inicio) === k); return `<button class="${S.day === i ? 'on' : ''}" onclick="S.day=${i};R()">${fmt(c.inicio, { weekday: 'short' })}<small>${fmt(c.inicio, { day: 'numeric' })}</small></button>`; }).join('')}</div>
  ${keys.length ? list.filter(c => dk(c.inicio) === keys[S.day]).map(c => card(c, mine[c.id])).join('') : '<p class="m">Todavía no hay clases publicadas.</p>'}`;
}
async function aMis() {
  const { data } = await db.from('reservas').select('id,estado,clases(inicio,tipos_clase(nombre))').order('creado', { ascending: false }).limit(40);
  const row = (r, btn) => `<div class="c row"><div><div class="t">${esc(r.clases?.tipos_clase?.nombre)}</div><div class="m">${dd(r.clases.inicio)} ${hh(r.clases.inicio)} · ${r.estado}</div></div>${btn || ''}</div>`;
  const prox = (data || []).filter(r => ['reservada', 'espera'].includes(r.estado)), hist = (data || []).filter(r => !prox.includes(r));
  return '<h2>Próximas</h2>' + (prox.map(r => row(r, `<button class="btn o x" onclick="cancelar(${r.id})">Cancelar</button>`)).join('') || '<p class="m">No tenés reservas próximas.</p>') + '<h2>Historial</h2>' + (hist.map(r => row(r)).join('') || '<p class="m">Aún sin historial.</p>');
}
async function aAvisos() {
  const { data } = await db.from('notificaciones').select('*').order('creado', { ascending: false }).limit(15);
  return '<h2>Avisos</h2>' + ((data || []).map(n => `<div class="c m">${dd(n.creado)} ${hh(n.creado)} · ${esc(n.mensaje)}</div>`).join('') || '<p class="m">Sin avisos por ahora.</p>');
}

// ---------- vistas: profesora / administración ----------
async function lista(cl, adm) {
  let rs = []; if (S.open) rs = (await db.from('reservas').select('id,estado,perfiles(nombre)').eq('clase_id', S.open).neq('estado', 'cancelada')).data || [];
  let h = '', last = '';
  for (const c of cl) {
    const k = dk(c.inicio), op = S.open === c.id; if (k !== last) { h += `<div class="m" style="margin-top:12px">${dd(c.inicio)}</div>`; last = k; }
    h += `<div class="c"><div class="row" style="cursor:pointer" onclick="S.open=${op ? 'null' : c.id};R()"><div><div class="t">${hh(c.inicio)} · ${esc(c.tipo)}</div><div class="m">${adm && c.profesora ? esc(c.profesora) + ' · ' : ''}${c.ocupados}/${c.cupo} lugares${c.en_espera ? ' · ' + c.en_espera + ' en espera' : ''}${c.estado !== 'activa' ? ' · cancelada' : ''}</div></div><span class="tag">${op ? 'Cerrar' : 'Ver lista'}</span></div>`;
    if (op) {
      h += rs.length ? rs.map(r => `<div class="row" style="padding:8px 0;border-top:1px solid var(--line)"><span>${esc(r.perfiles?.nombre || 'Sin nombre')}</span>${r.estado === 'reservada' ? `<span><button class="btn x" onclick="marcar(${r.id},'asistio')">Asistió</button> <button class="btn s x" onclick="marcar(${r.id},'ausente')">Ausente</button></span>` : `<span class="tag">${r.estado}</span>`}</div>`).join('') : '<p class="m">Sin reservas.</p>';
      if (adm) h += `<p style="display:flex;flex-wrap:wrap;gap:6px">${c.estado === 'activa' ? `<button class="btn o x" onclick="cancelClase(${c.id})">Cancelar clase</button>` : ''}<button class="btn s x" onclick="eliminar(${c.id},false)">Eliminar esta clase</button><button class="btn s x" onclick="eliminar(${c.id},true)">Eliminar esta y las siguientes</button></p>`;
    }
    h += '</div>';
  }
  return h || '<p class="m">No hay clases en estos días.</p>';
}
const rango = q => q.gte('inicio', iso(-864e5)).lt('inicio', iso(8 * 864e5)).order('inicio');
const pClases = async () => '<h2>Mis clases</h2>' + await lista((await rango(db.from('clases_cupos').select('*').eq('profesora_id', P.id).eq('estado', 'activa'))).data || [], false);
const mAgenda = async () => '<h2>Agenda</h2>' + await lista((await rango(db.from('clases_cupos').select('*'))).data || [], true);
async function mAlumnas() {
  const [ps, mv, mb] = await Promise.all([db.from('perfiles').select('id,nombre,telefono,rol').order('nombre'),
    db.from('movimientos_credito').select('alumna_id,cantidad,membresias(vence)'), db.from('membresias').select('alumna_id,vence').gte('vence', hoy())]);
  const saldo = {}, vence = {};
  (mv.data || []).forEach(m => { if (m.membresias && m.membresias.vence >= hoy()) saldo[m.alumna_id] = (saldo[m.alumna_id] || 0) + m.cantidad; });
  (mb.data || []).forEach(m => { if (!vence[m.alumna_id] || m.vence > vence[m.alumna_id]) vence[m.alumna_id] = m.vence; });
  return `<h2>Personas</h2><div class="c ov"><table><tr><th>Nombre</th><th>Plan</th><th>Saldo</th><th>Rol</th></tr>${(ps.data || []).map(p => { const ok = (saldo[p.id] || 0) > 0 && vence[p.id];
    return `<tr><td>${esc(p.nombre)}<br><span class="m">${esc(p.telefono || '')}</span></td><td><span class="tag ${ok ? 'ok' : 'wa'}">${ok ? 'Activa' : 'Sin plan'}</span>${vence[p.id] ? '<br><span class="m">vence ' + vence[p.id].split('-').reverse().join('/') + '</span>' : ''}</td><td>${(saldo[p.id] || 0) >= 500 ? '∞' : (saldo[p.id] || 0)}</td>
    <td><select onchange="setRol('${p.id}',this.value)">${['alumna', 'profesora', 'admin'].map(r => `<option ${p.rol === r ? 'selected' : ''}>${r}</option>`).join('')}</select></td></tr>`; }).join('')}</table></div>`;
}
async function mPagos() {
  const [al, pl, pg] = await Promise.all([db.from('perfiles').select('id,nombre').eq('rol', 'alumna').order('nombre'), db.from('planes').select('*').eq('activo', true),
    db.from('pagos').select('monto,metodo,fecha,perfiles(nombre),planes(nombre)').order('fecha', { ascending: false }).limit(12)]);
  const p0 = pl.data?.[0];
  return `<div class="c"><h2 style="margin-top:0">Registrar pago</h2><div class="g"><div><label>Alumna</label><select id="pa">${(al.data || []).map(a => `<option value="${a.id}">${esc(a.nombre)}</option>`).join('')}</select></div>
  <div><label>Plan</label><select id="pp" onchange="$('#pm').value=this.selectedOptions[0].dataset.p">${(pl.data || []).map(p => `<option value="${p.id}" data-p="${p.precio}">${esc(p.nombre)}</option>`).join('')}</select></div>
  <div><label>Monto (Gs)</label><input id="pm" type="number" value="${p0?.precio || ''}"></div><div><label>Método</label><select id="pf"><option>Efectivo</option><option>Transferencia</option><option>Tarjeta</option></select></div></div>
  <p><button class="btn" onclick="pagar()">Registrar pago</button></p><p class="m">El plan empieza hoy y sus clases vencen junto con él.</p></div>
  <h2>Últimos pagos</h2>${(pg.data || []).map(p => `<div class="c row"><div><div class="t">${esc(p.perfiles?.nombre)}</div><div class="m">${esc(p.planes?.nombre)} · ${p.metodo} · ${dd(p.fecha)}</div></div><b>${gs(p.monto)}</b></div>`).join('') || '<p class="m">Sin pagos todavía.</p>'}`;
}
async function mCrear() {
  const [tp, pf] = await Promise.all([db.from('tipos_clase').select('*').order('nombre'), db.from('perfiles').select('id,nombre').in('rol', ['profesora', 'admin']).order('nombre')]);
  return `<div class="c"><h2 style="margin-top:0">Clases recurrentes</h2><p class="m">Crea las clases de los próximos 14 días a partir de las plantillas semanales.</p><p><button class="btn s" onclick="generar()">Generar próximos 14 días</button></p></div>
  <div class="c"><h2 style="margin-top:0">Nueva clase</h2><div class="g"><div><label>Fecha</label><input id="nf" type="date"></div><div><label>Hora</label><input id="nh" type="time" value="18:30"></div>
  <div><label>Tipo</label><select id="nt">${(tp.data || []).map(t => `<option value="${t.id}">${esc(t.nombre)}</option>`).join('')}</select></div>
  <div><label>Profesora</label><select id="np">${(pf.data || []).map(p => `<option value="${p.id}">${esc(p.nombre)}</option>`).join('')}</select></div>
  <div><label>Cupo</label><input id="nc" type="number" value="6" min="1"></div><div><label>Repetir (semanas)</label><input id="nr" type="number" value="1" min="1" max="12"></div></div>
  <p><button class="btn" onclick="nueva()">Crear clase</button></p></div>`;
}
async function mReglas() {
  const { data } = await db.from('configuracion').select('*').order('clave');
  return '<h2>Reglas</h2><div class="c">' + (data || []).map(c => `<label>${esc(c.descripcion || c.clave)}</label><input value="${esc(c.valor)}" onchange="setCfg('${c.clave}',this.value)">`).join('') + '<p class="m">Para "Ausencia sin aviso" usar true o false.</p></div>';
}

// ---------- estructura ----------
const TABS = { alumna: [['clases', 'Clases', aClases], ['mis', 'Mis reservas', aMis], ['avisos', 'Avisos', aAvisos]], profesora: [['clases', 'Mis clases', pClases]],
  admin: [['agenda', 'Agenda', mAgenda], ['alumnas', 'Personas', mAlumnas], ['pagos', 'Pagos', mPagos], ['crear', 'Clases', mCrear], ['reglas', 'Reglas', mReglas]] };
async function R() {
  try {
    document.body.classList.toggle('login', !U);
    if (!U) { app.innerHTML = vLogin(); return; }
    if (!P) { app.innerHTML = '<p class="m">No se encontró tu perfil.</p><button class="btn s" onclick="salir()">Salir</button>'; return; }
    const tabs = TABS[P.rol] || TABS.alumna; if (!tabs.some(t => t[0] === S.tab)) S.tab = tabs[0][0];
    const body = await tabs.find(t => t[0] === S.tab)[2]();
    app.innerHTML = `<div class="top"><h1>Kali Estudio</h1><button class="btn s x" onclick="salir()">Salir</button></div>
    ${tabs.length > 1 ? `<div class="tabs">${tabs.map(t => `<button class="${S.tab === t[0] ? 'on' : ''}" onclick="S.tab='${t[0]}';S.open=null;R()">${t[1]}</button>`).join('')}</div>` : ''}${body}`;
  } catch (e) { toast('Error: ' + e.message); }
}
init();
