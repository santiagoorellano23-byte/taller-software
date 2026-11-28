import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {levantar} from './entorno.js';
import {queSigue} from '../public/js/orden-sigue.js';

let e,dueno,recepcion,mecanico,norte;
before(async()=>{e=await levantar();[dueno,recepcion,mecanico,norte]=await Promise.all(['dueno','recepcion','marcos','norte'].map(e.cliente));});
after(async()=>{await e.cerrar();});

test('La búsqueda del taller encuentra por número de orden explícito, sin tildes y sin cruzar talleres',async()=>{
  const gol=(await dueno.get('/api/buscar?q=gol')).vehiculos[0];
  assert.ok(gol.visitaAbierta,'el Gol tiene una orden abierta');
  const n=gol.visitaAbierta.numero;
  for(const q of [`N.º ${n}`,`Nº ${n}`,`N° ${n}`,`#${n}`])assert.deepEqual((await recepcion.get('/api/buscar?q='+encodeURIComponent(q))).vehiculos.map(v=>v.id),[gol.id],q);
  assert.deepEqual((await recepcion.get('/api/buscar?q='+encodeURIComponent('N.º 999'))).vehiculos,[]);
  // Otro taller con su propia orden del mismo número no ve el auto de este.
  const ajenos=(await norte.get('/api/buscar?q='+encodeURIComponent(`N.º ${n}`))).vehiculos;
  assert.ok(ajenos.every(v=>v.id!==gol.id));
  assert.deepEqual((await recepcion.get('/api/buscar?q=Mendez')).vehiculos.map(v=>v.id),(await recepcion.get('/api/buscar?q='+encodeURIComponent('MÉNDEZ'))).vehiculos.map(v=>v.id));
});

test('Una patente escrita todo junto se guarda con el formato de siempre; la búsqueda no depende de cómo se escribió',async()=>{
  const a=await recepcion.post('/api/vehiculos',{patente:'af220qr',marca:'Fiat',modelo:'Uno',contacto:{nombre:'Prueba Formato (ficticio)',telefono:'2622 15-55-0990'}});
  const b=await recepcion.post('/api/vehiculos',{patente:'abc123',marca:'Ford',modelo:'Ka',contacto:{nombre:'Prueba Formato 2 (ficticio)',telefono:'2622 15-55-0991'}});
  assert.equal((await recepcion.get('/api/vehiculos/'+a.id)).vehiculo.patente,'AF 220 QR');
  assert.equal((await recepcion.get('/api/vehiculos/'+b.id)).vehiculo.patente,'ABC 123');
  assert.ok((await recepcion.get('/api/buscar?q=AF-220-QR')).vehiculos.some(v=>v.id===a.id));
  // Una referencia que no es patente queda como se escribió.
  const c=await recepcion.post('/api/vehiculos',{patente:'sin patente 1',marca:'Fiat',modelo:'600',contacto:{nombre:'Prueba Formato 3 (ficticio)',telefono:'2622 15-55-0992'}});
  assert.equal((await recepcion.get('/api/vehiculos/'+c.id)).vehiculo.patente,'SIN PATENTE 1');
});

test('Esperando autorización dice qué falta, de quién depende y lleva a registrar la respuesta solo a quien puede',async()=>{
  const gol=(await dueno.get('/api/buscar?q=gol')).vehiculos[0];
  const app=(rol,permisos)=>({sesion:{usuario:{id:99,rol}},puede:p=>permisos.includes(p)});
  const vd=(await dueno.get('/api/visitas/'+gol.visitaAbierta.id)).visita;
  assert.equal(vd.situacion.clave,'autorizacion');
  const md=queSigue(vd,app('dueno',['ver.dinero','presupuesto.respuesta']));
  assert.match(md.texto,/^Falta que .+ responda 2 trabajos · \$120\.000\.$/);
  assert.equal(md.accion.texto,'Registrar respuesta');
  assert.equal(md.accion.ancla,'pb-abrir-resp','abre la hoja de respuesta, no solo la sección');
  const vm=(await mecanico.get('/api/visitas/'+gol.visitaAbierta.id)).visita;
  const mm=queSigue(vm,app('mecanico',['trabajo.ejecutar']));
  assert.equal(mm.accion.texto,'Ver el presupuesto');
  assert.doesNotMatch(mm.texto,/\$/,'sin importes para quien no ve dinero');
  assert.match(mm.extra,/recepción o el dueño/);
  // El servidor sigue rechazando la respuesta del mecánico aunque llegue por otro camino.
  const linea=vd.presupuesto.lineas.find(l=>l.estado==='vigente'&&!l.respuesta&&!l.autorizada_ingreso);
  const r=await mecanico.pedir('POST',`/api/visitas/${vd.id}/respuestas`,{respuestas:[{lineaId:linea.id,respuesta:'autoriza'}],persona:'X',canal:'telefono'});
  assert.equal(r.estado,403);
});
