# Componentes Tremor Raw

Los archivos de esta carpeta son copias de los componentes de **Tremor Raw**
(https://github.com/tremorlabs/tremor, rama `main`, commit `ca4d588f47820ff3d514d37fa4ee08a4222dec11`,
10-10-2025), © Tremor Labs, bajo la **Licencia Apache 2.0** (texto completo en `LICENSE`).

Cambios hechos para MONCON (Apache-2.0 §4b):

- Rutas de import: `../../utils/x` → `./utils/x` (carpeta plana).
- `Button.tsx`: el icono de carga de `@remixicon/react` (licencia Remix Icon v1.0, no OSI)
  se reemplaza por Font Awesome Free (`<i class="fa-solid …">`), que la suite ya sirve.
- `CategoryBar.tsx`: el `Tooltip` de Radix (y su popper) se reemplaza por un `title` nativo.
- `Button.tsx`: la variante `primary` usa `blue-600` (hover `blue-700`) en vez de `blue-500`: el texto
  blanco sobre `blue-500` queda en 3,67:1 y no llega a WCAG AA (4,5:1); sobre `blue-600`, 5,17:1.
- `BarList.tsx`: se quita `aria-sort` del contenedor (`<div>` sin rol de encabezado de tabla; axe
  `aria-allowed-attr`). El orden sigue igual.
- Cada archivo lleva una línea inicial que indica su origen.

Componentes copiados en esta etapa: Card, Badge, Button, BarList, CategoryBar (+ utils cx, focusRing,
chartColors). Tanda 1 (27-12-2026): Table (TableRoot, Table, TableHead, TableHeaderCell, TableBody, TableRow,
TableCell, TableFoot, TableCaption), sin cambios fuera de la ruta de import. Los campos de formulario usan controles nativos con las clases de Tremor (`src/ui/comunes.tsx`),
porque los módulos existentes los leen y rellenan por id (un Select de Radix no es un `<select>`).

Dependencias que piden: `react`/`react-dom` (MIT), `@radix-ui/react-slot` (MIT),
`tailwind-variants` (MIT), `tailwind-merge` (MIT), `clsx` (MIT).
- `utils/chartColors.ts`: se agregan los colores del semáforo ISA-101/ISO (`isaOk`, `isaPrecaucion`,
  `isaAlerta`, `isaCritico`, `isaSinDato`), leídos de variables CSS iguales en modo claro y oscuro.
