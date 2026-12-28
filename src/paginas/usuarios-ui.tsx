// ============================================================================
// Usuarios y roles (usuarios.html) — React + Tremor.
// ----------------------------------------------------------------------------
// Solo presentación: js/usuarios-admin.js (sin cambios) lee y guarda perfiles
// (usuarios/) y roles (roles/), arma las solicitudes pendientes, la tabla de
// usuarios y el registro de auditoría en los mismos id; js/pancha-admin.js (sin
// cambios) agrega su sección de configuración al final de <main> (solo admin).
// La sección de administración y el aviso de acceso restringido conservan su
// data-roles: auth.js los muestra u oculta según el rol, como siempre.
// ============================================================================
import { montarPagina } from '../ui/montar';
import { Cabecera, campo, campoSelect, desplazable, Ico, insigniaNeutra, Pie, thChica, TituloTarjeta, Volver } from '../ui/comunes';
import { Card } from '../components/tremor/Card';
import { Button } from '../components/tremor/Button';
import { Table, TableHead, TableHeaderCell, TableRoot, TableRow } from '../components/tremor/Table';
import { cx } from '../components/tremor/utils/cx';

const ANCHO = 'max-w-7xl';
const etq = 'mb-1.5 block text-xs font-medium text-gray-700 dark:text-gray-300';
const chico = cx(campo, 'py-1.5 text-xs sm:text-xs');
const contador = cx(insigniaNeutra, 'mono tabular-nums');

function Usuarios() {
  return (
    <>
      <a href="#trMain" className="mp-skip-link">Saltar al contenido principal</a>
      <Volver ancho={ANCHO} />
      <Cabecera
        ancho={ANCHO}
        titulo="Usuarios y roles"
        subtitulo="Administración de cuentas, perfiles y permisos de la suite MONCON"
        insignias={<><span className={insigniaNeutra}>Mina Los Colorados</span><span className={insigniaNeutra}>Firebase Auth</span></>}
      />

      <main id="trMain" className={cx(ANCHO, 'mx-auto w-full flex-1 space-y-5 px-4 py-6 lg:px-8')}>
        <section data-roles="administrador" className="space-y-5">
          <Card className="space-y-4 p-5" aria-labelledby="usrPerfilesTitulo" role="region">
            <TituloTarjeta
              id="usrPerfilesTitulo"
              icono="fa-id-card"
              titulo="Perfiles de acceso"
              descripcion="Crea la cuenta en Firebase Authentication y luego asigna aquí su perfil y rol."
              derecha={<div id="userStats" className="tr-legado flex flex-wrap items-center gap-2"></div>}
            />
            <form id="userForm" className="grid grid-cols-1 gap-3 md:grid-cols-12" autoComplete="off">
              <div className="md:col-span-3">
                <label className={etq} htmlFor="uUid">UID de Firebase Auth *</label>
                <input id="uUid" type="text" required className={cx(chico, 'mono')} placeholder="Ej. AbC123..." />
              </div>
              <div className="md:col-span-2">
                <label className={etq} htmlFor="uName">Nombre *</label>
                <input id="uName" type="text" required className={chico} placeholder="Juan Pérez" />
              </div>
              <div className="md:col-span-3">
                <label className={etq} htmlFor="uEmail">Correo *</label>
                <input id="uEmail" type="email" required className={chico} placeholder="juan@cpf.cl" />
              </div>
              <div className="md:col-span-2">
                <label className={etq} htmlFor="uRole">Rol *</label>
                <select id="uRole" className={cx(campoSelect, 'py-1.5 text-xs sm:text-xs')}>
                  <option value="usuario">Usuario</option>
                  <option value="analista">Analista</option>
                  <option value="administrador">Administrador</option>
                </select>
              </div>
              <div className="md:col-span-2">
                <label className={etq} htmlFor="uAreas">Áreas (opcional)</label>
                <input id="uAreas" type="text" className={cx(chico, 'mono uppercase')} placeholder="AR50, AR52" />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 pt-3 md:col-span-12 dark:border-gray-800">
                <label className="inline-flex cursor-pointer select-none items-center gap-2 text-xs font-medium text-gray-700 dark:text-gray-300">
                  <input id="uActive" type="checkbox" defaultChecked className="tr-check" />
                  Cuenta activa
                </label>
                <div className="flex items-center gap-2">
                  <Button type="button" id="btnClearUserForm" variant="secondary" className="py-1.5 text-xs">Limpiar</Button>
                  <Button type="submit" data-write-action="1" variant="primary" className="py-1.5 text-xs"><Ico n="fa-floppy-disk" className="mr-2" /><span>Guardar perfil</span></Button>
                </div>
              </div>
            </form>
            <p id="formHelp" className="text-xs leading-5 text-gray-600 dark:text-gray-400">
              El UID se copia desde Firebase Console → Authentication → Users. Guardar aquí no crea la cuenta de Authentication; crea/actualiza su perfil y rol.
              <span className="mt-1 block font-medium text-amber-700 dark:text-amber-400">Si eres el único administrador, no cambies tu propio rol ni desactives tu cuenta.</span>
              <a href="https://console.firebase.google.com/project/dashboard-vulnerabilidades-mlc/authentication/users" target="_blank" rel="noopener" className="mt-2 inline-flex items-center gap-1 font-medium text-blue-700 hover:underline dark:text-blue-400">
                Crear cuenta en Firebase Authentication <Ico n="fa-arrow-up-right-from-square" className="text-[10px]" />
              </a>
            </p>
            <div className="rounded-md border border-blue-200 bg-blue-50 p-3 text-xs leading-5 text-blue-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
              <strong className="font-semibold"><Ico n="fa-key" className="mr-1.5" />Contraseñas:</strong>{' '}
              el administrador no puede ver ni definir la contraseña de un usuario. Usa el botón
              {' '}<strong className="font-semibold">Restablecer clave</strong> de la tabla para enviarle un enlace; la persona crea
              o cambia su contraseña desde su correo.
            </div>
          </Card>

          <Card className="overflow-hidden p-0" aria-labelledby="usrSolicitudesTitulo" role="region">
            <div className="border-b border-gray-200 px-5 py-4 dark:border-gray-800">
              <TituloTarjeta
                id="usrSolicitudesTitulo"
                icono="fa-user-check"
                titulo="Solicitudes pendientes"
                descripcion="Cuentas auto-registradas que esperan aprobación y rol."
                derecha={<span id="requestCountBadge" className={contador}>0</span>}
              />
            </div>
            <div id="requestsBody" className="tr-legado divide-y divide-gray-200 dark:divide-gray-800">
              <div className="py-6 text-center text-xs text-gray-600 dark:text-gray-400">Sin solicitudes pendientes.</div>
            </div>
          </Card>

          <Card className="overflow-hidden p-0" aria-labelledby="usrRegistradosTitulo" role="region">
            <div className="border-b border-gray-200 px-5 py-4 dark:border-gray-800">
              <TituloTarjeta
                id="usrRegistradosTitulo"
                icono="fa-user-shield"
                titulo="Usuarios registrados"
                descripcion={<>Perfiles en <span className="mono">usuarios</span> y roles en <span className="mono">roles</span>.</>}
                derecha={<span id="userCountBadge" className={contador}>0</span>}
              />
            </div>
            <TableRoot {...desplazable('Usuarios registrados')}>
              <Table className="tr-tabla text-xs">
                <TableHead>
                  <TableRow>
                    <TableHeaderCell scope="col" className={thChica}>Usuario</TableHeaderCell>
                    <TableHeaderCell scope="col" className={thChica}>Correo</TableHeaderCell>
                    <TableHeaderCell scope="col" className={thChica}>Rol</TableHeaderCell>
                    <TableHeaderCell scope="col" className={thChica}>Áreas</TableHeaderCell>
                    <TableHeaderCell scope="col" className={cx(thChica, 'text-center')}>Estado</TableHeaderCell>
                    <TableHeaderCell scope="col" className={thChica}>Actualizado</TableHeaderCell>
                    <TableHeaderCell scope="col" className={cx(thChica, 'text-right')}>Acciones</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <tbody id="usersBody" className="divide-y divide-gray-200 dark:divide-gray-800">
                  <tr><td colSpan={7} className="py-8 text-center text-gray-600 dark:text-gray-400">Cargando usuarios…</td></tr>
                </tbody>
              </Table>
            </TableRoot>
          </Card>

          <Card className="overflow-hidden p-0" aria-labelledby="usrAuditoriaTitulo" role="region">
            <div className="border-b border-gray-200 px-5 py-4 dark:border-gray-800">
              <TituloTarjeta
                id="usrAuditoriaTitulo"
                icono="fa-clipboard-list"
                titulo="Registro de auditoría"
                descripcion="Últimos 100 cambios en hallazgos y ciclos. Solo lectura: las entradas no se editan ni se borran."
                derecha={<Button id="auditRefresh" type="button" variant="secondary" className="py-1.5 text-xs"><Ico n="fa-rotate" className="mr-2" /><span>Actualizar</span></Button>}
              />
            </div>
            <TableRoot {...desplazable('Registro de auditoría')} className="tr-legado tr-desplazable max-h-[420px]">
                <Table className="tr-tabla text-xs">
                  <TableHead className="sticky top-0">
                    <TableRow>
                      <TableHeaderCell scope="col" className={thChica}>Fecha</TableHeaderCell>
                      <TableHeaderCell scope="col" className={thChica}>Usuario</TableHeaderCell>
                      <TableHeaderCell scope="col" className={thChica}>Módulo</TableHeaderCell>
                      <TableHeaderCell scope="col" className={thChica}>Acción</TableHeaderCell>
                      <TableHeaderCell scope="col" className={thChica}>Entidad</TableHeaderCell>
                      <TableHeaderCell scope="col" className={thChica}>Detalle</TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <tbody id="auditBody" className="divide-y divide-gray-200 dark:divide-gray-800">
                    <tr><td colSpan={6} className="py-6 text-center text-gray-600 dark:text-gray-400">Sin registros cargados.</td></tr>
                  </tbody>
                </Table>
            </TableRoot>
          </Card>
        </section>

        <section id="accesoRestringidoSection" data-roles="analista,usuario" className="hidden">
          <Card className="space-y-2 p-8 text-center">
            <Ico n="fa-lock" className="text-3xl text-gray-400 dark:text-gray-500" />
            <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">Acceso restringido</h2>
            <p className="text-xs text-gray-600 dark:text-gray-400">Solo un administrador puede gestionar usuarios y roles.</p>
            <a href="./index.html" className="mt-2 inline-flex items-center gap-2 rounded-md bg-blue-600 px-3 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-blue-700">
              <Ico n="fa-arrow-left" /> Volver al portal
            </a>
          </Card>
        </section>
      </main>

      <Pie ancho={ANCHO} />
    </>
  );
}

montarPagina(<Usuarios />);
