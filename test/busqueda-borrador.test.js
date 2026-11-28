import {test} from 'node:test';
import assert from 'node:assert/strict';
import {claves,coincide} from '../public/js/busqueda-taller.js';
import {borradorConDatos,leerBorrador,guardarBorrador} from '../public/js/recepcion-modelo.js';

const orden=(numero,patente,marca,modelo,contacto,telefono)=>claves({numero,vehiculo:{patente,marca,modelo},contacto,telefono});
const L=[orden(5,'NKO 245','Volkswagen','Gol','Mariana López (ficticio)','2622 15-55-0105'),orden(15,'AB 555 CD','Fiat','Uno','Rubén Paz (ficticio)','2622 15-55-0115'),orden(4,'AD 913 LP','Fiat','Cronos','Jorge Méndez (ficticio)','2622 15-55-0104')];
const buscar=s=>L.filter(k=>coincide(k,s)).map(k=>Number(k.n));

test('Taller encuentra lo que se copia de la fila: número de orden explícito y nombres sin tildes',()=>{
  for(const s of ['N.º 5','Nº 5','N° 5','n.º 5','#5','N.º  5'])assert.deepEqual(buscar(s),[5],s);
  assert.deepEqual(buscar('N.º 15'),[15]);
  assert.deepEqual(buscar('N.º 9'),[]);
  for(const s of ['Méndez','Mendez','MENDEZ','méndez'])assert.deepEqual(buscar(s),[4],s);
  // Lo que ya funcionaba: patente con o sin espacio, modelo, teléfono con separadores y número sin prefijo.
  assert.deepEqual(buscar('NKO 245'),[5]);assert.deepEqual(buscar('nko245'),[5]);
  assert.deepEqual(buscar('gol'),[5]);assert.deepEqual(buscar('15-55-0104'),[4]);
  assert.deepEqual(buscar('5'),[5,15]);assert.deepEqual(buscar(''),[5,15,4]);
});

test('Abrir Recibir sin tocar nada no deja borrador; un solo dato sí',()=>{
  const almacen=new Map();
  globalThis.sessionStorage={getItem:k=>almacen.get(k)??null,setItem:(k,v)=>almacen.set(k,String(v)),removeItem:k=>almacen.delete(k)};
  const app={sesion:{taller:{id:1},usuario:{id:1}}};
  // Lo que guardaba la versión anterior al abrir y salir: importe precargado, clave y lugares de foto vacíos.
  const vacio={fotosVersion:1,fotos:[{id:null,tipo:'tablero',descripcion:'Tablero al ingresar',token:'a'},{id:null,tipo:'exterior',descripcion:'Vista exterior al ingresar',token:'b'}],campos:{patente:'',impModo:'nada',urgente:false,marca:''},vehiculoId:null,modo:'nuevo',paso:0,motivos:[],clave:'k',pendiente:null,omitido6:false};
  assert.equal(borradorConDatos(vacio),false);
  guardarBorrador(app,vacio);assert.equal(leerBorrador(app),null,'un borrador vacío de la versión anterior no se ofrece');
  for(const d of [{campos:{...vacio.campos,patente:'AA123ZZ'}},{vehiculoId:7},{turnoId:3},{motivos:[{id:'frenos',detalles:[]}]},{fotos:[{id:12,tipo:'tablero'}]},{pendiente:{tipo:'revision'}},{campos:{...vacio.campos,urgente:true}}]){
    const b={...vacio,...d};assert.equal(borradorConDatos(b),true,JSON.stringify(d));
    guardarBorrador(app,b);assert.ok(leerBorrador(app),'se recupera: '+JSON.stringify(d));
  }
  // Vigencia de 24 horas desde el último guardado.
  almacen.set('talleres-recepcion:1:1',JSON.stringify({...vacio,campos:{patente:'AA123ZZ'},schema:1,fecha:Date.now()-86400000-1}));
  assert.equal(leerBorrador(app),null);
  delete globalThis.sessionStorage;
});
