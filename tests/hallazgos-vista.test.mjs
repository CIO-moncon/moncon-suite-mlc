// Tarjeta de hallazgo (js/hallazgos-vista.js): jerarquía para terreno, Badge Tremor y acciones en menú.
import test from 'node:test';
import assert from 'node:assert/strict';
import { tarjetaHallazgoHtml, badgeCriticidad, badgeEstado, textoEdad, BADGE } from '../js/hallazgos-vista.js';

const HOY = '2026-12-31';
const base = { id: 'H1', equipo: 'MH2704', area: 'AREA 52', componente: 'Reductor', punto: '4H', severidad: 'CRITICA', estado: 'ACTIVO', fechaDeteccion: '2026-12-10', proximoSeg: '2026-12-17', descripcion: 'BPFO 4,1x <script>', accion: 'Cambiar rodamiento', aviso: '10458823', tecnica: 'Vibraciones' };
const mini = (u) => u.replace('/upload/', '/upload/w_400,c_limit,q_auto,f_auto/');
const CLD = 'https://res.cloudinary.com/x/image/upload/v1/a.jpg';

test('orden de lectura: MH, área, componente/punto, criticidad, estado, edad, análisis, recomendación, pie', () => {
  const h = tarjetaHallazgoHtml(base, { hoy: HOY, fotos: [{ src: CLD }, { src: CLD }], miniatura: mini, totalEquipo: 3, prioridad: { codigo: 'P1', etiqueta: 'P1 · Parada prioritaria' } });
  assert.match(h, /data-prioridad="P1"/);
  const pos = (t) => { const i = h.indexOf(t); assert.ok(i >= 0, `falta «${t}»`); return i; };
  const orden = ['>MH2704</button>', '>AREA 52<', '>Reductor · 4H', 'data-criticidad="critico"', 'data-estado="abierto">', '21 d', 'Análisis:', 'Recomendación:', 'Detectado 10-12-2026', 'Control vencido 17-12-2026', 'Aviso 10458823'];
  orden.reduce((prev, t) => { const i = pos(t); assert.ok(i > prev, `«${t}» fuera de orden`); return i; }, -1);
  assert.match(h, /Abierto hace 21 días/);
  assert.match(h, /3 en el equipo/);
  assert.ok(!h.includes('<script>'), 'escapa el texto');
});

test('miniatura Cloudinary w_400 con cantidad de fotos; sin foto muestra el marcador', () => {
  const h = tarjetaHallazgoHtml(base, { hoy: HOY, fotos: [{ src: CLD }, { src: CLD }, { src: CLD }], miniatura: mini });
  assert.match(h, /\/upload\/w_400,c_limit,q_auto,f_auto\//);
  assert.match(h, /fa-camera" aria-hidden="true"><\/i>3<\/span>/);
  assert.match(h, /Ver las 3 fotos de MH2704/);
  const s = tarjetaHallazgoHtml(base, { hoy: HOY, fotos: [] });
  assert.match(s, /Sin foto/);
  assert.ok(!s.includes('data-accion="fotos"'));
});

test('acciones secundarias en un menú; las que escriben piden rol y Modo edición; toques de 44 px', () => {
  const h = tarjetaHallazgoHtml(base, { hoy: HOY, fotos: [] });
  assert.match(h, /data-menu-toggle aria-haspopup="menu" aria-expanded="false"/);
  assert.match(h, /role="menu"[^>]*hidden/);
  for (const a of ['seguimiento', 'posponer', 'editar', 'resolver']) {
    assert.match(h, new RegExp(`data-accion="${a}" data-roles="administrador,analista" data-write-action="1"`), a);
  }
  for (const a of ['detalle', 'historial', 'mandante']) assert.match(h, new RegExp(`data-accion="${a}" `), a);
  assert.match(h, /size-11/, 'botón del menú de 44 px');
  assert.equal((h.match(/role="menuitem"/g) || []).length, (h.match(/min-h-11/g) || []).length, 'cada ítem mide al menos 44 px');
  const c = tarjetaHallazgoHtml({ ...base, estado: 'RESUELTO', fechaResuelto: '2026-12-20', notaCierre: 'Cambiado' }, { hoy: HOY, fotos: [] });
  assert.match(c, /data-accion="reabrir"/);
  assert.ok(!c.includes('data-accion="resolver"'));
  assert.match(c, /Cerrado 20-12-2026/);
  assert.match(c, /duró 10 d/);
  assert.match(c, /Cierre: <\/dt>/);
  assert.ok(!c.includes('Control vencido'), 'un cerrado no muestra control vencido');
});

test('Badge de criticidad con color semántico y texto; «En seguimiento» solo marcado a mano', () => {
  assert.ok(badgeCriticidad({ severidad: 'CRITICA' }).includes(BADGE.error));
  assert.ok(badgeCriticidad({ severidad: 'ALTA' }).includes(BADGE.alto));
  assert.ok(badgeCriticidad({ severidad: 'MEDIA' }).includes(BADGE.warning));
  assert.match(badgeCriticidad({ severidad: 'BAJA' }), />Bajo</);
  assert.match(badgeEstado({ estado: 'ACTIVO', enSeguimiento: true }), /En seguimiento/);
  assert.match(badgeEstado({ estado: 'EN_SEGUIMIENTO' }), /En seguimiento/, 'registro antiguo con estado EN_SEGUIMIENTO');
  assert.match(badgeEstado({ estado: 'ACTIVO', seguimientos: [{ nota: 'x' }] }), />Abierto</, 'ya no se deriva de tener seguimientos');
  assert.match(badgeEstado({ estado: 'CERRADO' }), /Cerrado/);
  assert.deepEqual(textoEdad({ estado: 'ACTIVO', fechaDeteccion: '' }, HOY), { corto: '', largo: '' });
});

test('campos que faltan quedan vacíos o se derivan (OM, responsable, diagnóstico)', () => {
  const h = tarjetaHallazgoHtml({ id: 'x', equipo: 'MH1000', estado: 'ACTIVO' }, { hoy: HOY, fotos: [] });
  assert.match(h, /Sin análisis registrado/);
  assert.match(h, /Sin área/);
  assert.match(h, />General</);
  assert.ok(!h.includes('OM '));
  const o = tarjetaHallazgoHtml({ ...base, om: '4001234', responsable: 'J. Pérez' }, { hoy: HOY, fotos: [] });
  assert.match(o, /OM 4001234/);
  assert.match(o, /J\. Pérez/);
});
