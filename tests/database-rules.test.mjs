import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds
} from '@firebase/rules-unit-testing';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RULES_PATH = path.resolve(__dirname, '..', 'database.rules.json');

let testEnv;

function dbFor(uid, tokenOverrides = {}) {
  if (!uid) {
    return testEnv.unauthenticatedContext().database();
  }
  return testEnv.authenticatedContext(uid, tokenOverrides).database();
}

before(async () => {
  const rules = fs.readFileSync(RULES_PATH, 'utf8');
  testEnv = await initializeTestEnvironment({
    projectId: 'demo-moncon-mlc',
    database: {
      host: '127.0.0.1',
      port: 9000,
      rules
    }
  });
});

after(async () => {
  if (testEnv) await testEnv.cleanup();
});

beforeEach(async () => {
  await testEnv.clearDatabase();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.database();
    await db.ref('usuarios').set({
      'uid-admin': { nombre: 'Admin MLC', email: 'admin@ndtcpf.cl', activo: true },
      'uid-analista': { nombre: 'Analista MLC', email: 'analista@ndtcpf.cl', activo: true },
      'uid-usuario': { nombre: 'Operador MLC', email: 'usuario@ndtcpf.cl', activo: true },
      'uid-inactivo': { nombre: 'Ex Usuario', email: 'inactivo@ndtcpf.cl', activo: false },
      'uid-externo': { nombre: 'Externo', email: 'externo@gmail.com', activo: true },
      'uid-noverif': { nombre: 'Sin Verificar', email: 'noverif@ndtcpf.cl', activo: true }
    });
    await db.ref('roles').set({
      'uid-admin': { rol: 'administrador' },
      'uid-analista': { rol: 'analista' },
      'uid-usuario': { rol: 'usuario' },
      'uid-inactivo': { rol: 'analista' },
      'uid-externo': { rol: 'administrador' },
      'uid-noverif': { rol: 'administrador' }
    });
    await db.ref('activos_criticos/MH2401').set({
      area: 'AREA 51',
      criticidad: 'NORMAL'
    });
    await db.ref('configuracion_ia/gemini_api_key').set('AIzaClaveAntiguaEnRTDB1234567890');
    await db.ref('configuracion_ia/pancha/proveedores/groq_llama70b').set({
      apiKey: 'gsk_secreta_antigua',
      habilitado: true
    });
  });
});

test('1. Anónimo: bloqueado para leer y escribir en toda la base', async () => {
  const anonDb = dbFor(null);
  await assertFails(anonDb.ref('activos_criticos/MH2401').get());
  await assertFails(anonDb.ref('usuarios').get());
  await assertFails(anonDb.ref('roles').get());
  await assertFails(anonDb.ref('solicitudes/uid-anon').set({
    nombre: 'Intruso',
    email: 'intruso@ndtcpf.cl',
    estado: 'pendiente'
  }));
});

test('2. Correo de otro dominio (@gmail.com / @cpf.cl): bloqueado aunque tenga email_verified y rol', async () => {
  const extDb = dbFor('uid-externo', {
    email: 'externo@gmail.com',
    email_verified: true
  });
  await assertFails(extDb.ref('activos_criticos/MH2401').get());
  await assertFails(extDb.ref('activos_criticos/MH2401').update({ criticidad: 'ALERTA' }));
  await assertFails(extDb.ref('usuarios/uid-externo').get());

  const newExtDb = dbFor('uid-nuevo-cpf', {
    email: 'alguien@cpf.cl',
    email_verified: true
  });
  await assertFails(newExtDb.ref('solicitudes/uid-nuevo-cpf').set({
    nombre: 'Otro Dominio',
    email: 'alguien@cpf.cl',
    estado: 'pendiente'
  }));
});

test('3. Correo @ndtcpf.cl NO verificado (email_verified: false): bloqueado para lectura, escritura y solicitudes', async () => {
  const unverifiedAdminDb = dbFor('uid-noverif', {
    email: 'noverif@ndtcpf.cl',
    email_verified: false
  });
  await assertFails(unverifiedAdminDb.ref('activos_criticos/MH2401').get());
  await assertFails(unverifiedAdminDb.ref('usuarios').get());

  const unverifiedSignupDb = dbFor('uid-nuevo-sinverif', {
    email: 'nuevo@ndtcpf.cl',
    email_verified: false
  });
  await assertFails(unverifiedSignupDb.ref('solicitudes/uid-nuevo-sinverif').set({
    nombre: 'Nuevo Sin Verificar',
    email: 'nuevo@ndtcpf.cl',
    estado: 'pendiente'
  }));
});

test('4. Rol usuario (@ndtcpf.cl verificado + activo): solo lectura operativa, sin acceso a roles/usuarios ni escritura operativa', async () => {
  const userDb = dbFor('uid-usuario', {
    email: 'usuario@ndtcpf.cl',
    email_verified: true
  });
  // Lectura permitida en nodos operativos y su propio perfil/rol
  await assertSucceeds(userDb.ref('activos_criticos/MH2401').get());
  await assertSucceeds(userDb.ref('usuarios/uid-usuario').get());
  await assertSucceeds(userDb.ref('roles/uid-usuario').get());

  // Bloqueada lectura global de usuarios/roles/auditoría y escritura operativa
  await assertFails(userDb.ref('usuarios').get());
  await assertFails(userDb.ref('roles').get());
  await assertFails(userDb.ref('moncon_auditoria_v1').get());
  await assertFails(userDb.ref('activos_criticos/MH2401').update({ criticidad: 'CRITICO' }));
  await assertFails(userDb.ref('moncon_ciclos_records_v3').set({ demo: true }));
  await assertFails(userDb.ref('roles/uid-usuario').set({ rol: 'administrador' }));
});

test('5. Rol analista (@ndtcpf.cl verificado + activo): lectura/escritura operativa, pero bloqueado en roles/, usuarios/ y claves IA', async () => {
  const analystDb = dbFor('uid-analista', {
    email: 'analista@ndtcpf.cl',
    email_verified: true
  });
  await assertSucceeds(analystDb.ref('activos_criticos/MH2401').get());
  await assertSucceeds(analystDb.ref('activos_criticos/MH2401').update({ criticidad: 'ALERTA' }));
  await assertSucceeds(analystDb.ref('moncon_hallazgos_v4/H-100').set({
    id: 'H-100',
    equipo: 'MH2401',
    descripcion: 'Vibración 5.2 mm/s'
  }));
  await assertSucceeds(analystDb.ref('moncon_auditoria_v1').get());

  // No puede escalar privilegios ni tocar usuarios/roles
  await assertFails(analystDb.ref('roles/uid-analista').set({ rol: 'administrador' }));
  await assertFails(analystDb.ref('usuarios/uid-usuario').update({ activo: false }));
  await assertFails(analystDb.ref('usuarios').get());
  await assertFails(analystDb.ref('configuracion_ia/pancha/proveedores/groq_llama70b/habilitado').set(false));
});

test('6. Rol administrador (@ndtcpf.cl verificado + activo): gestiona usuarios/ y roles/, pero NADIE escribe emailVerified ni lee claves IA', async () => {
  const adminDb = dbFor('uid-admin', {
    email: 'admin@ndtcpf.cl',
    email_verified: true
  });

  // Gestión de usuarios y roles permitida solo al administrador
  await assertSucceeds(adminDb.ref('usuarios').get());
  await assertSucceeds(adminDb.ref('roles').get());
  await assertSucceeds(adminDb.ref('usuarios/uid-nuevo').set({
    nombre: 'Nuevo Analista',
    email: 'nuevo.analista@ndtcpf.cl',
    activo: true
  }));
  await assertSucceeds(adminDb.ref('roles/uid-nuevo').set({
    rol: 'analista'
  }));

  // El administrador no puede desactivarse ni quitarse el rol de administrador a sí mismo
  await assertFails(adminDb.ref('usuarios/uid-admin').set({
    nombre: 'Admin MLC',
    email: 'admin@ndtcpf.cl',
    activo: false
  }));
  await assertFails(adminDb.ref('roles/uid-admin').set({
    rol: 'usuario'
  }));

  // Puede habilitar/deshabilitar proveedor en Pancha, pero JAMÁS leer ni escribir claves IA
  await assertSucceeds(adminDb.ref('configuracion_ia/pancha/proveedores/groq_llama70b/habilitado').get());
  await assertSucceeds(adminDb.ref('configuracion_ia/pancha/proveedores/groq_llama70b/habilitado').set(false));
  await assertFails(adminDb.ref('configuracion_ia/gemini_api_key').get());
  await assertFails(adminDb.ref('configuracion_ia/gemini_api_key').set('AIzaNuevaClaveProhibida123456789'));
  await assertFails(adminDb.ref('configuracion_ia/pancha/proveedores/groq_llama70b/apiKey').get());
  await assertFails(adminDb.ref('configuracion_ia/pancha/proveedores/groq_llama70b/apiKey').set('gsk_prohibida'));

  // Auto-registro verificado sin emailVerified: permitido; cualquier escritura de emailVerified: bloqueada
  const applicantDb = dbFor('uid-solicitante', {
    email: 'solicitante@ndtcpf.cl',
    email_verified: true
  });
  await assertFails(applicantDb.ref('solicitudes/uid-solicitante').set({
    nombre: 'Solicitante',
    email: 'solicitante@ndtcpf.cl',
    estado: 'pendiente',
    emailVerified: true
  }));
  await assertSucceeds(applicantDb.ref('solicitudes/uid-solicitante').set({
    nombre: 'Solicitante',
    email: 'solicitante@ndtcpf.cl',
    estado: 'pendiente'
  }));
  await assertFails(applicantDb.ref('solicitudes/uid-solicitante/emailVerified').set(true));
  await assertFails(adminDb.ref('solicitudes/uid-solicitante/emailVerified').set(true));
  await assertSucceeds(adminDb.ref('solicitudes/uid-solicitante').update({
    estado: 'aprobado'
  }));
});
