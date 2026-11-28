import {esc,icono,fecha,km,pesos} from './ui.js?v=0.1.0';
import {resumenMotivos} from './recepcion-modelo.js?v=0.1.0';
import {vistaEstadoIngreso} from './estado-ingreso.js?v=0.1.0';
export const grupoHoy=v=>v.lista_at?'listas':v.operacion?.autorizacion||v.operacion?.repuestos?'bloqueadas':'hacer';
export const puedeOfrecerCobro=v=>!v.anulada_at&&!!v.totales&&(v.totales.saldo>0||!v.totales.liquidado&&v.totales.autorizado>v.totales.cobrado);
export function estadoDimension(k,t){const color=/Esperando|parcial|Saldo pendiente/.test(t)?'ambar':/Aprobado|Pagado|Completo|Terminado|Listo/.test(t)?'verde':/revisión|Revisado|trabajo|Control/i.test(t)?'teal':'';return `<span class="estado ${color?'estado--'+color:''}" title="${esc(k)}">${esc(t)}</span>`;}
// Cinco dimensiones de dinero que nunca se mezclan. El saldo solo existe después de liquidar lo realizado.
export function dineroHTML(t,href){if(!t||!t.presupuestado&&!t.cobrado)return '';const saldo=!t.liquidado?['Saldo','Se fija al liquidar']:t.aFavor?['Saldo a favor',pesos(t.aFavor)]:['Saldo',pesos(t.saldo)];return `<section class="orden-dinero" aria-label="Dinero de esta orden"><dl>${[['Presupuestado',pesos(t.presupuestado)],['Autorizado',pesos(t.autorizado)],['Realizado',pesos(t.realizado)],['Cobrado',pesos(t.cobrado)],saldo].map(([k,x],i)=>`<div${i===4&&t.liquidado&&t.saldo>0?' class="orden-dinero__saldo"':''}><dt>${k}</dt><dd class="num">${esc(x)}</dd></div>`).join('')}</dl>${href?`<a class="small" href="${href}">Ver liquidación y cobros</a>`:''}</section>`;}
export function dimensionesHTML(v){return `<dl class="orden-dimensiones">${(v.dimensiones||[]).map(([k,t])=>`<div><dt>${esc(k)}</dt><dd>${estadoDimension(k,t)}</dd></div>`).join('')}</dl>`;}
// Orden entregada: primero lo que se hizo (trabajos realizados, tareas del service, lo que quedó para después y el
// resultado comprobado), para encontrar la visita anterior sin recorrer cada sección. Solo datos registrados.
const RESULTADO={resuelto:'Resuelto y comprobado',mejoro:'Mejoró, pero falta resolver',no_reproducido:'No se pudo reproducir el problema',pendiente:'Sigue pendiente'};
function loQueSeHizo(v){
 if(!v.entregada_at)return '';
 const resp=l=>l.respuesta?.respuesta||(l.autorizada_ingreso?'autoriza':null);
 const vig=(v.presupuesto?.lineas||[]).filter(l=>l.estado==='vigente');
 const hechos=vig.filter(l=>l.realizado_at&&resp(l)==='autoriza'),luego=vig.filter(l=>resp(l)==='posterga');
 const tareas=(v.tareas||[]).filter(t=>t.estado==='hecho'),c=(v.controles||[]).find(x=>x.vigente);
 return `<h2>Lo que se hizo</h2><div class="panel panel__cuerpo">${hechos.length?hechos.map(l=>`<strong>${esc(l.descripcion)}</strong>`).join('<br>'):'<p>No hay trabajos registrados como realizados en esta orden.</p>'}${tareas.length?`<p class="small">${tareas.length} tarea${tareas.length>1?'s':''} del service hecha${tareas.length>1?'s':''}: el detalle está en Trabajos.</p>`:''}${luego.length?`<p class="small">Quedó para más adelante: ${luego.map(l=>esc(l.descripcion)).join(', ')}.</p>`:''}<p class="small muted">${c?`${esc(RESULTADO[c.resultado]||c.resultado)}${c.como?' · '+esc(c.como):''}`:'Sin resultado comprobado registrado'} · entregado ${esc(fecha(v.entregada_at))}</p></div>`;
}
export function resumenOrden(v,app){
 const ingreso=v.lecturas[0];
 return {html:`<section class="orden-resumen">${loQueSeHizo(v)}<h2>Lo que contó el cliente</h2><div class="panel panel__cuerpo">${v.recepcion?.motivos?`<strong>${esc(resumenMotivos(v.recepcion.motivos,v.recepcion.otro))}</strong><p>${esc(v.recepcion.relato||'Sin relato adicional.')}</p>`:`<p>${esc(v.motivo)}</p>`}<p class="small muted">Síntomas informados al ingreso. No son diagnóstico.</p></div>${vistaEstadoIngreso(v)}<h2>Ingreso</h2><dl class="resumen-kv"><div><dt>Cliente</dt><dd>${esc(v.contacto_nombre)}</dd></div><div><dt>Fecha</dt><dd>${esc(fecha(v.ingreso_at))}</dd></div><div><dt>Kilometraje</dt><dd>${ingreso?esc(km(ingreso.km)):'Sin lectura'}</dd></div><div><dt>Responsable</dt><dd>${esc(v.responsable||'Sin asignar')}</dd></div><div><dt>Autorización al ingresar</dt><dd>${esc(v.autorizacion_ingreso||'Revisión y presupuesto. Reparaciones por autorizar.')}</dd></div></dl><div class="orden-accesos"><a class="btn" href="#/visitas/${v.id}/presupuesto">${icono('documento')}Presupuesto y respuesta</a><a class="btn" href="#/visitas/${v.id}/control">${icono('check')}Control y entrega</a>${app.puede('ver.dinero')?`<a class="btn" href="#/visitas/${v.id}/cobros">${icono('dinero')}Liquidación y cobros</a>`:''}<a class="btn" href="#/visitas/${v.id}/archivos">${icono('archivo')}Archivos y mensajes</a></div></section>`,enlazar(){}};
}
