# Laboratorio de Impacto de la IA Educativa

Calculadora interactiva en español, inglés y portugués para comparar el impacto en el aprendizaje y el costo por estudiante de intervenciones de IA en educación, y para calcular hasta qué costo una intervención sigue siendo mejor compra que una alternativa.

Página: `artifacts/calculator/index.html` (en GitHub Pages, https://cristobalcobo-tool.github.io/eduAI/artifacts/calculator/).

## Secciones

1. **Decidir**: compara dos intervenciones evaluadas con ensayos aleatorizados, con sus cautelas.
2. **Lecciones para implementar**: empieza con un mapa de calor que ordena nueve factores de menos a más críticos según estudios rigurosos de 2025 y 2026 verificados por tres codificadores independientes (ver `data/verificacion_mapa/README.md`), con un resumen al pasar el cursor y los estudios de cada factor al tocarlo; luego ocho lecciones con evidencia causal, descriptiva y de guías, y un explorador de 109 ensayos de nivel 1 por dimensión. Cada sección tiene un botón que arma un PDF de 1 o 2 páginas con lo que el lector está consultando (un tema, las 8 lecciones o los estudios de su búsqueda), en lenguaje simple y con las fuentes al pie. El PDF se genera en el navegador con jsPDF 2.5.1 (cdnjs). Incluye además un enlace al resumen ejecutivo en PDF.
3. **Probar supuestos**: cambia ganancias y costos, o arrastra los puntos en el mapa; los estudios con valores parecidos se iluminan.
4. **Anexo técnico** (al final de la página): calculadora avanzada; datos y gráficos (lote 1 y AI Skill Atlas); fuentes y método.

## Origen de los datos

| Archivo | Contenido | Estado |
|---|---|---|
| `data/evidencia_es.txt`, `data/evidencia_en.txt` | Tabla de la herramienta `compare_studies` del conector EvidencIA para 8 estudios | Copia del 18 nov 2026; las filas no cambiaron respecto del 11 nov |
| `data/panorama_es.txt`, `data/panorama_en.txt` | Texto de la herramienta `evidence_overview` del conector EvidencIA | Copia del 18 nov 2026 (actualizada) |
| `data/estudios.json`, `data/resultados.json` | Lote 1: 9 estudios extraídos de las publicaciones originales y de Stanford SCALE, cotejados con las fichas de EvidencIA | Cada registro dice si está verificado o es provisional |
| `data/escenario.json` | Escenario ilustrativo de la calculadora: 0,125 DE de Burneo et al. (2026) y tres supuestos hipotéticos | Ilustrativo |
| `data/fuentes.json`, `data/simulador.json` | Registro de fuentes (EvidencIA, Stanford SCALE, AI and Human Skill Atlas y Consensus) y selección de estudios del simulador | Consensus agregado al registro el 19 nov 2026; actualizado el 20 nov 2026 tras la verificación del mapa |
| `data/contexto.json` | Intensidad, uso, apoyo humano, infraestructura y qué explica el resultado de cada estudio del simulador, resumidos de las fichas de EvidencIA | Resumen del 11 nov 2026 |
| `data/estandarizacion.json` | Para cada estudio de la tabla de costos de EvidencIA: si su efecto se calculó con la regla común (coeficiente dividido por la DE del grupo de control) o se tomó del paper, según la ficha `view_study` | Consulta del 12 nov 2026 |
| `data/estudiosElementos.json` | 109 ensayos verificados de nivel 1 de EvidencIA (110 registros: un ensayo tiene dos brazos), con cómo se hizo cada dimensión (docentes, infraestructura, lugar, dosis, diseño, pedagogía, equidad, privacidad, costo) y su página, más una frase en lenguaje simple sobre qué enseña cada estudio (campo `aprendizaje`, escrita por Claude a partir del registro); alimenta el explorador y los PDF de la pestaña Lecciones | Extraído por Claude con agentes auxiliares (12 nov 2026; 5 ensayos nuevos el 18 nov 2026, 2 el 24 nov 2026 y 8 el 31 dic 2026) y revisado campo por campo contra su fuente el 18 nov 2026 (los 2 del 24 nov y los 8 del 31 dic, copiados de la ficha de EvidencIA, quedan para revisión humana); null cuando el registro no lo menciona |
| `data/lecciones.json` | Lecciones para implementar tutoría con IA: 8 temas completos, con estudios causales, descriptivos y guías o políticas, destilados por Claude desde EvidencIA | Consulta del 12 nov 2026; conteos actualizados el 18 nov 2026; 15 documentos agregados por EvidencIA el 2 y el 16 nov incorporados el 19 nov 2026 (76 piezas de evidencia); insumos que deben corroborarse localmente |
| `data/mapaFactores.json` | Mapa de factores críticos: 119 metaanálisis, revisiones sistemáticas, ensayos aleatorios y cuasi experimentos sobre IA en educación publicados en 2025 y 2026, de Consensus y de la base verificada de EvidencIA, codificados por factor (crítico, mixto o menos decisivo) con nota en tres idiomas, el texto usado y el acuerdo entre codificadores | Verificado el 20 nov 2026 por tres codificadores independientes con protocolo escrito (kappa 0,935 en inclusión y 0,938 en códigos); 37 estudios con texto completo. Proceso, protocolo y decisiones en `data/verificacion_mapa/` |
| `data/verificacion/verificacion_log.json` | Registro de la segunda revisión del explorador: 90 correcciones (antes y después) y 101 decisiones de criterio anotadas | Revisión de Claude con agentes auxiliares, 18 nov 2026 |
| `resumen/` | Resumen ejecutivo para ministerios e investigación en español, inglés y portugués (PDF y fuente Markdown) | Redactado por Claude el 18 nov 2026 a partir de EvidencIA; las recomendaciones son síntesis propia |
| `data/atlas_estimaciones.json`, `data/atlas_estudios.json` | Copia de la versión 2026-11-11.1 del AI and Human Skill Atlas (repositorio público germanr/ai-skill-atlas, Germán Reyes, Middlebury College): 184 estimaciones de 43 estudios, con las columnas que usa la página | Sin licencia explícita en el repositorio; uso exploratorio con atribución |

Los datos de EvidencIA no se actualizan solos en esta versión. En el panel original de Claude Data se leen en vivo desde el conector `https://mcp.redevidencia.org/mcp`. Para actualizar la copia, vuelve a ejecutar esas dos herramientas con los mismos argumentos y reemplaza los archivos `.txt` (texto plano, para que GitHub Pages no los convierta en páginas).

## Cómo funciona

`app.js` es el mismo código del panel de Claude Data. `dash-static.js` le entrega el objeto `dash` que espera (datos, cálculos y dibujos) leyendo los archivos de `data/`, para que la página funcione en un sitio estático. D3 7.9.0 se carga desde cdnjs.

## Advertencias

* Los efectos de EvidencIA son los que EvidencIA calcula con una regla común y pueden diferir de la cifra del paper.
* Por defecto, el simulador, la pestaña Decidir y la calculadora muestran solo efectos estandarizados con la regla común de EvidencIA. Hoy queda oculto Kestin et al. (2025), cuyo efecto EvidencIA toma del paper porque no hay datos para aplicar la regla, y las cifras del lote 1, tomadas de cada paper. Un interruptor permite verlos, marcados con ⚠.
* Las cifras del AI Skill Atlas son las que registra el Atlas para cada estimación; no se verificó si usan la misma regla de estandarización que EvidencIA. El Atlas no trae costos, así que no entra en la calculadora.
* Cada estudio calculó su costo de forma distinta (total de un piloto, licencias, costo marginal o proyección): úsalos como orden de magnitud.
* Las comparaciones entre estudios de países, edades, materias y duraciones distintas son descriptivas, no causales.
