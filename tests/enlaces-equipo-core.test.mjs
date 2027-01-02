// Navegación común por equipo (js/enlaces-equipo-core.js): una sola fuente de
// las URLs «este equipo en otro módulo» y una sola lectura de ?mh=.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  MODULOS_EQUIPO, ORDEN_IR_A, urlModulo, leerMhDeUrl, leerParametro, urlSinFiltroMh,
  enlacesEquipo, urlSaludActivo, htmlIrA, htmlChipFiltroMh, coincideMh
} from '../js/enlaces-equipo-core.js';
import { enlaceModulo, PAGINA_MODULO } from '../js/salud-activo-core.js';

const PAGINAS = {
  centro: './centro-operaciones.html', ciclos: './ciclos.html', hallazgos: './hallazgos.html', seguimientos: './seguimientos.html',
  tag: './mediciones-tag.html', aceite: './analisis-aceite.html', dynamox: './sensores-dynamox.html', sap: './control-sap.html',
  informes: './informes-om.html', paradas: './paradas.html', fichas: './fichas-equipo.html', espectros: './espectros-ia.html', mapa: './mapa-planta.html'
};

test('cada módulo: su página con ?mh= del equipo, y la página existe en el repo', () => {
  assert.deepEqual(Object.keys(MODULOS_EQUIPO).sort(), Object.keys(PAGINAS).sort());
  for (const [k, pag] of Object.entries(PAGINAS)) {
    assert.equal(urlModulo(k, { mh: 'MH2704' }), `${pag}?mh=MH2704`, k);
    assert.ok(fs.existsSync(new URL(`../${pag.slice(2)}`, import.meta.url)), `${pag} existe`);
  }
});

test('variantes del MH se normalizan (misma regla que normalizarMh)', () => {
  for (const v of ['MH2704', 'mh2704', 'MH-2704', 'mh 2704', ' MH_2704 ', '2704', 'MH2704 - Correa alimentadora', 'MH.2704']) {
    assert.equal(urlModulo('hallazgos', { mh: v }), './hallazgos.html?mh=MH2704', v);
  }
  assert.equal(urlModulo('tag', { mh: 'MH27204' }), './mediciones-tag.html?mh=MH27204', 'MH27204 no se confunde con MH2704');
  assert.equal(urlModulo('tag', { mh: 'mh2712a' }), './mediciones-tag.html?mh=MH2712A', 'letra final');
  assert.equal(urlModulo('tag', { mh: 'sin equipo' }), './mediciones-tag.html', 'MH inválido: sin ?mh=');
  assert.equal(urlModulo('tag', {}), './mediciones-tag.html');
});

test('?id= solo en Hallazgos; ?om= en Control SAP e Informes OM', () => {
  assert.equal(urlModulo('hallazgos', { mh: 'MH2704', id: 'H123' }), './hallazgos.html?mh=MH2704&id=H123');
  assert.equal(urlModulo('hallazgos', { id: 'H123' }), './hallazgos.html?id=H123', 'id sin equipo');
  assert.equal(urlModulo('seguimientos', { mh: 'MH2704', id: 'S1' }), './seguimientos.html?mh=MH2704', 'Seguimientos no lee ?id=');
  assert.equal(urlModulo('sap', { mh: 'MH2704', om: 400777 }), './control-sap.html?mh=MH2704&om=400777');
  assert.equal(urlModulo('informes', { mh: 'MH2704', om: '400700' }), './informes-om.html?mh=MH2704&om=400700');
  assert.equal(urlModulo('tag', { mh: 'MH2704', om: '1' }), './mediciones-tag.html?mh=MH2704', 'TAG no lee ?om=');
  assert.equal(urlModulo('centro', { mh: 'MH2704', hash: 'coRulSection' }), './centro-operaciones.html?mh=MH2704#coRulSection');
  assert.equal(urlModulo('centro', { mh: 'MH2704', hash: '#coSaludPorQue' }), './centro-operaciones.html?mh=MH2704#coSaludPorQue');
  assert.equal(urlModulo('no-existe', { mh: 'MH2704' }), './centro-operaciones.html?mh=MH2704', 'módulo desconocido → Centro 360°');
});

test('codificación: ids con espacios, &, # y acentos no rompen la URL', () => {
  const u = urlModulo('hallazgos', { mh: 'MH2704', id: 'H 1&x=#ñ' });
  assert.equal(u, './hallazgos.html?mh=MH2704&id=H+1%26x%3D%23%C3%B1');
  const q = new URLSearchParams(u.split('?')[1]);
  assert.equal(q.get('id'), 'H 1&x=#ñ');
  assert.equal(q.get('mh'), 'MH2704');
  assert.equal(urlModulo('centro', { mh: 'MH2704', hash: 'a b' }), './centro-operaciones.html?mh=MH2704#a%20b');
});

test('leerMhDeUrl: una sola forma de leer ?mh= (y ?equipo= antiguo)', () => {
  assert.equal(leerMhDeUrl('?mh=MH2704'), 'MH2704');
  assert.equal(leerMhDeUrl('mh=mh-2704&tab=x'), 'MH2704', 'sin «?»');
  assert.equal(leerMhDeUrl('?mh=mh%202704'), 'MH2704', 'codificado');
  assert.equal(leerMhDeUrl('?mh=mh+2704'), 'MH2704', '+ como espacio');
  assert.equal(leerMhDeUrl('?equipo=2704'), 'MH2704', '?equipo= antiguo');
  assert.equal(leerMhDeUrl('?id=H1&mh=MH27204'), 'MH27204');
  assert.equal(leerMhDeUrl('?mh=hola'), '');
  assert.equal(leerMhDeUrl(''), '');
  assert.equal(leerMhDeUrl(undefined), '');
  assert.equal(leerParametro('?mh=MH2704&om=%20400777%20', 'om'), '400777');
  assert.equal(leerParametro('?mh=MH2704', 'om'), '');
});

test('urlSinFiltroMh: quita ?mh=, ?equipo= y ?om=; conserva ?id=, el resto y el #hash', () => {
  assert.equal(urlSinFiltroMh('/hallazgos.html?mh=MH2704'), '/hallazgos.html');
  assert.equal(urlSinFiltroMh('/hallazgos.html?mh=MH2704&id=H1'), '/hallazgos.html?id=H1');
  assert.equal(urlSinFiltroMh('/hallazgos.html?tab=seguridad&mh=MH2704&orden=antiguos#x'), '/hallazgos.html?tab=seguridad&orden=antiguos#x');
  assert.equal(urlSinFiltroMh('/control-sap.html?mh=MH2704&om=400777'), '/control-sap.html');
  assert.equal(urlSinFiltroMh('http://127.0.0.1:8080/paradas.html?equipo=2704&q=1'), '/paradas.html?q=1');
  assert.equal(urlSinFiltroMh('./x.html'), './x.html');
});

test('enlacesEquipo: todos los módulos menos el actual y los excluidos, con el MH normalizado', () => {
  const l = enlacesEquipo('mh-2704', { actual: 'hallazgos' });
  assert.deepEqual(l.map((e) => e.modulo), ORDEN_IR_A.filter((k) => k !== 'hallazgos'));
  assert.ok(l.every((e) => e.href.endsWith('?mh=MH2704') && e.etiqueta && e.icono.startsWith('fa-')));
  const c = enlacesEquipo('MH2704', { actual: 'centro', excluir: ['ciclos', 'hallazgos', 'sap', 'tag', 'aceite'] });
  assert.deepEqual(c.map((e) => e.modulo), ['seguimientos', 'dynamox', 'informes', 'paradas', 'fichas', 'espectros', 'mapa']);
  assert.deepEqual(enlacesEquipo('nada'), []);
  assert.equal(urlSaludActivo('2704'), './centro-operaciones.html?mh=MH2704#coSaludPorQue');
});

test('htmlIrA: «Salud del activo» al Centro 360° + menú accesible; en el Centro no se enlaza a sí mismo', () => {
  const h = htmlIrA('MH2704', { actual: 'hallazgos' });
  assert.match(h, /<nav [^>]*aria-label="Este equipo \(MH2704\) en otros módulos"/);
  assert.match(h, /href="\.\/centro-operaciones\.html\?mh=MH2704#coSaludPorQue" data-ir-a-modulo="centro"/);
  assert.match(h, /<details[^>]*><summary[^>]*>.*Ir a…/);
  assert.ok(!/data-ir-a-modulo="hallazgos"/.test(h), 'no se enlaza a sí mismo');
  assert.equal((h.match(/data-ir-a-modulo=/g) || []).length, ORDEN_IR_A.length, 'Salud + 11 módulos');
  assert.match(htmlIrA('MH2704', { actual: 'paradas', salud: 72.4 }), /Salud del activo <span class="mono">72\/100<\/span>/);
  const c = htmlIrA('MH2704', { actual: 'centro' });
  assert.ok(!/data-ir-a-modulo="centro"/.test(c));
  assert.equal(htmlIrA('sin mh'), '');
  assert.ok(!/<script/i.test(htmlIrA('MH2704"><script>', {})), 'sin inyección');
});

test('htmlChipFiltroMh: aviso «Filtrado por» con botón para quitar', () => {
  const h = htmlChipFiltroMh('mh 2704', { detalle: 'todas las semanas' });
  assert.match(h, /role="status"/);
  assert.match(h, /Filtrado por <strong class="mono">MH2704<\/strong> · todas las semanas/);
  assert.match(h, /<button type="button" data-quitar-filtro-mh[^>]*aria-label="Quitar filtro MH2704"/);
  assert.equal(htmlChipFiltroMh(''), '');
  assert.ok(!/<b>/.test(htmlChipFiltroMh('MH2704', { detalle: '<b>x</b>' })));
});

test('coincideMh: mismo equipo con cualquier escritura; MH27041 ≠ MH2704', () => {
  assert.ok(coincideMh('MH-2704', 'MH2704'));
  assert.ok(coincideMh('2704', 'MH2704'));
  assert.ok(coincideMh('MH2704 Correa', 'MH2704'));
  assert.ok(!coincideMh('MH27041', 'MH2704'));
  assert.ok(!coincideMh('MH27204', 'MH2704'));
  assert.ok(!coincideMh('', 'MH2704'));
  assert.ok(coincideMh('lo que sea', ''), 'sin filtro pasa todo');
});

test('salud-activo-core usa el mismo núcleo (enlaces del «¿Por qué este puntaje?»)', () => {
  assert.equal(enlaceModulo('hallazgos', { mh: 'MH2704', id: 'H1' }), urlModulo('hallazgos', { mh: 'MH2704', id: 'H1' }));
  assert.equal(enlaceModulo('sap', { mh: 'MH2704', om: '400777' }), './control-sap.html?mh=MH2704&om=400777');
  for (const [k, pag] of Object.entries(PAGINA_MODULO)) assert.equal(pag, MODULOS_EQUIPO[k].pagina, k);
});

test('ninguna página arma a mano «?mh=${…}» para los módulos del núcleo en los archivos migrados', () => {
  for (const f of ['js/salud-activo-core.js', 'js/enlaces-equipo.js']) {
    if (!fs.existsSync(new URL(`../${f}`, import.meta.url))) continue;
    const s = fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
    assert.ok(!/\?mh=\$\{/.test(s), f);
  }
});

test('PDF de Hallazgos con la vista filtrada por equipo (?mh=): solo ese MH y lo dice', async () => {
  const { filtrarParaPdf, opcionesPdfHallazgos, prepararBoletinTremorHallazgos, prepararLaminasHallazgosVisual } = await import('../js/hallazgos-pdf-core.js');
  const lista = [
    { id: 'A', equipo: 'MH2704', area: 'AREA 52', severidad: 'CRITICA', estado: 'ACTIVO', fechaDeteccion: '2026-12-20', componente: 'Motor' },
    { id: 'B', equipo: 'MH-2704', area: 'AREA 52', severidad: 'MEDIA', estado: 'ACTIVO', fechaDeteccion: '2026-12-21', componente: 'Reductor' },
    { id: 'C', equipo: 'MH27204', area: 'AREA 52', severidad: 'ALTA', estado: 'ACTIVO', fechaDeteccion: '2026-12-22', componente: 'Polea' }
  ];
  assert.deepEqual(filtrarParaPdf(lista, {}).map((f) => f.id).sort(), ['A', 'B', 'C'], 'sin filtro: todos');
  const sel = { mh: 'MH2704' };
  const solo = filtrarParaPdf(lista, sel);
  assert.deepEqual(solo.map((f) => f.id).sort(), ['A', 'B'], 'MH27204 no entra');
  const corp = opcionesPdfHallazgos(solo, { hoy: '2026-12-30', sel });
  assert.match(corp.subtitle, / · Equipo MH2704$/);
  assert.ok(corp.meta.some((m) => m.label === 'Equipo' && m.value === 'MH2704'));
  const bol = prepararBoletinTremorHallazgos(solo, { hoy: '2026-12-30', sel });
  assert.equal(bol.equipoTexto, 'MH2704', 'boletín: va en la línea de filtros');
  assert.equal(prepararBoletinTremorHallazgos(lista, { hoy: '2026-12-30', sel: {} }).equipoTexto, '');
  const vis = prepararLaminasHallazgosVisual(solo, { hoy: '2026-12-30', sel });
  assert.match(vis.periodoPortada, /MH2704$/);
  assert.ok(!opcionesPdfHallazgos(lista, { hoy: '2026-12-30', sel: {} }).meta.some((m) => m.label === 'Equipo'), 'sin filtro, sin fila Equipo');
});
