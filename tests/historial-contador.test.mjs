// Contador de historial_informes en kpis_portal_v1/historial_informes:
// el portal ya no baja el historial completo para contar informes.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { marcadoPagina } from './marcado-paginas.mjs';
import {
  construirAgregadoHistorial,
  agregadoHistorialValido,
  registrarAltasHistorial,
  registrarBajasHistorial,
  recalcularAgregadoHistorial,
  ultimoInformeDeMh,
  totalInformesPortal,
  sumarAlTotal,
  llavesRealmenteNuevas,
  compararInformesRecientes
} from '../js/historial-contador-core.js';
import { ventanaHistorialOm, VENTANA_CICLOS } from '../js/ciclos-indice.js';

/** RTDB en memoria con transacciones que primero ven null (como el SDK sin caché). */
function storeEnMemoria(inicial = {}) {
  const db = JSON.parse(JSON.stringify(inicial));
  const partes = (ruta) => ruta.split('/').filter(Boolean);
  const leer = (ruta) => {
    let n = db;
    for (const p of partes(ruta)) {
      if (!n || typeof n !== 'object' || !(p in n)) return null;
      n = n[p];
    }
    return n === undefined ? null : JSON.parse(JSON.stringify(n));
  };
  const escribir = (ruta, valor) => {
    const ps = partes(ruta);
    let n = db;
    ps.slice(0, -1).forEach((p) => { if (!n[p] || typeof n[p] !== 'object') n[p] = {}; n = n[p]; });
    const ult = ps[ps.length - 1];
    if (valor === null || valor === undefined) delete n[ult];
    else n[ult] = JSON.parse(JSON.stringify(valor));
  };
  return {
    db,
    escrituras: [],
    async transaccion(ruta, fn) {
      // 1ª pasada optimista con null (caché vacía); si no calza con el servidor, se reintenta.
      const servidor = leer(ruta);
      let res = fn(null);
      if (servidor !== null) res = fn(servidor);
      if (res === undefined) return { committed: false, valor: servidor };
      escribir(ruta, res);
      this.escrituras.push(ruta);
      return { committed: true, valor: leer(ruta) };
    },
    async leer(ruta) { return leer(ruta); },
    async escribir(ruta, valor) { escribir(ruta, valor); this.escrituras.push(ruta); },
    async informesDeMh(mh) {
      const h = leer('historial_informes') || {};
      return Object.fromEntries(Object.entries(h).filter(([, r]) => r && r.mh === mh));
    }
  };
}

const inf = (mh, fecha, crit, ts = 0) => ({ mh, fechaInspeccion: fecha, criticidadGlobal: crit, timestamp: ts });

test('contador: suma solo lo nuevo, reimportar no lo cambia y al borrar resta', async () => {
  const historial = { a: inf('MH1001', '2026-11-01', 'NORMAL'), b: inf('MH1002', '2026-11-02', 'ALERTA') };
  const store = storeEnMemoria({ historial_informes: historial, kpis_portal_v1: { calculadoEn: 'x' } });
  await recalcularAgregadoHistorial(store, { ahora: 1 });
  assert.equal(store.db.kpis_portal_v1.historial_informes.total, 2);
  assert.equal(store.db.kpis_portal_v1.calculadoEn, 'x', 'no toca los demás KPI del nodo');

  const lote = [
    { llave: 'a', informe: inf('MH1001', '2026-12-30', 'CRITICO') }, // ya existe: no se sobrescribe
    { llave: 'c', informe: inf('MH1001', '2026-12-10', 'CRITICO') },
    { llave: 'd', informe: inf('MH1003', '2026-12-11', 'ALERTA') },
    { llave: 'd', informe: inf('MH1003', '2026-12-11', 'ALERTA') } // repetida en el mismo lote
  ];
  const r1 = await registrarAltasHistorial(store, lote, { ahora: 2 });
  assert.deepEqual(r1.nuevas, ['c', 'd']);
  assert.deepEqual(r1.omitidas, ['a']);
  assert.equal(store.db.kpis_portal_v1.historial_informes.total, 4);
  assert.equal(store.db.historial_informes.a.criticidadGlobal, 'NORMAL', 'la llave existente no se sobrescribe');
  assert.equal(store.db.kpis_portal_v1.historial_informes.ultimoPorMh.MH1001.k, 'c');

  const r2 = await registrarAltasHistorial(store, lote, { ahora: 3 });
  assert.deepEqual(r2.nuevas, []);
  assert.equal(store.db.kpis_portal_v1.historial_informes.total, 4, 'reimportar no cambia el total');

  const r3 = await registrarBajasHistorial(store, ['c', 'no-existe'], { ahora: 4 });
  assert.deepEqual(r3.borradas, ['c']);
  assert.equal(store.db.kpis_portal_v1.historial_informes.total, 3, 'al borrar resta solo lo que existía');
  assert.ok(!('c' in store.db.historial_informes));
  assert.equal(store.db.kpis_portal_v1.historial_informes.ultimoPorMh.MH1001.k, 'a', 'recalcula el último del equipo');

  await registrarBajasHistorial(store, ['c'], { ahora: 5 });
  assert.equal(store.db.kpis_portal_v1.historial_informes.total, 3, 'borrar dos veces no resta dos veces');

  // El contador incremental queda igual que un recálculo completo.
  const completo = construirAgregadoHistorial(store.db.historial_informes, { ahora: 9 });
  assert.equal(store.db.kpis_portal_v1.historial_informes.total, completo.total);
  assert.deepEqual(store.db.kpis_portal_v1.historial_informes.ultimoPorMh, completo.ultimoPorMh);
});

test('contador: sin nodo agregado no inventa un total desde 0', async () => {
  const store = storeEnMemoria({ historial_informes: { a: inf('MH1001', '2026-11-01', 'NORMAL') } });
  await registrarAltasHistorial(store, [{ llave: 'b', informe: inf('MH1001', '2026-12-01', 'ALERTA') }], { ahora: 1 });
  const agg = store.db.kpis_portal_v1 && store.db.kpis_portal_v1.historial_informes;
  assert.ok(!agg || agg.total === undefined);
  assert.equal(agregadoHistorialValido(agg), false, 'el portal recurre a la lectura completa');
  assert.equal(sumarAlTotal(null, 1), null);
  assert.equal(sumarAlTotal('7', 1), '7');
  assert.equal(sumarAlTotal(0, -1), 0);
  const rec = await recalcularAgregadoHistorial(store, { ahora: 2 });
  assert.equal(rec.total, 2);
  assert.equal(agregadoHistorialValido(store.db.kpis_portal_v1.historial_informes), true);
});

test('contador: validez del nodo y llaves realmente nuevas', () => {
  assert.equal(agregadoHistorialValido(null), false);
  assert.equal(agregadoHistorialValido({ v: 1, total: -1 }), false);
  assert.equal(agregadoHistorialValido({ v: 1, total: 2.5 }), false);
  assert.equal(agregadoHistorialValido({ v: 2, total: 3 }), false);
  assert.equal(agregadoHistorialValido({ v: 1, total: 0 }), true);
  assert.deepEqual(llavesRealmenteNuevas(['a', 'b', 'b', '', 'c'], new Set(['a'])), ['b', 'c']);
});

test('portal: total y criticidad de respaldo iguales a leer el historial completo', () => {
  // Historial grande (más que la ventana de 400) con equipos cuyo último informe queda fuera de la ventana.
  const historial = {};
  const crits = ['NORMAL', 'ALERTA', 'CRITICO', 'ROJO', '', null];
  let n = 0;
  for (let i = 0; i < 900; i += 1) {
    const mh = `MH${2000 + (i % 37)}`;
    const dia = 1 + ((i * 7) % 28);
    const mes = 1 + ((i * 5) % 12);
    historial[`k${String(i).padStart(4, '0')}`] = inf(mh, `2026-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`, crits[i % crits.length], i % 3);
    n += 1;
  }
  historial.solo_viejo = inf('MH9999', '2020-01-01', 'CRITICO', 1);
  historial.basura = null;
  const agregado = construirAgregadoHistorial(historial, { ahora: 1 });
  const ventana = ventanaHistorialOm(historial);
  assert.equal(Object.keys(ventana).length, VENTANA_CICLOS.limiteHistorialOm);

  // Antes (index.html): Object.keys(historialRaw).length y sort sobre Object.values(historialRaw)
  const completo = Object.fromEntries(Object.entries(historial).filter(([, v]) => v && typeof v === 'object'));
  assert.equal(totalInformesPortal({ agregado, informes: ventana }), Object.keys(completo).length);
  assert.equal(agregado.total, n + 1);

  const mhs = new Set(Object.values(completo).map((r) => r.mh));
  for (const mh of mhs) {
    const antes = Object.values(completo).filter((r) => r.mh === mh).sort(compararInformesRecientes)[0];
    const ahora = ultimoInformeDeMh(mh, { informes: ventana, agregado });
    assert.equal(String(ahora.criticidadGlobal ?? ''), String(antes.criticidadGlobal ?? ''), mh);
    assert.equal(ahora.fechaInspeccion, antes.fechaInspeccion, mh);
  }
  // Sin nodo válido se comporta igual que antes sobre el mapa recibido.
  assert.equal(totalInformesPortal({ agregado: null, informes: completo }), Object.keys(completo).length);
  assert.equal(ultimoInformeDeMh('MH9999', { informes: completo }).criticidadGlobal, 'CRITICO');
});

test('portal: no baja historial_informes completo salvo respaldo, y Informes OM mantiene el contador', () => {
  const index = fs.readFileSync('js/portal-controlador.js', 'utf8');
  const sync = index.slice(index.indexOf('function startSync()'), index.indexOf('let syncStarted'));
  assert.match(sync, /agregadoHistorialValido\(agregado\)/);
  assert.match(sync, /const respaldoHistorialCompleto = \(\) => \{\s*if \(respaldoHistorialIniciado\) return;/);
  // La única lectura completa del historial está dentro del respaldo.
  const lecturas = sync.match(/consulta: ref\(db, nodeHistorial\)/g) || [];
  assert.equal(lecturas.length, 1);
  const respaldo = sync.slice(sync.indexOf('const respaldoHistorialCompleto'), sync.indexOf("onValue(ref(db, nodeKpisPortal)"));
  assert.match(respaldo, /consulta: ref\(db, nodeHistorial\)/);
  assert.match(index, /totalInformesPortal\(\{ agregado: state\.historialAgregado/);

  const om = fs.readFileSync('js/informes-om.js', 'utf8');
  assert.match(om, /altaInformesHistorial\(\[\{ llave: reportId, informe: report \}\]\)/);
  assert.match(om, /bajaInformesHistorial\(\[id\]\)/);
  assert.ok(!/await set\(ref\(db, `\$\{PATH_HISTORIAL\}/.test(om), 'sin set() directo sobre historial_informes');
  assert.ok(!/await remove\(ref\(db, `\$\{PATH_HISTORIAL\}/.test(om), 'sin remove() directo sobre historial_informes');
  const html = marcadoPagina('informes-om.html');
  assert.match(html, /id="btnRecalcularTotalHistorial" data-roles="administrador"/);
});
