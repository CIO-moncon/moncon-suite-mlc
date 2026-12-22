# Guía Multi-Faena — MONCON Suite (100 % Open Source)

La suite permite operar nuevas plantas mineras o industriales —con sus propios equipos, códigos, áreas, coordenadas, módulos activos y catálogos de problemas/FMEA— sin licencias ni servicios de pago.

## Cómo agregar una nueva faena en 3 pasos

1. **Crear el perfil en `js/faenas/<faena-id>.js`:**
   Copia [plantilla-nueva-faena.js](../js/faenas/plantilla-nueva-faena.js) y ajusta:
   - `id`: identificador corto único (ej. `faena-norte`).
   - `firebaseNamespace`:
     - `''` si la faena usa su propio proyecto Firebase **Plan Spark** (Opción A).
     - `'faenas/<faena-id>'` si comparte un único proyecto Firebase (Opción B).
   - `identidad`: nombre de planta, organización, logo y `dominioCorreo` permitido.
   - `ubicacion`: coordenadas `lat`, `lon`, `solarLat`, `solarLon`, `zonaHoraria` y `ciudad`.
   - `codigoEquipo`: `prefijo`, `patron`, `expresion`, `ejemplo` y `descripcion` (ej. `EQ-101`).
   - `modulosActivos`: `'*'` para todos o arreglo explícito (ej. `['portal', 'ciclos', 'hallazgos']`).
   - `areas` y `catalogoProblemas`: áreas operativas y modos de falla propios.
2. **Registrar el perfil en [js/faena-context.js](../js/faena-context.js):**
   Impórtalo y agrégalo a `FAENAS_REGISTRO` (o llama a `registrarFaena(perfil)` en arranque).
3. **Probar localmente:**
   Abre `index.html?faena=<faena-id>` (se persiste en `localStorage.moncon_faena_id`; vuelve con `?faena=mlc`).
   - Caché local IndexedDB y `localStorage` quedan aislados automáticamente mediante `tenantCacheKey()`.
   - Menú y buscador rápido (`Ctrl+K`) ocultan los módulos no incluidos en `modulosActivos`.

---

## Opciones de despliegue gratuito (Open Source / Costo Cero)

### Opción A — Multi-instancia aislada (Recomendada para clientes distintos)
- Un repositorio compartido + un proyecto **Firebase Plan Spark** y **GitHub Pages** por cada cliente/faena.
- Aislamiento total de cuotas y datos sin tocar reglas de seguridad complejas.
- `firebaseNamespace: ''`.

### Opción B — Plataforma Multi-Faena unificada en un solo Firebase
- Todos los datos de cada faena viven bajo `faenas/{faenaId}/{coleccion}` usando `tenantPath()`.
- Ejemplo de regla base para `firebase-rules.json`:

```json
"faenas": {
  "$faenaId": {
    ".read": "auth != null && root.child('usuarios').child(auth.uid).child('activo').val() === true && root.child('usuarios').child(auth.uid).child('faenas').child($faenaId).exists()",
    ".write": "auth != null && root.child('usuarios').child(auth.uid).child('activo').val() === true && (root.child('usuarios').child(auth.uid).child('faenas').child($faenaId).val() === 'administrador' || root.child('usuarios').child(auth.uid).child('faenas').child($faenaId).val() === 'analista')"
  }
}
```
