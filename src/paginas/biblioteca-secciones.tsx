// ============================================================================
// Biblioteca técnica — contenido fijo de Guía rápida, Simulador y Catálogo.
// Generado desde el marcado de main (tools/html-a-jsx.py: clases slate → gris Tremor con
// variantes dark:, colores de aviso a tono 700 opaco para AA) y revisado a mano. Mismos id,
// data-* y canvas que usan js/biblioteca-simulador.js y js/biblioteca-tecnica.js.
// ============================================================================

export function GuiaRapida() {
  return (
    <>

      <div className="grid lg:grid-cols-12 gap-4">
        <article className="lg:col-span-7 rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-5">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-400/10 border border-blue-200 dark:border-blue-400/30 text-blue-700 dark:text-blue-400 flex items-center justify-center text-xs"><i className="fa-solid fa-wave-square" aria-hidden="true"></i></span>{' '}
            <div>
              <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">1. Fundamentos de vibración</h2>
              <p className="text-xs text-gray-600 dark:text-gray-400">Qué se mide, en qué unidad y qué rango mirar.</p>
            </div>
          </div>

          <p className="mt-3 text-xs text-gray-700 dark:text-gray-300 leading-relaxed">{' '}
            La vibración es la respuesta dinámica de una máquina a fuerzas internas o externas. Se analiza en
            {' '}<strong>amplitud</strong>, <strong>frecuencia</strong> y <strong>fase</strong>. La amplitud indica la severidad;
            la frecuencia ayuda a identificar el mecanismo; la fase y la dirección permiten separar fallas que se parecen.
          {' '}</p>

          <div className="mt-3 grid sm:grid-cols-3 gap-2.5">
            <div className="rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50 p-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">Desplazamiento</div>
              <div className="text-sm font-semibold text-gray-900 dark:text-gray-50 mt-1 mono">µm</div>
              <p className="text-xs text-gray-600 dark:text-gray-400 mt-1 leading-relaxed">Baja frecuencia, holguras y movimiento relativo.</p>
            </div>
            <div className="rounded-lg border border-blue-200 dark:border-blue-400/30 bg-blue-50 dark:bg-blue-400/10 p-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-400">Velocidad</div>
              <div className="text-sm font-semibold text-blue-800 dark:text-blue-300 mt-1 mono">mm/s RMS</div>
              <p className="text-xs text-blue-700 dark:text-blue-400 mt-1 leading-relaxed">Severidad global y zonas ISO 20816-3.</p>
            </div>
            <div className="rounded-lg border border-purple-200 dark:border-purple-400/30 bg-purple-50 dark:bg-purple-400/10 p-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-purple-700 dark:text-purple-400">Aceleración</div>
              <div className="text-sm font-semibold text-purple-800 dark:text-purple-300 mt-1 mono">g / m/s²</div>
              <p className="text-xs text-purple-700 dark:text-purple-400 mt-1 leading-relaxed">Alta frecuencia, impactos y fallas incipientes.</p>
            </div>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full doc-table text-left">
              <thead className="bg-gray-50 dark:bg-gray-900/50 text-gray-600 dark:text-gray-400">
                <tr>
                  <th>Rango / firma</th>
                  <th>Qué suele indicar</th>
                </tr>
              </thead>
              <tbody className="text-gray-700 dark:text-gray-300">
                <tr><td className="mono font-semibold">0.4X – 0.5X</td><td>Oil whirl, correas, inestabilidad de película, soltura.</td></tr>
                <tr><td className="mono font-semibold">1X</td><td>Desbalance, excentricidad, desalineación, giro.</td></tr>
                <tr><td className="mono font-semibold">2X – 3X</td><td>Desalineación, acople, soltura, pata coja.</td></tr>
                <tr><td className="mono font-semibold">Armónicos de 1X</td><td>Soltura mecánica, no linealidad, contacto intermitente.</td></tr>
                <tr><td className="mono font-semibold">Alta frecuencia &gt; 1 kHz</td><td>Rodamientos, engranajes, cavitación, fricción.</td></tr>
                <tr><td className="mono font-semibold">2×LF</td><td>Origen electromagnético en motores y generadores.</td></tr>
              </tbody>
            </table>
          </div>

          <div className="mt-3 rounded-lg border border-amber-200 dark:border-amber-400/30 bg-amber-50 dark:bg-amber-400/10 p-3 text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
            <strong><i className="fa-solid fa-triangle-exclamation mr-1" aria-hidden="true"></i>Regla de oro:</strong>{' '}
            una sola frecuencia no es un diagnóstico. Confirma con tendencia, dirección, fase, carga, temperatura y las demás técnicas.
          {' '}</div>
        </article>

        <article className="lg:col-span-5 rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-5">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-sky-50 dark:bg-sky-400/10 border border-sky-200 dark:border-sky-400/30 text-sky-700 dark:text-sky-400 flex items-center justify-center text-xs"><i className="fa-solid fa-ruler-combined" aria-hidden="true"></i></span>{' '}
            <div>
              <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">Frecuencias clave</h2>
              <p className="text-xs text-gray-600 dark:text-gray-400">Fórmulas rápidas para la ruta.</p>
            </div>
          </div>

          <div className="mt-3 overflow-x-auto">
            <table className="w-full doc-table text-left">
              <thead className="bg-gray-50 dark:bg-gray-900/50 text-gray-600 dark:text-gray-400">
                <tr><th>Frecuencia</th><th>Fórmula / valor</th></tr>
              </thead>
              <tbody className="text-gray-700 dark:text-gray-300">
                <tr><td className="font-semibold text-gray-900 dark:text-gray-50">1X</td><td className="mono">RPM / 60</td></tr>
                <tr><td className="font-semibold text-gray-900 dark:text-gray-50">2X / 3X</td><td className="mono">2 × 1X / 3 × 1X</td></tr>
                <tr><td className="font-semibold text-gray-900 dark:text-gray-50">BPFO</td><td className="mono">N/2 × 1X × (1 − Bd/Pd·cosθ)</td></tr>
                <tr><td className="font-semibold text-gray-900 dark:text-gray-50">BPFI</td><td className="mono">N/2 × 1X × (1 + Bd/Pd·cosθ)</td></tr>
                <tr><td className="font-semibold text-gray-900 dark:text-gray-50">BSF</td><td className="mono">Pd/(2Bd) × 1X × (1 − (bd/Pd·cosθ)²)</td></tr>
                <tr><td className="font-semibold text-gray-900 dark:text-gray-50">FTF</td><td className="mono">1X/2 × (1 − Bd/Pd·cosθ)</td></tr>
                <tr><td className="font-semibold text-gray-900 dark:text-gray-50">GMF</td><td className="mono">N° dientes × 1X</td></tr>
                <tr><td className="font-semibold text-gray-900 dark:text-gray-50">2×LF</td><td className="mono">2 × frecuencia de red</td></tr>
              </tbody>
            </table>
          </div>

          <div className="mt-3 rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50 p-3 text-xs text-gray-700 dark:text-gray-300 leading-relaxed">
            <strong className="text-gray-900 dark:text-gray-50">N:</strong> número de elementos rodantes.
            {' '}<strong className="text-gray-900 dark:text-gray-50">Bd:</strong> diámetro del elemento.
            {' '}<strong className="text-gray-900 dark:text-gray-50">Pd:</strong> diámetro de paso.
            {' '}<strong className="text-gray-900 dark:text-gray-50">θ:</strong> ángulo de contacto.
            Las fórmulas asumen pista exterior fija y rodadura sin deslizamiento.
          {' '}</div>

          <button type="button" data-goto="sim" className="mt-3 w-full rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold px-3 py-2.5 transition">
            <i className="fa-solid fa-calculator mr-1" aria-hidden="true"></i> Calcular con la geometría de mi rodamiento
          {' '}</button>
        </article>
      </div>

      <div className="grid lg:grid-cols-12 gap-4">
        <article className="lg:col-span-5 rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-5">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-purple-50 dark:bg-purple-400/10 border border-purple-200 dark:border-purple-400/30 text-purple-700 dark:text-purple-400 flex items-center justify-center text-xs"><i className="fa-solid fa-circle-nodes" aria-hidden="true"></i></span>{' '}
            <div>
              <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">Rodamientos: lectura por etapas</h2>
              <p className="text-xs text-gray-600 dark:text-gray-400">De la señal temprana a la falla declarada.</p>
            </div>
          </div>

          <div className="mt-3 space-y-2">
            <div className="rounded-lg border border-emerald-200 dark:border-emerald-400/30 bg-emerald-50 dark:bg-emerald-400/10 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">Etapa 1 · incipiente</span>{' '}
                <span className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">Ultrasonido / alta frecuencia</span>{' '}
              </div>
              <p className="text-xs text-emerald-800 dark:text-emerald-300 mt-1 leading-relaxed">Aún no aparecen las frecuencias de rodamiento. La envolvente y la energía de alta frecuencia son más sensibles.</p>
            </div>
            <div className="rounded-lg border border-blue-200 dark:border-blue-400/30 bg-blue-50 dark:bg-blue-400/10 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-blue-800 dark:text-blue-300">Etapa 2 · frecuencias de defecto</span>{' '}
                <span className="text-xs font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-400">BPFO / BPFI / BSF / FTF</span>{' '}
              </div>
              <p className="text-xs text-blue-800 dark:text-blue-300 mt-1 leading-relaxed">Aparecen las frecuencias características y sus primeros armónicos. La envolvente suele ser concluyente.</p>
            </div>
            <div className="rounded-lg border border-amber-200 dark:border-amber-400/30 bg-amber-50 dark:bg-amber-400/10 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-amber-800 dark:text-amber-300">Etapa 3 · armónicos y sidebands</span>{' '}
                <span className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">Modulación</span>{' '}
              </div>
              <p className="text-xs text-amber-800 dark:text-amber-300 mt-1 leading-relaxed">Más armónicos, bandas laterales y elevación del piso de ruido. La falla ya es progresiva y planificable.</p>
            </div>
            <div className="rounded-lg border border-rose-200 dark:border-rose-400/30 bg-rose-50 dark:bg-rose-400/10 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-rose-800 dark:text-rose-300">Etapa 4 · falla avanzada</span>{' '}
                <span className="text-xs font-semibold uppercase tracking-wider text-rose-700 dark:text-rose-400">Ruido broadband</span>{' '}
              </div>
              <p className="text-xs text-rose-800 dark:text-rose-300 mt-1 leading-relaxed">Espectro difuso, calor, ruido audible y riesgo de gripado. La intervención es prioritaria.</p>
            </div>
          </div>

          <div className="mt-3 rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50 p-3 text-xs text-gray-700 dark:text-gray-300 leading-relaxed">
            <strong className="text-gray-900 dark:text-gray-50">Típico:</strong> BPFO/BPFI/BSF/FTF con armónicos y bandas laterales coherentes.
            {' '}<strong className="text-gray-900 dark:text-gray-50">Atípico:</strong> suma y diferencia de frecuencias, múltiples defectos, baja amplitud o ruido que oculta los picos.
          {' '}</div>
        </article>

        <article className="lg:col-span-7 rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-5">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-rose-50 dark:bg-rose-400/10 border border-rose-200 dark:border-rose-400/30 text-rose-700 dark:text-rose-400 flex items-center justify-center text-xs"><i className="fa-solid fa-temperature-half" aria-hidden="true"></i></span>{' '}
            <div>
              <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">Termografía aplicada</h2>
              <p className="text-xs text-gray-600 dark:text-gray-400">La temperatura como evidencia, no como conclusión aislada.</p>
            </div>
          </div>

          <p className="mt-3 text-xs text-gray-700 dark:text-gray-300 leading-relaxed">{' '}
            La termografía detecta diferencias de temperatura asociadas a resistencia eléctrica, fricción, carga o
            pérdida de aislamiento. Para que la lectura sea válida debes controlar emisividad, reflexión, distancia,
            enfoque, carga y condiciones ambientales.
          {' '}</p>

          <div className="mt-3 grid sm:grid-cols-2 gap-3">
            <div className="overflow-x-auto">
              <table className="w-full doc-table text-left">
                <thead className="bg-gray-50 dark:bg-gray-900/50 text-gray-600 dark:text-gray-400"><tr><th>Superficie</th><th>Emisividad aprox.</th></tr></thead>
                <tbody className="text-gray-700 dark:text-gray-300">
                  <tr><td>Acero oxidado / pintura mate</td><td className="mono">0.80 – 0.95</td></tr>
                  <tr><td>Metal pulido / brillante</td><td className="mono">0.10 – 0.30</td></tr>
                  <tr><td>Cinta eléctrica / pintura</td><td className="mono">0.90 – 0.95</td></tr>
                  <tr><td>Goma / concreto</td><td className="mono">0.90 – 0.95</td></tr>
                </tbody>
              </table>
            </div>
            <div className="space-y-2">
              <div className="rounded-lg border border-amber-200 dark:border-amber-400/30 bg-amber-50 dark:bg-amber-400/10 p-3">
                <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">Criterio orientativo de ΔT</p>
                <p className="text-xs text-amber-800 dark:text-amber-300 mt-1 leading-relaxed">1–3 °C: posible anomalía. 4–15 °C: probable. &gt; 15 °C: severa. Usa siempre el criterio del fabricante o la norma aplicable.</p>
              </div>
              <div className="rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50 p-3">
                <p className="text-xs font-semibold text-gray-900 dark:text-gray-50">Compara siempre</p>
                <p className="text-xs text-gray-700 dark:text-gray-300 mt-1 leading-relaxed">Fases similares, misma carga, misma distancia y misma hora de operación. Una foto térmica sin referencia visible es difícil de defender.</p>
              </div>
            </div>
          </div>

          <div className="mt-3 grid sm:grid-cols-3 gap-2">
            <div className="rounded-lg border border-gray-200 dark:border-gray-800 p-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">Conexión eléctrica</div>
              <p className="text-xs text-gray-700 dark:text-gray-300 mt-1 leading-relaxed">Punto caliente en terminal, diferencia entre fases, resistencia de contacto.</p>
            </div>
            <div className="rounded-lg border border-gray-200 dark:border-gray-800 p-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">Rodamiento / fricción</div>
              <p className="text-xs text-gray-700 dark:text-gray-300 mt-1 leading-relaxed">Calor localizado en descanso, comparar con el rodamiento opuesto y con la carga.</p>
            </div>
            <div className="rounded-lg border border-gray-200 dark:border-gray-800 p-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">Aislamiento</div>
              <p className="text-xs text-gray-700 dark:text-gray-300 mt-1 leading-relaxed">Puente térmico, gradiente anómalo, humedad o pérdida dieléctrica.</p>
            </div>
          </div>

          <div className="mt-3 rounded-lg border border-rose-200 dark:border-rose-400/30 bg-rose-50 dark:bg-rose-400/10 p-3 text-xs text-rose-800 dark:text-rose-300 leading-relaxed">
            <strong><i className="fa-solid fa-helmet-safety mr-1" aria-hidden="true"></i>Seguridad:</strong>{' '}
            usa EPP y protección contra arco eléctrico. Evita superficies reflectantes, sol directo y mediciones sin carga.
            Registra la imagen térmica junto con la visual, el ΔT, la carga y la recomendación.
          {' '}</div>
        </article>
      </div>

      <div className="grid lg:grid-cols-12 gap-4">
        <article className="lg:col-span-7 rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-5">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-cyan-50 dark:bg-cyan-400/10 border border-cyan-200 dark:border-cyan-400/30 text-cyan-700 dark:text-cyan-400 flex items-center justify-center text-xs"><i className="fa-solid fa-diagram-project" aria-hidden="true"></i></span>{' '}
            <div>
              <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">MONCON: de la señal a la decisión</h2>
              <p className="text-xs text-gray-600 dark:text-gray-400">Cómo se conecta la biblioteca con la operación.</p>
            </div>
          </div>

          <div className="mt-3 grid sm:grid-cols-5 gap-2">
            <div className="rounded-lg border border-gray-200 dark:border-gray-800 p-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">01</div>
              <div className="text-xs font-semibold text-gray-900 dark:text-gray-50 mt-1">Planifica</div>
              <p className="text-xs text-gray-600 dark:text-gray-400 mt-1 leading-relaxed">Ruta, criticidad, puntos y frecuencia de medición.</p>
            </div>
            <div className="rounded-lg border border-gray-200 dark:border-gray-800 p-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">02</div>
              <div className="text-xs font-semibold text-gray-900 dark:text-gray-50 mt-1">Mide</div>
              <p className="text-xs text-gray-600 dark:text-gray-400 mt-1 leading-relaxed">Misma carga, mismo punto, misma dirección y sensor.</p>
            </div>
            <div className="rounded-lg border border-gray-200 dark:border-gray-800 p-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">03</div>
              <div className="text-xs font-semibold text-gray-900 dark:text-gray-50 mt-1">Contrasta</div>
              <p className="text-xs text-gray-600 dark:text-gray-400 mt-1 leading-relaxed">Vibración + temperatura + aceite + proceso.</p>
            </div>
            <div className="rounded-lg border border-gray-200 dark:border-gray-800 p-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">04</div>
              <div className="text-xs font-semibold text-gray-900 dark:text-gray-50 mt-1">Registra</div>
              <p className="text-xs text-gray-600 dark:text-gray-400 mt-1 leading-relaxed">Hallazgo, severidad, evidencia y seguimiento.</p>
            </div>
            <div className="rounded-lg border border-gray-200 dark:border-gray-800 p-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">05</div>
              <div className="text-xs font-semibold text-gray-900 dark:text-gray-50 mt-1">Cierra</div>
              <p className="text-xs text-gray-600 dark:text-gray-400 mt-1 leading-relaxed">Verifica la intervención y actualiza la línea base.</p>
            </div>
          </div>

          <div className="mt-3 space-y-2 text-xs text-gray-700 dark:text-gray-300 leading-relaxed">
            <p><strong className="text-gray-900 dark:text-gray-50"><a href="./ciclos.html" className="text-blue-700 dark:text-blue-400 hover:underline">Control de Ciclos</a>:</strong> la biblioteca explica la firma; el ciclo define cuándo volver a medir. Si un hallazgo crítico cambia la frecuencia, sincroniza el ciclo y documenta la nota.</p>
            <p><strong className="text-gray-900 dark:text-gray-50"><a href="./hallazgos.html" className="text-blue-700 dark:text-blue-400 hover:underline">Hallazgos</a>:</strong> registra el origen (TERRENO, PLATAFORMA, SAP, EXTERNO), la evidencia y la memoria de seguimiento. No cierres un hallazgo solo porque la amplitud bajó: verifica la causa.</p>
            <p><strong className="text-gray-900 dark:text-gray-50"><a href="./centro-operaciones.html#coRulSection" className="text-blue-700 dark:text-blue-400 hover:underline">Centro 360° / RUF-RUL</a>:</strong> usa la tendencia y el contexto para estimar la ventana de intervención. La biblioteca te ayuda a explicar el mecanismo; el RUL te ayuda a priorizar el momento.</p>
          </div>

          <div className="mt-3 rounded-lg border border-blue-200 dark:border-blue-400/30 bg-blue-50 dark:bg-blue-400/10 p-3 text-xs text-blue-800 dark:text-blue-300 leading-relaxed">
            <strong><i className="fa-solid fa-lightbulb mr-1" aria-hidden="true"></i>Práctica MONCON:</strong>{' '}
            cada hallazgo debe responder tres preguntas: <strong>¿qué firma lo sustenta?</strong>,
            {' '}<strong>¿qué riesgo implica?</strong> y <strong>¿qué acción y fecha de verificación quedan?</strong>{' '}
          </div>
        </article>

        <article className="lg:col-span-5 rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-5">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-400/10 border border-emerald-200 dark:border-emerald-400/30 text-emerald-700 dark:text-emerald-400 flex items-center justify-center text-xs"><i className="fa-solid fa-list-check" aria-hidden="true"></i></span>{' '}
            <div>
              <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">Checklist antes de dictaminar</h2>
              <p className="text-xs text-gray-600 dark:text-gray-400">Para no confundir una firma típica con una atípica.</p>
            </div>
          </div>

          <ul className="mt-3 space-y-2 text-xs text-gray-700 dark:text-gray-300 leading-relaxed">
            <li className="flex gap-2"><i className="fa-solid fa-circle-check text-emerald-700 dark:text-emerald-400 mt-0.5" aria-hidden="true"></i><span>Confirma RPM, carga, temperatura y condición de lubricación.</span></li>
            <li className="flex gap-2"><i className="fa-solid fa-circle-check text-emerald-700 dark:text-emerald-400 mt-0.5" aria-hidden="true"></i><span>Revisa la tendencia, no solo la última medición.</span></li>
            <li className="flex gap-2"><i className="fa-solid fa-circle-check text-emerald-700 dark:text-emerald-400 mt-0.5" aria-hidden="true"></i><span>Compara dirección radial, axial y vertical; la fase separa desbalance de desalineación.</span></li>
            <li className="flex gap-2"><i className="fa-solid fa-circle-check text-emerald-700 dark:text-emerald-400 mt-0.5" aria-hidden="true"></i><span>Busca armónicos y bandas laterales: indican modulación o no linealidad.</span></li>
            <li className="flex gap-2"><i className="fa-solid fa-circle-check text-emerald-700 dark:text-emerald-400 mt-0.5" aria-hidden="true"></i><span>Usa envolvente para rodamientos cuando el espectro directo no es concluyente.</span></li>
            <li className="flex gap-2"><i className="fa-solid fa-circle-check text-emerald-700 dark:text-emerald-400 mt-0.5" aria-hidden="true"></i><span>Contrasta con termografía, aceite, proceso y ruido audible.</span></li>
            <li className="flex gap-2"><i className="fa-solid fa-circle-check text-emerald-700 dark:text-emerald-400 mt-0.5" aria-hidden="true"></i><span>Documenta la incertidumbre si la firma es ambigua o hay múltiples fallas.</span></li>
            <li className="flex gap-2"><i className="fa-solid fa-circle-check text-emerald-700 dark:text-emerald-400 mt-0.5" aria-hidden="true"></i><span>Define acción, responsable y fecha de verificación.</span></li>
          </ul>

          <div className="mt-3 pt-3 border-t border-gray-200 dark:border-gray-800">
            <p className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">Glosario rápido</p>
            <div className="mt-2 flex flex-wrap gap-1.5 text-xs font-semibold">
              <span className="rounded-full bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-800 px-2 py-1 text-gray-700 dark:text-gray-300">FFT</span>{' '}
              <span className="rounded-full bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-800 px-2 py-1 text-gray-700 dark:text-gray-300">RMS</span>{' '}
              <span className="rounded-full bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-800 px-2 py-1 text-gray-700 dark:text-gray-300">Envolvente</span>{' '}
              <span className="rounded-full bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-800 px-2 py-1 text-gray-700 dark:text-gray-300">Sideband</span>{' '}
              <span className="rounded-full bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-800 px-2 py-1 text-gray-700 dark:text-gray-300">BPFO</span>{' '}
              <span className="rounded-full bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-800 px-2 py-1 text-gray-700 dark:text-gray-300">GMF</span>{' '}
              <span className="rounded-full bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-800 px-2 py-1 text-gray-700 dark:text-gray-300">ΔT</span>{' '}
              <span className="rounded-full bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-800 px-2 py-1 text-gray-700 dark:text-gray-300">RUL</span>{' '}
            </div>
          </div>
        </article>
      </div>

      <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-5">
        <div className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-lg bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-800 text-gray-700 dark:text-gray-300 flex items-center justify-center text-xs"><i className="fa-solid fa-bookmark" aria-hidden="true"></i></span>{' '}
          <div>
            <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">Normas y referencias de apoyo</h2>
            <p className="text-xs text-gray-600 dark:text-gray-400">Para profundizar y alinear criterios con el cliente.</p>
          </div>
        </div>
        <div className="mt-3 grid sm:grid-cols-2 lg:grid-cols-4 gap-2">
          <div className="rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50 p-3">
            <p className="text-xs font-semibold text-gray-900 dark:text-gray-50">ISO 20816-3</p>
            <p className="text-xs text-gray-600 dark:text-gray-400 mt-1 leading-relaxed">Medición y evaluación de vibración en máquinas. Zonas A/B/C/D y severidad global.</p>
          </div>
          <div className="rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50 p-3">
            <p className="text-xs font-semibold text-gray-900 dark:text-gray-50">ISO 13373</p>
            <p className="text-xs text-gray-600 dark:text-gray-400 mt-1 leading-relaxed">Monitoreo y diagnóstico de condición por vibración: medición, análisis y tendencia.</p>
          </div>
          <div className="rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50 p-3">
            <p className="text-xs font-semibold text-gray-900 dark:text-gray-50">ISO 18436</p>
            <p className="text-xs text-gray-600 dark:text-gray-400 mt-1 leading-relaxed">Cualificación y certificación del personal de monitoreo de condición.</p>
          </div>
          <div className="rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50 p-3">
            <p className="text-xs font-semibold text-gray-900 dark:text-gray-50">ISO 18434-1 · NETA</p>
            <p className="text-xs text-gray-600 dark:text-gray-400 mt-1 leading-relaxed">Termografía de máquinas y criterios de inspección eléctrica. Verifica la edición vigente.</p>
          </div>
        </div>
        <p className="mt-3 text-xs text-gray-600 dark:text-gray-400 leading-relaxed">{' '}
          Material de apoyo técnico. Las normas se actualizan: confirma la edición vigente, el alcance aplicable y los criterios acordados con el cliente antes de emitir un dictamen.
        {' '}</p>
      </div>
    </>
  );
}

export function Simulador() {
  return (
    <>
      <div className="grid xl:grid-cols-12 gap-4">

        <aside className="xl:col-span-4 space-y-4">
          <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-5">
            <div className="flex items-center gap-2.5 pb-3 border-b border-gray-200 dark:border-gray-800">
              <span className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-400/10 border border-blue-200 dark:border-blue-400/30 text-blue-700 dark:text-blue-400 flex items-center justify-center text-xs"><i className="fa-solid fa-sliders" aria-hidden="true"></i></span>{' '}
              <div>
                <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">Configuración</h2>
                <p className="text-xs text-gray-600 dark:text-gray-400">Ajusta la falla y observa la firma.</p>
              </div>
            </div>

            <div className="mt-3 space-y-3">
              <div>
                <label htmlFor="simFault" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">Tipo de falla</label>
                <select defaultValue="unbalance" id="simFault" className="w-full bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20">
                  <optgroup label="Referencia">
                    <option value="healthy">Máquina sana</option>
                  </optgroup>
                  <optgroup label="Mecánicas">
                    <option value="unbalance">Desbalance</option>
                    <option value="misalignment">Desalineación</option>
                    <option value="looseness">Soltura mecánica</option>
                    <option value="belt">Correa / poleas</option>
                    <option value="resonance">Resonancia</option>
                    <option value="oilWhirl">Oil whirl</option>
                  </optgroup>
                  <optgroup label="Rodamientos">
                    <option value="bearingOuter">Pista exterior (BPFO)</option>
                    <option value="bearingInner">Pista interior (BPFI)</option>
                    <option value="bearingBall">Elemento rodante (BSF)</option>
                    <option value="bearingCage">Jaula (FTF)</option>
                  </optgroup>
                  <optgroup label="Engranajes">
                    <option value="gear">Engranaje (GMF)</option>
                  </optgroup>
                  <optgroup label="Eléctricas">
                    <option value="electrical">Eléctrica (2×LF)</option>
                  </optgroup>
                  <optgroup label="Proceso">
                    <option value="cavitation">Cavitación</option>
                  </optgroup>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="simRpm" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">RPM</label>
                  <input id="simRpm" type="number" min="100" max="12000" step="10" defaultValue="1780" className="w-full bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-blue-500" />
                </div>
                <div>
                  <label htmlFor="simPattern" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">Patrón</label>
                  <select defaultValue="typical" id="simPattern" className="w-full bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500">
                    <option value="typical">Típico</option>
                    <option value="atypical">Atípico</option>
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="simSeverity" className="text-xs font-semibold text-gray-700 dark:text-gray-300">Severidad</label>
                  <span id="simSeverityLabel" className="text-xs font-semibold text-blue-700 dark:text-blue-400 mono">6/10</span>{' '}
                </div>
                <input id="simSeverity" type="range" min="1" max="10" defaultValue="6" className="w-full mt-1" />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="simNoise" className="text-xs font-semibold text-gray-700 dark:text-gray-300">Ruido / incertidumbre</label>
                  <span id="simNoiseLabel" className="text-xs font-semibold text-gray-600 dark:text-gray-400 mono">18%</span>{' '}
                </div>
                <input id="simNoise" type="range" min="0" max="100" defaultValue="18" className="w-full mt-1" />
              </div>

              <div className="rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50 p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-gray-700 dark:text-gray-300">Geometría del rodamiento</p>
                  <span className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">Fórmulas ISO</span>{' '}
                </div>
                <div className="grid grid-cols-2 gap-2 mt-2">
                  <div>
                    <label htmlFor="simNb" className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">N° elementos (N)</label>
                    <input id="simNb" type="number" min="3" max="30" step="1" defaultValue="8" className="w-full bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 rounded-lg px-2.5 py-1.5 text-xs text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-blue-500" />
                  </div>
                  <div>
                    <label htmlFor="simBd" className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Diám. bola bd (mm)</label>
                    <input id="simBd" type="number" min="1" max="100" step="0.1" defaultValue="12.7" className="w-full bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 rounded-lg px-2.5 py-1.5 text-xs text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-blue-500" />
                  </div>
                  <div>
                    <label htmlFor="simPd" className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Diám. paso pd (mm)</label>
                    <input id="simPd" type="number" min="5" max="500" step="0.1" defaultValue="39" className="w-full bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 rounded-lg px-2.5 py-1.5 text-xs text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-blue-500" />
                  </div>
                  <div>
                    <label htmlFor="simAngle" className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Ángulo contacto (°)</label>
                    <input id="simAngle" type="number" min="0" max="45" step="0.5" defaultValue="0" className="w-full bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 rounded-lg px-2.5 py-1.5 text-xs text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-blue-500" />
                  </div>
                </div>
                <p id="geometryWarning" className="hidden mt-2 text-xs font-semibold text-rose-700 dark:text-rose-400">
                  <i className="fa-solid fa-triangle-exclamation mr-1" aria-hidden="true"></i> Pd debe ser mayor que Bd para una geometría física coherente.
                {' '}</p>
              </div>

              <details className="rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 p-3">
                <summary className="flex items-center justify-between gap-2 text-xs font-semibold text-gray-700 dark:text-gray-300">
                  <span><i className="fa-solid fa-gear mr-1 text-gray-600 dark:text-gray-400" aria-hidden="true"></i> Parámetros avanzados</span>{' '}
                  <i className="fa-solid fa-chevron-down text-xs text-gray-600 dark:text-gray-400" aria-hidden="true"></i>{' '}
                </summary>
                <div className="grid grid-cols-2 gap-2 mt-3">
                  <div>
                    <label htmlFor="simTeeth" className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Dientes engranaje</label>
                    <input id="simTeeth" type="number" min="4" max="200" step="1" defaultValue="24" className="w-full bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 rounded-lg px-2.5 py-1.5 text-xs text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-blue-500" />
                  </div>
                  <div>
                    <label htmlFor="simBelt" className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Factor correa (×1X)</label>
                    <input id="simBelt" type="number" min="1" max="10" step="0.1" defaultValue="3.5" className="w-full bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 rounded-lg px-2.5 py-1.5 text-xs text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-blue-500" />
                  </div>
                  <div>
                    <label htmlFor="simLine" className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Red eléctrica</label>
                    <select defaultValue="50" id="simLine" className="w-full bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 rounded-lg px-2.5 py-1.5 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500">
                      <option value="50">50 Hz</option>
                      <option value="60">60 Hz</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="simNatural" className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Frec. natural (hz)</label>
                    <input id="simNatural" type="number" min="100" max="5000" step="10" defaultValue="1200" className="w-full bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 rounded-lg px-2.5 py-1.5 text-xs text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-blue-500" />
                  </div>
                </div>
              </details>

              <div className="flex gap-2">
                <button type="button" id="simRun" className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold px-3 py-2.5 transition">
                  <i className="fa-solid fa-play" aria-hidden="true"></i> Actualizar
                {' '}</button>
                <button type="button" id="simReset" className="inline-flex items-center justify-center gap-2 rounded-lg bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 text-xs font-semibold px-3 py-2.5 transition border border-gray-200 dark:border-gray-800">
                  <i className="fa-solid fa-rotate-left" aria-hidden="true"></i> Restablecer
                {' '}</button>
              </div>

              <button type="button" id="simDownload" className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-white dark:bg-gray-950 hover:bg-gray-50 dark:hover:bg-gray-900/50 text-gray-700 dark:text-gray-300 text-xs font-semibold px-3 py-2.5 transition border border-gray-200 dark:border-gray-800">
                <i className="fa-solid fa-download text-blue-700 dark:text-blue-400" aria-hidden="true"></i> Descargar espectro PNG
              {' '}</button>
            </div>
          </div>

          <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">Presets rápidos</p>
            <div id="presetChips" className="mt-2 flex flex-wrap gap-1.5"></div>
          </div>

          <div className="rounded-lg border border-amber-200 dark:border-amber-400/30 bg-amber-50 dark:bg-amber-400/10 p-3 text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
            <strong><i className="fa-solid fa-triangle-exclamation mr-1" aria-hidden="true"></i>Modelo educativo.</strong>{' '}
            Las amplitudes son relativas y didácticas. No reemplazan una medición real, el análisis de fase ni el
            diagnóstico firmado por un especialista.
          {' '}</div>
        </aside>

        <div id="simResults" className="xl:col-span-8 space-y-4">
          <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-3 flex flex-wrap items-center gap-3">
            <div className="flex flex-wrap items-center gap-1.5"><span className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mr-1">Magnitud</span>{' '}
              <button type="button" className="filter-btn" data-unit="vel">Velocidad · mm/s</button>
              <button type="button" className="filter-btn" data-unit="acc">Aceleración · g</button>
              <button type="button" className="filter-btn" data-unit="disp">Desplazamiento · µm</button></div>
            <div className="flex flex-wrap items-center gap-1.5"><span className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mr-1">Frecuencia</span>{' '}
              <button type="button" className="filter-btn" data-freq="cpm">CPM</button>
              <button type="button" className="filter-btn" data-freq="hz">Hz</button></div>
            <p className="text-xs text-gray-600 dark:text-gray-400 ml-auto">Referencia didáctica: 10 mm/s por unidad relativa.</p>
          </div>
          <div id="kpiGrid" className="grid grid-cols-2 sm:grid-cols-4 2xl:grid-cols-7 gap-2.5"></div>

          <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4">
            <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-gray-200 dark:border-gray-800">
              <div>
                <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">Espectro de vibración</h2>
                <p id="spectrumSubtitle" className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">Comparación máquina sana vs falla seleccionada.</p>
              </div>
              <span id="simStatusBadge" className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 dark:bg-blue-400/10 border border-blue-200 dark:border-blue-400/30 px-2.5 py-1 text-xs font-semibold text-blue-700 dark:text-blue-400">
                <i className="fa-solid fa-circle-info" aria-hidden="true"></i> Desbalance · típico
              {' '}</span>{' '}
            </div>
            <div className="chart-box mt-3">
              <canvas id="spectrumChart" aria-label="Espectro de vibración simulado"></canvas>
            </div>
          </div>

          <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4">
            <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-gray-200 dark:border-gray-800">
              <div>
                <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">Forma de onda</h2>
                <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">Señal en el tiempo: suma de las componentes del espectro en la magnitud seleccionada.</p>
              </div>
              <span id="waveLabel" className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 dark:bg-sky-400/10 border border-sky-200 dark:border-sky-400/30 px-2.5 py-1 text-xs font-semibold text-sky-700 dark:text-sky-400"></span>{' '}
            </div>
            <div className="chart-box mt-3">
              <canvas id="waveformChart" aria-label="Forma de onda simulada"></canvas>
            </div>
          </div>
          <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4">
            <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-gray-200 dark:border-gray-800">
              <div>
                <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">Órbita del eje</h2>
                <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">Trayectoria del centro del eje con dos sondas a 90°. La forma depende de la falla y de la máquina.</p>
              </div>
              <button type="button" id="orbitSearch" className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium px-3 py-1.5 shadow-xs transition"><i className="fa-solid fa-book-open" aria-hidden="true"></i> Ver ficha completa</button>
            </div>
            <div className="mt-3 grid lg:grid-cols-5 gap-4">
              <div className="lg:col-span-3 chart-box">
                <canvas id="orbitChart" aria-label="Órbita simulada del eje"></canvas>
              </div>
              <div className="lg:col-span-2 space-y-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">Forma</p>
                  <p id="orbitShape" className="text-sm font-semibold text-gray-900 dark:text-gray-50 mt-0.5">—</p>
                  <p id="orbitDesc" className="text-xs text-gray-700 dark:text-gray-300 leading-relaxed mt-1"></p>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">Máquinas donde se aplica</p>
                  <div id="orbitMachines" className="mt-1.5 flex flex-wrap gap-1.5"></div>
                </div>
              </div>
            </div>
          </div>
          <div id="envelopeCard" className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 hidden">
            <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-gray-200 dark:border-gray-800">
              <div>
                <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">Espectro de envolvente</h2>
                <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">Demodulación de impactos: la vista más sensible para rodamientos.</p>
              </div>
              <span id="envFaultLabel" className="inline-flex items-center gap-1.5 rounded-full bg-purple-50 dark:bg-purple-400/10 border border-purple-200 dark:border-purple-400/30 px-2.5 py-1 text-xs font-semibold text-purple-700 dark:text-purple-400">
                <i className="fa-solid fa-circle-nodes" aria-hidden="true"></i> Rodamiento
              {' '}</span>{' '}
            </div>
            <div className="chart-box mt-3">
              <canvas id="envelopeChart" aria-label="Espectro de envolvente simulado"></canvas>
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-gray-200 dark:border-gray-800">
                <h3 className="text-xs font-semibold text-gray-900 dark:text-gray-50">Picos esperados</h3>
                <span className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">Ordenadas por amplitud</span>{' '}
              </div>
              <div className="overflow-x-auto mt-2">
                <table className="w-full text-left text-xs">
                  <thead className="text-xs uppercase tracking-wider text-gray-600 dark:text-gray-400 border-b border-gray-200 dark:border-gray-800">
                    <tr><th id="peakFreqHead" className="py-2 pr-2">Hz</th><th className="py-2 pr-2">Orden</th><th id="peakAmpHead" className="py-2 pr-2">Amplitud</th><th className="py-2">Componente</th></tr>
                  </thead>
                  <tbody id="peakList" className="divide-y divide-gray-200 dark:divide-gray-800"></tbody>
                </table>
              </div>
            </div>

            <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4">
              <div className="flex items-center gap-2 pb-3 border-b border-gray-200 dark:border-gray-800">
                <span className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-400/10 border border-emerald-200 dark:border-emerald-400/30 text-emerald-700 dark:text-emerald-400 flex items-center justify-center text-xs"><i className="fa-solid fa-stethoscope" aria-hidden="true"></i></span>{' '}
                <div>
                  <h3 className="text-xs font-semibold text-gray-900 dark:text-gray-50">Lectura del caso</h3>
                  <p className="text-xs text-gray-600 dark:text-gray-400">Firma, variante y acción sugerida.</p>
                </div>
              </div>
              <div id="faultCase" className="mt-3 space-y-3"></div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

export function Catalogo() {
  return (
    <>
      <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">Catálogo de fallas típicas y atípicas</h2>
            <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">Firmas, variantes y acciones para la ruta de monitoreo. Pulsa una ficha para simularla.</p>
          </div>
          <div className="w-full sm:w-72">
            <label htmlFor="catalogSearch" className="sr-only">Buscar en el catálogo</label>
            <div className="relative">
              <i className="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-gray-600 dark:text-gray-400 text-xs" aria-hidden="true"></i>{' '}
              <input id="catalogSearch" type="search" placeholder="Buscar falla, síntoma o acción…" className="w-full bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 rounded-lg pl-8 pr-3 py-2 text-xs text-gray-900 dark:text-gray-50 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-hidden focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20" />
            </div>
          </div>
        </div>
        <div id="catalogFilters" className="mt-3 flex flex-wrap gap-1.5"></div>
      </div>

      <div id="faultCatalog" className="grid md:grid-cols-2 xl:grid-cols-3 gap-4"></div>
      <div id="catalogEmpty" className="hidden rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-8 text-center">
        <i className="fa-solid fa-magnifying-glass text-2xl text-gray-400 dark:text-gray-600" aria-hidden="true"></i>{' '}
        <p className="text-sm font-semibold text-gray-700 dark:text-gray-300 mt-3">Sin coincidencias</p>
        <p className="text-xs text-gray-600 dark:text-gray-400 mt-1">Prueba con otra palabra o cambia el filtro de categoría.</p>
      </div>
    </>
  );
}
