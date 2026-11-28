// Entrega guiada (propuesta B aprobada, 28/11/2026). Recorrido que se adapta a la orden lista para retirar:
// saldo (solo si hay y la persona ve dinero) → entrega → confirmación. También abre solo el cobro, para cuando el
// cliente paga antes de retirar. No guarda nada propio: cada paso dibuja la visita que devolvió el servidor, el cobro
// es POST /pagos (con clave de idempotencia) y la entrega POST /entrega, con las reglas y permisos de siempre.
// Cobrar y entregar son operaciones distintas: si una queda registrada y la otra no, se dice cuál.
import { get, post } from './api.js?v=0.1.0';
import { esc, pesos, fechaHora, hora, MEDIOS, toast } from './ui.js?v=0.1.0';
import { ic, placa } from './diseno.js?v=0.1.0';
import { parseDinero } from './dinero.js?v=0.1.0';

const resp = (l) => l.respuesta?.respuesta || (l.autorizada_ingreso ? 'autoriza' : null);
const RES_TXT = { resuelto: 'Trabajo comprobado', mejoro: 'Comprobado: mejoró, falta resolver', no_reproducido: 'Comprobado: no se pudo reproducir', pendiente: 'Comprobado: sigue pendiente' };
// Centavos → texto que acepta el servidor ("35000" o "35000,50").
const aTexto = (c) => String(Math.floor(c / 100)) + (c % 100 ? ',' + String(c % 100).padStart(2, '0') : '');
// Mientras se escribe: separador de miles sin tocar la coma decimal que la persona haya puesto.
const conMiles = (s) => { const [e, d] = String(s).split(','); const n = e.replace(/\D/g, '').replace(/^0+(?=\d)/, ''); return n.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (d !== undefined ? ',' + d.replace(/\D/g, '').slice(0, 2) : ''); };

// Lo que el servidor exige para entregar, leído de la misma visita. Sirve para guiar; la decisión es del servidor.
export function requisitosEntrega(v, app) {
  const lineas = (v.presupuesto?.lineas || []).filter((l) => l.estado === 'vigente');
  const control = v.controles.find((c) => c.vigente);
  const postergados = lineas.filter((l) => resp(l) === 'posterga');
  const pendientes = [...postergados.map((l) => l.descripcion), control && control.resultado !== 'resuelto' ? { mejoro: 'mejoró, falta resolver', no_reproducido: 'no se pudo reproducir', pendiente: 'sigue pendiente' }[control.resultado] : ''].filter(Boolean);
  const sinLiquidar = lineas.some((l) => resp(l) === 'autoriza' && l.realizado_at && l.importe > 0 && !l.cargo_id);
  const regla = app.sesion.taller?.entregaSaldo || { regla: 'recepcion', puedo: true };
  return { control, pendientes, sinLiquidar, regla, bloqueoSaldo: regla.regla === 'ninguno' ? 'La regla de este taller es no entregar con saldo: primero se cobra todo.' : !regla.puedo ? 'En este taller solo el dueño autoriza entregar con saldo. Cobrá el saldo o pedile que registre la entrega.' : '' };
}

let abierto = null;
export function abrirEntrega(v0, app, { modo = 'entrega' } = {}) {
  if (abierto) return;
  const dinero = app.puede('ver.dinero');
  const saldoDe = (v) => (dinero && v.totales ? v.totales.saldo : 0);
  const pagosDe = (v) => (v.cuenta || []).filter((m) => m.tipo === 'pago');
  const antes = new Set(pagosDe(v0).map((m) => m.id));
  const s = {
    v: v0, modo, paso: modo === 'cobro' || saldoDe(v0) > 0 ? 'cobro' : 'entrega', conPasoSaldo: modo === 'cobro' || saldoDe(v0) > 0,
    opt: modo === 'cobro' ? 'paga' : null, cobModo: 'todo', importe: '', medio: '', ref: '', pend: false, ack: false, nota: '',
    busy: false, flash: false, opErr: '', cobErr: '', optErr: false, entErr: '', clave: null, firma: '', anim: 0, cambio: false
  };
  // Cobros registrados en este recorrido: los pagos vigentes que no estaban al abrir (datos del servidor, no del estado local).
  const anulados = () => new Set((s.v.cuenta || []).filter((m) => m.anula_id).map((m) => m.anula_id));
  const nuevos = () => { const a = anulados(); return pagosDe(s.v).filter((m) => !antes.has(m.id) && !a.has(m.id)); };
  const cobradoHoy = () => nuevos().reduce((n, m) => n + m.importe, 0);

  const d = document.createElement('dialog');
  d.className = 'eg';
  d.setAttribute('aria-labelledby', 'eg-t');
  document.body.append(d);
  abierto = d;
  const origen = document.activeElement;

  const auto = [s.v.vehiculo.marca, s.v.vehiculo.modelo].filter(Boolean).join(' ') || 'Vehículo sin datos';
  const cliente = s.v.contacto_nombre || 'Sin cliente';
  const nombres = () => (s.modo === 'cobro' ? ['Cobro'] : s.conPasoSaldo ? ['Saldo', 'Entrega'] : ['Entrega']);

  function monto() {
    const sal = saldoDe(s.v);
    return s.cobModo === 'todo' ? sal : parseDinero(s.importe);
  }
  function faltan() {
    const r = requisitosEntrega(s.v, app), f = [];
    if (r.pendientes.length && !s.pend) f.push('confirmar que le explicaste lo pendiente');
    if (saldoDe(s.v) > 0) { if (!s.ack) f.push('confirmar el saldo pendiente'); if (s.nota.trim().length < 5) f.push('anotar lo acordado'); }
    return f;
  }
  // Por qué no se puede entregar ahora, aunque se complete todo: lo decide la orden, no la persona.
  function bloqueo() {
    const v = s.v, r = requisitosEntrega(v, app);
    if (v.entregada_at) return 'Esta entrega ya está registrada.';
    if (!app.puede('visita.entregar')) return 'Tu perfil no registra entregas. La registran recepción o el dueño.';
    if (!v.lista_at) return 'Todavía no figura listo para retirar.';
    if (r.sinLiquidar) return 'Hay trabajos realizados sin liquidar. Se liquidan en Dinero antes de entregar.';
    if (saldoDe(v) > 0 && r.bloqueoSaldo) return `Quedan ${pesos(saldoDe(v))} pendientes. ${r.bloqueoSaldo}`;
    return '';
  }

  // ---------- Presentación ----------
  const cabecera = () => {
    const n = nombres(), i = s.paso === 'entrega' ? n.length - 1 : 0, varios = n.length > 1;
    const paso = varios ? `Paso ${i + 1} de ${n.length} · ${n[i]}` : s.modo === 'cobro' ? 'Registrar cobro' : 'Entrega · un paso';
    return `<header class="eg-cab">
      <div class="eg-cab-f"><button type="button" class="eg-x" data-acc="salir" aria-label="Salir y volver a la orden">${ic('close')}</button>${placa(s.v.vehiculo.patente)}
        <span class="eg-cab-t"><b>${esc(auto)}</b><small>${esc(cliente)}</small></span></div>
      <p class="eg-paso">${esc(paso)}</p>
      ${varios ? `<ol class="eg-segs" aria-hidden="true">${n.map((l, k) => { const hecho = k < i || (l === 'Saldo' && nuevos().length > 0); return `<li class="${hecho ? 'h' : k === i ? 'a' : ''}"><i></i><span>${hecho ? ic('check') : ''}${l}</span></li>`; }).join('')}</ol>` : ''}
    </header>`;
  };

  const cabezaSaldo = () => {
    const t = s.v.totales, sal = t.saldo, pct = t.liquidado ? Math.max(0, Math.min(100, Math.round(t.cobrado / t.liquidado * 100))) : 0;
    return `<div class="eg-plata ${sal > 0 ? '' : 'cero'}">
      <p class="eg-cap">${sal > 0 ? (nuevos().length ? 'Sigue faltando' : 'Falta cobrar') : 'Saldo cancelado'}</p>
      <strong class="eg-grande num" role="status">${esc(pesos(sal))}</strong>
      <div class="eg-barra-p" aria-hidden="true"><i style="width:${pct}%"></i></div>
      <p class="eg-de num">Cobrado ${esc(pesos(t.cobrado))} de ${esc(pesos(t.liquidado))} liquidados</p></div>`;
  };

  const bannerCobro = () => {
    const ns = nuevos(); if (!ns.length) return '';
    const sal = saldoDe(s.v), ult = ns.at(-1);
    return `<div class="eg-ok" role="status"><span class="eg-ok-ic" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20"><path class="eg-traza" d="m5 12.5 4.5 4.5L19 7.5"/></svg></span>
      <span><b class="num">Cobro de ${esc(pesos(cobradoHoy()))} registrado</b><small class="num">Hoy ${esc(hora(ult.fecha))} · ${esc(MEDIOS[ult.medio] || '')} · ${sal > 0 ? 'falta ' + esc(pesos(sal)) : 'saldo cancelado'}</small></span></div>`;
  };

  function vistaImporte() {
    const sal = saldoDe(s.v), m = monto(), cobro = s.modo === 'cobro';
    return `<div class="eg-imp">
      ${cobro ? '' : '<p class="eg-cap">¿Cuánto paga?</p>'}
      <div class="eg-seg" role="radiogroup" aria-label="Importe">
        <span class="eg-seg-t ${(s.segAntes || s.cobModo) === 'otro' ? 'der' : ''}" aria-hidden="true"></span>
        <button type="button" role="radio" aria-checked="${s.cobModo === 'todo'}" data-acc="todo"><span>Todo</span><small class="num">${esc(pesos(sal))}</small></button>
        <button type="button" role="radio" aria-checked="${s.cobModo === 'otro'}" data-acc="otro"><span>Una parte</span><small>Elegís el importe</small></button>
      </div>
      ${s.cobModo === 'otro' ? `<label class="eg-campo"><span>Importe que paga</span><span class="eg-pesos"><span aria-hidden="true">$</span><input name="importe" class="num" inputmode="decimal" autocomplete="off" placeholder="0" value="${esc(s.importe)}" aria-invalid="${s.cobErr && s.cobErr !== 'medio' ? 'true' : 'false'}" aria-describedby="eg-prev"></span></label>` : ''}
      <fieldset class="eg-medios"><legend>¿Cómo paga? <span>· obligatorio</span></legend><div class="eg-pills" role="radiogroup" aria-label="Medio de pago">
        ${Object.entries(MEDIOS).map(([k, t]) => `<button type="button" role="radio" class="eg-pill ${s.cobErr === 'medio' && !s.medio ? 'er' : ''}" aria-checked="${s.medio === k}" data-acc="medio" data-valor="${k}">${esc(t)}</button>`).join('')}</div></fieldset>
      <details class="eg-ref" ${s.ref ? 'open' : ''}><summary>Referencia o comprobante <span>(opcional)</span></summary><label class="eg-campo"><span class="sr">Referencia</span><input name="ref" maxlength="120" autocomplete="off" placeholder="N.º de operación o comprobante" value="${esc(s.ref)}"></label></details>
      <div id="eg-prev" data-prev>${previa(m, sal)}</div>
    </div>`;
  }
  function previa(m, sal) {
    if (s.cobErr && s.cobErr !== 'medio') return `<p class="eg-err" role="alert">${ic('warning')}${esc(s.cobErr)}</p>`;
    if (s.cobErr === 'medio' && !s.medio) return `<p class="eg-err" role="alert">${ic('warning')}Elegí cómo paga.</p>`;
    if (m == null || m <= 0) return '';
    if (m > sal) return `<p class="eg-err" role="alert">${ic('warning')}Supera lo que falta cobrar (${esc(pesos(sal))}).</p>`;
    return `<p class="eg-prev num ${sal - m > 0 ? '' : 'cero'}">${ic(sal - m > 0 ? 'hourglass_top' : 'check')}${sal - m > 0 ? `Después de este cobro quedan ${esc(pesos(sal - m))}` : 'Con este cobro el saldo queda en $0'}</p>
      <p class="eg-efecto">Se registra en la cuenta de ${esc(cliente)} y en Caja${s.medio ? ' · ' + esc(MEDIOS[s.medio]) : ''}. No entrega el auto.</p>`;
  }

  function cuerpoCobro() {
    const sal = saldoDe(s.v), ns = nuevos(), r = requisitosEntrega(s.v, app);
    const puedeSaldo = s.modo !== 'cobro' && app.puede('visita.entregar') && !r.bloqueoSaldo;
    const verImporte = (s.opt === 'paga' || s.modo === 'cobro') && !ns.length && sal > 0;
    return `<div class="eg-paso-c">
      ${cabezaSaldo()}
      ${bannerCobro()}
      ${!ns.length && s.modo !== 'cobro' ? `<div class="eg-opc"><h2 id="eg-t" tabindex="-1">¿Qué hace el cliente con el saldo?</h2>
        <div role="radiogroup" aria-labelledby="eg-t" class="eg-lista">
          <button type="button" role="radio" class="eg-sel ${s.optErr && !s.opt ? 'er' : ''}" aria-checked="${s.opt === 'paga'}" data-acc="paga"><span class="eg-sel-ic azul" aria-hidden="true">${ic('payments')}</span><span class="eg-sel-t"><b>Paga ahora</b><small>Registrás lo que paga: todo o una parte.</small></span><span class="eg-rd" aria-hidden="true"><i></i></span></button>
          ${puedeSaldo ? `<button type="button" role="radio" class="eg-sel ${s.optErr && !s.opt ? 'er' : ''}" aria-checked="${s.opt === 'saldo'}" data-acc="saldo"><span class="eg-sel-ic ambar" aria-hidden="true">${ic('hourglass_top')}</span><span class="eg-sel-t"><b>Retira y paga después</b><small>Se lleva el auto. El saldo queda en su cuenta.</small></span><span class="eg-rd" aria-hidden="true"><i></i></span></button>` : ''}
        </div>
        ${!puedeSaldo && r.bloqueoSaldo && app.puede('visita.entregar') ? `<p class="eg-nota">${ic('lock')}${esc(r.bloqueoSaldo)}</p>` : ''}
        ${s.optErr && !s.opt ? `<p class="eg-err" role="alert">${ic('warning')}Elegí una de las opciones.</p>` : ''}</div>` : ''}
      ${s.modo === 'cobro' && !ns.length ? '<h2 id="eg-t" tabindex="-1">¿Cuánto paga?</h2>' : ''}
      ${ns.length ? `<h2 id="eg-t" class="sr" tabindex="-1">Cobro registrado</h2>` : ''}
      ${verImporte ? vistaImporte() : ''}
      ${s.opt === 'saldo' && !ns.length ? `<p class="eg-aviso num">${ic('warning')}<span>Vas a entregar con <b>${esc(pesos(sal))}</b> pendientes. En el paso siguiente lo confirmás y anotás lo acordado.</span></p>` : ''}
    </div>`;
  }

  function cuerpoEntrega() {
    const v = s.v, sal = saldoDe(v), r = requisitosEntrega(v, app), b = bloqueo(), hoy = cobradoHoy();
    return `<div class="eg-paso-c">
      <h2 id="eg-t" class="eg-h" tabindex="-1"><span class="eg-h-ic" aria-hidden="true">${ic('key')}</span>Confirmá la entrega</h2>
      <div class="eg-resumen">
        <div class="eg-fila eg-auto"><span class="eg-f-ic" aria-hidden="true">${ic('directions_car')}</span><span class="eg-f-t"><b>${esc([auto, v.vehiculo.version_txt].filter(Boolean).join(' '))}</b>${r.control ? `<small class="${r.control.resultado === 'resuelto' ? 'ok' : 'warn'}">${ic('task_alt')}${esc(RES_TXT[r.control.resultado])}</small>` : ''}</span>${placa(v.vehiculo.patente)}</div>
        <div class="eg-fila"><span>Cliente</span><b>${esc(cliente)}</b></div>
        ${dinero && hoy ? `<div class="eg-fila num"><span>Cobrado hoy</span><b>${esc(pesos(hoy))}</b></div>` : ''}
        ${dinero && v.totales && sal === 0 ? `<div class="eg-fila"><span>Saldo</span><span class="chip ok">${ic('check')}${v.totales.aFavor ? 'A favor ' + esc(pesos(v.totales.aFavor)) : 'Pagado completo'}</span></div>` : ''}
      </div>
      ${b ? `<p class="eg-bloq">${ic('lock')}<span>${esc(b)}</span></p>` : ''}
      ${!b && r.pendientes.length ? `<button type="button" role="checkbox" class="eg-sel eg-check ${s.entErr && !s.pend ? 'er' : ''}" aria-checked="${s.pend}" data-acc="pend"><span class="eg-cb ${s.toque === 'pend' ? 'eg-dibuja' : ''}" aria-hidden="true">${s.pend ? '<svg viewBox="0 0 24 24" width="16" height="16"><path class="eg-traza" d="m5 12.5 4.5 4.5L19 7.5"/></svg>' : ''}</span><span class="eg-sel-t"><b>Le expliqué lo que queda pendiente</b><small>${esc(r.pendientes.join(' · '))}</small></span></button>` : ''}
      ${!b && sal > 0 ? `<div class="eg-deuda"><p class="eg-cap">${ic('hourglass_top')}Sigue pendiente después de entregar</p><strong class="num">${esc(pesos(sal))}</strong><p>Queda registrado en la cuenta del cliente. Entregar no cancela la deuda.</p></div>
        <button type="button" role="checkbox" class="eg-sel eg-check ${s.entErr && !s.ack ? 'er' : ''}" aria-checked="${s.ack}" data-acc="ack"><span class="eg-cb ${s.toque === 'ack' ? 'eg-dibuja' : ''}" aria-hidden="true">${s.ack ? '<svg viewBox="0 0 24 24" width="16" height="16"><path class="eg-traza" d="m5 12.5 4.5 4.5L19 7.5"/></svg>' : ''}</span><span class="eg-sel-t"><b class="num">Entrego con ${esc(pesos(sal))} pendientes</b><small>El cliente lo sabe y está de acuerdo.</small></span></button>
        <label class="eg-campo"><span>Lo acordado sobre el saldo <em>· obligatorio</em></span><textarea name="nota" rows="2" maxlength="500" placeholder="Ej.: paga el viernes por transferencia" aria-invalid="${s.entErr && s.nota.trim().length < 5 ? 'true' : 'false'}">${esc(s.nota)}</textarea></label>` : ''}
      ${!b && sal === 0 ? `<details class="eg-ref" ${s.nota ? 'open' : ''}><summary>Agregar una nota de la entrega <span>(opcional)</span></summary><label class="eg-campo"><span class="sr">Nota de la entrega</span><textarea name="nota" rows="2" maxlength="500">${esc(s.nota)}</textarea></label></details>` : ''}
      ${!dinero ? '<p class="eg-nota">Los importes y los cobros los ven recepción o el dueño.</p>' : ''}
      ${s.entErr ? `<p class="eg-err" role="alert">${ic('warning')}${esc(s.entErr)}</p>` : ''}
    </div>`;
  }

  function cuerpoListo() {
    const v = s.v, t = v.totales, sal = saldoDe(v), hoy = cobradoHoy();
    const fila = (tit, val, icono, tono, cls = '') => `<li><span class="eg-r-ic ${tono}" aria-hidden="true">${ic(icono)}</span><span><small>${tit}</small><b class="num ${cls}">${val}</b></span></li>`;
    const filas = [fila('Entrega', `Registrada ${esc(fechaHora(v.entregada_at))}${v.entregada_por_nombre ? ' · ' + esc(v.entregada_por_nombre) : ''}`, 'key', 'azul')];
    if (dinero && hoy) filas.push(fila('Cobro de hoy', `${esc(pesos(hoy))} registrado`, 'payments', ''));
    if (dinero && t) filas.push(sal > 0 ? fila('Saldo', `${esc(pesos(sal))} pendiente · queda en la cuenta del cliente`, 'hourglass_top', 'ambar', 'ambar') : fila('Saldo', t.aFavor ? `A favor del cliente: ${esc(pesos(t.aFavor))}` : `$0 · pagado completo (${esc(pesos(t.liquidado))})`, 'check', 'verde', 'verde'));
    if (dinero && v.entrega_saldo && v.entrega_nota) filas.push(fila('Acordado', `«${esc(v.entrega_nota)}»`, 'edit_note', ''));
    else if (v.entrega_nota) filas.push(fila('Nota', esc(v.entrega_nota), 'edit_note', ''));
    if (v.pendientes_informados) filas.push(fila('Pendiente informado al cliente', esc(requisitosEntrega(v, app).pendientes.join(' · ')), 'info', 'ambar'));
    return `<div class="eg-listo">
      <div class="eg-listo-c"><span class="eg-sello" aria-hidden="true"><i class="eg-halo"></i><span class="eg-aro"><svg viewBox="0 0 24 24" width="46" height="46"><path class="eg-traza" d="m5 12.5 4.5 4.5L19 7.5"/></svg></span></span>
        <h2 id="eg-t" tabindex="-1">Vehículo entregado</h2>
        ${dinero && t ? (sal > 0 ? `<span class="chip warn eg-sube">${ic('hourglass_top')}Con saldo pendiente</span>` : `<span class="chip ok eg-sube">${ic('check')}Pagado completo</span>`) : ''}
        ${placa(v.vehiculo.patente, { grande: true })}
        <p>${esc(auto)} · ${esc(cliente)}</p></div>
      <ul class="eg-res eg-sube">${filas.join('')}</ul>
      ${!dinero ? '<p class="eg-nota centro">El estado del cobro lo ven recepción o el dueño.</p>' : ''}
      <div class="eg-listo-acc"><button type="button" class="eg-b eg-bp" data-acc="taller">Volver al taller</button><button type="button" class="eg-b eg-bg" data-acc="orden">Ver orden entregada</button></div>
    </div>`;
  }

  function barra() {
    const sal = saldoDe(s.v), ns = nuevos(), m = monto();
    let b = { lbl: 'Continuar', icono: 'arrow_forward', dis: false, sub: '', hint: '', cls: '' };
    if (s.flash) b = { lbl: 'Cobro registrado', icono: 'check', cls: 'ok' };
    else if (s.busy) b = { lbl: s.paso === 'cobro' ? 'Registrando cobro…' : 'Registrando entrega…', icono: '' };
    else if (s.paso === 'cobro') {
      if (ns.length) b = s.modo === 'cobro' ? { lbl: 'Volver a la orden', icono: 'check' } : { lbl: 'Continuar a la entrega', icono: 'arrow_forward', sub: sal > 0 ? `Quedan ${pesos(sal)} pendientes` : 'Sin saldo pendiente' };
      else if (!s.opt) b = { lbl: 'Elegí una opción', dis: true };
      else if (s.opt === 'saldo') b = { lbl: 'Continuar a la entrega', icono: 'arrow_forward', sub: `Con ${pesos(sal)} pendientes` };
      else if (m == null || m <= 0) b = { lbl: s.cobModo === 'otro' ? 'Escribí el importe' : 'Registrar cobro', icono: 'payments', dis: true };
      else if (m > sal) b = { lbl: 'Registrar cobro', icono: 'payments', dis: true };
      else if (!s.medio) b = { lbl: 'Elegí cómo paga', icono: 'payments', dis: true, sub: `Cobro de ${pesos(m)}` };
      else b = { lbl: `Registrar cobro de ${pesos(m)}`, icono: 'payments', sub: m < sal ? `Después quedan ${pesos(sal - m)}` : 'Cancela el saldo' };
    } else if (s.paso === 'entrega') {
      const bl = bloqueo(), f = faltan();
      b = bl ? { lbl: 'Volver a la orden', icono: 'arrow_back' } : { lbl: 'Registrar entrega', icono: 'key', dis: f.length > 0, sub: sal > 0 ? `Quedan ${pesos(sal)} pendientes` : '', hint: f.length && !s.entErr ? 'Falta ' + f.join(' y ') : '' };
    }
    const atras = s.paso === 'entrega' && s.conPasoSaldo && !s.busy;
    return `${s.opErr ? `<p class="eg-op" role="alert">${ic('error')}<span>${esc(s.opErr)}</span></p>` : ''}
      ${b.hint ? `<p class="eg-hint">${ic('info')}${esc(b.hint)}</p>` : ''}
      <div class="eg-bot">${atras ? `<button type="button" class="eg-b eg-bg eg-atras" data-acc="atras" aria-label="Volver al paso del saldo">${ic('arrow_back')}</button>` : ''}
        <button type="button" class="eg-b eg-bp eg-ppal ${b.cls || ''}" data-acc="barra" aria-busy="${s.busy}" aria-disabled="${!!b.dis}">${s.busy ? '<span class="eg-sp" aria-hidden="true"></span>' : b.icono ? ic(b.icono) : ''}<span class="eg-bl num"><span>${esc(b.lbl)}</span>${b.sub ? `<small>${esc(b.sub)}</small>` : ''}</span></button></div>`;
  }

  // Dibuja todo al cambiar de paso; mientras se escribe solo se actualizan la vista previa y la barra.
  // Las entradas animadas corren solo al cambiar de paso (data-nuevo) o justo después de un cobro confirmado
  // (data-recien), no en cada toque que vuelve a dibujar.
  let pasoDibujado = '', animDibujada = 0;
  function dibujar() {
    const listo = s.paso === 'listo', nuevo = pasoDibujado !== s.paso, recien = animDibujada !== s.anim;
    animDibujada = s.anim;
    d.setAttribute('aria-label', listo ? 'Entrega registrada' : s.modo === 'cobro' ? 'Registrar cobro' : 'Preparar entrega');
    d.innerHTML = `<div class="eg-hoja ${listo ? 'listo' : ''}">${listo ? '' : cabecera()}
      <div class="eg-cuerpo" data-cuerpo ${nuevo ? 'data-nuevo' : ''} ${recien ? 'data-recien' : ''}>${s.paso === 'cobro' ? cuerpoCobro() : s.paso === 'entrega' ? cuerpoEntrega() : cuerpoListo()}</div>
      ${listo ? '' : `<footer class="eg-pie" data-barra>${barra()}</footer>`}</div>`;
    if (nuevo) { pasoDibujado = s.paso; d.querySelector('#eg-t')?.focus({ preventScroll: true }); d.querySelector('[data-cuerpo]').scrollTop = 0; }
    const t = d.querySelector('.eg-seg-t');
    if (t && s.segAntes) { s.segAntes = ''; requestAnimationFrame(() => t.classList.toggle('der', s.cobModo === 'otro')); }
    s.toque = '';
  }
  function refrescar() {
    const p = d.querySelector('[data-prev]'); if (p) p.innerHTML = previa(monto(), saldoDe(s.v));
    const b = d.querySelector('[data-barra]'); if (b) b.innerHTML = barra();
  }
  // Vuelve a leer la orden del servidor (otro usuario pudo cobrar o entregar mientras tanto).
  async function releer() { try { s.v = (await get(`/api/visitas/${s.v.id}`)).visita; s.cambio = true; } catch { /* se conserva lo último confirmado */ } }

  // ---------- Operaciones (las del servidor) ----------
  async function cobrar() {
    const sal = saldoDe(s.v), m = monto();
    if (m == null) { s.cobErr = 'Escribí el importe con números, por ejemplo 20.000.'; return dibujar(); }
    if (m <= 0) { s.cobErr = 'El importe tiene que ser mayor a cero.'; return dibujar(); }
    if (m > sal) { s.cobErr = `Supera lo que falta cobrar (${pesos(sal)}).`; return dibujar(); }
    if (!MEDIOS[s.medio]) { s.cobErr = 'medio'; return dibujar(); }
    const datos = { importe: aTexto(m), medio: s.medio, referencia: s.ref.trim() || undefined };
    // La misma clave mientras no cambien los datos: un reintento no duplica. Datos nuevos, clave nueva.
    const firma = JSON.stringify(datos);
    if (s.firma !== firma) { s.firma = firma; s.clave = crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random(); }
    const previos = new Set(pagosDe(s.v).map((x) => x.id));
    s.busy = true; s.cobErr = ''; s.opErr = ''; dibujar();
    try {
      const r = await post(`/api/visitas/${s.v.id}/pagos`, datos, { idempotencia: s.clave });
      s.v = r.visita; s.cambio = true; s.clave = null; s.firma = '';
      exito(r.repetido ? 'Ese cobro ya había quedado registrado: no se duplicó.' : '');
    } catch (e) {
      s.busy = false;
      if (e.datos?.sinConexion) {
        // Sin respuesta no prueba que no se guardó: se consulta la orden antes de ofrecer reintentar.
        try {
          const v = (await get(`/api/visitas/${s.v.id}`)).visita;
          const llego = (v.cuenta || []).some((x) => x.tipo === 'pago' && !previos.has(x.id) && x.importe === m);
          s.v = v; s.cambio = true;
          if (llego) { s.clave = null; s.firma = ''; return exito('Se comprobó en la orden: el cobro quedó registrado.'); }
          s.opErr = `No llegó la confirmación. Revisamos la orden y el cobro no figura: siguen faltando ${pesos(saldoDe(v))}. Podés reintentar; no se va a duplicar.`;
        } catch {
          s.opErr = 'No hay conexión para confirmar si el cobro se registró. Cuando vuelva, tocá de nuevo el botón sin cambiar los datos: se comprueba y no se duplica.';
        }
      } else {
        await releer();
        s.opErr = `No se pudo registrar el cobro: ${e.message} No se guardó nada.`;
        if (e.campo === 'importe' || e.campo === 'medio') s.cobErr = e.campo === 'medio' ? 'medio' : e.message;
      }
      dibujar();
    }
  }
  function exito(msj) {
    s.busy = false; s.flash = true; s.anim++; s.importe = ''; s.cobModo = 'todo'; s.ref = ''; s.opErr = '';
    dibujar();
    setTimeout(() => { if (abierto !== d) return; s.flash = false; refrescar(); if (msj) toastDentro(msj); }, 900);
  }
  // Los avisos de la app quedan detrás del diálogo: dentro del recorrido se informa en su propia barra.
  function toastDentro(msj) { const b = d.querySelector('[data-barra]'); if (b) b.insertAdjacentHTML('afterbegin', `<p class="eg-hint" role="status">${ic('info')}${esc(msj)}</p>`); }

  async function entregar() {
    if (s.v.entregada_at) { s.paso = 'listo'; return dibujar(); }
    const f = faltan();
    if (f.length) { s.entErr = 'Para entregar falta ' + f.join(' y ') + '.'; return dibujar(); }
    const sal = saldoDe(s.v);
    const datos = { pendientesInformados: s.pend || undefined, conSaldo: sal > 0 ? s.ack : undefined, nota: s.nota.trim() || undefined };
    const firma = 'e' + JSON.stringify(datos);
    if (s.firma !== firma) { s.firma = firma; s.clave = crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random(); }
    s.busy = true; s.entErr = ''; s.opErr = ''; dibujar();
    const cobro = cobradoHoy() ? ` El cobro de ${pesos(cobradoHoy())} sí quedó registrado.` : '';
    try {
      const r = await post(`/api/visitas/${s.v.id}/entrega`, datos, { idempotencia: s.clave });
      s.v = r.visita; s.cambio = true; s.busy = false; s.paso = 'listo'; dibujar();
    } catch (e) {
      s.busy = false;
      if (e.datos?.sinConexion) {
        try {
          const v = (await get(`/api/visitas/${s.v.id}`)).visita; s.v = v; s.cambio = true;
          if (v.entregada_at) { s.paso = 'listo'; return dibujar(); }
          s.opErr = `No llegó la confirmación. Revisamos la orden: la entrega no figura y el auto sigue «Listo para retirar».${cobro} Podés reintentar.`;
        } catch { s.opErr = `No hay conexión para confirmar si la entrega se registró.${cobro} Cuando vuelva, tocá de nuevo «Registrar entrega»: se comprueba y no se duplica.`; }
      } else {
        await releer();
        if (s.v.entregada_at) { s.paso = 'listo'; return dibujar(); }
        s.opErr = `No se pudo registrar la entrega: ${e.message}${cobro} El auto sigue «Listo para retirar».`;
        if (e.campo === 'nota' || e.campo === 'conSaldo' || e.campo === 'pendientesInformados') s.entErr = e.message;
      }
      dibujar();
    }
  }

  // ---------- Salir ----------
  function cerrar(destino) {
    if (s.busy) return;
    const ns = nuevos();
    let aviso = '';
    if (s.paso !== 'listo') {
      if (ns.length) aviso = `El cobro de ${pesos(cobradoHoy())} ya quedó registrado.${s.modo === 'entrega' && !s.v.entregada_at ? ' La entrega sigue pendiente.' : ''}`;
      else if (s.opt === 'saldo' || s.ack || s.nota || s.importe || s.pend) aviso = 'Saliste sin registrar nada.';
    }
    abierto = null;
    d.close();
    d.remove();
    if (aviso) toast(aviso);
    if (destino) app.ir(destino);
    else if (s.cambio) app.recargar();
    else if (origen?.isConnected) origen.focus({ preventScroll: true });
  }

  d.addEventListener('cancel', (e) => { e.preventDefault(); cerrar(); });
  d.addEventListener('click', (e) => {
    const b = e.target.closest('[data-acc]'); if (!b || !d.contains(b)) return;
    const a = b.dataset.acc;
    if (a === 'salir') return cerrar();
    if (s.busy || s.flash) return;
    if (a === 'paga') { s.opt = 'paga'; s.optErr = false; }
    else if (a === 'saldo') { s.opt = 'saldo'; s.optErr = false; s.cobErr = ''; s.importe = ''; }
    else if (a === 'todo') { s.segAntes = s.cobModo; s.cobModo = 'todo'; s.cobErr = ''; }
    else if (a === 'otro') { s.segAntes = s.cobModo; s.cobModo = 'otro'; s.cobErr = ''; dibujar(); d.querySelector('input[name="importe"]')?.focus(); return; }
    else if (a === 'medio') { s.medio = b.dataset.valor; if (s.cobErr === 'medio') s.cobErr = ''; }
    else if (a === 'pend') { s.pend = !s.pend; s.entErr = ''; s.toque = 'pend'; }
    else if (a === 'ack') { s.ack = !s.ack; s.entErr = ''; s.toque = 'ack'; }
    else if (a === 'atras') { s.paso = 'cobro'; s.opErr = ''; s.entErr = ''; }
    else if (a === 'taller') return cerrar('#/trabajos?ver=historial');
    else if (a === 'orden') return cerrar();
    else if (a === 'barra') {
      if (s.paso === 'cobro') {
        if (nuevos().length) { if (s.modo === 'cobro') return cerrar(); s.paso = 'entrega'; s.opErr = ''; }
        else if (!s.opt) s.optErr = true;
        else if (s.opt === 'saldo') { s.paso = 'entrega'; s.opErr = ''; }
        else return cobrar();
      } else if (s.paso === 'entrega') { if (bloqueo()) return cerrar(); return entregar(); }
    }
    // Conserva el foco en el control tocado al redibujar (radios, casillas, medios).
    const clave = b.dataset.acc + (b.dataset.valor || '');
    dibujar();
    [...d.querySelectorAll('[data-acc]')].find((x) => x.dataset.acc + (x.dataset.valor || '') === clave)?.focus({ preventScroll: true });
  });
  d.addEventListener('input', (e) => {
    const n = e.target.name;
    if (n === 'importe') { const pos = e.target.value.length - e.target.selectionStart; e.target.value = conMiles(e.target.value); s.importe = e.target.value; s.cobErr = ''; const p = Math.max(0, e.target.value.length - pos); e.target.setSelectionRange(p, p); e.target.setAttribute('aria-invalid', 'false'); refrescar(); }
    else if (n === 'ref') s.ref = e.target.value;
    else if (n === 'nota') { s.nota = e.target.value; if (s.entErr) { s.entErr = ''; d.querySelector('[data-cuerpo] .eg-err')?.remove(); } refrescar(); }
  });
  // Con el teclado del celular abierto, el campo queda a la vista por encima de la barra.
  d.addEventListener('focusin', (e) => { if (e.target.matches('input,textarea')) setTimeout(() => e.target.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }), 250); });

  dibujar();
  d.showModal();
  d.querySelector('#eg-t')?.focus({ preventScroll: true });
}
