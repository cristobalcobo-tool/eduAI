/* ============ Fuentes en vivo de EvidencIA: cómo la respuesta se vuelve filas ============ */

const tablaEvidencia = ({ answer }) => {
  const texto = (a) => {
    if (typeof a === 'string') return a;
    if (Array.isArray(a)) return a.map(texto).join('\n');
    if (a && typeof a === 'object') return typeof a.text === 'string' ? a.text : Object.values(a).map(texto).join('\n');
    return '';
  };
  const t = texto(answer);
  const lineas = t.split('\n').filter((l) => l.startsWith('| ['));
  if (!lineas.length) throw new Error(t.slice(0, 400) || 'EvidencIA no devolvió la tabla comparativa');
  const num = (s) => { const m = String(s).replace('−', '-').match(/^[+-]?\d+(?:\.\d+)?/); return m ? Number(m[0]) : null; };
  const rows = lineas.map((l) => {
    const c = l.replace(/^\|\s*/, '').replace(/\s*\|\s*$/, '').split(' | ').map((x) => x.trim());
    const enlace = c[0].match(/\[([^\]]+)\]\(([^)]+)\)/) || [];
    const id = (c[0].match(/id: ([^;)]+)/) || [])[1] || '';
    const n = (c[0].match(/n = ([\d.,]+)/) || [])[1];
    const ic = (c[1] || '').match(/\[(-?[\d.]+); (-?[\d.]+)\]/);
    const costo = /^\d+(\.\d+)?$/.test(c[6] || '') ? Number(c[6]) : null;
    const por = (c[7] || '').match(/^(\d+(?:\.\d+)?)(?: \((.+)\))?$/);
    return {
      id: id.trim(), estudio: enlace[1] || c[0], enlace: enlace[2] || '',
      n: n ? Number(n.replace(/[.,]/g, '')) : null,
      noGenerativa: /no IA generativa|not generative AI/.test(c[0]),
      efecto: num(c[1]), icInf: ic ? Number(ic[1]) : null, icSup: ic ? Number(ic[2]) : null,
      efectoTexto: c[1] || '', queMidio: c[2] || '', nivel: num(c[3]), nivelTexto: c[3] || '',
      fuenteEfecto: c[4] || '', medicion: c[5] || '', costo, costoTexto: c[6] || '',
      dePor100: por ? Number(por[1]) : null, basePor100: por && por[2] ? por[2] : '',
      independencia: c[8] || '', riesgoAlto: c[9] || '',
    };
  });
  return { rows, columns: ['id', 'estudio', 'enlace', 'n', 'noGenerativa', 'efecto', 'icInf', 'icSup', 'efectoTexto', 'queMidio', 'nivel', 'nivelTexto', 'fuenteEfecto', 'medicion', 'costo', 'costoTexto', 'dePor100', 'basePor100', 'independencia', 'riesgoAlto'] };
};
dash.loader('evidencia_es', { description: 'Lee la tabla Markdown de compare_studies y devuelve una fila por estudio, sin cambiar cifras.', fn: tablaEvidencia });
dash.loader('evidencia_en', { description: 'Reads the compare_studies Markdown table and returns one row per study, without changing any figure.', fn: tablaEvidencia });

const lineasPanorama = ({ answer }) => {
  const texto = (a) => {
    if (typeof a === 'string') return a;
    if (Array.isArray(a)) return a.map(texto).join('\n');
    if (a && typeof a === 'object') return typeof a.text === 'string' ? a.text : Object.values(a).map(texto).join('\n');
    return '';
  };
  const t = texto(answer);
  const corte = t.search(/\n(Para escribir la respuesta|Writing the answer)/);
  const cuerpo = (corte > 0 ? t.slice(0, corte) : t).split('\n').map((l) => l.trim()).filter((l) => l && !/^\((Answer|EvidencIA notes)/.test(l));
  if (!cuerpo.length) throw new Error(t.slice(0, 300) || 'EvidencIA no devolvió el panorama');
  return { rows: cuerpo.map((linea, i) => ({ orden: i + 1, linea })), columns: ['orden', 'linea'] };
};
dash.loader('panorama_es', { description: 'Divide en líneas el texto de evidence_overview, sin las notas de redacción del final.', fn: lineasPanorama });
dash.loader('panorama_en', { description: 'Splits the evidence_overview text into lines, dropping the writing notes at the end.', fn: lineasPanorama });

/* ===================== Cálculos declarados ===================== */

dash.calc('resumen', {
  inputs: ['estudios', 'resultados'],
  title: 'Resumen de disponibilidad de evidencia (lote 1)',
  description: 'Conteos de estudios por verificación y por disponibilidad de efecto en DE y de costo por estudiante.',
  fn: (estudios, resultados) => {
    const individuales = estudios.filter((e) => !String(e.nivelEvidencia).startsWith('Nivel 3'));
    const conDE = new Set(resultados.filter((r) => r.unidad === 'DE').map((r) => r.estudio));
    const conCosto = individuales.filter((e) => typeof e.costoPorEstudiante === 'number');
    return [{
      nEstudios: estudios.length, nIndividuales: individuales.length, nSintesis: estudios.length - individuales.length,
      nVerificados: estudios.filter((e) => e.verificacion === 'Verificado').length,
      nProvisionales: estudios.filter((e) => e.verificacion === 'Provisional').length,
      nConDE: individuales.filter((e) => conDE.has(e.id)).length, nConCosto: conCosto.length,
      nAmbos: conCosto.filter((e) => conDE.has(e.id)).length,
    }];
  },
});

dash.calc('efectosIC', {
  inputs: ['resultados', 'estudios'],
  title: 'Efectos en DE con intervalo al 95% (lote 1)',
  description: 'Resultados en desviaciones estándar; intervalo = efecto ± 1,96 × EE cuando el estudio reporta el error estándar.',
  fn: (resultados, estudios) => {
    const porId = new Map(estudios.map((e) => [e.id, e]));
    return resultados.filter((r) => r.unidad === 'DE' || r.unidad === 'DE (agrupado)').map((r) => {
      const e = porId.get(r.estudio) || {};
      const tieneEE = typeof r.ee === 'number';
      return {
        id: r.id, estudio: r.estudio, etiqueta: String(e.autores || '').split(',')[0] + ' (' + e.anio + ')',
        efecto: r.efecto, ee: tieneEE ? r.ee : null,
        icInf: tieneEE ? Math.round((r.efecto - 1.96 * r.ee) * 1000) / 1000 : null,
        icSup: tieneEE ? Math.round((r.efecto + 1.96 * r.ee) * 1000) / 1000 : null,
        agrupado: r.unidad === 'DE (agrupado)', verificacion: r.verificacion,
        costoPorEstudiante: typeof e.costoPorEstudiante === 'number' ? e.costoPorEstudiante : null,
      };
    });
  },
});

dash.calc('cobertura', {
  inputs: ['estudios'],
  title: 'Estudios individuales por país (lote 1)',
  description: 'Número de estudios de nivel 1 o 2 por país.',
  fn: (estudios) => {
    const m = new Map();
    estudios.filter((e) => !String(e.nivelEvidencia).startsWith('Nivel 3')).forEach((e) => m.set(e.pais, (m.get(e.pais) || 0) + 1));
    return Array.from(m, ([pais, n]) => ({ pais, n })).sort((a, b) => b.n - a.n);
  },
});

dash.calc('mapeo', {
  inputs: ['estudios', 'atlas_estudios'],
  title: 'Mapeo entre EvidencIA, Stanford SCALE y AI Skill Atlas',
  description: 'Un registro canónico por estudio con su presencia en cada fuente (códigos). Atlas: el estudio figura si su clave atlasKey está en la lista de estudios del Atlas.',
  fn: (estudios, atlasEst) => estudios.map((e) => {
    const nAt = (atlasEst.find((p) => p.paper_key === e.atlasKey) || {}).n_estimates;
    const atlas = e.atlasKey && nAt != null ? 'incluido' : 'no_figura';
    const ev = String(e.enEvidencia || ''), sc = String(e.enScale || '');
    const evidencia = ev.startsWith('Sí') ? 'confirmado' : 'no_verificado';
    const scale = sc.startsWith('Incluido') ? 'revision' : sc.startsWith('Solo en el repositorio') ? 'repositorio' : 'no_verificado';
    const categoria = evidencia === 'confirmado' ? (scale === 'revision' ? 'ambas_revision' : scale === 'repositorio' ? 'evidencia_repo' : 'solo_evidencia') : (scale === 'revision' ? 'solo_scale' : 'sin_confirmar');
    return { id: e.id, estudio: String(e.autores).split(',')[0] + ' (' + e.anio + ')', evidencia, scale, atlas, atlasN: nAt != null ? nAt : null, categoria };
  }),
});

dash.calc('brechas', {
  inputs: ['estudios', 'resultados'],
  title: 'Brechas de investigación en el lote 1',
  description: 'Conteo de estudios individuales que presentan cada brecha (por código).',
  fn: (estudios, resultados) => {
    const ind = estudios.filter((e) => !String(e.nivelEvidencia).startsWith('Nivel 3'));
    const N = ind.length;
    const res = (id) => resultados.filter((r) => r.estudio === id);
    const lista = (arr) => arr.map((e) => String(e.autores).split(',')[0] + ' ' + e.anio).join('; ');
    const g = (clave, arr) => ({ clave, nEstudios: arr.length, nBase: N, lista: lista(arr) });
    return [
      g('sinCosto', ind.filter((e) => typeof e.costoPorEstudiante !== 'number')),
      g('sinDiferido', ind.filter((e) => !res(e.id).some((r) => r.diferido === 'Sí'))),
      g('sinIndep', ind.filter((e) => !res(e.id).some((r) => String(r.sinIA).startsWith('Sí')))),
      g('sinDE', ind.filter((e) => !res(e.id).some((r) => r.unidad === 'DE'))),
      g('compActiva', ind.filter((e) => e.tipoComparacion === 'Otra intervención sin IA')),
      g('latam', ind.filter((e) => e.region === 'América Latina y el Caribe')),
      g('primaria', ind.filter((e) => /Primaria/.test(e.nivelEducativo))),
      g('provisional', ind.filter((e) => e.verificacion !== 'Verificado')),
    ];
  },
});

dash.calc('atlasResumen', {
  inputs: ['atlas_estimaciones', 'atlas_estudios'],
  title: 'Resumen del AI and Human Skill Atlas (versión 2026-11-11.1)',
  description: 'Conteos sobre las estimaciones del Atlas: cuántas tienen cifra en DE, son de subgrupos, midieron con IA disponible, son diferidas, vienen de diseños observacionales o no tienen revisión de procedencia.',
  fn: (est, papers) => {
    const N = est.length, P = papers.length;
    const c = (f) => est.filter(f).length;
    return [
      { clave: 'estudios', n: P, base: P },
      { clave: 'estimaciones', n: N, base: N },
      { clave: 'conDE', n: c((r) => typeof r.effect_size_sd === 'number'), base: N },
      { clave: 'subgrupos', n: c((r) => r.is_subgroup), base: N },
      { clave: 'conIA', n: c((r) => r.outcome_with_ai), base: N },
      { clave: 'diferidas', n: c((r) => r.outcome_timing === 'delayed'), base: N },
      { clave: 'observacionales', n: c((r) => r.design_class === 'observational'), base: N },
      { clave: 'compActiva', n: c((r) => r.comparison_type === 'ai_vs_active'), base: N },
      { clave: 'escolar', n: c((r) => ['Elementary', 'Middle school', 'High school'].includes(r.population_category)), base: N },
      { clave: 'sinRevisar', n: c((r) => r.provenance_review_status === 'unreviewed'), base: N },
    ];
  },
});

/* ===================== Idioma ===================== */

let L = 'es';
const SUF = { es: '', en: 'En', pt: 'Pt' };
const tr = (row, f) => (row ? (row[f + SUF[L]] ?? row[f] ?? '') : '');
const D = {
  todos: ['Todos', 'All', 'Todos'], todas: ['Todas', 'All', 'Todas'],
  fuenteEv: ['EvidencIA (confirmado)', 'EvidencIA (confirmed)', 'EvidencIA (confirmado)'],
  fuenteRev: ['SCALE, revisión causal', 'SCALE, causal review', 'SCALE, revisão causal'],
  fuenteRepo: ['SCALE, solo repositorio', 'SCALE, repository only', 'SCALE, só repositório'],
  conCosto: ['Con costo reportado', 'With reported cost', 'Com custo reportado'], sinCosto: ['Sin costo reportado', 'No reported cost', 'Sem custo reportado'],
  deTotal: [(n, t) => n + ' de ' + t + ' registros', (n, t) => n + ' of ' + t + ' records', (n, t) => n + ' de ' + t + ' registros'],
  faltante: ['Faltante', 'Missing', 'Ausente'], fuente: ['Fuente', 'Source', 'Fonte'], abrir: ['Abrir publicación', 'Open publication', 'Abrir publicação'],
  sinIC: ['sin IC', 'no CI', 'sem IC'], noRep: ['No reportado', 'Not reported', 'Não reportado'], noAplica: ['no aplica', 'not applicable', 'não se aplica'],
  DE: ['DE', 'SD', 'DP'], failed: ['No se pudo cargar', 'Could not load', 'Não foi possível carregar'],
  campos: [['Diseño', 'Muestra', 'País y región', 'Nivel y población', 'Intervención', 'Taxonomía', 'Comparación', 'Costo', 'En EvidencIA', 'En Stanford SCALE', 'Limitaciones', 'Extracción'],
    ['Design', 'Sample', 'Country and region', 'Level and population', 'Intervention', 'Taxonomy', 'Comparison', 'Cost', 'In EvidencIA', 'In Stanford SCALE', 'Limitations', 'Extraction'],
    ['Desenho', 'Amostra', 'País e região', 'Nível e população', 'Intervenção', 'Taxonomia', 'Comparação', 'Custo', 'Na EvidencIA', 'No Stanford SCALE', 'Limitações', 'Extração']],
  colsRes: [['Resultado', 'Materia', 'Efecto', 'Unidad', 'EE', 'Seguimiento', 'Sin IA', 'Significancia', 'Ubicación'],
    ['Outcome', 'Subject', 'Effect', 'Unit', 'SE', 'Follow up', 'Without AI', 'Significance', 'Location'],
    ['Resultado', 'Disciplina', 'Efeito', 'Unidade', 'EP', 'Acompanhamento', 'Sem IA', 'Significância', 'Localização']],
  resAprend: ['Resultados de aprendizaje', 'Learning outcomes', 'Resultados de aprendizagem'],
  usuario: ['usuario', 'user', 'usuário'], porEst: ['por estudiante', 'per student', 'por estudante'], fuenteCosto: ['Fuente', 'Source', 'Fonte'], anioPrecios: ['Año de precios', 'Price year', 'Ano dos preços'],
  nRes: [(n) => 'n = ' + n + ' resultados', (n) => 'n = ' + n + ' outcomes', (n) => 'n = ' + n + ' resultados'],
  efecto: ['Efecto', 'Effect', 'Efeito'], ic: ['IC 95%', '95% CI', 'IC 95%'], sinEE: ['Sin error estándar reportado', 'No standard error reported', 'Sem erro padrão reportado'],
  tipo_ia_generativa: ['IA generativa', 'Generative AI', 'IA generativa'], tipo_ia_docentes: ['IA para docentes', 'AI for teachers', 'IA para professores'],
  tipo_ia_adaptativa: ['IA adaptativa, no generativa', 'Adaptive AI, not generative', 'IA adaptativa, não generativa'],
  tipo_sin_ia: ['Sin IA generativa: apoyo humano', 'No generative AI: human support', 'Sem IA generativa: apoio humano'],
  tipo_tutoria: ['Tutoría humana con software adaptativo', 'Human tutoring with adaptive software', 'Tutoria humana com software adaptativo'],
  tipo_sintesis: ['Promedio de una síntesis', 'Synthesis average', 'Média de uma síntese'], tipo_hipotetica: ['Supuesto hipotético', 'Hypothetical assumption', 'Suposição hipotética'],
  sintesis: ['Promedio de 14 ensayos (Burneo et al., 2026)', 'Average of 14 trials (Burneo et al., 2026)', 'Média de 14 ensaios (Burneo et al., 2026)'],
  hipotetica: ['Alternativa hipotética', 'Hypothetical alternative', 'Alternativa hipotética'],
  sinCostoCorto: ['costo no reportado', 'cost not reported', 'custo não reportado'],
  delEstudio: ['Valor del estudio', 'Study value', 'Valor do estudo'], tuSupuesto: ['Tu supuesto', 'Your assumption', 'Sua suposição'],
  hipot: ['Supuesto hipotético', 'Hypothetical assumption', 'Suposição hipotética'], volver: ['volver al valor del estudio', 'back to the study value', 'voltar ao valor do estudo'],
  sinCostoSup: ['El estudio no reporta costo: el control muestra un supuesto tuyo.', 'The study reports no cost: the slider shows your own assumption.', 'O estudo não reporta custo: o controle mostra uma suposição sua.'],
  cargando: ['Cargando datos de EvidencIA…', 'Loading EvidencIA data…', 'Carregando dados da EvidencIA…'],
  midio: ['Qué midió', 'What it measured', 'O que mediu'], nivelEv: ['Nivel EvidencIA', 'EvidencIA level', 'Nível EvidencIA'], baseCosto: ['Base del costo', 'Cost basis', 'Base do custo'],
  verFicha: ['Ver estudio', 'Open study', 'Ver estudo'], textoConector: ['(texto del conector en español)', '', '(texto do conector em espanhol)'],
  por100: ['DE por USD 100', 'SD per USD 100', 'DP por USD 100'], hoy: ['hoy', 'now', 'hoje'], maximo: ['máximo para competir', 'maximum to compete', 'máximo para competir'],
  zonaComp: ['zona en que A rinde igual o más que B', 'zone where A does as well as or better than B', 'zona em que A rende igual ou mais que B'],
  estudiantes: ['estudiantes', 'students', 'estudantes'],
  ojoT: ['Antes de sacar conclusiones', 'Before drawing conclusions', 'Antes de tirar conclusões'],
  ojoMidio: [(a, b) => 'Miden cosas distintas. A: ' + a + '. B: ' + b + '. La misma DE no es la misma ganancia.', (a, b) => 'They measure different things. A: ' + a + '. B: ' + b + '. The same SD is not the same gain.', (a, b) => 'Medem coisas diferentes. A: ' + a + '. B: ' + b + '. O mesmo DP não é o mesmo ganho.'],
  ojoBase: [(a, b) => 'Los costos tienen bases distintas. A: ' + a + '. B: ' + b + '.', (a, b) => 'The costs have different bases. A: ' + a + '. B: ' + b + '.', (a, b) => 'Os custos têm bases diferentes. A: ' + a + '. B: ' + b + '.'],
  ojoRiesgo: [(n, r) => n + ': riesgo de sesgo alto en ' + r + '.', (n, r) => n + ': high risk of bias in ' + r + '.', (n, r) => n + ': risco de viés alto em ' + r + '.'],
  ojoNoGen: [(n) => n + ' no usa IA generativa.', (n) => n + ' does not use generative AI.', (n) => n + ' não usa IA generativa.'],
  ojoSup: ['Hay valores que son supuestos, no datos de un estudio.', 'Some values are assumptions, not study data.', 'Há valores que são suposições, não dados de um estudo.'],
  ojoSint: ['El promedio de una síntesis no es el efecto de un programa concreto.', 'A synthesis average is not the effect of a specific program.', 'A média de uma síntese não é o efeito de um programa específico.'],
  ojoNeg: ['Con una ganancia nula o negativa, dividir efecto por costo no ordena bien las opciones: compara los efectos directamente.', 'With a zero or negative gain, dividing effect by cost does not rank options sensibly: compare the effects directly.', 'Com ganho nulo ou negativo, dividir efeito por custo não ordena bem as opções: compare os efeitos diretamente.'],
  ojoContexto: ['Son estudios de países, edades y duraciones distintas. Que una opción rinda más por dólar allí no garantiza lo mismo en tu contexto.', 'These studies come from different countries, ages and durations. An option doing better per dollar there does not guarantee the same in your context.', 'São estudos de países, idades e durações diferentes. Uma opção render mais por dólar lá não garante o mesmo no seu contexto.'],
  verdNoInterp: ['Con estos valores el cociente no se interpreta. Ajusta las ganancias a valores positivos para comparar costo efectividad.', 'With these values the ratio cannot be interpreted. Set positive gains to compare cost effectiveness.', 'Com estes valores a razão não se interpreta. Ajuste os ganhos para valores positivos para comparar custo efetividade.'],
  verd: [
    (a, b, ea, eb, mejor, veces, th, ca) => [['Por cada USD 100, ', null], [a, 'b'], [' produce ', null], [ea, 'b'], [' DE y ', null], [b, 'b'], [' produce ', null], [eb, 'b'], [' DE. ', null], [mejor === 'a' ? 'A' : 'B', 'b'], [' compra ' + veces + ' veces más aprendizaje por dólar. ', null], ...(th ? [['Para igualar a B, A tendría que costar como máximo ', null], [th, 'b'], [' por estudiante (hoy: ' + ca + ').', null]] : [])],
    (a, b, ea, eb, mejor, veces, th, ca) => [['For every USD 100, ', null], [a, 'b'], [' produces ', null], [ea, 'b'], [' SD and ', null], [b, 'b'], [' produces ', null], [eb, 'b'], [' SD. ', null], [mejor === 'a' ? 'A' : 'B', 'b'], [' buys ' + veces + ' times more learning per dollar. ', null], ...(th ? [['To match B, A would have to cost at most ', null], [th, 'b'], [' per student (now: ' + ca + ').', null]] : [])],
    (a, b, ea, eb, mejor, veces, th, ca) => [['A cada USD 100, ', null], [a, 'b'], [' produz ', null], [ea, 'b'], [' DP e ', null], [b, 'b'], [' produz ', null], [eb, 'b'], [' DP. ', null], [mejor === 'a' ? 'A' : 'B', 'b'], [' compra ' + veces + ' vezes mais aprendizado por dólar. ', null], ...(th ? [['Para igualar B, A teria de custar no máximo ', null], [th, 'b'], [' por estudante (hoje: ' + ca + ').', null]] : [])],
  ],
  escA: ['Escenario ilustrativo (ganancia de síntesis y costo hipotético)', 'Illustrative scenario (synthesis gain and hypothetical cost)', 'Cenário ilustrativo (ganho de síntese e custo hipotético)'],
  escB: ['Escenario ilustrativo (valores hipotéticos)', 'Illustrative scenario (hypothetical values)', 'Cenário ilustrativo (valores hipotéticos)'],
  usuarioB: ['Valores definidos por mí (supuestos)', 'Values I define (assumptions)', 'Valores definidos por mim (suposições)'],
  grpLote: ['Lote 1 (publicaciones originales)', 'Batch 1 (original publications)', 'Lote 1 (publicações originais)'], grpEv: ['EvidencIA (copia del 18 nov 2026)', 'EvidencIA (copy of 18 Nov 2026)', 'EvidencIA (cópia de 18 nov 2026)'],
  st_Verificado: ['Extraído y verificado', 'Extracted and verified', 'Extraído e verificado'], st_Provisional: ['Extraído, provisional', 'Extracted, provisional', 'Extraído, provisório'],
  st_EvidencIA: ['EvidencIA (núcleo verificado)', 'EvidencIA (verified core)', 'EvidencIA (núcleo verificado)'],
  st_IlusGain: ['Síntesis (agrupado), ilustrativo', 'Synthesis (pooled), illustrative', 'Síntese (agrupado), ilustrativo'], st_Ilus: ['Hipotético, ilustrativo', 'Hypothetical, illustrative', 'Hipotético, ilustrativo'],
  st_Usuario: ['Supuesto del usuario', 'User assumption', 'Suposição do usuário'], st_Faltante: ['Faltante: ingresa un supuesto explícito', 'Missing: enter an explicit assumption', 'Ausente: insira uma suposição explícita'],
  tg_incompleto: ['incompleto', 'incomplete', 'incompleto'], tg_ilustrativo: ['ilustrativo', 'illustrative', 'ilustrativo'], tg_supuestos: ['escenario con supuestos', 'scenario with assumptions', 'cenário com suposições'],
  tg_provisional: ['empírico provisional', 'empirical, provisional', 'empírico provisório'], tg_verificado: ['empírico verificado', 'empirical, verified', 'empírico verificado'],
  noInterp: ['No interpretable', 'Not interpretable', 'Não interpretável'], noDef: ['No definido', 'Not defined', 'Não definido'], si: ['Sí', 'Yes', 'Sim'], no: ['No', 'No', 'Não'],
  fGainA: ['Falta la ganancia de la IA.', 'The AI gain is missing.', 'Falta o ganho da IA.'], fCostA: ['Falta el costo de la IA: el estudio no lo reporta. Ingresa un supuesto explícito.', 'The AI cost is missing: the study does not report it. Enter an explicit assumption.', 'Falta o custo da IA: o estudo não o reporta. Insira uma suposição explícita.'],
  fGainB: ['Falta la ganancia del comparador.', 'The comparator gain is missing.', 'Falta o ganho do comparador.'], fCostB: ['Falta el costo del comparador: ingresa un supuesto explícito.', 'The comparator cost is missing: enter an explicit assumption.', 'Falta o custo do comparador: insira uma suposição explícita.'],
  costoCero: ['Los costos deben ser mayores que cero.', 'Costs must be greater than zero.', 'Os custos devem ser maiores que zero.'],
  ilusNota: ['Resultado ilustrativo: combina una estimación agrupada con supuestos hipotéticos. No es una conclusión empírica.', 'Illustrative result: it combines a pooled estimate with hypothetical assumptions. It is not an empirical conclusion.', 'Resultado ilustrativo: combina uma estimativa agrupada com suposições hipotéticas. Não é uma conclusão empírica.'],
  completa: ['Completa los cuatro valores con costos mayores que cero para ver el gráfico.', 'Fill in all four values with costs above zero to see the chart.', 'Preencha os quatro valores com custos maiores que zero para ver o gráfico.'],
  iaA: ['IA (A)', 'AI (A)', 'IA (A)'], compB: ['Comparador (B)', 'Comparator (B)', 'Comparador (B)'],
  ejeCosto: ['Costo de la IA por estudiante (USD)', 'AI cost per student (USD)', 'Custo da IA por estudante (USD)'], ejeCostoC: ['Costo por estudiante (USD)', 'Cost per student (USD)', 'Custo por estudante (USD)'],
  ejeGan: ['Ganancia (DE)', 'Gain (SD)', 'Ganho (DP)'], equilibrio: ['Equilibrio', 'Break even', 'Equilíbrio'], costoActual: ['Costo actual', 'Current cost', 'Custo atual'],
  ganComp: ['Ganancia del comparador (DE)', 'Comparator gain (SD)', 'Ganho do comparador (DP)'], ganIA: ['Ganancia IA (DE)', 'AI gain (SD)', 'Ganho IA (DP)'],
  sinIntervalo: ['La ganancia seleccionada no tiene intervalo reportado (o es un supuesto): no hay intervalo estadístico.', 'The selected gain has no reported interval (or is an assumption): no statistical interval.', 'O ganho selecionado não tem intervalo reportado (ou é uma suposição): não há intervalo estatístico.'],
  eGan: ['Ganancia IA (IC 95%)', 'AI gain (95% CI)', 'Ganho IA (IC 95%)'], eTh: ['Costo máximo competitivo según IC', 'Maximum competitive cost by CI', 'Custo máximo competitivo segundo IC'],
  eCosto: [(p) => 'DE por USD 100 de la IA con costo ± ' + p + '%', (p) => 'AI SD per USD 100 with cost ± ' + p + '%', (p) => 'DP por USD 100 da IA com custo ± ' + p + '%'],
  esc: ['escenario, no estadístico', 'scenario, not statistical', 'cenário, não estatístico'], est: ['estadístico', 'statistical', 'estatístico'],
  bajo: ['Bajo', 'Low', 'Baixo'], central: ['central', 'central', 'central'], alto: ['alto', 'high', 'alto'],
  tn: [['Ganancia IA', 'Costo IA', 'Ganancia comparador', 'Costo comparador'], ['AI gain', 'AI cost', 'Comparator gain', 'Comparator cost'], ['Ganho IA', 'Custo IA', 'Ganho comparador', 'Custo comparador']],
  base: ['Base', 'Base', 'Base'],
  costosFijos: ['costos fijos', 'fixed costs', 'custos fixos'], costosVar: ['costos variables', 'variable costs', 'custos variáveis'], costoTot: ['costo total proyectado', 'projected total cost', 'custo total projetado'], costoPE: ['costo por estudiante proyectado', 'projected cost per student', 'custo por estudante projetado'],
  presCols: [['Opción', 'Estudiantes atendidos', 'Gasto total', 'Presupuesto restante', 'Cobertura', 'DE por USD 100'], ['Option', 'Students served', 'Total spend', 'Remaining budget', 'Coverage', 'SD per USD 100'], ['Opção', 'Estudantes atendidos', 'Gasto total', 'Orçamento restante', 'Cobertura', 'DP por USD 100']],
  presIA: ['IA', 'AI', 'IA'], presComp: ['Comparador', 'Comparator', 'Comparador'], presFalta: ['Ingresa costo mayor que cero, presupuesto y población.', 'Enter a cost above zero, a budget and a population.', 'Insira custo maior que zero, orçamento e população.'],
  presUmbral: ['Costo máximo competitivo de la IA frente al comparador: ', 'Maximum competitive AI cost versus the comparator: ', 'Custo máximo competitivo da IA frente ao comparador: '], presSup: ['. Todos los valores son supuestos del usuario.', '. All values are user assumptions.', '. Todos os valores são suposições do usuário.'],
  br_sinCosto: ['Sin costo por estudiante reportado', 'No reported cost per student', 'Sem custo por estudante reportado'],
  br_sinDiferido: ['Sin resultado medido después de terminar el acceso', 'No outcome measured after access ended', 'Sem resultado medido depois do fim do acesso'],
  br_sinIndep: ['Sin prueba declarada como tomada sin IA', 'No test declared as taken without AI', 'Sem teste declarado como feito sem IA'],
  br_sinDE: ['Sin efecto en desviaciones estándar', 'No effect in standard deviations', 'Sem efeito em desvios padrão'],
  br_compActiva: ['Comparan IA contra otra intervención activa sin IA (la comparación más útil para invertir)', 'Compare AI against another active non AI intervention (the most useful comparison for investment)', 'Comparam IA com outra intervenção ativa sem IA (a comparação mais útil para investir)'],
  br_latam: ['Evaluaciones en América Latina y el Caribe en el lote (EvidencIA tiene 17 en su núcleo verificado)', 'Evaluations in Latin America and the Caribbean in the batch (EvidencIA has 17 in its verified core)', 'Avaliações na América Latina e Caribe no lote (a EvidencIA tem 17 no núcleo verificado)'],
  br_primaria: ['Estudios que incluyen educación primaria', 'Studies that include primary education', 'Estudos que incluem os anos iniciais do fundamental'],
  br_provisional: ['Registros aún provisionales', 'Records still provisional', 'Registros ainda provisórios'],
  ev_confirmado: ['Confirmado', 'Confirmed', 'Confirmado'], ev_no_verificado: ['No verificado', 'Not verified', 'Não verificado'],
  sc_revision: ['En revisión causal', 'In causal review', 'Em revisão causal'], sc_repositorio: ['Solo repositorio', 'Repository only', 'Só repositório'], sc_no_verificado: ['No verificado', 'Not verified', 'Não verificado'],
  cat_ambas_revision: ['En ambas fuentes (revisión SCALE)', 'In both sources (SCALE review)', 'Em ambas as fontes (revisão SCALE)'],
  cat_evidencia_repo: ['EvidencIA y repositorio SCALE', 'EvidencIA and SCALE repository', 'EvidencIA e repositório SCALE'],
  cat_solo_evidencia: ['Solo EvidencIA', 'EvidencIA only', 'Só EvidencIA'], cat_solo_scale: ['Solo SCALE', 'SCALE only', 'Só SCALE'], cat_sin_confirmar: ['Sin confirmar', 'Unconfirmed', 'Sem confirmar'],
  totalSinDup: ['Total sin duplicar', 'Total without duplicates', 'Total sem duplicar'],
  cercaT: [(l) => 'Estudios con resultados parecidos: ' + l, (l) => 'Studies with similar results: ' + l, (l) => 'Estudos com resultados parecidos: ' + l],
  cercaNada: ['Ningún estudio de la lista tiene valores parecidos: estos valores no tienen respaldo en la evidencia del simulador.', 'No study in the list has similar values: these values are not backed by the simulator\'s evidence.', 'Nenhum estudo da lista tem valores parecidos: estes valores não têm respaldo na evidência do simulador.'],
  cercaRegla: ['(±0,06 DE y costo entre la mitad y el doble)', '(±0.06 SD and cost between half and double)', '(±0,06 DP e custo entre a metade e o dobro)'],
  cercaTag: ['cerca', 'close', 'perto'],
  pct: [(n) => '≈ del puesto 50 al ' + n + ' de 100*', (n) => '≈ from rank 50 to ' + n + ' out of 100*', (n) => '≈ da posição 50 à ' + n + ' de 100*'],
  sinCostoCol: ['sin costo', 'no cost', 'sem custo'], ejeMapaX: ['Costo por estudiante (USD, escala logarítmica)', 'Cost per student (USD, log scale)', 'Custo por estudante (USD, escala logarítmica)'],
  isoB: ['igual rendimiento por dólar que B', 'same learning per dollar as B', 'mesmo rendimento por dólar que B'],
  zonaMejor: ['más aprendizaje por dólar que B', 'more learning per dollar than B', 'mais aprendizado por dólar que B'],
  clicA: ['Clic: usar como A', 'Click: use as A', 'Clique: usar como A'],
  expA: [['ECA', 'ECA (ensayo controlado aleatorizado)'], ['RCT', 'RCT (randomized controlled trial)'], ['ECR', 'ECR (ensaio controlado randomizado)']],
  cl_dosis: ['Intensidad y uso real', 'Intensity and actual use', 'Intensidade e uso real'],
  cl_personas: ['Docentes, apoyo e infraestructura', 'Teachers, support and infrastructure', 'Professores, apoio e infraestrutura'],
  cl_clave: ['Qué explica el resultado', 'What explains the result', 'O que explica o resultado'],
  cl_sup: ['es un promedio o un supuesto: no tiene contexto de implementación.', 'is an average or an assumption: it has no implementation context.', 'é uma média ou uma suposição: não tem contexto de implementação.'],
  cl_fuente: ['Resumido de las fichas de EvidencIA de cada estudio. Sirve para ver si las condiciones se parecen a las tuyas.', 'Summarized from each study\'s EvidencIA record. Use it to judge whether the conditions resemble yours.', 'Resumido das fichas da EvidencIA de cada estudo. Serve para ver se as condições se parecem com as suas.'],
  resumen: [(g, v, a, b) => g + ' compra ' + v + ' veces más aprendizaje por dólar (' + a + ' frente a ' + b + ' DE por USD 100). Pero el costo no lo es todo:', (g, v, a, b) => g + ' buys ' + v + ' times more learning per dollar (' + a + ' versus ' + b + ' SD per USD 100). But cost is not everything:', (g, v, a, b) => g + ' compra ' + v + ' vezes mais aprendizado por dólar (' + a + ' versus ' + b + ' DP por USD 100). Mas o custo não é tudo:'],
  resumenNo: ['Elige A y B para comparar.', 'Pick A and B to compare.', 'Escolha A e B para comparar.'],
  mejorCompra: ['Más aprendizaje por dólar', 'More learning per dollar', 'Mais aprendizagem por dólar'],
  masPorDolar: [(w) => w + ' rinde más aprendizaje por dólar', (w) => w + ' buys more learning per dollar', (w) => w + ' rende mais aprendizado por dólar'],
  detGan: ['Ganancia', 'Gain', 'Ganho'], detCosto: ['Costo por estudiante', 'Cost per student', 'Custo por estudante'],
  verdB: [(th, now) => [['Para igualar a B por dólar, A tendría que costar como máximo ', null], [th, 'b'], [' por estudiante. Hoy cuesta ' + now + '.', null]], (th, now) => [['To match B per dollar, A would have to cost at most ', null], [th, 'b'], [' per student. It costs ' + now + ' now.', null]], (th, now) => [['Para igualar B por dólar, A teria de custar no máximo ', null], [th, 'b'], [' por estudante. Hoje custa ' + now + '.', null]]],
  verdA: [(th, now) => [['A ya rinde más por dólar: podría costar hasta ', null], [th, 'b'], [' por estudiante y seguir igualando a B. Hoy cuesta ' + now + '.', null]], (th, now) => [['A already does better per dollar: it could cost up to ', null], [th, 'b'], [' per student and still match B. It costs ' + now + ' now.', null]], (th, now) => [['A já rende mais por dólar: poderia custar até ', null], [th, 'b'], [' por estudante e continuar igualando B. Hoje custa ' + now + '.', null]]],
  grpIA: ['Con IA', 'With AI', 'Com IA'], grpSinIA: ['Sin IA generativa (referencia)', 'No generative AI (benchmark)', 'Sem IA generativa (referência)'], grpRef: ['Promedio o supuesto', 'Average or assumption', 'Média ou suposição'],
  valoresPropios: ['Valores propios (desde Probar supuestos)', 'My own values (from Try assumptions)', 'Valores próprios (de Testar suposições)'],
  verMasCautelas: [(n) => 'Ver ' + n + ' cautela' + (n > 1 ? 's' : '') + ' más →', (n) => 'See ' + n + ' more caution' + (n > 1 ? 's' : '') + ' →', (n) => 'Ver mais ' + n + ' cuidado' + (n > 1 ? 's' : '') + ' →'],
  masContexto: ['Más contexto: intensidad, uso, docentes e infraestructura', 'More context: intensity, use, teachers and infrastructure', 'Mais contexto: intensidade, uso, professores e infraestrutura'],
  baseNoInd: ['base no indicada en la tabla de EvidencIA', 'basis not stated in the EvidencIA table', 'base não indicada na tabela da EvidencIA'],
  stdOcultos: [(l) => 'Se ocultan: ' + l + '.', (l) => 'Hidden: ' + l + '.', (l) => 'Ocultos: ' + l + '.'],
  stdTodos: ['Todos los efectos usan la misma regla.', 'All effects use the same rule.', 'Todos os efeitos usam a mesma regra.'],
  stdVisibles: [(n) => 'Se muestran todos; ' + n + ' marcados con ⚠ no usan la regla común.', (n) => 'Showing all; ' + n + ' marked ⚠ do not use the common rule.', (n) => 'Mostrando todos; ' + n + ' marcados com ⚠ não usam a regra comum.'],
  stdExc: ['cifra del paper', 'paper figure', 'número do paper'], stdSinRev: ['sin revisar', 'not reviewed', 'sem revisão'],
  stdLote: [(n) => n + ' cifras del lote 1 (tomadas de cada paper)', (n) => n + ' batch 1 figures (taken from each paper)', (n) => n + ' números do lote 1 (tirados de cada paper)'],
  ojoStd: [(n, d) => n + ': ' + d, (n, d) => n + ': ' + d, (n, d) => n + ': ' + d],
  ojoStdGen: [(n) => n + ': la estandarización de este efecto no está revisada aquí; puede no ser comparable.', (n) => n + ': this effect\'s standardization is not reviewed here; it may not be comparable.', (n) => n + ': a padronização deste efeito não foi revisada aqui; pode não ser comparável.'],
  reglaComun: ['Regla común', 'Common rule', 'Regra comum'], reglaExc: ['Cifra del paper', 'Paper figure', 'Número do paper'], reglaSin: ['Sin revisar', 'Not reviewed', 'Sem revisão'],
  cotCoinciden: ['Coinciden (±0,02)', 'Match (±0.02)', 'Coincidem (±0,02)'], cotDifieren: ['Difieren', 'Differ', 'Diferem'], cotUna: ['Una sola cifra', 'Only one figure', 'Um só número'],
  otraUnidad: ['otra unidad', 'other unit', 'outra unidade'], fueraTabla: ['no está en la tabla de costos', 'not in the cost table', 'não está na tabela de custos'],
  at_incluido: [(n) => 'Incluido (' + n + ' estimaciones)', (n) => 'Included (' + n + ' estimates)', (n) => 'Incluído (' + n + ' estimativas)'], at_no_figura: ['No figura', 'Not listed', 'Não consta'],
  atlasConteo: [(e, p, t, s) => 'Se muestran ' + e + ' estimaciones de ' + p + ' estudios (de ' + t + ' en la versión; ' + s + ' sin cifra en DE no se grafican). En negrita, los estudios que también están en este sitio.', (e, p, t, s) => 'Showing ' + e + ' estimates from ' + p + ' studies (of ' + t + ' in the release; ' + s + ' without an SD figure are not plotted). In bold, studies also on this site.', (e, p, t, s) => 'Mostrando ' + e + ' estimativas de ' + p + ' estudos (de ' + t + ' na versão; ' + s + ' sem número em DP não aparecem). Em negrito, os estudos que também estão neste site.'],
  atlasVacio: ['Ninguna estimación cumple estos filtros.', 'No estimate meets these filters.', 'Nenhuma estimativa cumpre estes filtros.'],
  cmp_ai_vs_bau: ['IA frente a práctica habitual', 'AI versus business as usual', 'IA versus prática habitual'], cmp_ai_vs_active: ['IA frente a otra intervención activa', 'AI versus another active intervention', 'IA versus outra intervenção ativa'], cmp_ai_design: ['Dos diseños de IA', 'Two AI designs', 'Dois desenhos de IA'], cmp_ai_bundled: ['IA dentro de un paquete', 'AI within a bundle', 'IA dentro de um pacote'],
  tim_immediate: ['inmediato', 'immediate', 'imediato'], tim_delayed: ['diferido', 'delayed', 'posterior'],
  prov_reviewed: ['procedencia revisada', 'provenance reviewed', 'procedência revisada'], prov_unreviewed: ['procedencia sin revisar', 'provenance unreviewed', 'procedência sem revisão'],
  ejeAtlas: ['Efecto (DE)', 'Effect (SD)', 'Efeito (DP)'],
  ar_estudios: ['Estudios en la versión', 'Studies in the release', 'Estudos na versão'], ar_estimaciones: ['Estimaciones en total', 'Total estimates', 'Estimativas no total'], ar_conDE: ['Con cifra en DE', 'With an SD figure', 'Com número em DP'], ar_subgrupos: ['De subgrupos', 'Subgroup estimates', 'De subgrupos'], ar_conIA: ['Medidas con IA disponible en la prueba', 'Measured with AI available during the test', 'Medidas com IA disponível no teste'], ar_diferidas: ['Medidas diferidas (no inmediatas)', 'Delayed measures (not immediate)', 'Medidas posteriores (não imediatas)'], ar_observacionales: ['De diseños observacionales', 'From observational designs', 'De desenhos observacionais'], ar_compActiva: ['Frente a otra intervención activa', 'Against another active intervention', 'Contra outra intervenção ativa'], ar_escolar: ['En primaria o secundaria', 'In primary or secondary school', 'No fundamental ou médio'], ar_sinRevisar: ['Sin revisión de procedencia', 'Provenance not reviewed', 'Sem revisão de procedência'],
  calcStd: [(n) => '⚠ ' + n + ': este efecto no usa la regla común de estandarización; puede no ser comparable con los demás.', (n) => '⚠ ' + n + ': this effect does not use the common standardization rule; it may not be comparable with the others.', (n) => '⚠ ' + n + ': este efeito não usa a regra comum de padronização; pode não ser comparável com os demais.'],
  costoFalta: ['Costo no reportado', 'Cost not reported', 'Custo não reportado'],
  costoFaltaMover: ['Mueve el control para poner un costo supuesto.', 'Move the slider to set an assumed cost.', 'Mova o controle para definir um custo suposto.'],
  faltaCostoT: [(n) => n + ' no reporta su costo por estudiante. Para comparar, escribe un costo supuesto:', (n) => n + ' does not report its cost per student. To compare, type an assumed cost:', (n) => n + ' não reporta seu custo por estudante. Para comparar, escreva um custo suposto:'],
  usarCosto: ['Comparar con este costo', 'Compare with this cost', 'Comparar com este custo'],
  faltaCostoVer: ['Falta un costo por estudiante para comparar: escribe un supuesto arriba.', 'A cost per student is missing: type an assumption above.', 'Falta um custo por estudante para comparar: escreva uma suposição acima.'],
  costoSupuesto: ['Costo: supuesto tuyo (el estudio no lo reporta)', 'Cost: your assumption (the study does not report it)', 'Custo: suposição sua (o estudo não o reporta)'],
  riesgo0: ['Sin riesgo alto de sesgo', 'No high risk of bias', 'Sem risco alto de viés'],
  riesgoN: [(n, l) => 'Riesgo alto de sesgo en ' + (n === 1 ? '1 aspecto' : n + ' aspectos') + ': ' + l, (n, l) => 'High risk of bias in ' + (n === 1 ? '1 area' : n + ' areas') + ': ' + l, (n, l) => 'Risco alto de viés em ' + (n === 1 ? '1 aspecto' : n + ' aspectos') + ': ' + l],
  evComun: ['EvidencIA con la regla común', 'EvidencIA under the common rule', 'EvidencIA com a regra comum'],
  lecFuerza_consistente: ['Evidencia causal consistente', 'Consistent causal evidence', 'Evidência causal consistente'],
  lecFuerza_moderada: ['Evidencia causal moderada', 'Moderate causal evidence', 'Evidência causal moderada'],
  lecFuerza_parcial: ['Parcial: sobre todo descriptiva', 'Partial: mostly descriptive', 'Parcial: sobretudo descritiva'],
  lecFuerza_guias: ['Solo guías y políticas', 'Guides and policies only', 'Só guias e políticas'],
  lecFuerza_pendiente: ['En preparación', 'In preparation', 'Em preparação'],
  lecAbrir: ['Ver detalle ▾', 'See detail ▾', 'Ver detalhe ▾'], lecCerrar: ['Cerrar', 'Close', 'Fechar'],
  lecTema: [(n) => 'Tema ' + n, (n) => 'Theme ' + n, (n) => 'Tema ' + n],
  lecHacer: ['Qué hacer', 'What to do', 'O que fazer'], lecMedicion: ['Cómo se midió', 'How it was measured', 'Como foi medido'],
  lecNoSabe: ['Lo que no sabemos', 'What we do not know', 'O que não sabemos'],
  lecTier_causal: ['Lo que muestran los estudios causales', 'What causal studies show', 'O que mostram os estudos causais'],
  lecTier_contexto: ['Lo que sugieren los estudios descriptivos (contexto, no prueba de efecto)', 'What descriptive studies suggest (context, not proof of effect)', 'O que sugerem os estudos descritivos (contexto, não prova de efeito)'],
  lecTier_guia: ['Lo que recomiendan guías y políticas (orientación, no evidencia de efecto)', 'What guides and policies recommend (guidance, not evidence of effect)', 'O que recomendam guias e políticas (orientação, não evidência de efeito)'],
  lecTierVacio: ['No encontramos estudios de este tipo para este tema.', 'We found no studies of this kind for this theme.', 'Não encontramos estudos deste tipo para este tema.'],
  lecNivel: [(n) => n === 'pol' ? 'Política o guía oficial' : n === 'atlas' ? 'AI Skill Atlas' : 'Nivel ' + n, (n) => n === 'pol' ? 'Official policy or guide' : n === 'atlas' ? 'AI Skill Atlas' : 'Level ' + n, (n) => n === 'pol' ? 'Política ou guia oficial' : n === 'atlas' ? 'AI Skill Atlas' : 'Nível ' + n],
  lecPendiente: ['Este tema está en preparación. Se completará con la misma búsqueda en las tres fuentes.', 'This theme is in preparation. It will be completed with the same search across the three sources.', 'Este tema está em preparação. Será completado com a mesma busca nas três fontes.'],
  exGrp_personas: ['Docentes y otros adultos', 'Teachers and other adults', 'Docentes e outros adultos'],
  exGrp_infra: ['Infraestructura y lugar', 'Infrastructure and setting', 'Infraestrutura e lugar'],
  exGrp_uso: ['Dosis, uso y diseño', 'Dose, use and design', 'Dose, uso e desenho'],
  exGrp_pedagogia: ['Pedagogía', 'Pedagogy', 'Pedagogia'],
  exGrp_eq: ['Equidad, privacidad y costo', 'Equity, privacy and cost', 'Equidade, privacidade e custo'],
  exEl_docentes: ['Formación y rol docente', 'Teacher training and role', 'Formação e papel docente'],
  exEl_infraestructura: ['Dispositivos y conectividad', 'Devices and connectivity', 'Dispositivos e conectividade'],
  exEl_lugar: ['Dónde y cuándo', 'Where and when', 'Onde e quando'],
  exEl_dosis: ['Dosis y uso real', 'Dose and actual use', 'Dose e uso real'],
  exEl_diseno: ['Cómo funciona la herramienta', 'How the tool works', 'Como a ferramenta funciona'],
  exEl_pedagogia: ['Currículo, estructura y apoyo', 'Curriculum, structure and support', 'Currículo, estrutura e apoio'],
  exEl_equidad: ['Quién ganó más', 'Who gained more', 'Quem ganhou mais'],
  exEl_privacidad: ['Datos y seguridad', 'Data and safety', 'Dados e segurança'],
  exEl_costo: ['Costo', 'Cost', 'Custo'],
  exEl_comparacion: ['Contra qué se comparó', 'Compared with', 'Comparado com'],
  exEl_medicion: ['Cómo se midió', 'How it was measured', 'Como foi medido'],
  exEl_cautelas: ['Cautelas', 'Cautions', 'Cuidados'],
  exDe: [(n, m) => n + ' de ' + m, (n, m) => n + ' of ' + m, (n, m) => n + ' de ' + m],
  pdfSitio: ['Laboratorio de Impacto de la IA Educativa', 'AI Education Impact Lab', 'Laboratório de Impacto da IA Educacional'],
  pdfExtraido: ['Extraído del Laboratorio de Impacto de la IA Educativa', 'Taken from the AI Education Impact Lab', 'Extraído do Laboratório de Impacto da IA Educacional'],
  pdfDescargado: ['Descargado el ', 'Downloaded on ', 'Baixado em '],
  pdfLecTema: [(t) => 'Descargar «' + t + '» en PDF', (t) => 'Download “' + t + '” as PDF', (t) => 'Baixar «' + t + '» em PDF'],
  pdfLecTodo: ['Descargar las 8 lecciones en PDF', 'Download the 8 lessons as PDF', 'Baixar as 8 lições em PDF'],
  pdfLecAyuda: ['Una página con la lección y el primer paso de cada tema. Abre un tema para descargar solo ese, con sus claves y fuentes.', 'One page with the lesson and first step of each theme. Open a theme to download just that one, with its key findings and sources.', 'Uma página com a lição e o primeiro passo de cada tema. Abra um tema para baixar só esse, com suas chaves e fontes.'],
  pdfLecAyudaTema: ['1 o 2 páginas en lenguaje simple: la lección, qué hacer, las claves de los estudios y las fuentes al pie.', '1 or 2 pages in plain language: the lesson, what to do, key findings from the studies and the sources at the foot.', '1 ou 2 páginas em linguagem simples: a lição, o que fazer, as chaves dos estudos e as fontes no rodapé.'],
  pdfExp: ['Descargar esta consulta en PDF', 'Download this query as PDF', 'Baixar esta consulta em PDF'],
  pdfExpAyuda: ['1 o 2 páginas con lo que enseñan los estudios de tu consulta: los que marcaste para comparar o, si no marcas ninguno, los 6 primeros de la lista.', '1 or 2 pages on what the studies in your query teach: the ones you ticked to compare or, if you tick none, the first 6 in the list.', '1 ou 2 páginas com o que ensinam os estudos da sua consulta: os que você marcou para comparar ou, se não marcar nenhum, os 6 primeiros da lista.'],
  pdfGenerando: ['Preparando el PDF…', 'Preparing the PDF…', 'Preparando o PDF…'],
  pdfListo: ['PDF listo.', 'PDF ready.', 'PDF pronto.'],
  pdfAbrir: ['Si la descarga no empezó, ábrelo aquí.', 'If the download did not start, open it here.', 'Se o download não começou, abra o aqui.'],
  pdfError: ['No se pudo generar el PDF en esta vista. Prueba en el sitio público:', 'The PDF could not be generated in this view. Try the public site:', 'Não foi possível gerar o PDF nesta visualização. Tente no site público:'],
  pdfLeccion: ['La lección', 'The lesson', 'A lição'],
  pdfLoQue: ['Lo que muestra la evidencia', 'What the evidence shows', 'O que a evidência mostra'],
  pdfHacer: ['Qué hacer primero', 'What to do first', 'O que fazer primeiro'],
  pdfClaves: ['Claves de los estudios', 'Key findings from the studies', 'Chaves dos estudos'],
  pdfTier_causal: ['Estudio causal', 'Causal study', 'Estudo causal'], pdfTier_contexto: ['Estudio descriptivo', 'Descriptive study', 'Estudo descritivo'], pdfTier_guia: ['Guía o política', 'Guide or policy', 'Guia ou política'],
  pdfFuentes: ['Fuentes', 'Sources', 'Fontes'],
  pdfLeccionesK: ['Lecciones para implementar', 'Lessons for deploying', 'Lições para implementar'],
  pdfTodasTit: ['Las 8 lecciones para implementar tutoría con IA', 'The 8 lessons for deploying AI tutoring', 'As 8 lições para implementar tutoria com IA'],
  pdfTodasSub: ['Qué aprendimos de los estudios y qué hacer primero en cada tema.', 'What we learned from the studies and what to do first in each theme.', 'O que aprendemos com os estudos e o que fazer primeiro em cada tema.'],
  pdfPrimero: ['Primer paso', 'First step', 'Primeiro passo'],
  pdfConsultaK: ['Explorar los estudios por dimensión', 'Explore the studies by dimension', 'Explorar os estudos por dimensão'],
  pdfExpTit: ['Lo que enseñan estos estudios', 'What these studies teach', 'O que estes estudos ensinam'],
  pdfDims: ['Dimensiones', 'Dimensions', 'Dimensões'], pdfFiltros: ['Filtros', 'Filters', 'Filtros'], pdfSinFiltros: ['ninguno', 'none', 'nenhum'],
  pdfEnPocas: ['En pocas palabras', 'In a nutshell', 'Em poucas palavras'],
  pdfConteo: [(n, c) => n + ' estudios coinciden con tu consulta: ' + c.positive + ' mejoraron el aprendizaje, ' + c.mixed + ' tuvieron resultados mixtos, ' + c.no_effect + ' no mostraron un efecto claro y ' + c.negative + ' lo empeoraron.', (n, c) => n + ' studies match your query: ' + c.positive + ' improved learning, ' + c.mixed + ' had mixed results, ' + c.no_effect + ' showed no clear effect and ' + c.negative + ' made it worse.', (n, c) => n + ' estudos coincidem com sua consulta: ' + c.positive + ' melhoraram a aprendizagem, ' + c.mixed + ' tiveram resultados mistos, ' + c.no_effect + ' não mostraram efeito claro e ' + c.negative + ' a pioraram.'],
  pdfLecRel: ['Lecciones relacionadas', 'Related lessons', 'Lições relacionadas'],
  pdfEstudios: [(k, n) => 'Qué nos enseña cada estudio (' + k + ' de ' + n + ')', (k, n) => 'What each study teaches us (' + k + ' of ' + n + ')', (k, n) => 'O que cada estudo nos ensina (' + k + ' de ' + n + ')'],
  pdfVer_positive: ['Mejoró el aprendizaje', 'Improved learning', 'Melhorou a aprendizagem'], pdfVer_mixed: ['Resultados mixtos', 'Mixed results', 'Resultados mistos'], pdfVer_no_effect: ['Sin efecto claro', 'No clear effect', 'Sem efeito claro'], pdfVer_negative: ['Empeoró el aprendizaje', 'Made learning worse', 'Piorou a aprendizagem'], pdfVer_undefined: ['Sin veredicto', 'No verdict', 'Sem veredito'], pdfVer_null: ['Sin veredicto', 'No verdict', 'Sem veredito'],
  pdfNotaLec: ['Síntesis exploratoria destilada por Claude a partir de EvidencIA (incluye la colección del Stanford SCALE AI Hub) y del AI and Human Skill Atlas. Las lecciones curadas de EvidencIA son un prototipo pendiente de revisión. Son insumos para decidir: corrobóralos en tu contexto y verifica en cada estudio antes de citar.', 'Exploratory synthesis distilled by Claude from EvidencIA (which includes the Stanford SCALE AI Hub collection) and the AI and Human Skill Atlas. EvidencIA\'s curated lessons are a prototype pending review. They are inputs for deciding: corroborate them in your context and check each study before citing.', 'Síntese exploratória destilada pelo Claude a partir da EvidencIA (inclui a coleção do Stanford SCALE AI Hub) e do AI and Human Skill Atlas. As lições curadas da EvidencIA são um protótipo pendente de revisão. São insumos para decidir: corrobore os no seu contexto e verifique cada estudo antes de citar.'],
  pdfNotaExp: ['Ensayos aleatorios verificados de nivel 1 de EvidencIA (corte de la base 16 oct 2026). Claude escribió en lenguaje simple qué enseña cada estudio y extrajo cómo se hizo cada dimensión, cotejados con el registro de EvidencIA; verifica en el paper antes de citar. Los conteos cubren todos los estudios de la consulta; el detalle, solo los listados.', 'Verified level 1 randomized trials from EvidencIA (database cutoff 16 Oct 2026). Claude wrote in plain language what each study teaches and extracted how each dimension was done, checked against the EvidencIA record; check the paper before citing. Counts cover every study in the query; the detail covers only those listed.', 'Ensaios randomizados verificados de nível 1 da EvidencIA (corte da base 16 out 2026). O Claude escreveu em linguagem simples o que cada estudo ensina e extraiu como cada dimensão foi feita, conferidos com o registro da EvidencIA; verifique no paper antes de citar. As contagens cobrem todos os estudos da consulta; o detalhe, só os listados.'],
  exAprende: ['Qué nos enseña', 'What it teaches us', 'O que nos ensina'],
  mf_acceso: ['Acceso a dispositivos y a la IA', 'Access to devices and AI', 'Acesso a dispositivos e à IA'],
  mf_pedagogia: ['Integración pedagógica', 'Pedagogical integration', 'Integração pedagógica'],
  mf_duracion: ['Duración y dosis', 'Duration and dose', 'Duração e dose'],
  mf_contexto: ['Contexto socioeconómico y cultural', 'Socioeconomic and cultural context', 'Contexto socioeconômico e cultural'],
  mf_docente: ['Apoyo docente y supervisión humana', 'Teacher support and human oversight', 'Apoio docente e supervisão humana'],
  mf_diseno: ['Diseño de la herramienta y forma de uso', 'Tool design and how it is used', 'Desenho da ferramenta e forma de uso'],
  mf_formacion: ['Formación de estudiantes para usar la IA', 'Training students to use AI', 'Formação de estudantes para usar a IA'],
  mf_estudiantes: ['Nivel educativo y nivel previo', 'Education level and prior achievement', 'Nível de ensino e nível prévio'],
  mf_materia: ['Materia y tipo de tarea', 'Subject and task type', 'Matéria e tipo de tarefa'],
  mfd_acceso: ['Conectividad, dispositivos y si cada estudiante tiene su propio acceso o lo comparte.', 'Connectivity, devices and whether each student has their own access or shares it.', 'Conectividade, dispositivos e se cada estudante tem seu próprio acesso ou o compartilha.'],
  mfd_pedagogia: ['Cómo entra la IA en la enseñanza: en clase o fuera, colaborativa, combinada, centrada en el estudiante.', 'How AI enters teaching: in or out of class, collaborative, blended, learner centered.', 'Como a IA entra no ensino: em aula ou fora, colaborativa, híbrida, centrada no estudante.'],
  mfd_duracion: ['Cuánto tiempo y con qué frecuencia se usa.', 'How long and how often it is used.', 'Quanto tempo e com que frequência é usada.'],
  mfd_contexto: ['Ingreso del país o de las familias, región y cultura.', 'Country or family income, region and culture.', 'Renda do país ou das famílias, região e cultura.'],
  mfd_docente: ['Si un docente o tutor acompaña, orienta o revisa lo que hace la IA.', 'Whether a teacher or tutor accompanies, guides or reviews what the AI does.', 'Se um docente ou tutor acompanha, orienta ou revisa o que a IA faz.'],
  mfd_diseno: ['Pistas o respuestas, rol de tutor, tipo de retroalimentación, personalización.', 'Hints or answers, tutor role, feedback type, personalization.', 'Dicas ou respostas, papel de tutor, tipo de retorno, personalização.'],
  mfd_formacion: ['Alfabetización en IA y orientación sobre cómo pedirle ayuda.', 'AI literacy and guidance on how to ask it for help.', 'Letramento em IA e orientação sobre como pedir ajuda a ela.'],
  mfd_estudiantes: ['Etapa educativa, rendimiento previo y autorregulación del estudiante.', 'Education stage, prior achievement and the student\'s self regulation.', 'Etapa de ensino, desempenho prévio e autorregulação do estudante.'],
  mfd_materia: ['Disciplina, habilidad o tipo de conocimiento que se enseña.', 'Discipline, skill or type of knowledge taught.', 'Disciplina, habilidade ou tipo de conhecimento ensinado.'],
  mft_acceso: ["Muy pocos estudios (4). Un chatbot por estudiante rindió mucho más que uno compartido; en idiomas, la IA en el celular superó a la del computador; una revisión señala la preparación digital de la institución; otro metaanálisis da resultados mixtos según el equipo.", "Very few studies (4). One chatbot per student worked much better than a shared one; in language learning, AI on mobile phones beat AI on computers; a review points to institutional digital readiness; another meta analysis gives mixed results by device.", "Muito poucos estudos (4). Um chatbot por estudante rendeu muito mais do que um compartilhado; em idiomas, a IA no celular superou a do computador; uma revisão aponta a preparação digital da instituição; outra meta análise dá resultados mistos conforme o equipamento."],
  mft_docente: ["Pocos estudios (8) y divididos. En un metaanálisis la ganancia fue grande con apoyo docente y varias revisiones ven más aprendizaje en modelos mixtos de docente e IA. Pero dos metaanálisis no hallan diferencia por el rol docente y un ensayo que sumó tutores humanos a una IA de lectura no mejoró la nota.", "Few studies (8) and split. In one meta analysis gains were large with teacher support, and several reviews see more learning in hybrid teacher and AI models. But two meta analyses find no difference by teacher role, and a trial that added human tutors to an AI reading tool did not raise scores.", "Poucos estudos (8) e divididos. Numa meta análise o ganho foi grande com apoio docente e várias revisões veem mais aprendizagem em modelos mistos de docente e IA. Mas duas meta análises não acham diferença pelo papel docente e um ensaio que somou tutores humanos a uma IA de leitura não melhorou a nota."],
  mft_duracion: ["Resultados divididos. Muchos metaanálisis hallan que el efecto cambia con la duración (por ejemplo, mayor entre 8 y 16 semanas) y en un ensayo la ganancia creció con el uso hasta unas 12 horas y luego se estancó; cerca de un tercio no halla diferencia. Más tiempo no garantiza más aprendizaje.", "Split results. Many meta analyses find the effect changes with length (for example larger between 8 and 16 weeks), and in one trial gains grew with use up to about 12 hours and then leveled off; about a third find no difference. More time does not guarantee more learning.", "Resultados divididos. Muitas meta análises acham que o efeito muda com a duração (por exemplo, maior entre 8 e 16 semanas) e num ensaio o ganho cresceu com o uso até umas 12 horas e depois estagnou; cerca de um terço não acha diferença. Mais tempo não garante mais aprendizagem."],
  mft_formacion: ["Pocos estudios (7). La alfabetización en IA de los estudiantes aparece como moderador en revisiones y metaanálisis, y en un ensayo en Chile unos correos con instrucciones para usar la IA como tutor subieron la nota del examen final; en otro, una versión guiada de ChatGPT no cambió un examen sin IA.", "Few studies (7). Students' AI literacy appears as a moderator in reviews and meta analyses, and in a trial in Chile emails with instructions to use AI as a tutor raised final exam grades; in another, a guided version of ChatGPT did not change an exam taken without AI.", "Poucos estudos (7). O letramento em IA dos estudantes aparece como moderador em revisões e meta análises, e num ensaio no Chile mensagens eletrônicas com instruções para usar a IA como tutora subiram a nota do exame final; em outro, uma versão guiada do ChatGPT não mudou um exame sem IA."],
  mft_estudiantes: ["El efecto cambia a menudo según la etapa educativa y el punto de partida, pero no en una sola dirección: algunos ensayos hallan más ganancia en estudiantes de bajo rendimiento y otros en los más avanzados; cerca de un tercio no halla diferencia. Conviene desagregar los resultados.", "The effect often changes with education stage and starting point, but not in one direction: some trials find larger gains for low achievers and others for more advanced students; about a third find no difference. Results should be broken down by group.", "O efeito muda com frequência conforme a etapa de ensino e o ponto de partida, mas não numa só direção: alguns ensaios acham mais ganho em estudantes de baixo desempenho e outros nos mais avançados; cerca de um terço não acha diferença. Convém desagregar os resultados."],
  mft_materia: ["La disciplina y el tipo de habilidad moderan el efecto con frecuencia (por ejemplo, en ciertas habilidades de idiomas o procedimientos prácticos), pero una cuarta parte de los estudios da resultados mixtos y algunos metaanálisis no hallan diferencias entre materias.", "Discipline and skill type often moderate the effect (for example in certain language skills or hands on procedures), but a quarter of the studies give mixed results and some meta analyses find no differences between subjects.", "A disciplina e o tipo de habilidade moderam o efeito com frequência (por exemplo, em certas habilidades de idiomas ou procedimentos práticos), mas um quarto dos estudos dá resultados mistos e algumas meta análises não acham diferenças entre matérias."],
  mft_diseno: ["El factor más estudiado (64 estudios), con resultados menos uniformes de lo que parecía. Las herramientas que hacen de tutor, piden autoevaluación, dan retroalimentación metacognitiva o tienen salvaguardas suelen rendir más que un chatbot abierto; pero muchas comparaciones entre tipos de herramienta o modelos de IA no hallan diferencia.", "The most studied factor (64 studies), with less uniform results than it seemed. Tools that act as tutors, ask for self evaluation, give metacognitive feedback or have safeguards often do better than an open chatbot; but many comparisons between tool types or AI models find no difference.", "O fator mais estudado (64 estudos), com resultados menos uniformes do que parecia. As ferramentas que fazem papel de tutor, pedem autoavaliação, dão retorno metacognitivo ou têm salvaguardas costumam render mais que um chatbot aberto; mas muitas comparações entre tipos de ferramenta ou modelos de IA não acham diferença."],
  mft_pedagogia: ["Uno de los factores más consistentes. El efecto es mayor cuando la IA se integra a la clase con estructura: andamiaje, trabajo colaborativo o combinado; sin guía puede sustituir el trabajo del estudiante. Cinco estudios no hallan diferencia.", "One of the most consistent factors. The effect is larger when AI is built into class with structure: scaffolding, collaborative or blended work; without guidance it can replace the student's own work. Five studies find no difference.", "Um dos fatores mais consistentes. O efeito é maior quando a IA se integra à aula com estrutura: andaimes, trabalho colaborativo ou híbrido; sem orientação pode substituir o trabalho do estudante. Cinco estudos não acham diferença."],
  mft_contexto: ["Pocos estudios (9); casi todos hallan que importa, en direcciones distintas: el efecto varía por país, región, cultura e ingreso; en un ensayo ganan más los estudiantes con más limitaciones socioeconómicas y en otro los de mayor nivel. Un metaanálisis no halla diferencia por región. Hay que medir quién gana.", "Few studies (9); almost all find it matters, in different directions: the effect varies by country, region, culture and income; in one trial students with more socioeconomic constraints gain more and in another those better off. One meta analysis finds no difference by region. Measure who gains.", "Poucos estudos (9); quase todos acham que importa, em direções distintas: o efeito varia por país, região, cultura e renda; num ensaio ganham mais os estudantes com mais limitações socioeconômicas e em outro os de maior nível. Uma meta análise não acha diferença por região. É preciso medir quem ganha."],
  mfMenosCrit: ['Menos crítico', 'Less critical', 'Menos crítico'], mfMasCrit: ['Más crítico', 'More critical', 'Mais crítico'],
  mfTileSub: [(n, c) => n + ' estudios · ' + c + ' críticos', (n, c) => n + ' studies · ' + c + ' critical', (n, c) => n + ' estudos · ' + c + ' críticos'],
  mfPocos: ['pocos estudios', 'few studies', 'poucos estudos'],
  mfToca: ['Toca para ver los estudios.', 'Tap to see the studies.', 'Toque para ver os estudos.'],
  mfFactor: ['Factor', 'Factor', 'Fator'], mfTotal: ['Total', 'Total', 'Total'],
  mfCrit: ['Crítico', 'Critical', 'Crítico'], mfMixto: ['Mixto o condicional', 'Mixed or conditional', 'Misto ou condicional'], mfMenos: ['Menos decisivo', 'Less decisive', 'Menos decisivo'],
  mfCritCorto: [(n) => n + ' crít.', (n) => n + ' crit.', (n) => n + ' crít.'],
  mfCeldaTit: [(f, y, n, c, m, x) => f + ' · ' + y + ': ' + n + ' estudios (' + c + ' crítico, ' + m + ' mixto, ' + x + ' menos decisivo)', (f, y, n, c, m, x) => f + ' · ' + y + ': ' + n + ' studies (' + c + ' critical, ' + m + ' mixed, ' + x + ' less decisive)', (f, y, n, c, m, x) => f + ' · ' + y + ': ' + n + ' estudos (' + c + ' crítico, ' + m + ' misto, ' + x + ' menos decisivo)'],
  mfCuenta: [(n, c, m, x) => n + ' estudios: ' + c + ' crítico, ' + m + ' mixto, ' + x + ' menos decisivo.', (n, c, m, x) => n + ' studies: ' + c + ' critical, ' + m + ' mixed, ' + x + ' less decisive.', (n, c, m, x) => n + ' estudos: ' + c + ' crítico, ' + m + ' misto, ' + x + ' menos decisivo.'],
  mfMas: ['Más críticos en estos estudios', 'Most critical in these studies', 'Mais críticos nestes estudos'],
  mfMenosR: ['Menos concluyentes', 'Least conclusive', 'Menos conclusivos'],
  mfPoca: ['Poca evidencia todavía', 'Little evidence so far', 'Pouca evidência por enquanto'],
  mfPct: [(p, n) => p + ' % de ' + n + ' estudios lo hallan crítico', (p, n) => p + '% of ' + n + ' studies find it critical', (p, n) => p + '% de ' + n + ' estudos o acham crítico'],
  mfN: [(n) => n + ' estudios', (n) => n + ' studies', (n) => n + ' estudos'],
  mfResumenNota: ['Resumen calculado con los estudios del mapa; contar estudios no mide el tamaño del efecto.', 'Summary computed from the studies in the map; counting studies does not measure effect size.', 'Resumo calculado com os estudos do mapa; contar estudos não mede o tamanho do efeito.'],
  mfTodos: ['2025 y 2026', '2025 and 2026', '2025 e 2026'],
  mfCerrar: ['Cerrar', 'Close', 'Fechar'],
  mfD_MA: ['Metaanálisis', 'Meta analysis', 'Meta análise'], mfD_SR: ['Revisión sistemática', 'Systematic review', 'Revisão sistemática'], mfD_RCT: ['Ensayo aleatorio', 'Randomized trial', 'Ensaio aleatório'], mfD_QE: ['Cuasi experimento', 'Quasi experiment', 'Quase experimento'],
  mfEv: [(n) => 'En EvidencIA (nivel ' + n + ')', (n) => 'In EvidencIA (level ' + n + ')', (n) => 'Na EvidencIA (nível ' + n + ')'],
  mfConsensus: ['Ver en Consensus', 'View in Consensus', 'Ver no Consensus'],
  mfVerEst: ['Ver estudio', 'View study', 'Ver estudo'],
  mfSrcFT: ['Codificado con texto completo', 'Coded from full text', 'Codificado com texto completo'],
  mfSrcAb: ['Codificado con el resumen', 'Coded from the abstract', 'Codificado com o resumo'],
  mfSrcEv: ['Codificado con la ficha de EvidencIA', 'Coded from the EvidencIA record', 'Codificado com a ficha da EvidencIA'],
  mfAcuerdo: [(k) => 'Acuerdo ' + k + ' codificadores', (k) => 'Agreement ' + k + ' coders', (k) => 'Acordo ' + k + ' codificadores'],
  mfCitas: [(n) => n + ' citas', (n) => n + ' citations', (n) => n + ' citações'],
  exConteo: [(n, m) => n + ' de ' + m + ' estudios', (n, m) => n + ' of ' + m + ' studies', (n, m) => n + ' de ' + m + ' estudos'],
  exNoInf: ['No informado en el registro', 'Not reported in the record', 'Não informado no registro'],
  exSolo: ['Solo estudios que informan lo elegido', 'Only studies that report the chosen dimensions', 'Só estudos que informam o escolhido'],
  exBuscar: ['Buscar', 'Search', 'Buscar'], exTodos: ['Todos', 'All', 'Todos'],
  exF_nivel: ['Nivel educativo', 'Education level', 'Nível educacional'], exF_ingreso: ['Ingreso del país', 'Country income', 'Renda do país'], exF_tipo: ['Tipo de intervención', 'Type of intervention', 'Tipo de intervenção'], exF_lugar: ['Dónde', 'Where', 'Onde'], exF_veredicto: ['Resultado', 'Result', 'Resultado'], exF_orden: ['Ordenar', 'Sort', 'Ordenar'],
  exOrd_efecto: ['Mayor efecto', 'Largest effect', 'Maior efeito'], exOrd_cita: ['Autor', 'Author', 'Autor'], exOrd_info: ['Más información', 'Most information', 'Mais informação'],
  exComparar: ['Comparar', 'Compare', 'Comparar'], exCmpTit: [(n) => 'Comparando ' + n + (n === 1 ? ' estudio' : ' estudios'), (n) => 'Comparing ' + n + (n === 1 ? ' study' : ' studies'), (n) => 'Comparando ' + n + (n === 1 ? ' estudo' : ' estudos')], exCmpQuitar: ['Quitar todos', 'Clear all', 'Remover todos'],
  exCmpAyuda: ['Marca «Comparar» en hasta 3 estudios para verlos lado a lado.', 'Tick "Compare" on up to 3 studies to see them side by side.', 'Marque «Comparar» em até 3 estudos para vê los lado a lado.'],
  exVerMas: [(n) => 'Ver ' + n + ' más', (n) => 'Show ' + n + ' more', (n) => 'Ver mais ' + n],
  exElegir: ['Elige al menos una dimensión arriba.', 'Pick at least one dimension above.', 'Escolha pelo menos uma dimensão acima.'],
  exNada: ['Ningún estudio cumple estos filtros.', 'No study meets these filters.', 'Nenhum estudo cumpre estes filtros.'],
  exVer_positive: ['positivo', 'positive', 'positivo'], exVer_mixed: ['mixto', 'mixed', 'misto'], exVer_no_effect: ['sin efecto claro', 'no clear effect', 'sem efeito claro'], exVer_negative: ['negativo', 'negative', 'negativo'],
  exNiv_early_childhood: ['Primera infancia', 'Early childhood', 'Primeira infância'], exNiv_primary: ['Primaria', 'Primary', 'Fundamental I'], exNiv_lower_secondary: ['Secundaria baja', 'Lower secondary', 'Fundamental II'], exNiv_upper_secondary: ['Secundaria alta', 'Upper secondary', 'Ensino médio'], exNiv_higher_education: ['Superior', 'Higher education', 'Superior'], exNiv_adults: ['Adultos', 'Adults', 'Adultos'], exNiv_teachers: ['Docentes', 'Teachers', 'Docentes'],
  exIng_low: ['Ingreso bajo', 'Low income', 'Renda baixa'], exIng_lower_middle: ['Ingreso medio bajo', 'Lower middle income', 'Renda média baixa'], exIng_upper_middle: ['Ingreso medio alto', 'Upper middle income', 'Renda média alta'], exIng_high: ['Ingreso alto', 'High income', 'Renda alta'],
  exTipo_guided_ai_tutor: ['Tutor de IA generativa guiado', 'Guided generative AI tutor', 'Tutor de IA generativa guiado'], exTipo_unguided_generative_ai: ['IA generativa abierta', 'Open generative AI', 'IA generativa aberta'], exTipo_adaptive_practice: ['Práctica adaptativa', 'Adaptive practice', 'Prática adaptativa'], exTipo_ai_for_teachers: ['IA para docentes', 'AI for teachers', 'IA para docentes'], exTipo_ai_use_guidance: ['Orientación de uso', 'Use guidance', 'Orientação de uso'], exTipo_ai_for_school_management: ['IA para gestión escolar', 'AI for school management', 'IA para gestão escolar'], exTipo_policy_and_system: ['Política y sistema', 'Policy and system', 'Política e sistema'], exTipo_learning_science: ['Ciencia del aprendizaje (sin IA)', 'Learning science (no AI)', 'Ciência da aprendizagem (sem IA)'], exTipo_education_myths: ['Mitos educativos (sin IA)', 'Education myths (no AI)', 'Mitos educacionais (sem IA)'],
  exLug_in_class: ['En clase', 'In class', 'Em aula'], exLug_school_other_time: ['En la escuela, otro horario', 'At school, other time', 'Na escola, outro horário'], exLug_after_school: ['Después de clases', 'After school', 'Depois das aulas'], exLug_home: ['En casa', 'At home', 'Em casa'], exLug_lab: ['Laboratorio', 'Lab', 'Laboratório'], exLug_online: ['En línea', 'Online', 'Online'],
  exF_cond: ['Condición', 'Condition', 'Condição'],
  exCond_formacion: ['Hubo formación docente', 'Teachers were trained', 'Houve formação docente'], exCond_adulto: ['Un adulto presente durante el uso', 'An adult present during use', 'Um adulto presente durante o uso'], exCond_compartido: ['Dispositivos compartidos', 'Shared devices', 'Dispositivos compartilhados'], exCond_conect: ['Poca o ninguna conectividad', 'Low or no connectivity', 'Pouca ou nenhuma conectividade'], exCond_curriculo: ['Alineado al currículo', 'Aligned to the curriculum', 'Alinhado ao currículo'], exCond_equidad: ['Informa resultados por grupo', 'Reports results by group', 'Informa resultados por grupo'], exCond_costo: ['Informa costo', 'Reports cost', 'Informa custo'], exCond_privacidad: ['Menciona datos o seguridad', 'Mentions data or safety', 'Menciona dados ou segurança'],
  exNivelAdv: ['Nivel 1 con advertencia', 'Level 1 with a caveat', 'Nível 1 com advertência'],
  exExplorar: ['Explorar estudios sobre este tema →', 'Explore studies on this theme →', 'Explorar estudos sobre este tema →'],
  fCampos: [['Conector', 'Estado', 'Cobertura declarada', 'Consultada'], ['Connector', 'Status', 'Declared coverage', 'Consulted'], ['Conector', 'Status', 'Cobertura declarada', 'Consultada']],
};
const T = (k, ...a) => { const e = D[k]; if (!e) return k; const v = e[{ es: 0, en: 1, pt: 2 }[L]] ?? e[0]; return typeof v === 'function' ? v(...a) : v; };

let LOC = null;
const fmt = {};
function setLocale() {
  LOC = L === 'en' ? d3.formatLocale({ decimal: '.', thousands: ',', grouping: [3], currency: ['USD ', ''] }) : d3.formatLocale({ decimal: ',', thousands: '.', grouping: [3], currency: ['USD ', ''] });
  fmt.f3 = LOC.format(',.3f'); fmt.f2 = LOC.format(',.2f'); fmt.f0 = LOC.format(',.0f'); fmt.g = LOC.format(','); fmt.pct = LOC.format('.1%');
}
const f3 = (v) => fmt.f3(v), f2 = (v) => fmt.f2(v), f0 = (v) => fmt.f0(v);
const usd = (v) => 'USD ' + (Math.abs(v) < 10 ? fmt.f2(v) : fmt.f0(v));
const usd2 = (v) => 'USD ' + fmt.f2(v);

const DRAWS = [];
const reg = (name, fn) => { if (!DRAWS.includes(name)) DRAWS.push(name); dash.draw(name, fn); };
const redibujarTodo = () => DRAWS.forEach((n) => dash.draw(n));

function setLang(l) {
  L = ['es', 'en', 'pt'].includes(l) ? l : 'es';
  setLocale();
  document.querySelectorAll('#lab').forEach((r) => { r.classList.remove('l-es', 'l-en', 'l-pt'); r.classList.add('l-' + L); });
  document.querySelectorAll('.lab-langs [data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === L)));
}
const nav = (navigator.language || 'es').slice(0, 2);
let langUrl = null; try { langUrl = new URL(location.href).searchParams.get('lang'); } catch (e) {}
setLang(['es', 'en', 'pt'].includes(langUrl) ? langUrl : nav === 'pt' ? 'pt' : nav === 'en' ? 'en' : 'es');
document.querySelectorAll('.lab-langs [data-lang]').forEach((b) => b.addEventListener('click', () => { setLang(b.dataset.lang); redibujarTodo(); }));
const temaBtn = document.getElementById('lab-tema');
const pintarTema = () => { const claro = document.documentElement.classList.contains('tema-claro'); if (temaBtn) { temaBtn.setAttribute('aria-pressed', String(claro)); temaBtn.querySelector('[lang="es"]').textContent = claro ? 'Modo oscuro' : 'Modo claro'; temaBtn.querySelector('[lang="en"]').textContent = claro ? 'Dark mode' : 'Light mode'; temaBtn.querySelector('[lang="pt"]').textContent = claro ? 'Modo escuro' : 'Modo claro'; } };
pintarTema();
if (temaBtn) temaBtn.addEventListener('click', () => { const claro = document.documentElement.classList.toggle('tema-claro'); try { localStorage.setItem('eduai-tema', claro ? 'claro' : 'oscuro'); } catch (e) {} pintarTema(); redibujarTodo(); });
const evId = () => (L === 'en' ? 'evidencia_en' : 'evidencia_es');
const panId = () => (L === 'en' ? 'panorama_en' : 'panorama_es');

/* ===================== Utilidades ===================== */

const AZUL = 'var(--t-a)', VERDE = 'var(--t-b)', LILA = 'var(--t-c)';
const ok = (id) => dash.data(id).status === 'ok';
const rows = (id) => (ok(id) ? dash.data(id).data || [] : []);
const corto = (e) => String(e.autores || '').split(',')[0] + ' (' + e.anio + ')';
const el = (tag, attrs, text) => {
  const n = document.createElement(tag);
  if (attrs) Object.entries(attrs).forEach(([k, v]) => { if (v != null) n.setAttribute(k, v); });
  if (text != null) n.textContent = text;
  return n;
};
const pill = (cls, txt) => el('span', { class: 'lab-pill ' + cls }, txt);
const TIPO_COL = { ia_generativa: 'var(--k1)', ia_docentes: 'var(--k2)', ia_adaptativa: 'var(--k3)', sin_ia: 'var(--k4)', tutoria: 'var(--k4)', sintesis: 'var(--k5)', hipotetica: 'var(--k5)' };
const TEC_COL = { 'IA generativa (LLM)': 'var(--k1)', 'Adaptativa y con IA (agrupado)': 'var(--k5)' };
const tag = (txt, col) => { const t = el('span', { class: 'lab-tag' }, txt); t.style.setProperty('--tc', col || '#888'); return t; };
const phi = (z) => { const t = 1 / (1 + 0.2316419 * Math.abs(z)); const d = 0.3989423 * Math.exp(-z * z / 2); const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; };
const pillVer = (row) => pill(row.verificacion === 'Verificado' ? 'ver' : row.verificacion === 'Provisional' ? 'pro' : '', tr(row, 'verificacion'));
const failMsg = (box, st) => { box.replaceChildren(); box.textContent = st === 'error' ? T('failed') : st === 'loading' ? '' : '—'; };
function recortar(node, max) { let t = node.textContent; while (t.length > 8 && node.getComputedTextLength() > max) { t = t.slice(0, -2); node.textContent = t + '…'; } }
function tip(box) {
  let t = box.querySelector(':scope > .lab-tip');
  if (!t) { t = el('div', { class: 'lab-tip' }); t.hidden = true; box.appendChild(t); }
  return {
    show(evt, lines) {
      t.replaceChildren(...lines.filter(Boolean).map((l, i) => { const d = el('div', null, l); if (i === 0) d.style.fontWeight = '600'; return d; }));
      t.hidden = false;
      const r = box.getBoundingClientRect();
      const x = evt.clientX - r.left, y = evt.clientY - r.top, w = t.offsetWidth || 200;
      t.style.left = Math.max(0, Math.min(x + 12, box.clientWidth - w)) + 'px';
      t.style.top = Math.max(0, y - 10 - t.offsetHeight) + 'px';
    },
    hide() { t.hidden = true; },
  };
}
const axisFmt = (d) => (v) => LOC.format(d)(v);

/* ===================== Navegación ===================== */

function abrirAnexo(panel) {
  document.querySelectorAll('#anexo-d').forEach((d) => { d.open = true; });
  document.querySelectorAll('.lab-section.anx').forEach((s) => { s.hidden = s.dataset.panel !== panel; });
  document.querySelectorAll('.anexo-tab').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.anx === panel)));
}
function abrir(id) {
  const t = document.getElementById(id);
  if (!t || !t.classList.contains('lab-section')) return;
  if (t.classList.contains('anx')) { abrirAnexo(t.dataset.panel); dash.setLink(id); return; }
  document.querySelectorAll('.lab-section:not(.anx)').forEach((s) => { s.hidden = s.id !== id; });
  document.querySelectorAll('.lab-tab').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === id)));
  dash.setLink(id);
}
document.querySelectorAll('.anexo-tab').forEach((b) => b.addEventListener('click', () => {
  abrirAnexo(b.dataset.anx);
  const p = document.querySelector('.lab-section.anx[data-panel="' + b.dataset.anx + '"]');
  if (p && p.scrollIntoView) setTimeout(() => p.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
}));
document.querySelectorAll('.lab-tab').forEach((b) => b.addEventListener('click', () => abrir(b.dataset.tab)));
document.querySelectorAll('[data-tab-ir]').forEach((b) => b.addEventListener('click', () => { abrir(b.dataset.tabIr); const t = document.getElementById(b.dataset.tabIr); if (t && t.scrollIntoView) setTimeout(() => t.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); }));
if (location.hash) { const h = decodeURIComponent(location.hash.slice(1)); if (/^(anexo:|glosario$|mapa-factores$)/.test(h)) setTimeout(() => irDestino(h), 0); else abrir(h); }

// Inicio (título), Acerca de y enlaces internos
function irArriba() { const h = document.getElementById('encabezado'); if (h && h.scrollIntoView) h.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
function acerca(abierto, sinDesplazar) {
  const sec = document.getElementById('acerca'); const btn = document.getElementById('acerca-btn');
  if (!sec) return;
  sec.hidden = !abierto;
  ['acerca-vid', 'acerca-vid-en', 'acerca-vid-pt'].forEach((id) => { const vid = document.getElementById(id); if (!abierto && vid && !vid.paused) vid.pause(); });
  if (btn) btn.setAttribute('aria-expanded', String(abierto));
  if (abierto && !sinDesplazar && sec.scrollIntoView) setTimeout(() => sec.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 30);
}
document.querySelectorAll('a.lab-home').forEach((a) => a.addEventListener('click', (ev) => { ev.preventDefault(); acerca(false); abrir('lecciones'); irArriba(); }));
document.querySelectorAll('#acerca-btn').forEach((b) => b.addEventListener('click', () => acerca(document.getElementById('acerca').hidden)));
document.querySelectorAll('#acerca-x').forEach((b) => b.addEventListener('click', () => { acerca(false); const x = document.getElementById('acerca-btn'); if (x) x.focus(); }));
function irDestino(d) {
  let destino = null;
  if (d.indexOf('anexo:') === 0) { abrirAnexo(d.slice(6)); destino = document.querySelector('.lab-section.anx[data-panel="' + d.slice(6) + '"]') || document.getElementById('anexo'); }
  else if (d === 'glosario') { document.querySelectorAll('#glosario').forEach((g) => { g.open = true; }); destino = document.getElementById('glosario'); }
  else if (d === 'mapa-factores') { abrir('lecciones'); const m = document.getElementById('mapa-factores'); if (m) m.open = true; destino = m; }
  else { abrir(d); destino = document.getElementById(d); }
  if (destino && destino.scrollIntoView) setTimeout(() => destino.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120);
}
document.querySelectorAll('[data-acerca-ir]').forEach((a) => {
  a.setAttribute('href', '#' + a.dataset.acercaIr);
  a.setAttribute('target', '_blank');
  a.setAttribute('rel', 'noopener');
  a.addEventListener('click', (ev) => {
    ev.preventDefault();
    const d = a.dataset.acercaIr;
    let w = null;
    try { const u = new URL(location.href); u.searchParams.set('lang', L); u.hash = d; w = window.open(u.toString(), '_blank'); } catch (e) { w = null; }
    if (w) { try { w.opener = null; } catch (e) {} return; }
    irDestino(d); // si el navegador bloquea la ventana nueva, se navega aquí y Acerca de queda abierto
  });
});
// Primera visita: Acerca de se abre solo, para ver el video. El navegador lo recuerda y las siguientes visitas van directo al laboratorio.
// También con enlaces a una sección (#...): la marca ya queda guardada en la primera ventana, así que las que abren los enlaces de Acerca de no lo vuelven a abrir.
(function () {
  let visto = false;
  try { visto = localStorage.getItem('eduai-acerca-visto') === '1'; } catch (e) {}
  if (visto) return;
  acerca(true, true);
  try { localStorage.setItem('eduai-acerca-visto', '1'); } catch (e) {}
})();
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { const sec = document.getElementById('acerca'); if (sec && !sec.hidden) acerca(false); } });

function verGlosario(key) {
  document.querySelectorAll('#glosario').forEach((d) => { d.open = true; });
  document.querySelectorAll('#glosario .g').forEach((g) => g.classList.toggle('on', g.id === 'g-' + key));
  const g = document.getElementById('g-' + key);
  if (g && g.scrollIntoView) g.scrollIntoView({ behavior: 'smooth', block: 'center' });
}
document.querySelectorAll('.lab-q[data-glos]').forEach((b) => b.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); verGlosario(b.dataset.glos); }));
const GLOS_REGLAS = [[/ECA|RCT|ECR|aleatoriz/i, 'eca'], [/conglomerado|por escuela|por tutor|individual/i, 'conglomerados'], [/cruzado/i, 'cruzado'], [/factorial/i, 'factorial'], [/meta an[aá]lisis|RVE/i, 'meta'],
  [/agrupado/i, 'agrupado'], [/generativa/i, 'generativa'], [/adaptativa/i, 'adaptativa'], [/humano/i, 'humano'], [/guiada|andamiad|directa/i, 'guiada'], [/^Nivel/i, 'nivel'], [/^Verificado|^Provisional/i, 'verificacion']];
const glosDe = (v) => Array.from(new Set(GLOS_REGLAS.filter(([re]) => re.test(v)).map(([, k]) => k)));

reg('tNum', (box) => {
  const d = dash.data('resumen');
  box.textContent = d.status === 'ok' && d.data && d.data[0] ? f0(d.data[0][box.dataset.f]) : '—';
});

/* ===================== Estandarización ===================== */

const STD = { solo: true };
const estdMap = () => new Map(rows('estandarizacion').map((r) => [r.id, r]));
const reglaDe = (id) => { const r = estdMap().get(id); return r ? r.regla : 'sin_revisar'; };
const verStd = (ops, keep) => (STD.solo ? ops.filter((o) => o.std || keep.includes(o.id)) : ops);
const marcaStd = (o) => (o.std ? '' : '⚠ ');
document.querySelectorAll('[data-std]').forEach((b) => b.addEventListener('click', () => {
  STD.solo = !STD.solo;
  document.querySelectorAll('[data-std]').forEach((x) => x.setAttribute('aria-pressed', String(STD.solo)));
  redibujarSim(); dash.draw('selCalc');
}));
reg('stdNota', (span) => {
  const calc = span.dataset.modo === 'calc';
  const em = estdMap();
  const fuera = opcionesSim().filter((o) => o.ev && !o.std).map((o) => (o.corto || o.nombre) + ' (' + (em.has(o.id) ? T('stdExc') : T('stdSinRev')) + ')');
  if (calc) { const nl = opcionesCalc().filter((o) => o.grupo === 'lote').length; if (nl) fuera.push(T('stdLote', nl)); }
  span.textContent = !fuera.length ? T('stdTodos') : STD.solo ? T('stdOcultos', fuera.join('; ')) : T('stdVisibles', fuera.length);
});

/* ===================== Portada: simulador ===================== */

const SIM = {
  a: { id: null, gain: NaN, cost: NaN, gSrc: '', cSrc: '' },
  b: { id: null, gain: NaN, cost: NaN, gSrc: '', cSrc: '' },
  budget: 100000, init: false,
};
const DEF = { a: 'khanmigo-tennessee-2026', b: 'khan-academy-uttar-pradesh-2026' };
const COSTO_MAX = 5000;
const pos2cost = (p) => Math.round(Math.exp((p / 1000) * Math.log(COSTO_MAX)) * 100) / 100;
const cost2pos = (c) => Math.round((Math.log(Math.max(1, c)) / Math.log(COSTO_MAX)) * 1000);

function opcionesSim() {
  const ev = new Map(rows(evId()).map((r) => [r.id, r]));
  const sel = rows('simulador').slice().sort((a, b) => a.orden - b.orden);
  const out = [];
  sel.forEach((s) => {
    const r = ev.get(s.id);
    if (!r || r.efecto == null) return;
    out.push({ id: s.id, nombre: tr(s, 'nombre'), corto: tr(s, 'corto'), tipo: s.tipo, gain: r.efecto, cost: r.costo, ev: r, std: reglaDe(s.id) === 'comun' });
  });
  const esc = new Map(rows('escenario').map((r) => [r.parametro, r]));
  if (esc.get('aiGain')) out.push({ id: 'sintesis', nombre: T('sintesis'), corto: 'Burneo et al. 2026', tipo: 'sintesis', gain: Number(esc.get('aiGain').valor), cost: esc.get('aiCost') ? Number(esc.get('aiCost').valor) : null, costHip: true, std: true });
  if (esc.get('alternativeGain')) out.push({ id: 'hipotetica', nombre: T('hipotetica'), corto: T('hipotetica'), tipo: 'hipotetica', gain: Number(esc.get('alternativeGain').valor), cost: esc.get('alternativeCost') ? Number(esc.get('alternativeCost').valor) : null, costHip: true, gainHip: true, std: true });
  return out;
}
function setSlider(side, k, v) {
  if (!Number.isFinite(v)) return;
  document.querySelectorAll('#inicio input[data-side="' + side + '"][data-k="' + k + '"]').forEach((i) => { i.value = String(k === 'cost' ? cost2pos(v) : v); });
}
function elegir(side, id) {
  const o = opcionesSim().find((x) => x.id === id);
  if (!o) return;
  const s = SIM[side];
  s.id = id;
  s.gain = o.gain; s.gSrc = o.gainHip ? 'hip' : o.tipo === 'sintesis' ? 'sint' : 'estudio';
  if (typeof o.cost === 'number') { s.cost = o.cost; s.cSrc = o.costHip ? 'hip' : 'estudio'; }
  else { s.cost = NaN; s.cSrc = 'falta'; }
  setSlider(side, 'gain', s.gain); setSlider(side, 'cost', s.cost);
}
const SIM_DRAWS = ['stdNota', 'decSel', 'decCautelas', 'simResumen', 'simDuelo', 'chips', 'simVal', 'simOrigen', 'simPct', 'simCerca', 'simNota', 'simVeredicto', 'simClaves', 'simBarras', 'simUmbral', 'simAlcance', 'simOjo'];
const redibujarSim = () => { SIM_DRAWS.forEach((n) => dash.draw(n)); dash.draw('simMapa'); };
const esCerca = (o, s) => Number.isFinite(s.gain) && Math.abs(o.gain - s.gain) <= 0.06 && (typeof o.cost !== 'number' || !Number.isFinite(s.cost) || Math.abs(Math.log(o.cost / s.cost)) <= Math.log(2));

dash.onData(() => {
  if (SIM.init) return;
  const ops = opcionesSim();
  if (!ops.some((o) => o.id === DEF.a) || !ops.some((o) => o.id === DEF.b)) return;
  SIM.init = true;
  elegir('a', DEF.a); elegir('b', DEF.b);
});

document.querySelectorAll('#inicio input[type=range]').forEach((inp) => inp.addEventListener('input', () => {
  const s = SIM[inp.dataset.side];
  if (inp.dataset.k === 'gain') { s.gain = Number(inp.value); s.gSrc = 'usuario'; }
  else { s.cost = pos2cost(Number(inp.value)); s.cSrc = 'usuario'; }
  redibujarSim();
}));
document.querySelectorAll('#sim-presupuestos [data-budget]').forEach((b) => b.addEventListener('click', () => {
  SIM.budget = Number(b.dataset.budget);
  document.querySelectorAll('#sim-presupuestos [data-budget]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  dash.draw('simAlcance');
}));
document.querySelectorAll('#sim-intercambiar').forEach((b) => b.addEventListener('click', () => {
  const t = SIM.a; SIM.a = SIM.b; SIM.b = t;
  ['a', 'b'].forEach((s) => { setSlider(s, 'gain', SIM[s].gain); setSlider(s, 'cost', SIM[s].cost); });
  redibujarSim();
}));

reg('chips', (box) => {
  const side = box.dataset.side;
  const d = dash.data(evId());
  if (d.status === 'loading' && !rows(evId()).length) { box.replaceChildren(el('span', { class: 'lab-small lab-muted' }, T('cargando'))); return; }
  const ops = verStd(opcionesSim(), [SIM[side].id]).filter((o) => !(side === 'a' && o.id === 'hipotetica') && !(side === 'b' && o.id === 'sintesis'));
  if (!ops.length) { failMsg(box, d.status); return; }
  box.replaceChildren(...ops.map((o) => {
    const esta = SIM[side].id === o.id, cerca = !esta && esCerca(o, SIM[side]);
    const btn = el('button', { type: 'button', class: 'sim-chip' + (cerca ? ' cerca' : ''), 'aria-pressed': String(esta), title: T('tipo_' + o.tipo) });
    btn.style.setProperty('--tc', TIPO_COL[o.tipo] || '#999');
    btn.append(document.createTextNode(marcaStd(o) + o.nombre));
    if (cerca) btn.append(el('span', { class: 'near' }, '≈ ' + T('cercaTag')));
    btn.append(el('small', null, (o.gain > 0 ? '+' : '') + fmt.g(o.gain) + ' ' + T('DE') + ' · ' + (typeof o.cost === 'number' ? usd(o.cost) : T('sinCostoCorto'))));
    btn.onclick = () => { elegir(side, o.id); redibujarSim(); };
    return btn;
  }));
});

reg('simVal', (b) => {
  const s = SIM[b.dataset.side];
  const v = b.dataset.k === 'gain' ? s.gain : s.cost;
  b.textContent = Number.isFinite(v) ? (b.dataset.k === 'gain' ? (v > 0 ? '+' : '') + f2(v) + ' ' + T('DE') : usd(v)) : '—';
});

reg('simOrigen', (span) => {
  const side = span.dataset.side, k = span.dataset.k, s = SIM[side];
  const src = k === 'gain' ? s.gSrc : s.cSrc;
  span.replaceChildren();
  if (!s.id) return;
  const map = { estudio: ['ver', T('delEstudio')], sint: ['sup', T('tipo_sintesis')], hip: ['sup', T('hipot')], usuario: ['sup', T('tuSupuesto')], falta: ['fal', T('costoFalta')] };
  const [cls, txt] = map[src] || ['', ''];
  span.append(pill(cls, txt));
  const o = opcionesSim().find((x) => x.id === s.id);
  const tieneValor = o && (k === 'gain' ? true : typeof o.cost === 'number');
  if (src === 'usuario' && tieneValor) {
    const r = el('button', { type: 'button', class: 'sim-reset' }, ' ↺ ' + T('volver'));
    r.onclick = () => {
      if (k === 'gain') { s.gain = o.gain; s.gSrc = o.gainHip ? 'hip' : o.tipo === 'sintesis' ? 'sint' : 'estudio'; } else { s.cost = o.cost; s.cSrc = o.costHip ? 'hip' : 'estudio'; }
      setSlider(side, k, k === 'gain' ? s.gain : s.cost); redibujarSim();
    };
    span.append(r);
  }
  if (k === 'cost' && o && typeof o.cost !== 'number') span.append(el('div', { class: 'lab-small lab-muted' }, src === 'falta' ? T('costoFaltaMover') : T('sinCostoSup')));
});

reg('simNota', (box) => {
  const s = SIM[box.dataset.side];
  box.replaceChildren();
  const o = opcionesSim().find((x) => x.id === s.id);
  if (!o) return;
  if (!o.ev) { box.append(el('div', null, o.tipo === 'sintesis' ? T('ojoSint') : T('ojoSup'))); return; }
  const r = o.ev;
  const linea = (k, v) => { const d = el('div'); d.append(el('b', null, k + ': '), document.createTextNode(v)); return d; };
  box.append(linea(T('midio'), r.queMidio), linea(T('nivelEv'), r.nivelTexto));
  if (r.costo != null && r.basePor100) box.append(linea(T('baseCosto'), r.basePor100));
  const d = el('div'); d.append(document.createTextNode(T('verFicha') + ': '), el('a', { href: r.enlace, target: '_blank', rel: 'noopener' }, r.estudio)); box.append(d);
  if (L === 'pt') box.append(el('div', { class: 'lab-muted' }, T('textoConector')));
});

function simCalc() {
  const a = SIM.a, b = SIM.b;
  if (![a.gain, a.cost, b.gain, b.cost].every(Number.isFinite) || a.cost <= 0 || b.cost <= 0) return null;
  try { return calculateInvestment({ aiGain: a.gain, alternativeGain: b.gain, aiCost: a.cost, alternativeCost: b.cost }); } catch (e) { return null; }
}
const nombreDe = (side) => { const o = opcionesSim().find((x) => x.id === SIM[side].id); return side.toUpperCase() + (o ? ' (' + o.nombre + ')' : ''); };

function riesgoInfo(o) {
  if (!o || !o.ev || !o.ev.riesgoAlto) return null;
  const txt = String(o.ev.riesgoAlto).trim();
  const lista = /^(ninguno|none|nenhum)$/i.test(txt) ? [] : txt.split(/,\s*/).filter(Boolean);
  return { n: lista.length, lista };
}
function badgeRiesgo(o) {
  const ri = riesgoInfo(o);
  if (!ri) return null;
  const w = el('div', { class: 'duelo-riesgo' });
  w.append(pill(ri.n === 0 ? 'ver' : ri.n === 1 ? 'pro' : 'fal', ri.n === 0 ? T('riesgo0') : T('riesgoN', ri.n, ri.lista.join(', '))));
  const q = el('button', { type: 'button', class: 'lab-q', 'aria-label': '?' }, '?');
  q.onclick = (ev) => { ev.preventDefault(); verGlosario('riesgo'); };
  w.append(q);
  return w;
}
function pedirCosto(box) {
  const ops = opcionesSim();
  ['a', 'b'].filter((sd) => !Number.isFinite(SIM[sd].cost)).forEach((sd) => {
    const o = ops.find((x) => x.id === SIM[sd].id);
    const c = el('div', { class: 'duelo-falta' });
    c.style.setProperty('--c', sd === 'a' ? AZUL : VERDE);
    const p = el('p');
    p.append(el('span', { class: 'sim-badge ' + sd }, sd.toUpperCase()), document.createTextNode(' ' + T('faltaCostoT', o ? o.corto || o.nombre : sd.toUpperCase())));
    const f = el('form', { class: 'duelo-falta-f' });
    const inp = el('input', { type: 'number', min: '0.01', step: '0.01', inputmode: 'decimal', placeholder: 'USD', 'aria-label': T('detCosto') + ' ' + sd.toUpperCase() });
    const b = el('button', { type: 'submit', class: 'lab-btn destacado' }, T('usarCosto'));
    f.append(el('span', null, 'USD'), inp, b);
    f.onsubmit = (ev) => { ev.preventDefault(); const v = Number(inp.value); if (!(v > 0)) { inp.focus(); return; } SIM[sd].cost = v; SIM[sd].cSrc = 'usuario'; setSlider(sd, 'cost', v); redibujarSim(); };
    c.append(p, f);
    box.append(c);
  });
}
reg('simDuelo', (box) => {
  const r = simCalc();
  box.replaceChildren();
  if (!r) {
    if (rows(evId()).length && SIM.a.id && SIM.b.id && (!Number.isFinite(SIM.a.cost) || !Number.isFinite(SIM.b.cost))) { box.classList.add('pide'); pedirCosto(box); return; }
    box.textContent = rows(evId()).length ? '—' : T('cargando'); return;
  }
  box.classList.remove('pide');
  const ops = opcionesSim();
  const pos = SIM.a.gain > 0 && SIM.b.gain > 0;
  const gana = pos ? (r.aiEffectiveness >= r.alternativeEffectiveness ? 'a' : 'b') : null;
  const lado = (side, eff) => {
    const s = SIM[side], o = ops.find((x) => x.id === s.id), c = side === 'a' ? AZUL : VERDE;
    const d = el('div', { class: 'duelo-lado duelo-' + side + (gana === side ? ' gana' : '') });
    d.style.setProperty('--c', c);
    if (gana === side) d.append(el('span', { class: 'duelo-cinta' }, T('mejorCompra')));
    const top = el('div', { class: 'duelo-top' });
    top.append(el('span', { class: 'sim-badge' }, side.toUpperCase()), document.createTextNode(o ? T('tipo_' + o.tipo) : T('tuSupuesto')));
    const det = el('div', { class: 'duelo-det' });
    const fila = (k, v) => { const x = el('div'); x.append(document.createTextNode(k + ' '), el('b', null, v)); return x; };
    det.append(fila(T('detGan'), (s.gain > 0 ? '+' : '') + f2(s.gain) + ' ' + T('DE')), fila(T('detCosto'), usd(s.cost)));
    d.append(top, el('div', { class: 'duelo-nombre' }, o ? o.corto || o.nombre : T('tuSupuesto')), el('div', { class: 'duelo-cifra' }, f2(eff)), el('div', { class: 'duelo-unidad' }, T('por100')), det);
    const br = badgeRiesgo(o);
    if (br) d.append(br);
    if (s.cSrc === 'usuario' && o && o.ev && typeof o.cost !== 'number') d.append(el('div', { class: 'duelo-sup' }, T('costoSupuesto')));
    return d;
  };
  const vs = el('div', { class: 'duelo-vs' });
  if (gana) {
    const v = gana === 'a' ? r.aiEffectiveness / r.alternativeEffectiveness : r.alternativeEffectiveness / r.aiEffectiveness;
    vs.append(el('span', { class: 'x' }, '×' + LOC.format(',.1f')(v)), el('span', { class: 'l' }, T('masPorDolar', gana.toUpperCase())));
  } else vs.append(el('span', { class: 'x' }, 'vs'));
  box.append(lado('a', r.aiEffectiveness), vs, lado('b', r.alternativeEffectiveness));
});

reg('simVeredicto', (p) => {
  const r = simCalc();
  p.replaceChildren();
  p.style.removeProperty('--vc');
  if (!r) { p.textContent = !rows(evId()).length ? T('cargando') : (!Number.isFinite(SIM.a.cost) || !Number.isFinite(SIM.b.cost)) ? T('faltaCostoVer') : '—'; return; }
  if (!(SIM.a.gain > 0 && SIM.b.gain > 0) || r.threshold == null) { p.textContent = T('verdNoInterp'); return; }
  const aGana = r.aiEffectiveness >= r.alternativeEffectiveness;
  p.style.setProperty('--vc', aGana ? AZUL : VERDE);
  T(aGana ? 'verdA' : 'verdB', usd(r.threshold), usd(SIM.a.cost)).forEach(([t, tag]) => p.append(tag ? el(tag, null, t) : document.createTextNode(t)));
});

reg('simResumen', (p) => {
  const r = simCalc();
  if (!r || !(SIM.a.gain > 0 && SIM.b.gain > 0)) { p.textContent = r ? T('verdNoInterp') : (SIM.a.id && SIM.b.id && (!Number.isFinite(SIM.a.cost) || !Number.isFinite(SIM.b.cost))) ? T('faltaCostoVer') : T('resumenNo'); return; }
  const aGana = r.aiEffectiveness >= r.alternativeEffectiveness;
  const v = LOC.format(',.1f')(aGana ? r.aiEffectiveness / r.alternativeEffectiveness : r.alternativeEffectiveness / r.aiEffectiveness);
  p.replaceChildren(el('b', null, aGana ? 'A' : 'B'), document.createTextNode(' ' + T('resumen', '', v, f2(aGana ? r.aiEffectiveness : r.alternativeEffectiveness), f2(aGana ? r.alternativeEffectiveness : r.aiEffectiveness)).trim()));
});
let ORIGEN = null;
const flash = (t) => { t.classList.remove('sim-flash'); void t.offsetWidth; t.classList.add('sim-flash'); setTimeout(() => t.classList.remove('sim-flash'), 1700); };
const marcarOrigen = (on) => document.querySelectorAll('.btn-volver').forEach((b) => b.classList.toggle('con-origen', on));
document.querySelectorAll('.btn-volver').forEach((b) => b.addEventListener('click', () => {
  const destino = ORIGEN && ORIGEN.isConnected ? ORIGEN : document.getElementById('sim-atajo');
  if (!destino) return;
  if (destino.scrollIntoView) destino.scrollIntoView({ behavior: 'smooth', block: 'center' });
  flash(destino.closest('.sim-atajo, .lab-card') || destino);
  ORIGEN = null; marcarOrigen(false);
}));
(() => {
  const atajo = document.getElementById('sim-atajo');
  if (!atajo || !('IntersectionObserver' in window)) return;
  let io;
  try { io = new IntersectionObserver((es) => es.forEach((e) => {
    const abajo = !e.isIntersecting && e.boundingClientRect.top < 0 && e.boundingClientRect.height > 0;
    document.querySelectorAll('#sim-volver').forEach((v) => { v.hidden = !abajo; });
    if (e.isIntersecting && !ORIGEN) marcarOrigen(false);
  }), { root: document }); } catch (err) { io = new IntersectionObserver((es) => es.forEach((e) => { document.querySelectorAll('#sim-volver').forEach((v) => { v.hidden = !(!e.isIntersecting && e.boundingClientRect.top < 0 && e.boundingClientRect.height > 0); }); })); }
  io.observe(atajo);
})();
document.querySelectorAll('.sim-ir[data-ir]').forEach((b) => b.addEventListener('click', () => {
  const t = document.getElementById(b.dataset.ir);
  if (!t) return;
  ORIGEN = b; marcarOrigen(true);
  if (t.scrollIntoView) t.scrollIntoView({ behavior: 'smooth', block: 'start' });
  flash(t);
}));

reg('simClaves', (box) => {
  const ctx = new Map(rows('contexto').map((r) => [r.id, r]));
  const ca = ctx.get(SIM.a.id), cb = ctx.get(SIM.b.id);
  box.replaceChildren();
  if (!ca && !cb) return;
  const compacto = box.dataset.modo === 'compacto';
  const filas = [['dosis', 'uso', 'cl_dosis'], ['personas', null, 'cl_personas'], ['clave', null, 'cl_clave']];
  const hacerLista = (lista) => {
    const ul = el('ul');
    lista.forEach(([f1, f2, k]) => {
      const li = el('li');
      li.append(el('b', null, T(k)));
      [['a', ca], ['b', cb]].forEach(([side, c]) => {
        const d = el('div', { class: 'cl-lado' });
        d.append(el('span', { class: 'sim-badge ' + side }, side.toUpperCase()), document.createTextNode(c ? tr(c, f1) + (f2 ? '. ' + tr(c, f2) : '') + '.' : T('cl_sup')));
        li.append(d);
      });
      ul.append(li);
    });
    return ul;
  };
  if (compacto) {
    const det = el('details');
    det.append(el('summary', null, T('masContexto')), hacerLista(filas.slice(0, 2)));
    box.append(hacerLista(filas.slice(2)), det, el('p', { class: 'lab-small lab-muted', style: 'margin:8px 0 0' }, T('cl_fuente')));
    return;
  }
  const ul = el('ul');
  filas.forEach(([f1, f2, k]) => {
    const li = el('li');
    li.append(el('b', null, T(k)));
    [['a', ca], ['b', cb]].forEach(([side, c]) => {
      const d = el('div', { class: 'cl-lado' });
      const letra = el('span', { class: 'sim-badge ' + side }, side.toUpperCase());
      d.append(letra, document.createTextNode(c ? tr(c, f1) + (f2 ? '. ' + tr(c, f2) : '') + '.' : T('cl_sup')));
      li.append(d);
    });
    ul.append(li);
  });
  box.append(ul, el('p', { class: 'lab-small lab-muted', style: 'margin:6px 0 0' }, T('cl_fuente')));
});

reg('simBarras', (box) => {
  const r = simCalc();
  box.replaceChildren();
  if (!r) return;
  const ops = opcionesSim();
  const nom = (sd) => { const o = ops.find((x) => x.id === SIM[sd].id); return o ? o.corto || o.nombre : T('tuSupuesto'); };
  const data = [{ sd: 'a', v: r.aiEffectiveness, c: AZUL }, { sd: 'b', v: r.alternativeEffectiveness, c: VERDE }];
  const W = Math.max(240, box.clientWidth), rowH = 46, H = data.length * rowH;
  const hi = Math.max(0.0001, d3.max(data, (d) => Math.abs(d.v)));
  const x = d3.scaleLinear().domain([0, hi]).range([0, W - 64]);
  const svg = d3.select(box).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', T('por100'));
  const motion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: no-preference)').matches;
  const tt = tip(box);
  data.forEach((d, i) => {
    const y = i * rowH;
    const t = svg.append('text').attr('x', 0).attr('y', y + 13).style('font-size', '12px').style('fill', 'var(--color-fg)');
    t.append('tspan').style('font-weight', '700').style('fill', d.c).text(d.sd.toUpperCase() + '  ');
    t.append('tspan').text(nom(d.sd));
    svg.append('rect').attr('x', 0).attr('y', y + 20).attr('height', 16).attr('width', W - 64).attr('rx', 8).style('fill', 'var(--color-bg)');
    const w = Math.max(3, x(Math.max(0, d.v)));
    const bar = svg.append('rect').attr('x', 0).attr('y', y + 20).attr('height', 16).attr('rx', 8).style('fill', d.c)
      .on('mousemove', (ev) => tt.show(ev, [nom(d.sd), f3(d.v) + ' ' + T('por100')])).on('mouseleave', () => tt.hide());
    if (motion) bar.attr('width', 3).transition().duration(400).attr('width', w); else bar.attr('width', w);
    svg.append('text').attr('x', W - 56).attr('y', y + 33).style('font-size', '15px').style('font-family', 'var(--font-anthropic-serif)').style('fill', d.c).style('font-variant-numeric', 'tabular-nums').text(f2(d.v));
  });
});

reg('simUmbral', (box) => {
  const r = simCalc();
  box.replaceChildren();
  if (!r) return;
  if (r.threshold == null) { box.append(el('p', { class: 'lab-small lab-muted' }, T('verdNoInterp'))); return; }
  const W = Math.max(240, box.clientWidth), H = 74, m = { l: 8, r: 8 };
  const x = d3.scaleLinear().domain([0, Math.max(SIM.a.cost, r.threshold) * 1.3]).range([m.l, W - m.r]);
  const svg = d3.select(box).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', T('maximo') + ': ' + usd(r.threshold));
  svg.append('rect').attr('x', m.l).attr('y', 30).attr('width', W - m.l - m.r).attr('height', 12).attr('rx', 6).style('fill', 'var(--color-bg)');
  svg.append('rect').attr('x', m.l).attr('y', 30).attr('width', Math.max(0, x(r.threshold) - m.l)).attr('height', 12).attr('rx', 6).style('fill', VERDE).style('fill-opacity', 0.35);
  svg.append('line').attr('x1', x(r.threshold)).attr('x2', x(r.threshold)).attr('y1', 24).attr('y2', 48).style('stroke', VERDE).style('stroke-width', 2);
  const lt = svg.append('text').attr('x', x(r.threshold)).attr('y', 64).attr('text-anchor', 'middle').style('font-size', '11px').style('fill', 'var(--color-fg)').text(T('maximo') + ': ' + usd(r.threshold));
  svg.append('circle').attr('cx', x(SIM.a.cost)).attr('cy', 36).attr('r', 8).style('fill', AZUL).style('stroke', 'var(--color-panel)').style('stroke-width', 2);
  const ct = svg.append('text').attr('x', x(SIM.a.cost)).attr('y', 16).attr('text-anchor', 'middle').style('font-size', '11px').style('fill', 'var(--color-fg)').text('A ' + T('hoy') + ': ' + usd(SIM.a.cost));
  [lt, ct].forEach((t) => { const w = t.node().getComputedTextLength(), cx = +t.attr('x'); if (cx - w / 2 < 0) t.attr('x', w / 2 + 2); if (cx + w / 2 > W) t.attr('x', W - w / 2 - 2); });
  const leg = el('div', { class: 'lab-small lab-muted' });
  const sw = el('span', { style: 'display:inline-block;width:12px;height:8px;border-radius:4px;margin-right:6px;background:' + VERDE + ';opacity:.35' });
  leg.append(sw, document.createTextNode(T('zonaComp')));
  box.append(leg);
});

reg('simAlcance', (box) => {
  box.replaceChildren();
  const filas = ['a', 'b'].filter((sd) => Number.isFinite(SIM[sd].cost) && SIM[sd].cost > 0);
  if (!filas.length) return;
  const ops = opcionesSim();
  const nom = (sd) => { const o = ops.find((x) => x.id === SIM[sd].id); return o ? o.corto || o.nombre : T('tuSupuesto'); };
  const W = Math.max(240, box.clientWidth), rowH = 46, H = filas.length * rowH;
  const n = filas.map((sd) => Math.floor(SIM.budget / SIM[sd].cost));
  const x = d3.scaleLinear().domain([0, d3.max(n) || 1]).range([0, W - 130]);
  const svg = d3.select(box).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', T('estudiantes'));
  filas.forEach((sd, i) => {
    const y = i * rowH, c = sd === 'a' ? AZUL : VERDE;
    const t = svg.append('text').attr('x', 0).attr('y', y + 13).style('font-size', '12px').style('fill', 'var(--color-fg)');
    t.append('tspan').style('font-weight', '700').style('fill', c).text(sd.toUpperCase() + '  ');
    t.append('tspan').text(nom(sd));
    svg.append('rect').attr('x', 0).attr('y', y + 20).attr('height', 16).attr('rx', 8).attr('width', W - 130).style('fill', 'var(--color-bg)');
    svg.append('rect').attr('x', 0).attr('y', y + 20).attr('height', 16).attr('rx', 8).attr('width', Math.max(3, x(n[i]))).style('fill', c).style('fill-opacity', 0.8);
    svg.append('text').attr('x', W - 122).attr('y', y + 33).style('font-size', '13px').style('fill', 'var(--color-fg)').style('font-variant-numeric', 'tabular-nums').text(f0(n[i]) + ' ' + T('estudiantes'));
  });
});

function ojoItems() {
  const ops = opcionesSim();
  const oa = ops.find((x) => x.id === SIM.a.id), ob = ops.find((x) => x.id === SIM.b.id);
  if (!oa || !ob) return [];
  const items = [];
  const em = estdMap();
  [oa, ob].forEach((o) => { if (o.ev && !o.std) { const r = em.get(o.id); items.push(r ? T('ojoStd', o.nombre, tr(r, 'detalle')) : T('ojoStdGen', o.nombre)); } });
  if (oa.ev && ob.ev && oa.ev.queMidio !== ob.ev.queMidio) items.push(T('ojoMidio', oa.ev.queMidio, ob.ev.queMidio));
  if (oa.ev && ob.ev && oa.ev.costo != null && ob.ev.costo != null && oa.ev.basePor100 !== ob.ev.basePor100) items.push(T('ojoBase', oa.ev.basePor100 || T('baseNoInd'), ob.ev.basePor100 || T('baseNoInd')));
  [oa, ob].forEach((o) => { if (o.ev && o.ev.riesgoAlto && !/^(ninguno|none)$/i.test(o.ev.riesgoAlto)) items.push(T('ojoRiesgo', o.nombre, o.ev.riesgoAlto)); });
  [oa, ob].forEach((o) => { if (o.ev && o.ev.noGenerativa) items.push(T('ojoNoGen', o.nombre)); });
  if ([SIM.a.gSrc, SIM.a.cSrc, SIM.b.gSrc, SIM.b.cSrc].some((s) => s === 'usuario' || s === 'hip')) items.push(T('ojoSup'));
  if (SIM.a.gSrc === 'sint' || SIM.b.gSrc === 'sint') items.push(T('ojoSint'));
  if (!(SIM.a.gain > 0 && SIM.b.gain > 0)) items.push(T('ojoNeg'));
  items.push(T('ojoContexto'));
  return items;
}
reg('simOjo', (box) => {
  box.replaceChildren();
  const items = ojoItems();
  if (!items.length) return;
  const ul = el('ul');
  items.forEach((t) => ul.append(el('li', null, t)));
  box.append(el('b', null, T('ojoT')), ul);
});
reg('decCautelas', (box) => {
  box.replaceChildren();
  const items = ojoItems();
  if (!items.length) return;
  const ul = el('ul');
  items.slice(0, 2).forEach((t) => ul.append(el('li', null, t)));
  box.append(ul);
  if (items.length > 2) {
    const b = el('button', { type: 'button', class: 'sim-reset' }, T('verMasCautelas', items.length - 2));
    b.onclick = () => { abrir('inicio'); const o = document.querySelector('#inicio .sim-ojo'); if (o && o.scrollIntoView) setTimeout(() => o.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60); };
    box.append(b);
  }
});
reg('decSel', (sel) => {
  const side = sel.dataset.side, s = SIM[side];
  const ops = verStd(opcionesSim(), [SIM[side].id]).filter((o) => !(side === 'a' && o.id === 'hipotetica') && !(side === 'b' && o.id === 'sintesis'));
  const grupos = [['ia_generativa', 'ia_docentes', 'ia_adaptativa'], ['sin_ia', 'tutoria'], ['sintesis', 'hipotetica']];
  const etiquetas = [T('grpIA'), T('grpSinIA'), T('grpRef')];
  const items = [];
  const oSel = opcionesSim().find((x) => x.id === s.id);
  const propio = s.gSrc === 'usuario' || (s.cSrc === 'usuario' && !(oSel && oSel.ev && typeof oSel.cost !== 'number'));
  if (propio) items.push(new Option(T('valoresPropios'), '__propio'));
  grupos.forEach((g, k) => {
    const og = document.createElement('optgroup'); og.label = etiquetas[k];
    ops.filter((o) => g.includes(o.tipo)).forEach((o) => og.append(new Option(marcaStd(o) + (o.corto || o.nombre) + ' · ' + (o.gain > 0 ? '+' : '') + fmt.g(o.gain) + ' ' + T('DE') + ' · ' + (typeof o.cost === 'number' ? usd(o.cost) : T('sinCostoCorto')), o.id)));
    if (og.children.length) items.push(og);
  });
  sel.replaceChildren(...items);
  sel.value = propio ? '__propio' : (s.id || '');
  sel.onchange = () => { if (sel.value === '__propio') return; elegir(side, sel.value); redibujarSim(); dash.draw('decSel'); dash.draw('decCautelas'); };
});

document.querySelectorAll('#sim-a-calc').forEach((b) => b.addEventListener('click', () => {
  [['aiGain', SIM.a.gain], ['aiCost', SIM.a.cost], ['altGain', SIM.b.gain], ['altCost', SIM.b.cost]].forEach(([k, v]) => { C.v[k] = v; C.st[k] = Number.isFinite(v) ? 'Usuario' : 'Faltante'; setInput(k, v); });
  C.selA = 'usuario'; C.selB = 'usuario'; C.meta.a = null; C.meta.b = null;
  redibujarCalc(); dash.draw('selCalc');
  abrir('calculadora');
  const cx = document.getElementById('calculadora'); if (cx && cx.scrollIntoView) setTimeout(() => cx.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
}));

reg('simPct', (span) => {
  const s = SIM[span.dataset.side];
  span.textContent = Number.isFinite(s.gain) && s.gain !== 0 ? T('pct', Math.round(phi(s.gain) * 100)) : '';
});
reg('simCerca', (box) => {
  const side = box.dataset.side, s = SIM[side];
  box.replaceChildren();
  if (!s.id) return;
  const cerca = verStd(opcionesSim(), []).filter((o) => o.id !== s.id && o.ev && esCerca(o, s));
  const propio = opcionesSim().find((o) => o.id === s.id);
  const enValor = propio && propio.ev && esCerca(propio, s);
  if (!cerca.length && !enValor) { box.append(document.createTextNode(T('cercaNada') + ' ')); box.append(el('span', { class: 'lab-muted' }, T('cercaRegla'))); return; }
  if (!cerca.length) return;
  box.append(el('b', null, T('cercaT', '')));
  cerca.forEach((o, i) => {
    const b = el('button', { type: 'button', class: 'sim-reset' }, marcaStd(o) + o.nombre);
    b.onclick = () => { elegir(side, o.id); redibujarSim(); };
    box.append(b, document.createTextNode(i < cerca.length - 1 ? ' · ' : ' '));
  });
  box.append(el('span', { class: 'lab-muted' }, T('cercaRegla')));
});
reg('simMapa', (box) => {
  const ops = verStd(opcionesSim(), [SIM.a.id, SIM.b.id]);
  if (!ops.length) { failMsg(box, dash.data(evId()).status); return; }
  box.replaceChildren();
  const W = Math.max(280, box.clientWidth), H = W < 500 ? 300 : 340, m = { t: 14, r: 64, b: 42, l: 44 }, colX = W - 30;
  const x = d3.scaleLog().domain([1, COSTO_MAX]).range([m.l, W - m.r]).clamp(true);
  const y = d3.scaleLinear().domain([-0.3, 0.8]).range([H - m.b, m.t]).clamp(true);
  const svg = d3.select(box).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', T('ejeGan') + ' / ' + T('ejeMapaX'));
  const ticksX = [1, 5, 10, 50, 100, 500, 1000].filter((v) => W > 620 || [1, 10, 100, 1000].includes(v));
  svg.append('g').attr('class', 'grid').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).tickValues(ticksX).tickSize(-(H - m.b - m.t)).tickFormat('')).call((g) => g.select('.domain').remove());
  svg.append('g').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).tickValues(ticksX).tickFormat(axisFmt(',.0f')));
  svg.append('g').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(6).tickFormat(axisFmt(',.1f')));
  svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(0)).attr('y2', y(0)).style('stroke', 'var(--cds-chart-reference)').style('stroke-dasharray', '3 3');
  svg.append('line').attr('x1', colX - 18).attr('x2', colX + 18).attr('y1', H - m.b).attr('y2', H - m.b).style('stroke', 'var(--cds-chart-axis)');
  svg.append('text').attr('x', colX).attr('y', H - m.b + 16).attr('text-anchor', 'middle').style('font-size', '11px').style('fill', 'var(--cds-text-secondary)').text(T('sinCostoCol'));
  svg.append('text').attr('x', (m.l + W - m.r) / 2).attr('y', H - 4).attr('text-anchor', 'middle').style('font-size', '11px').style('fill', 'var(--cds-text-secondary)').text(T('ejeMapaX'));
  svg.append('text').attr('transform', `translate(10,${(H - m.b + m.t) / 2}) rotate(-90)`).attr('text-anchor', 'middle').style('font-size', '11px').style('fill', 'var(--cds-text-secondary)').text(T('ejeGan'));
  svg.append('line').attr('x1', colX - 22).attr('x2', colX - 22).attr('y1', m.t).attr('y2', H - m.b).style('stroke', 'var(--cds-chart-grid)');
  const iso = svg.append('g');
  const dibujarIso = () => {
    iso.selectAll('*').remove();
    const b = SIM.b;
    if (!(b.gain > 0 && b.cost > 0)) return;
    const ef = b.gain / b.cost;
    const pts = d3.range(0, 101).map((i) => Math.exp((i / 100) * Math.log(COSTO_MAX))).map((c) => ({ c, g: ef * c })).filter((p) => p.g <= 0.8);
    if (pts.length < 2) return;
    iso.append('path').datum(pts).attr('d', d3.area().x((p) => x(p.c)).y0(m.t).y1((p) => y(p.g))).style('fill', VERDE).style('fill-opacity', 0.06);
    iso.append('path').datum(pts).attr('d', d3.line().x((p) => x(p.c)).y((p) => y(p.g))).style('fill', 'none').style('stroke', VERDE).style('stroke-dasharray', '5 4').style('stroke-width', 1.5);
    const last = pts[Math.max(0, Math.floor(pts.length * 0.15))];
    iso.append('text').attr('x', x(last.c) + 6).attr('y', m.t + 12).style('font-size', '11px').style('fill', VERDE).text('↖ ' + T('zonaMejor'));
  };
  dibujarIso();
  const tt = tip(box);
  const px = (o) => (typeof o.cost === 'number' ? x(o.cost) : colX);
  const dots = svg.append('g').selectAll('g').data(ops).join('g').attr('transform', (o) => `translate(${px(o)},${y(o.gain)})`).style('cursor', 'pointer');
  dots.append('circle').attr('r', 6).style('fill', (o) => (o.std ? TIPO_COL[o.tipo] || '#999' : 'var(--color-panel)')).style('fill-opacity', (o) => (o.ev ? 0.9 : 0.5))
    .style('stroke', (o) => (o.std ? 'none' : TIPO_COL[o.tipo] || '#999')).style('stroke-width', 2).style('stroke-dasharray', (o) => (o.std ? null : '2 2'));
  dots.append('circle').attr('class', 'halo').attr('r', 10).style('fill', 'none').style('stroke-width', 2.5);
  dots.append('text').style('font-size', '10.5px').style('fill', 'var(--color-fg)').text((o) => o.corto || String(o.nombre).split(' (')[0]).each(function () { recortar(this, Math.max(70, W / 4)); });
  // Etiquetas sin superposición: se prueba a la derecha, izquierda, arriba y abajo; si no cabe, se oculta (queda el detalle al pasar el cursor)
  const cajas = [];
  ['a', 'b'].forEach((sd) => { const s = SIM[sd]; if (Number.isFinite(s.gain) && Number.isFinite(s.cost)) { const cx = x(Math.max(1, s.cost)), cy = y(s.gain); cajas.push({ x: cx - 16, y: cy - 16, w: 32, h: 32 }, { x: cx + (sd === 'a' ? -30 : 12), y: cy - 26, w: 18, h: 16 }); } });
  ops.forEach((o) => cajas.push({ x: px(o) - 7, y: y(o.gain) - 7, w: 14, h: 14 }));
  const choca = (b) => cajas.some((c) => b.x < c.x + c.w && b.x + b.w > c.x && b.y < c.y + c.h && b.y + b.h > c.y);
  const prioridad = (o) => (o.id === SIM.a.id || o.id === SIM.b.id ? 0 : o.ev ? 1 : 2);
  dots.nodes().map((n) => [n, d3.select(n).datum()]).sort((p, q) => prioridad(p[1]) - prioridad(q[1])).forEach(([n, o]) => {
    const t = d3.select(n).select('text'), w = t.node().getComputedTextLength(), cx = px(o), cy = y(o.gain);
    const cands = [[9, 4, 'start'], [-9, 4, 'end'], [9, -9, 'start'], [9, 17, 'start'], [-9, -9, 'end'], [-9, 17, 'end']];
    let elegido = null;
    for (const [dx, dy, an] of cands) {
      const bx = an === 'start' ? cx + dx : cx + dx - w, b = { x: bx, y: cy + dy - 10, w, h: 13 };
      if (bx < 2 || bx + w > W - 2 || b.y < 0 || b.y + b.h > H - m.b + 6) continue;
      if (!choca(b)) { elegido = [dx, dy, an, b]; break; }
    }
    if (elegido) { t.attr('x', elegido[0]).attr('y', elegido[1]).attr('text-anchor', elegido[2]); cajas.push(elegido[3]); } else t.style('display', 'none');
  });
  const marcar = () => dots.select('.halo').style('stroke', (o) => (esCerca(o, SIM.a) && o.id !== SIM.a.id ? AZUL : esCerca(o, SIM.b) && o.id !== SIM.b.id ? VERDE : 'none')).style('stroke-opacity', 0.8);
  marcar();
  dots.on('mousemove', (ev, o) => tt.show(ev, [marcaStd(o) + o.nombre, (o.gain > 0 ? '+' : '') + f2(o.gain) + ' ' + T('DE') + ' · ' + (typeof o.cost === 'number' ? usd(o.cost) : T('sinCostoCorto')), T('tipo_' + o.tipo), T('clicA')]))
    .on('mouseleave', () => tt.hide())
    .on('click', (ev, o) => { tt.hide(); elegir('a', o.id); redibujarSim(); });
  ['b', 'a'].forEach((side) => {
    const s = SIM[side], c = side === 'a' ? AZUL : VERDE;
    if (!Number.isFinite(s.gain) || !Number.isFinite(s.cost)) return;
    const g = svg.append('g').attr('class', 'sim-mapa-' + side).attr('transform', `translate(${x(Math.max(1, s.cost))},${y(s.gain)})`);
    g.append('circle').attr('r', 14).style('fill', c).style('fill-opacity', 0.15).style('stroke', c).style('stroke-width', 3);
    g.append('text').attr('text-anchor', 'middle').attr('x', side === 'a' ? -21 : 21).attr('y', -13).style('font-size', '13px').style('font-weight', '700').style('fill', c)
      .style('paint-order', 'stroke').style('stroke', 'var(--color-panel)').style('stroke-width', '3px').text(side.toUpperCase());
    g.call(d3.drag()
      .on('start', () => tt.hide())
      .on('drag', (ev) => {
        const cx = Math.max(m.l, Math.min(W - m.r, ev.x)), cy = Math.max(m.t, Math.min(H - m.b, ev.y));
        s.cost = Math.round(x.invert(cx) * 100) / 100; s.gain = Math.round(y.invert(cy) * 100) / 100;
        s.cSrc = 'usuario'; s.gSrc = 'usuario';
        g.attr('transform', `translate(${cx},${cy})`);
        setSlider(side, 'gain', s.gain); setSlider(side, 'cost', s.cost);
        marcar(); if (side === 'b') dibujarIso();
        SIM_DRAWS.forEach((n) => dash.draw(n));
      })
      .on('end', () => dash.draw('simMapa')));
  });
});

/* ===================== Explorador ===================== */

const FLT = { texto: '', fuente: '', costo: '' };
const fuenteDe = (e) => {
  const ev = String(e.enEvidencia || ''), sc = String(e.enScale || ''), out = [];
  if (ev.startsWith('Sí')) out.push('evidencia');
  if (sc.startsWith('Incluido')) out.push('scaleRev');
  if (sc.startsWith('Solo en el repositorio')) out.push('scaleRepo');
  return out;
};
function filtrar(estudios) {
  return estudios.filter((e) => {
    for (const k of ['nivelEvidencia', 'pais', 'region', 'nivelEducativo', 'tecnologia', 'disenoPedagogico', 'diseno', 'verificacion']) if (FLT[k] && e[k] !== FLT[k]) return false;
    if (FLT.fuente && !fuenteDe(e).includes(FLT.fuente)) return false;
    if (FLT.costo === 'con' && typeof e.costoPorEstudiante !== 'number') return false;
    if (FLT.costo === 'sin' && typeof e.costoPorEstudiante === 'number') return false;
    if (FLT.texto && ![e.titulo, e.autores, e.herramienta, e.pais, tr(e, 'pais')].join(' ').toLowerCase().includes(FLT.texto.toLowerCase())) return false;
    return true;
  });
}
const redibujarTabla = () => { dash.draw('tablaEstudios'); dash.draw('nFiltrados'); };
reg('fExplica', (box) => {
  const keys = [];
  ['nivelEvidencia', 'tecnologia', 'disenoPedagogico', 'diseno', 'verificacion'].forEach((k) => { if (FLT[k]) glosDe(FLT[k]).forEach((g) => { if (!keys.includes(g)) keys.push(g); }); });
  box.replaceChildren(...keys.map((k) => { const src = document.getElementById('g-' + k); return src ? src.cloneNode(true) : null; }).filter(Boolean).map((n) => { n.removeAttribute('id'); n.classList.remove('on'); return n; }));
});
reg('fOpc', (sel) => {
  const k = sel.dataset.f;
  const vals = new Map();
  rows('estudios').forEach((e) => { if (e[k]) vals.set(e[k], tr(e, k)); });
  const [sig, larga] = T('expA');
  const expand = (t) => t.replace(new RegExp('\\b' + sig + '\\b'), larga);
  sel.replaceChildren(new Option(T('todos'), ''), ...Array.from(vals).sort((a, b) => a[1].localeCompare(b[1])).map(([v, t]) => new Option(expand(t), v)));
  sel.value = FLT[k] || '';
  sel.onchange = () => { FLT[k] = sel.value; redibujarTabla(); dash.draw('fExplica'); };
});
reg('fFuente', (sel) => {
  sel.replaceChildren(new Option(T('todas'), ''), new Option(T('fuenteEv'), 'evidencia'), new Option(T('fuenteRev'), 'scaleRev'), new Option(T('fuenteRepo'), 'scaleRepo'));
  sel.value = FLT.fuente; sel.onchange = () => { FLT.fuente = sel.value; redibujarTabla(); };
});
reg('fCosto', (sel) => {
  sel.replaceChildren(new Option(T('todos'), ''), new Option(T('conCosto'), 'con'), new Option(T('sinCosto'), 'sin'));
  sel.value = FLT.costo; sel.onchange = () => { FLT.costo = sel.value; redibujarTabla(); };
});
document.querySelectorAll('#fTexto').forEach((i) => i.addEventListener('input', () => { FLT.texto = i.value; redibujarTabla(); }));

let SEL = null;
reg('nFiltrados', (box) => { box.textContent = ok('estudios') ? T('deTotal', filtrar(rows('estudios')).length, rows('estudios').length) : '—'; });
reg('tablaEstudios', (tb) => {
  const d = dash.data('estudios');
  if (d.status !== 'ok') { tb.replaceChildren(); return; }
  const res = rows('resultados');
  tb.replaceChildren(...filtrar(d.data).map((e) => {
    const row = el('tr', { class: 'lab-click' + (SEL === e.id ? ' lab-sel' : ''), 'data-key': encodeURIComponent(e.id) });
    const td1 = el('td'); td1.append(el('div', null, corto(e)), el('div', { class: 'lab-muted' }, tr(e, 'nivelEvidencia') + ' · ' + tr(e, 'diseno')));
    const td2 = el('td'); td2.append(el('div', null, tr(e, 'herramienta')));
    const tg = el('div'); tg.append(tag(tr(e, 'tecnologia'), TEC_COL[e.tecnologia]), tag(tr(e, 'funcion'), 'var(--t-a)'), tag(tr(e, 'disenoPedagogico'), 'var(--t-b)')); td2.append(tg);
    const td3 = el('td', null, tr(e, 'pais'));
    const p = res.find((r) => r.estudio === e.id && r.principal);
    const td4 = el('td');
    if (p) {
      const esDE = String(p.unidad).startsWith('DE');
      const ic = typeof p.ee === 'number' ? ' [' + f2(p.efecto - 1.96 * p.ee) + '; ' + f2(p.efecto + 1.96 * p.ee) + ']' : ' (' + T('sinIC') + ')';
      td4.append(el('div', { class: 'lab-num' }, esDE ? f3(p.efecto) + ' ' + T('DE') + ic : fmt.g(p.efecto) + ' ' + tr(p, 'unidad')), el('div', { class: 'lab-muted' }, tr(p, 'resultado')));
    } else td4.textContent = T('faltante');
    const td5 = el('td', { class: 'lab-num' });
    if (typeof e.costoPorEstudiante === 'number') td5.textContent = f0(e.costoPorEstudiante); else td5.append(pill('fal', T('faltante')));
    const td6 = el('td');
    const a = el('a', { href: e.enlace, target: '_blank', rel: 'noopener' }, T('fuente'));
    a.onclick = (ev) => ev.stopPropagation();
    td6.append(pillVer(e), document.createTextNode(' '), a);
    row.append(td1, td2, td3, td4, td5, td6);
    row.onclick = () => {
      SEL = e.id;
      document.querySelectorAll('#ficha-vacia').forEach((x) => { x.hidden = true; });
      dash.draw('tablaEstudios'); dash.draw('detalle');
      const f = document.getElementById('ficha'); if (f && f.scrollIntoView) f.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    };
    return row;
  }));
});
reg('detalle', (box) => {
  box.replaceChildren();
  if (!SEL || !ok('estudios')) return;
  const e = rows('estudios').find((x) => x.id === SEL);
  if (!e) return;
  const link = el('p', { class: 'lab-small' });
  link.append(pillVer(e), document.createTextNode(' ' + tr(e, 'fuenteConsultada') + ' · '), el('a', { href: e.enlace, target: '_blank', rel: 'noopener' }, T('abrir')));
  const dl = el('dl');
  const K = T('campos');
  const costo = (typeof e.costoPorEstudiante === 'number' ? usd2(e.costoPorEstudiante) + ' ' + T('porEst') + '. ' : T('faltante') + '. ') + tr(e, 'costoPerspectiva') + '. ' + T('fuenteCosto') + ': ' + tr(e, 'costoFuente') + '. ' + T('anioPrecios') + ': ' + (tr(e, 'costoAnio') || T('noAplica'));
  [[K[0], tr(e, 'diseno') + ' (' + tr(e, 'nivelEvidencia') + ')'], [K[1], tr(e, 'muestra')], [K[2], tr(e, 'pais') + ' · ' + tr(e, 'region')],
   [K[3], tr(e, 'nivelEducativo') + ' · ' + tr(e, 'poblacion')], [K[4], tr(e, 'herramienta') + '. ' + tr(e, 'intensidad')],
   [K[5], tr(e, 'tecnologia') + ' · ' + tr(e, 'funcion') + ' · ' + T('usuario') + ': ' + tr(e, 'usuario') + ' · ' + tr(e, 'disenoPedagogico')],
   [K[6], tr(e, 'comparacion') + ' (' + tr(e, 'tipoComparacion') + ')'], [K[7], costo], [K[8], tr(e, 'enEvidencia')], [K[9], tr(e, 'enScale')],
   [K[10], tr(e, 'limitaciones')], [K[11], tr(e, 'metodo') + ' · ' + e.fechaExtraccion]].forEach(([k, v]) => dl.append(el('dt', null, k), el('dd', null, v)));
  const t = el('table'), thead = el('thead'), trh = el('tr');
  T('colsRes').forEach((c) => trh.append(el('th', null, c)));
  thead.append(trh);
  const tb = el('tbody');
  rows('resultados').filter((r) => r.estudio === e.id).forEach((r) => {
    const row = el('tr');
    [tr(r, 'resultado'), tr(r, 'materia'), fmt.g(r.efecto), tr(r, 'unidad'), typeof r.ee === 'number' ? fmt.g(r.ee) : T('noRep'), tr(r, 'seguimiento'), tr(r, 'sinIA'), tr(r, 'significancia'), tr(r, 'ubicacion')].forEach((v) => row.append(el('td', null, v)));
    tb.append(row);
  });
  t.append(thead, tb);
  const wrap = el('div', { class: 'lab-tablewrap' }); wrap.append(t);
  box.append(el('h3', null, e.titulo), el('p', { class: 'lab-small lab-muted' }, e.autores + ' · ' + e.anio + ' · ' + tr(e, 'publicacion')), link, dl, el('h3', null, T('resAprend')), wrap);
});

/* ===================== Impacto ===================== */

const efectosCompletos = () => {
  const res = new Map(rows('resultados').map((r) => [r.id, r]));
  const est = new Map(rows('estudios').map((e) => [e.id, e]));
  return rows('efectosIC').map((r) => ({ ...r, R: res.get(r.id) || {}, E: est.get(r.estudio) || {} }));
};
reg('forestPlot', (box) => {
  const d = dash.data('efectosIC');
  if (d.status !== 'ok' || !d.data) { failMsg(box, d.status); return; }
  box.replaceChildren();
  const data = efectosCompletos().sort((a, b) => (a.agrupado - b.agrupado) || (b.efecto - a.efecto));
  const W = Math.max(280, box.clientWidth), rowH = 40, m = { t: 8, r: 16, b: 30, l: 12 };
  const H = m.t + m.b + data.length * rowH + 10;
  const lo = Math.min(0, d3.min(data, (r) => r.icInf ?? r.efecto)) - 0.05, hi = d3.max(data, (r) => r.icSup ?? r.efecto) + 0.05;
  const x = d3.scaleLinear().domain([lo, hi]).nice().range([m.l, W - m.r]);
  const svg = d3.select(box).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', 'Forest plot');
  const nt = Math.max(3, Math.floor(W / 90));
  svg.append('g').attr('class', 'grid').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(nt).tickSize(-(H - m.b - m.t)).tickFormat('')).call((g) => g.select('.domain').remove());
  svg.append('g').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(nt).tickFormat(axisFmt(',.2~f')));
  svg.append('line').attr('x1', x(0)).attr('x2', x(0)).attr('y1', m.t).attr('y2', H - m.b).style('stroke', 'var(--cds-chart-reference)').style('stroke-dasharray', '3 3');
  const tt = tip(box);
  // Cifra de EvidencIA (regla común): se marca en el resultado del mismo estudio más cercano a ella
  const evTab = new Map(rows(evId()).map((x) => [x.id, x]));
  const evDe = new Map();
  rows('estudios').forEach((e) => { const mm = String(e.enEvidencia || '').match(/fichas? ([a-z0-9-]+)/); const ev = mm ? evTab.get(mm[1]) : null; if (ev && ev.efecto != null && reglaDe(mm[1]) === 'comun') evDe.set(e.id, ev.efecto); });
  const marcaEv = new Map();
  evDe.forEach((v, est) => { const cand = data.filter((r) => r.estudio === est && !r.agrupado); if (!cand.length) return; const best = cand.reduce((p, q) => (Math.abs(q.efecto - v) < Math.abs(p.efecto - v) ? q : p)); marcaEv.set(best.id, v); });
  data.forEach((r, i) => {
    const g = svg.append('g').attr('transform', `translate(0,${m.t + i * rowH + (r.agrupado ? 10 : 0)})`);
    g.append('text').attr('x', m.l).attr('y', 12).style('font-size', '12px').style('fill', 'var(--color-fg)').text(r.etiqueta + ' · ' + tr(r.R, 'resultado') + (r.icInf == null ? ' (' + T('sinIC') + ')' : '')).each(function () { recortar(this, W - m.l - m.r); });
    const cy = 27;
    if (r.icInf != null) g.append('line').attr('x1', x(r.icInf)).attr('x2', x(r.icSup)).attr('y1', cy).attr('y2', cy).style('stroke', r.agrupado ? LILA : AZUL).style('stroke-width', 2);
    if (r.agrupado) g.append('path').attr('d', d3.symbol(d3.symbolDiamond, 110)()).attr('transform', `translate(${x(r.efecto)},${cy})`).style('fill', LILA);
    else g.append('circle').attr('cx', x(r.efecto)).attr('cy', cy).attr('r', 5).style('fill', r.verificacion === 'Verificado' ? AZUL : 'var(--color-panel)').style('stroke', AZUL).style('stroke-width', 2);
    if (marcaEv.has(r.id)) g.append('path').attr('d', d3.symbol(d3.symbolDiamond, 90)()).attr('transform', `translate(${x(marcaEv.get(r.id))},${cy})`).style('fill', 'none').style('stroke', 'var(--t-c)').style('stroke-width', 2);
    g.append('text').attr('x', x(Math.max(r.icSup ?? r.efecto, marcaEv.has(r.id) ? marcaEv.get(r.id) : -Infinity)) + 9).attr('y', cy + 4).style('font-size', '11px').style('fill', 'var(--cds-text-secondary)').text(f3(r.efecto) + (marcaEv.has(r.id) ? ' · EvidencIA ' + f2(marcaEv.get(r.id)) : ''))
      .each(function () { if (x(r.icSup ?? r.efecto) + 9 + this.getComputedTextLength() > W) d3.select(this).attr('x', x(r.icInf ?? r.efecto) - 9).attr('text-anchor', 'end'); });
    g.append('rect').attr('width', W).attr('height', rowH).style('fill', 'transparent')
      .on('mousemove', (ev) => tt.show(ev, [r.etiqueta, tr(r.R, 'resultado'), T('efecto') + ': ' + f3(r.efecto) + ' ' + T('DE') + (marcaEv.has(r.id) ? ' · ' + T('evComun') + ': ' + f2(marcaEv.get(r.id)) : ''), r.icInf != null ? T('ic') + ': ' + f3(r.icInf) + ' – ' + f3(r.icSup) : T('sinEE'), tr(r.E, 'tipoComparacion'), tr(r.R, 'verificacion')]))
      .on('mouseleave', () => tt.hide());
  });
});
reg('strip', (box) => {
  const d = dash.data('efectosIC');
  if (d.status !== 'ok' || !d.data) { failMsg(box, d.status); return; }
  box.replaceChildren();
  const key = box.dataset.g;
  const data = efectosCompletos().filter((r) => !r.agrupado);
  const val = (r) => (key === 'sinIA' || key === 'diferido' ? tr(r.R, key) : tr(r.E, key)) || '—';
  const groups = Array.from(new Set(data.map(val)));
  const W = Math.max(260, box.clientWidth), rowH = 44, m = { t: 6, r: 14, b: 28, l: 10 }, H = m.t + m.b + groups.length * rowH;
  const x = d3.scaleLinear().domain([Math.min(0, d3.min(data, (r) => r.efecto)), d3.max(data, (r) => r.efecto)]).nice().range([m.l, W - m.r]);
  const svg = d3.select(box).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', key);
  svg.append('g').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(Math.max(3, Math.floor(W / 90))).tickFormat(axisFmt(',.1f')));
  svg.append('line').attr('x1', x(0)).attr('x2', x(0)).attr('y1', m.t).attr('y2', H - m.b).style('stroke', 'var(--cds-chart-reference)').style('stroke-dasharray', '3 3');
  const tt = tip(box);
  groups.forEach((gname, i) => {
    const g = svg.append('g').attr('transform', `translate(0,${m.t + i * rowH})`);
    const items = data.filter((r) => val(r) === gname);
    g.append('text').attr('x', m.l).attr('y', 12).style('font-size', '12px').style('fill', 'var(--color-fg)').text(gname + ' (' + T('nRes', items.length) + ')').each(function () { recortar(this, W - m.l - m.r); });
    g.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', 28).attr('y2', 28).style('stroke', 'var(--cds-chart-grid)');
    items.forEach((r) => g.append('circle').attr('cx', x(r.efecto)).attr('cy', 28).attr('r', 6).style('fill', r.verificacion === 'Verificado' ? AZUL : 'var(--color-panel)').style('fill-opacity', r.verificacion === 'Verificado' ? 0.7 : 1).style('stroke', AZUL).style('stroke-width', 2)
      .on('mousemove', (ev) => tt.show(ev, [r.etiqueta, tr(r.R, 'resultado'), f3(r.efecto) + ' ' + T('DE')])).on('mouseleave', () => tt.hide()));
  });
});
reg('paises', (box) => {
  const d = dash.data('cobertura');
  if (d.status !== 'ok' || !d.data) { failMsg(box, d.status); return; }
  box.replaceChildren();
  const est = rows('estudios');
  const nombre = (p) => tr(est.find((e) => e.pais === p), 'pais') || p;
  const data = d.data, W = Math.max(260, box.clientWidth), rowH = 24;
  const svg = d3.select(box).append('svg').attr('width', '100%').attr('role', 'img').attr('aria-label', 'Countries');
  let lw = 0;
  data.forEach((r) => { const t = svg.append('text').style('font-size', '12px').text(nombre(r.pais)); lw = Math.max(lw, t.node().getComputedTextLength()); t.remove(); });
  svg.attr('viewBox', `0 0 ${W} ${data.length * rowH + 8}`);
  const x = d3.scaleLinear().domain([0, d3.max(data, (r) => r.n)]).range([0, W - 50 - lw]);
  data.forEach((r, i) => {
    const y = 4 + i * rowH;
    svg.append('text').attr('x', 8 + lw).attr('y', y + 15).attr('text-anchor', 'end').style('font-size', '12px').style('fill', 'var(--color-fg)').text(nombre(r.pais));
    svg.append('rect').attr('x', lw + 16).attr('y', y + 4).attr('height', 14).attr('width', Math.max(2, x(r.n))).style('fill', AZUL).attr('rx', 2);
    svg.append('text').attr('x', lw + 20 + x(r.n)).attr('y', y + 15).style('font-size', '12px').style('fill', 'var(--cds-text-secondary)').text(r.n);
  });
});
reg('otrasUnidades', (tb) => {
  const d = dash.data('resultados');
  if (d.status !== 'ok') { tb.replaceChildren(); return; }
  const est = new Map(rows('estudios').map((e) => [e.id, e]));
  tb.replaceChildren(...d.data.filter((r) => !String(r.unidad).startsWith('DE')).map((r) => {
    const row = el('tr', { 'data-key': encodeURIComponent(r.id) });
    const e = est.get(r.estudio);
    row.append(el('td', null, e ? corto(e) : r.estudio), el('td', null, tr(r, 'resultado')), el('td', { class: 'lab-num' }, fmt.g(r.efecto)), el('td', null, tr(r, 'unidad')), el('td', { class: 'lab-num' }, typeof r.ee === 'number' ? fmt.g(r.ee) : T('noRep')));
    const td = el('td'); td.append(pillVer(r)); row.append(td);
    return row;
  }));
});

/* ===================== Calculadora ===================== */

function calculateInvestment({ aiGain, alternativeGain, aiCost, alternativeCost }) {
  if (!Number.isFinite(aiGain) || !Number.isFinite(alternativeGain) || !Number.isFinite(aiCost) || !Number.isFinite(alternativeCost) || aiCost <= 0 || alternativeCost <= 0) {
    throw new Error('Invalid inputs');
  }
  const aiEffectiveness = (aiGain / aiCost) * 100;
  const alternativeEffectiveness = (alternativeGain / alternativeCost) * 100;
  const relativeEffectiveness = alternativeEffectiveness !== 0 ? aiEffectiveness / alternativeEffectiveness : null;
  const threshold = aiGain > 0 && alternativeGain > 0 ? (aiGain / alternativeGain) * alternativeCost : null;
  return { threshold, aiEffectiveness, alternativeEffectiveness, relativeEffectiveness, aiIsCompetitive: aiEffectiveness >= alternativeEffectiveness };
}

const C = { init: false, v: { aiGain: NaN, aiCost: NaN, altGain: NaN, altCost: NaN }, st: { aiGain: 'Faltante', aiCost: 'Faltante', altGain: 'Faltante', altCost: 'Faltante' }, selA: 'escenario', selB: 'escenario', meta: { a: null, b: null } };
function opcionesCalc() {
  const lote = efectosCompletos().filter((r) => !r.agrupado).map((r) => ({ id: 'l:' + r.id, grupo: 'lote', std: false, etiqueta: r.etiqueta + ' · ' + tr(r.R, 'resultado'), gain: r.efecto, cost: r.costoPorEstudiante, st: r.verificacion, icInf: r.icInf, icSup: r.icSup, materia: tr(r.R, 'materia'), base: tr(r.E, 'costoPerspectiva') }));
  const nombres = new Map(rows('simulador').map((s) => [s.id, tr(s, 'nombre')]));
  const ev = rows(evId()).filter((r) => r.efecto != null).map((r) => ({ id: 'e:' + r.id, grupo: 'ev', std: reglaDe(r.id) === 'comun', etiqueta: (nombres.get(r.id) ? nombres.get(r.id) + ' · ' : '') + r.estudio, gain: r.efecto, cost: r.costo, st: 'EvidencIA', icInf: r.icInf, icSup: r.icSup, materia: r.queMidio, base: r.basePor100 || r.costoTexto }));
  return ev.concat(lote);
}
function setInput(k, v) { document.querySelectorAll('#calculadora input[data-k="' + k + '"]').forEach((i) => { i.value = Number.isFinite(v) ? String(v) : ''; }); }
function aplicarEscenario(lado) {
  const esc = new Map(rows('escenario').map((r) => [r.parametro, r]));
  const pairs = lado === 'a' ? [['aiGain', 'aiGain'], ['aiCost', 'aiCost']] : [['altGain', 'alternativeGain'], ['altCost', 'alternativeCost']];
  pairs.forEach(([k, p]) => { const r = esc.get(p); C.v[k] = r ? Number(r.valor) : NaN; C.st[k] = r ? (k === 'aiGain' ? 'IlusGain' : 'Ilus') : 'Faltante'; setInput(k, C.v[k]); });
  C.meta[lado] = null;
}
function aplicarOpcion(lado, id) {
  const o = opcionesCalc().find((x) => x.id === id);
  if (!o) return;
  const [kg, kc] = lado === 'a' ? ['aiGain', 'aiCost'] : ['altGain', 'altCost'];
  C.v[kg] = o.gain; C.st[kg] = o.st;
  if (typeof o.cost === 'number') { C.v[kc] = o.cost; C.st[kc] = o.st; } else { C.v[kc] = NaN; C.st[kc] = 'Faltante'; }
  setInput(kg, C.v[kg]); setInput(kc, C.v[kc]);
  C.meta[lado] = o;
}
const CALC_DRAWS = ['badge', 'tipoResultado', 'oOut', 'avisos', 'chartA', 'chartB', 'chartD', 'chartE', 'tornadoChart'];
const redibujarCalc = () => CALC_DRAWS.forEach((n) => dash.draw(n));
dash.onData(() => { if (C.init || !ok('escenario')) return; C.init = true; aplicarEscenario('a'); aplicarEscenario('b'); });
document.querySelectorAll('#calculadora input[data-k]').forEach((inp) => inp.addEventListener('input', () => {
  const k = inp.dataset.k;
  C.v[k] = inp.value === '' ? NaN : Number(inp.value); C.st[k] = inp.value === '' ? 'Faltante' : 'Usuario';
  redibujarCalc();
}));
document.querySelectorAll('#btn-reset-calc').forEach((b) => b.addEventListener('click', () => { C.selA = 'escenario'; C.selB = 'escenario'; aplicarEscenario('a'); aplicarEscenario('b'); dash.draw('selCalc'); redibujarCalc(); }));
document.querySelectorAll('#rangoCosto').forEach((i) => i.addEventListener('input', () => dash.draw('chartE')));

reg('selCalc', (sel) => {
  const lado = sel.dataset.side;
  const otro = lado === 'a' ? C.selB : C.selA;
  const grp = (g, label) => {
    const og = document.createElement('optgroup'); og.label = label;
    verStd(opcionesCalc(), [C.selA, C.selB]).filter((o) => o.grupo === g).forEach((o) => {
      const op = new Option(marcaStd(o) + o.etiqueta + ' · ' + f3(o.gain) + ' ' + T('DE') + ' · ' + (o.cost == null ? T('sinCostoCorto') : usd(o.cost)), o.id);
      if (o.id === otro) op.disabled = true;
      og.append(op);
    });
    return og;
  };
  sel.replaceChildren(...[new Option(lado === 'a' ? T('escA') : T('escB'), 'escenario'), new Option(T('usuarioB'), 'usuario'), grp('ev', T('grpEv')), grp('lote', T('grpLote'))].filter((n) => n.tagName !== 'OPTGROUP' || n.children.length));
  sel.value = lado === 'a' ? C.selA : C.selB;
  sel.onchange = () => {
    const v = sel.value;
    if (lado === 'a') C.selA = v; else C.selB = v;
    if (v === 'escenario') aplicarEscenario(lado);
    else if (v === 'usuario') { (lado === 'a' ? ['aiGain', 'aiCost'] : ['altGain', 'altCost']).forEach((k) => { C.st[k] = Number.isFinite(C.v[k]) ? 'Usuario' : 'Faltante'; }); C.meta[lado] = null; }
    else aplicarOpcion(lado, v);
    dash.draw('selCalc'); redibujarCalc();
  };
});
reg('badge', (span) => {
  const st = C.st[span.dataset.k];
  span.replaceChildren(pill({ Verificado: 'ver', EvidencIA: 'ver', Provisional: 'pro', IlusGain: 'sup', Ilus: 'sup', Usuario: 'sup', Faltante: 'fal' }[st] || '', T('st_' + st)));
});
const resultadoActual = () => { try { return calculateInvestment({ aiGain: C.v.aiGain, alternativeGain: C.v.altGain, aiCost: C.v.aiCost, alternativeCost: C.v.altCost }); } catch (e) { return null; } };
function tipoGlobal() {
  const s = Object.values(C.st);
  if (s.includes('Faltante')) return 'incompleto';
  if (s.includes('Ilus') || s.includes('IlusGain')) return 'ilustrativo';
  if (s.includes('Usuario')) return 'supuestos';
  if (s.includes('Provisional')) return 'provisional';
  return 'verificado';
}
reg('tipoResultado', (s) => {
  const t = tipoGlobal();
  s.replaceChildren(pill({ ilustrativo: 'sup', supuestos: 'sup', provisional: 'pro', verificado: 'ver', incompleto: 'fal' }[t], T('tg_' + t)));
});
reg('oOut', (box) => {
  const r = resultadoActual();
  if (!r) { box.textContent = '—'; return; }
  box.textContent = {
    threshold: r.threshold == null ? T('noInterp') : usd2(r.threshold), ai: f3(r.aiEffectiveness), alt: f3(r.alternativeEffectiveness),
    ratio: r.relativeEffectiveness == null ? T('noDef') : f3(r.relativeEffectiveness), comp: r.aiIsCompetitive ? T('si') : T('no'),
  }[box.dataset.k];
});
reg('avisos', (box) => {
  const out = [];
  const add = (cls, t) => out.push(el('p', { class: cls }, t));
  const v = C.v;
  if (C.st.aiGain === 'Faltante') add('bad', T('fGainA'));
  if (C.st.aiCost === 'Faltante') add('bad', T('fCostA'));
  if (C.st.altGain === 'Faltante') add('bad', T('fGainB'));
  if (C.st.altCost === 'Faltante') add('bad', T('fCostB'));
  if ((Number.isFinite(v.aiCost) && v.aiCost <= 0) || (Number.isFinite(v.altCost) && v.altCost <= 0)) add('bad', T('costoCero'));
  if ((Number.isFinite(v.aiGain) && v.aiGain <= 0) || (Number.isFinite(v.altGain) && v.altGain <= 0)) add('warn', T('ojoNeg'));
  const A = C.meta.a, B = C.meta.b;
  [A, B].forEach((o) => { if (o && !o.std) add('warn', T('calcStd', o.etiqueta)); });
  if (A && B) {
    if (A.materia !== B.materia) add('warn', T('ojoMidio', A.materia, B.materia));
    if (A.cost != null && B.cost != null && A.base !== B.base) add('warn', T('ojoBase', A.base || '—', B.base || '—'));
  }
  [A, B].forEach((o) => { if (o && o.st === 'Provisional') add('warn', o.etiqueta + ': ' + T('st_Provisional')); });
  if (tipoGlobal() === 'ilustrativo') add('lab-muted', T('ilusNota'));
  box.replaceChildren(...out);
});
function needAll(box) { const r = resultadoActual(); if (!r) { box.replaceChildren(); box.textContent = T('completa'); return null; } return r; }

reg('chartA', (box) => {
  const r = needAll(box); if (!r) return;
  box.replaceChildren();
  const data = [{ n: T('iaA'), v: r.aiEffectiveness, c: AZUL }, { n: T('compB'), v: r.alternativeEffectiveness, c: VERDE }];
  const W = Math.max(260, box.clientWidth), m = { t: 6, r: 60, b: 24, l: 120 }, rowH = 34, H = m.t + m.b + data.length * rowH;
  const x = d3.scaleLinear().domain([Math.min(0, d3.min(data, (d) => d.v)), Math.max(0.0001, d3.max(data, (d) => d.v))]).nice().range([m.l, W - m.r]);
  const svg = d3.select(box).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', T('por100'));
  svg.append('g').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(4).tickFormat(axisFmt(',.2f')));
  data.forEach((d, i) => {
    const y = m.t + i * rowH;
    svg.append('text').attr('x', m.l - 8).attr('y', y + 19).attr('text-anchor', 'end').style('font-size', '12px').style('fill', 'var(--color-fg)').text(d.n);
    svg.append('rect').attr('x', Math.min(x(0), x(d.v))).attr('y', y + 6).attr('height', 20).attr('width', Math.abs(x(d.v) - x(0))).style('fill', d.c).attr('rx', 2);
    svg.append('text').attr('x', Math.max(x(0), x(d.v)) + 6).attr('y', y + 20).style('font-size', '12px').style('fill', 'var(--color-fg)').text(f3(d.v));
  });
});
reg('chartB', (box) => {
  const r = needAll(box); if (!r) return;
  box.replaceChildren();
  if (!(C.v.aiGain > 0)) { box.textContent = T('verdNoInterp'); return; }
  const W = Math.max(280, box.clientWidth), H = 240, m = { t: 12, r: 16, b: 36, l: 48 };
  const xmax = Math.max(C.v.aiCost * 2, (r.threshold || 0) * 1.6, 1), xmin = xmax / 40;
  const pts = d3.range(0, 121).map((i) => { const c = xmin + (xmax - xmin) * (i / 120); return { c, y: (C.v.aiGain / c) * 100 }; });
  const x = d3.scaleLinear().domain([0, xmax]).range([m.l, W - m.r]);
  const y = d3.scaleLinear().domain([0, Math.max(r.alternativeEffectiveness * 2.5, r.aiEffectiveness * 1.5)]).nice().range([H - m.b, m.t]);
  const svg = d3.select(box).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', T('equilibrio'));
  const cid = 'clipB' + Math.random().toString(36).slice(2);
  svg.append('defs').append('clipPath').attr('id', cid).append('rect').attr('x', m.l).attr('y', m.t).attr('width', W - m.l - m.r).attr('height', H - m.t - m.b);
  svg.append('g').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(Math.max(3, Math.floor(W / 90))).tickFormat(axisFmt(',.0f')));
  svg.append('g').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickFormat(axisFmt(',.1f')));
  svg.append('text').attr('x', (m.l + W - m.r) / 2).attr('y', H - 4).attr('text-anchor', 'middle').style('font-size', '11px').style('fill', 'var(--cds-text-secondary)').text(T('ejeCosto'));
  svg.append('text').attr('transform', `translate(11,${(H - m.b + m.t) / 2}) rotate(-90)`).attr('text-anchor', 'middle').style('font-size', '11px').style('fill', 'var(--cds-text-secondary)').text(T('por100'));
  const g = svg.append('g').attr('clip-path', `url(#${cid})`);
  g.append('path').datum(pts).attr('d', d3.line().x((p) => x(p.c)).y((p) => y(p.y))).style('fill', 'none').style('stroke', AZUL).style('stroke-width', 2);
  g.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(r.alternativeEffectiveness)).attr('y2', y(r.alternativeEffectiveness)).style('stroke', VERDE).style('stroke-width', 2);
  const lab = (t, xx, yy) => { const n = svg.append('text').attr('x', xx + 8).attr('y', yy).style('font-size', '11px').style('fill', 'var(--color-fg)').text(t); if (xx + 8 + n.node().getComputedTextLength() > W - m.r) n.attr('x', xx - 8).attr('text-anchor', 'end'); };
  if (r.threshold != null) {
    g.append('line').attr('x1', x(r.threshold)).attr('x2', x(r.threshold)).attr('y1', y(r.alternativeEffectiveness)).attr('y2', H - m.b).style('stroke', 'var(--cds-chart-reference)').style('stroke-dasharray', '3 3');
    g.append('circle').attr('cx', x(r.threshold)).attr('cy', y(r.alternativeEffectiveness)).attr('r', 5).style('fill', 'var(--color-panel)').style('stroke', 'var(--color-fg)').style('stroke-width', 2);
    lab(T('equilibrio') + ': ' + usd2(r.threshold), x(r.threshold), y(r.alternativeEffectiveness) - 8);
  }
  if (C.v.aiCost <= xmax) { g.append('circle').attr('cx', x(C.v.aiCost)).attr('cy', y(r.aiEffectiveness)).attr('r', 6).style('fill', AZUL); lab(T('costoActual') + ': ' + usd2(C.v.aiCost), x(C.v.aiCost), y(r.aiEffectiveness) + 16); }
  const tt = tip(box);
  svg.append('rect').attr('x', m.l).attr('y', m.t).attr('width', W - m.l - m.r).attr('height', H - m.t - m.b).style('fill', 'transparent')
    .on('mousemove', (ev) => { const c = Math.max(xmin, x.invert(d3.pointer(ev)[0])); tt.show(ev, [usd2(c), T('iaA') + ': ' + f3((C.v.aiGain / c) * 100), T('compB') + ': ' + f3(r.alternativeEffectiveness)]); })
    .on('mouseleave', () => tt.hide());
});
reg('chartC', (box) => {
  const d = dash.data(evId());
  if (d.status !== 'ok' || !d.data) { failMsg(box, d.status); return; }
  box.replaceChildren();
  const data = d.data.filter((r) => r.efecto != null && r.costo != null);
  if (!data.length) return;
  const nombres = new Map(rows('simulador').map((s) => [s.id, tr(s, 'nombre')]));
  const W = Math.max(280, box.clientWidth), H = 260, m = { t: 14, r: 20, b: 38, l: 48 };
  const x = d3.scaleLog().domain([Math.max(1, d3.min(data, (r) => r.costo) / 1.5), d3.max(data, (r) => r.costo) * 1.5]).range([m.l, W - m.r]);
  const y = d3.scaleLinear().domain([Math.min(0, d3.min(data, (r) => r.icInf ?? r.efecto)), d3.max(data, (r) => r.icSup ?? r.efecto) * 1.1]).nice().range([H - m.b, m.t]);
  const svg = d3.select(box).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', T('ejeGan') + ' / ' + T('ejeCostoC'));
  svg.append('g').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).tickValues([1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000].filter((v) => v >= x.domain()[0] && v <= x.domain()[1])).tickFormat(axisFmt(',.0f')));
  svg.append('g').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickFormat(axisFmt(',.1f')));
  svg.append('text').attr('x', (m.l + W - m.r) / 2).attr('y', H - 4).attr('text-anchor', 'middle').style('font-size', '11px').style('fill', 'var(--cds-text-secondary)').text(T('ejeCostoC') + ' (log)');
  svg.append('text').attr('transform', `translate(11,${(H - m.b + m.t) / 2}) rotate(-90)`).attr('text-anchor', 'middle').style('font-size', '11px').style('fill', 'var(--cds-text-secondary)').text(T('ejeGan'));
  const tt = tip(box);
  data.forEach((r) => {
    if (r.icInf != null) svg.append('line').attr('x1', x(r.costo)).attr('x2', x(r.costo)).attr('y1', y(r.icInf)).attr('y2', y(r.icSup)).style('stroke', r.noGenerativa ? VERDE : AZUL).style('stroke-opacity', 0.4).style('stroke-width', 2);
    svg.append('circle').attr('cx', x(r.costo)).attr('cy', y(r.efecto)).attr('r', 6).style('fill', r.noGenerativa ? VERDE : AZUL)
      .on('mousemove', (ev) => tt.show(ev, [nombres.get(r.id) || r.estudio, f2(r.efecto) + ' ' + T('DE') + ' · ' + usd(r.costo), r.dePor100 != null ? f2(r.dePor100) + ' ' + T('por100') + (r.basePor100 ? ' (' + r.basePor100 + ')' : '') : '', r.queMidio])).on('mouseleave', () => tt.hide());
    const t = svg.append('text').attr('x', x(r.costo) + 9).attr('y', y(r.efecto) + 4).style('font-size', '11px').style('fill', 'var(--color-fg)').text(nombres.get(r.id) || r.estudio).each(function () { recortar(this, Math.max(80, W / 3)); });
    if (x(r.costo) + 9 + t.node().getComputedTextLength() > W) t.attr('x', x(r.costo) - 9).attr('text-anchor', 'end');
  });
});
reg('chartD', (box) => {
  const r = needAll(box); if (!r) return;
  box.replaceChildren();
  const mult = [0.5, 0.67, 0.83, 1, 1.17, 1.33, 1.5];
  const W = Math.max(280, box.clientWidth), m = { t: 8, r: 8, b: 44, l: 62 }, cw = (W - m.l - m.r) / mult.length, ch = 30, H = m.t + m.b + ch * mult.length;
  const cells = [];
  mult.forEach((ma, i) => mult.forEach((mb, j) => { const a = C.v.aiGain * ma, b = C.v.altGain * mb; cells.push({ i, j, a, b, th: a > 0 && b > 0 ? (a / b) * C.v.altCost : null }); }));
  const vals = cells.map((c) => c.th).filter((v) => v != null);
  if (!vals.length) { box.textContent = T('verdNoInterp'); return; }
  const svg = d3.select(box).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', 'Heatmap');
  const col = d3.scaleSequential(document.documentElement.classList.contains('tema-claro') ? d3.interpolateRgb('#FFF7DC', '#C99600') : d3.interpolateRgb('#2E2E33', '#F2C94C')).domain([d3.min(vals), d3.max(vals)]);
  const tt = tip(box);
  cells.forEach((c) => {
    const gx = m.l + c.j * cw, gy = m.t + (mult.length - 1 - c.i) * ch;
    svg.append('rect').attr('x', gx).attr('y', gy).attr('width', cw - 1).attr('height', ch - 1).style('fill', c.th == null ? 'var(--color-bg)' : col(c.th)).style('stroke', mult[c.i] === 1 && mult[c.j] === 1 ? 'var(--color-fg)' : 'none').style('stroke-width', 2)
      .on('mousemove', (ev) => tt.show(ev, [T('ganIA') + ' ' + f3(c.a) + ' · ' + T('ganComp') + ' ' + f3(c.b), c.th == null ? T('noInterp') : usd2(c.th)])).on('mouseleave', () => tt.hide());
    if (cw > 34 && c.th != null) svg.append('text').attr('x', gx + cw / 2).attr('y', gy + ch / 2 + 4).attr('text-anchor', 'middle').style('font-size', '10px').style('pointer-events', 'none').style('fill', d3.hsl(col(c.th)).l < 0.55 ? '#fff' : '#0b0b0b').text(LOC.format(',.1f')(c.th));
  });
  mult.forEach((mm, j) => svg.append('text').attr('x', m.l + j * cw + cw / 2).attr('y', H - m.b + 14).attr('text-anchor', 'middle').style('font-size', '10px').style('fill', 'var(--cds-text-secondary)').text(LOC.format(',.2f')(C.v.altGain * mm)));
  mult.forEach((mm, i) => svg.append('text').attr('x', m.l - 6).attr('y', m.t + (mult.length - 1 - i) * ch + ch / 2 + 4).attr('text-anchor', 'end').style('font-size', '10px').style('fill', 'var(--cds-text-secondary)').text(LOC.format(',.3f')(C.v.aiGain * mm)));
  svg.append('text').attr('x', (m.l + W - m.r) / 2).attr('y', H - 6).attr('text-anchor', 'middle').style('font-size', '11px').style('fill', 'var(--cds-text-secondary)').text(T('ganComp'));
  svg.append('text').attr('transform', `translate(10,${m.t + (ch * mult.length) / 2}) rotate(-90)`).attr('text-anchor', 'middle').style('font-size', '11px').style('fill', 'var(--cds-text-secondary)').text(T('ganIA'));
});
reg('chartE', (box) => {
  const r = needAll(box); if (!r) return;
  box.replaceChildren();
  const pct = Math.max(0, Math.min(90, Number((document.getElementById('rangoCosto') || {}).value) || 0)) / 100;
  const A = C.meta.a;
  const conIC = A && A.icInf != null && C.st.aiGain !== 'Usuario';
  const lista = [];
  if (conIC) {
    const thr = (g) => (g > 0 && C.v.altGain > 0 ? (g / C.v.altGain) * C.v.altCost : null);
    lista.push({ n: T('eGan'), lo: A.icInf, mid: A.gain, hi: A.icSup, f: (v) => (v == null ? '—' : f3(v) + ' ' + T('DE')), k: 'est' });
    lista.push({ n: T('eTh'), lo: thr(A.icInf), mid: thr(A.gain), hi: thr(A.icSup), f: (v) => (v == null ? '—' : usd2(v)), k: 'est' });
  }
  lista.push({ n: T('eCosto', Math.round(pct * 100)), lo: (C.v.aiGain / (C.v.aiCost * (1 + pct))) * 100, mid: r.aiEffectiveness, hi: (C.v.aiGain / (C.v.aiCost * (1 - pct))) * 100, f: (v) => f3(v), k: 'esc' });
  const cont = el('div');
  if (!conIC) cont.append(el('p', { class: 'lab-small lab-muted' }, T('sinIntervalo')));
  lista.forEach((e) => {
    const row = el('div', { style: 'margin:8px 0' });
    row.append(el('div', { class: 'lab-small' }, e.n + ' (' + T(e.k) + ')'));
    const W = Math.max(240, box.clientWidth), H = 26;
    const vs = [e.lo, e.mid, e.hi].filter((v) => v != null && Number.isFinite(v));
    if (vs.length) {
      const svg = d3.select(row).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', e.n);
      const x = d3.scaleLinear().domain([Math.min(0, d3.min(vs)), d3.max(vs) * 1.1 || 1]).range([10, W - 10]);
      const c = e.k === 'esc' ? LILA : AZUL;
      if (e.lo != null && e.hi != null) svg.append('line').attr('x1', x(e.lo)).attr('x2', x(e.hi)).attr('y1', 12).attr('y2', 12).style('stroke', c).style('stroke-width', e.k === 'esc' ? 8 : 2).style('stroke-opacity', e.k === 'esc' ? 0.35 : 1);
      if (e.mid != null) svg.append('circle').attr('cx', x(e.mid)).attr('cy', 12).attr('r', 5).style('fill', c);
    }
    row.append(el('div', { class: 'lab-small lab-muted lab-num' }, T('bajo') + ' ' + e.f(e.lo) + ' · ' + T('central') + ' ' + e.f(e.mid) + ' · ' + T('alto') + ' ' + e.f(e.hi)));
    cont.append(row);
  });
  box.append(cont);
});
reg('tornadoChart', (box) => {
  const r = needAll(box); if (!r) return;
  if (r.relativeEffectiveness == null) { box.textContent = T('noDef'); return; }
  box.replaceChildren();
  const base = r.relativeEffectiveness, keys = ['aiGain', 'aiCost', 'altGain', 'altCost'], names = T('tn');
  const items = keys.map((k, idx) => {
    const calc = (f) => { const v = { ...C.v, [k]: C.v[k] * f }; try { return calculateInvestment({ aiGain: v.aiGain, alternativeGain: v.altGain, aiCost: v.aiCost, alternativeCost: v.altCost }).relativeEffectiveness; } catch (e) { return null; } };
    const a = calc(0.8), b = calc(1.2);
    return { n: names[idx], lo: Math.min(a, b), hi: Math.max(a, b), a, b };
  }).sort((p, q) => (q.hi - q.lo) - (p.hi - p.lo));
  const W = Math.max(280, box.clientWidth), m = { t: 6, r: 50, b: 26, l: 150 }, rowH = 28, H = m.t + m.b + items.length * rowH;
  const x = d3.scaleLinear().domain([Math.min(base, d3.min(items, (i) => i.lo)) * 0.95, Math.max(base, d3.max(items, (i) => i.hi)) * 1.05]).range([m.l, W - m.r]);
  const svg = d3.select(box).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', 'Tornado');
  svg.append('g').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(5).tickFormat(axisFmt(',.2f')));
  svg.append('line').attr('x1', x(base)).attr('x2', x(base)).attr('y1', m.t).attr('y2', H - m.b).style('stroke', 'var(--color-fg)');
  const tt = tip(box);
  items.forEach((it, i) => {
    const y = m.t + i * rowH;
    svg.append('text').attr('x', m.l - 8).attr('y', y + 17).attr('text-anchor', 'end').style('font-size', '12px').style('fill', 'var(--color-fg)').text(it.n);
    svg.append('rect').attr('x', x(it.lo)).attr('y', y + 6).attr('height', 16).attr('width', Math.max(1, x(it.hi) - x(it.lo))).style('fill', AZUL).style('fill-opacity', 0.6)
      .on('mousemove', (ev) => tt.show(ev, [it.n, '−20%: ' + f3(it.a), '+20%: ' + f3(it.b), T('base') + ': ' + f3(base)])).on('mouseleave', () => tt.hide());
  });
});

/* ===================== Costos y escala ===================== */

const S = {};
const leerS = () => { document.querySelectorAll('#simulador input[data-s], #simulador input[data-b]').forEach((i) => { S[i.dataset.s || i.dataset.b] = Number(i.value); }); };
function modeloCostos() {
  leerS();
  const n = Math.max(0, S.nEst || 0), meses = Math.max(0, S.meses || 0);
  const variables = n * (S.sesMes || 0) * meses * (S.costoSesion || 0) + (S.licencia || 0) * (meses / 12) + n * (S.varEst || 0) * meses;
  const fijos = (S.fijo || 0) + (S.docente || 0), total = fijos + variables;
  return { fijos, variables, total, porEst: n > 0 ? total / n : NaN };
}
reg('costosOut', (box) => {
  const r = modeloCostos();
  const tile = (v, l) => { const t = el('div', { class: 'lab-tile' }); t.append(el('span', { class: 'v' }, v), el('span', { class: 'l' }, l)); return t; };
  box.replaceChildren(tile(usd2(r.fijos), T('costosFijos')), tile(usd2(r.variables), T('costosVar')), tile(usd2(r.total), T('costoTot')), tile(Number.isFinite(r.porEst) ? usd2(r.porEst) : '—', T('costoPE')));
});
document.querySelectorAll('#simulador input[data-s]').forEach((i) => i.addEventListener('input', () => dash.draw('costosOut')));
document.querySelectorAll('#simulador input[data-b]').forEach((i) => i.addEventListener('input', () => dash.draw('presupuestoOut')));
document.querySelectorAll('#btn-usar-costo').forEach((b) => b.addEventListener('click', () => {
  const r = modeloCostos();
  if (!Number.isFinite(r.porEst) || r.porEst <= 0) return;
  const v = Math.round(r.porEst * 100) / 100;
  C.v.aiCost = v; C.st.aiCost = 'Usuario'; setInput('aiCost', v);
  document.querySelectorAll('#simulador input[data-b="costoIA"]').forEach((i) => { i.value = String(v); });
  redibujarCalc(); dash.draw('presupuestoOut'); abrir('calculadora');
}));
document.querySelectorAll('#btn-desde-calc').forEach((b) => b.addEventListener('click', () => {
  Object.entries({ costoIA: 'aiCost', costoAlt: 'altCost', ganIA: 'aiGain', ganAlt: 'altGain' }).forEach(([bk, ck]) => {
    if (Number.isFinite(C.v[ck])) document.querySelectorAll('#simulador input[data-b="' + bk + '"]').forEach((i) => { i.value = String(C.v[ck]); });
  });
  dash.draw('presupuestoOut');
}));
const PRESETS = { piloto: { presupuesto: 15000, poblacion: 1000 }, distrito: { presupuesto: 500000, poblacion: 50000 }, nacional: { presupuesto: 20000000, poblacion: 2000000 } };
document.querySelectorAll('#simulador [data-preset]').forEach((b) => b.addEventListener('click', () => {
  Object.entries(PRESETS[b.dataset.preset]).forEach(([k, v]) => document.querySelectorAll('#simulador input[data-b="' + k + '"]').forEach((i) => { i.value = String(v); }));
  dash.draw('presupuestoOut');
}));
reg('presupuestoOut', (box) => {
  leerS();
  const t = el('table'), th = el('thead'), hr = el('tr');
  T('presCols').forEach((c) => hr.append(el('th', null, c)));
  th.append(hr);
  const tb = el('tbody');
  [{ n: T('presIA'), costo: S.costoIA, gan: S.ganIA }, { n: T('presComp'), costo: S.costoAlt, gan: S.ganAlt }].forEach((o) => {
    const row = el('tr');
    if (!(o.costo > 0) || !(S.presupuesto >= 0) || !(S.poblacion > 0)) row.append(el('td', null, o.n), el('td', { colspan: '5' }, T('presFalta')));
    else {
      const at = Math.min(S.poblacion, Math.floor(S.presupuesto / o.costo)), gasto = at * o.costo;
      [o.n, f0(at), usd2(gasto), usd2(S.presupuesto - gasto), fmt.pct(at / S.poblacion), Number.isFinite(o.gan) ? f3((o.gan / o.costo) * 100) : '—'].forEach((v, i) => row.append(el('td', { class: i ? 'lab-num' : '' }, v)));
    }
    tb.append(row);
  });
  t.append(th, tb);
  let umbral = T('noInterp');
  try { const r = calculateInvestment({ aiGain: S.ganIA, alternativeGain: S.ganAlt, aiCost: S.costoIA, alternativeCost: S.costoAlt }); if (r.threshold != null) umbral = usd2(r.threshold); } catch (e) { umbral = '—'; }
  const p = el('p', { class: 'lab-small', style: 'margin-top:8px' });
  p.append(document.createTextNode(T('presUmbral')), el('b', { class: 'lab-num' }, umbral), document.createTextNode(T('presSup')));
  box.replaceChildren(t, p);
});

/* ===================== Brechas y metodología ===================== */

reg('brechasBody', (tb) => {
  const d = dash.data('brechas');
  if (d.status !== 'ok' || !d.data) { tb.replaceChildren(); return; }
  tb.replaceChildren(...d.data.map((r) => {
    const row = el('tr', { 'data-key': encodeURIComponent(r.clave) });
    row.append(el('td', null, T('br_' + r.clave)), el('td', { class: 'lab-num' }, String(r.nEstudios)), el('td', { class: 'lab-num' }, String(r.nBase)), el('td', { class: 'lab-muted' }, r.lista));
    return row;
  }));
});
reg('panorama', (box) => {
  const d = dash.data(panId());
  if (d.status !== 'ok' || !d.data) { box.replaceChildren(el('p', { class: 'lab-small lab-muted' }, d.status === 'loading' ? T('cargando') : d.status === 'connect' ? '' : T('failed'))); return; }
  box.replaceChildren(...d.data.map((r) => el('p', { class: 'lab-small', style: 'margin:0 0 6px' }, r.linea)));
  if (L === 'pt') box.prepend(el('p', { class: 'lab-small lab-muted' }, T('textoConector')));
});
reg('fuentesList', (box) => {
  const d = dash.data('fuentes');
  if (d.status !== 'ok') { failMsg(box, d.status); return; }
  const K = T('fCampos');
  box.replaceChildren(...d.data.map((f) => {
    const c = el('div', { style: 'margin-bottom:12px' });
    const h = el('h3'); h.append(el('a', { href: f.enlace, target: '_blank', rel: 'noopener' }, tr(f, 'nombre')), document.createTextNode(' · ' + tr(f, 'rol')));
    const dl = el('dl');
    [[K[0], tr(f, 'conector')], [K[1], tr(f, 'estado')], [K[2], tr(f, 'cobertura')], [K[3], f.fechaConsulta]].forEach(([k, v]) => dl.append(el('dt', null, k), el('dd', null, v)));
    c.append(h, dl);
    return c;
  }));
});
reg('mapeoResumen', (box) => {
  const d = dash.data('mapeo');
  if (d.status !== 'ok' || !d.data) { failMsg(box, d.status); return; }
  const cnt = d3.rollups(d.data, (v) => v.length, (r) => r.categoria);
  box.replaceChildren(el('p', { class: 'lab-small' }, cnt.map(([k, n]) => T('cat_' + k) + ': ' + n).join(' · ') + ' · ' + T('totalSinDup') + ': ' + d.data.length));
});
reg('mapeoBody', (tb) => {
  const d = dash.data('mapeo');
  if (d.status !== 'ok' || !d.data) { tb.replaceChildren(); return; }
  tb.replaceChildren(...d.data.map((r) => {
    const row = el('tr', { 'data-key': encodeURIComponent(r.id) });
    row.append(el('td', null, r.estudio), el('td', null, T('ev_' + r.evidencia)), el('td', null, T('sc_' + r.scale)), el('td', null, r.atlas === 'incluido' ? T('at_incluido', r.atlasN) : T('at_no_figura')), el('td', null, T('cat_' + r.categoria)));
    return row;
  }));
});

/* ===================== AI and Human Skill Atlas ===================== */

const AF = { rct: true, sinIA: true, diferido: false, subgrupos: false };
const CMP_COL = { ai_vs_bau: 'var(--k1)', ai_vs_active: 'var(--k3)', ai_design: 'var(--k2)', ai_bundled: 'var(--k5)' };
document.querySelectorAll('#atlas-filtros [data-af]').forEach((b) => b.addEventListener('click', () => {
  AF[b.dataset.af] = !AF[b.dataset.af];
  b.setAttribute('aria-pressed', String(AF[b.dataset.af]));
  dash.draw('atlasForest'); dash.draw('atlasConteo');
}));
const atlasFiltradas = () => rows('atlas_estimaciones').filter((r) => typeof r.effect_size_sd === 'number'
  && (!AF.rct || r.design_class !== 'observational') && (!AF.sinIA || !r.outcome_with_ai)
  && (!AF.diferido || r.outcome_timing === 'delayed') && (AF.subgrupos || !r.is_subgroup));
const clavesSitio = () => new Set(rows('estudios').map((e) => e.atlasKey).concat(rows('simulador').map((s) => s.atlasKey)).filter(Boolean));
reg('atlasConteo', (p) => {
  const todas = rows('atlas_estimaciones');
  if (!todas.length) { failMsg(p, dash.data('atlas_estimaciones').status); return; }
  const f = atlasFiltradas();
  p.textContent = T('atlasConteo', f.length, new Set(f.map((r) => r.paper_key)).size, todas.length, todas.filter((r) => typeof r.effect_size_sd !== 'number').length);
});
reg('atlasForest', (box) => {
  const f = atlasFiltradas();
  box.replaceChildren();
  if (!rows('atlas_estimaciones').length) { failMsg(box, dash.data('atlas_estimaciones').status); return; }
  if (!f.length) { box.append(el('p', { class: 'lab-small lab-muted' }, T('atlasVacio'))); return; }
  const papers = new Map(rows('atlas_estudios').map((p) => [p.paper_key, p]));
  const enSitio = clavesSitio();
  const grupos = d3.groups(f, (r) => r.paper_key).map(([k, v]) => ({ k, v, med: d3.median(v, (r) => r.effect_size_sd), p: papers.get(k) || {} })).sort((x, y) => y.med - x.med);
  const W = Math.max(300, box.clientWidth), narrow = W < 560, lw = narrow ? 112 : 170, rh = 20;
  const m = { t: 8, r: 14, b: 34, l: lw }, H = m.t + m.b + grupos.length * rh;
  const lo = Math.max(-1.5, Math.min(-0.2, d3.min(f, (r) => (r.ci_lower ?? r.effect_size_sd)))), hi = Math.min(2.2, Math.max(0.6, d3.max(f, (r) => (r.ci_upper ?? r.effect_size_sd))));
  const x = d3.scaleLinear().domain([lo, hi]).range([m.l, W - m.r]).clamp(true).nice();
  const svg = d3.select(box).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', 'AI Skill Atlas');
  svg.append('g').attr('class', 'grid').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(narrow ? 5 : 8).tickSize(-(H - m.b - m.t)).tickFormat('')).call((g) => g.select('.domain').remove());
  svg.append('g').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(narrow ? 5 : 8).tickFormat(axisFmt(',.1~f')));
  svg.append('text').attr('x', (m.l + W - m.r) / 2).attr('y', H - 4).attr('text-anchor', 'middle').style('font-size', '11px').style('fill', 'var(--cds-text-secondary)').text(T('ejeAtlas'));
  svg.append('line').attr('x1', x(0)).attr('x2', x(0)).attr('y1', m.t).attr('y2', H - m.b).style('stroke', 'var(--cds-chart-reference)').style('stroke-dasharray', '3 3');
  const tt = tip(box);
  grupos.forEach((g, i) => {
    const yc = m.t + i * rh + rh / 2;
    if (i % 2 === 0) svg.append('rect').attr('x', 0).attr('y', yc - rh / 2).attr('width', W).attr('height', rh).style('fill', 'var(--color-fg)').style('fill-opacity', 0.025);
    const lbl = svg.append('text').attr('x', m.l - 8).attr('y', yc + 4).attr('text-anchor', 'end').style('font-size', '11px').style('fill', 'var(--color-fg)')
      .style('font-weight', enSitio.has(g.k) ? '700' : '400').text((g.p.authors_short || g.k) + ' ' + (g.p.year || ''));
    recortar(lbl.node(), lw - 12);
    g.v.forEach((r, j) => {
      const yy = yc + (g.v.length > 1 ? (j - (g.v.length - 1) / 2) * Math.min(4, 12 / g.v.length) : 0), c = CMP_COL[r.comparison_type] || '#888';
      if (r.ci_lower != null && r.ci_upper != null) svg.append('line').attr('x1', x(r.ci_lower)).attr('x2', x(r.ci_upper)).attr('y1', yy).attr('y2', yy).style('stroke', c).style('stroke-opacity', 0.45).style('stroke-width', 1.5);
      svg.append('circle').attr('cx', x(r.effect_size_sd)).attr('cy', yy).attr('r', 3.6).style('fill', r.is_subgroup ? 'var(--color-panel)' : c).style('stroke', c).style('stroke-width', 1.5).style('cursor', 'default')
        .on('mousemove', (ev) => tt.show(ev, [r.study_label || g.k, r.outcome + (r.subgroup ? ' · ' + r.subgroup : ''),
          (r.effect_size_sd > 0 ? '+' : '') + f2(r.effect_size_sd) + ' ' + T('DE') + (r.ci_lower != null ? ' [' + f2(r.ci_lower) + '; ' + f2(r.ci_upper) + ']' : '') + (r.n_total ? ' · n = ' + f0(r.n_total) : ''),
          T('cmp_' + r.comparison_type) + ' · ' + T('tim_' + r.outcome_timing) + ' · ' + (r.country || ''), T('prov_' + r.provenance_review_status)]))
        .on('mouseleave', () => tt.hide());
    });
  });
});
reg('atlasBrechas', (tb) => {
  const d = dash.data('atlasResumen');
  if (d.status !== 'ok' || !d.data) { tb.replaceChildren(); return; }
  tb.replaceChildren(...d.data.map((r) => {
    const row = el('tr', { 'data-key': encodeURIComponent(r.clave) });
    row.append(el('td', null, T('ar_' + r.clave)), el('td', { class: 'lab-num' }, f0(r.n)), el('td', { class: 'lab-num' }, f0(r.base)));
    return row;
  }));
});
reg('cotejoBody', (tb) => {
  const E = rows('estudios'), R = rows('resultados'), A = rows('atlas_estimaciones'), S = rows('simulador');
  if (!E.length || !A.length) { tb.replaceChildren(); return; }
  const ev = new Map(rows(evId()).map((r) => [r.id, r])), em = estdMap();
  const items = [];
  E.filter((e) => e.atlasKey).forEach((e) => {
    const m = String(e.enEvidencia).match(/fichas? ([a-z0-9-]+)/);
    const r = R.find((x) => x.estudio === e.id && x.principal);
    items.push({ nombre: corto(e), lote: r && r.unidad === 'DE' ? r.efecto : null, loteOtra: !!(r && r.unidad !== 'DE'), evid: m ? m[1] : null, atlasKey: e.atlasKey });
  });
  S.filter((s) => s.atlasKey && !items.some((i) => i.evid === s.id)).forEach((s) => items.push({ nombre: tr(s, 'nombre'), lote: null, evid: s.id, atlasKey: s.atlasKey }));
  const near = (p, q) => Math.abs(p - q) <= 0.02 + 1e-9;
  tb.replaceChildren(...items.map((it) => {
    const evr = it.evid ? ev.get(it.evid) : null;
    const evVal = evr && evr.efecto != null ? evr.efecto : null;
    const at = A.filter((r) => r.paper_key === it.atlasKey && !r.is_subgroup && typeof r.effect_size_sd === 'number').map((r) => r.effect_size_sd);
    const nums = [it.lote, evVal].filter((v) => v != null);
    let lect;
    if (nums.length + (at.length ? 1 : 0) < 2) lect = pill('', T('cotUna'));
    else {
      const base = nums.length ? nums : [at[0]];
      const okBase = base.every((v) => near(v, base[0]));
      const okAt = !at.length || base.every((v) => at.some((w) => near(v, w)));
      lect = okBase && okAt ? pill('ver', T('cotCoinciden')) : pill('pro', T('cotDifieren'));
    }
    const reg_ = it.evid ? em.get(it.evid) : null;
    const reglaTd = el('td');
    if (reg_) { reglaTd.append(pill(reg_.regla === 'comun' ? 'ver' : 'fal', reg_.regla === 'comun' ? T('reglaComun') : T('reglaExc'))); reglaTd.title = tr(reg_, 'detalle'); }
    else reglaTd.append(el('span', { class: 'lab-muted' }, T('reglaSin')));
    const sgn = (v) => (v > 0 ? '+' : '') + f2(v);
    const row = el('tr', { 'data-key': encodeURIComponent(it.atlasKey) });
    row.append(el('td', null, it.nombre),
      el('td', { class: 'lab-num' }, it.lote != null ? sgn(it.lote) : it.loteOtra ? T('otraUnidad') : '—'),
      el('td', { class: evVal != null ? 'lab-num' : 'lab-muted' }, evVal != null ? sgn(evVal) : it.evid ? T('fueraTabla') : '—'),
      el('td', { class: 'lab-num' }, at.length ? at.slice(0, 4).map(sgn).join(' · ') + (at.length > 4 ? ' +' + (at.length - 4) : '') : '—'),
      reglaTd);
    const tdL = el('td'); tdL.append(lect); row.append(tdL);
    return row;
  }));
});

/* ===================== Lecciones para implementar ===================== */

const LEC = { sel: null };
const LEC_HEX = { consistente: '#1e3a8a', moderada: '#2f6fd6', parcial: '#5ab4e8', guias: '#7b61c9', pendiente: '#b8b8b8' };
const LEC_COL = { consistente: 'var(--ev1)', moderada: 'var(--ev2)', parcial: 'var(--ev3)', guias: 'var(--ev4)', pendiente: 'var(--ev5)' };
const lecPill = (col, txt) => { const s = el('span', { class: 'lec-pill' }, txt); s.style.setProperty('--pc', col); return s; };
const NIV_COL = { '1': 'var(--ev1)', '2': 'var(--ev2)', '3': 'var(--ev3)', '4': 'var(--ev4)', pol: 'var(--ev4)', atlas: 'var(--k4)' };
reg('lecTiles', (box) => {
  const ts = rows('lecciones');
  if (!ts.length) { failMsg(box, dash.data('lecciones').status); return; }
  box.replaceChildren(...ts.map((t, i) => {
    const pend = !t.piloto;
    const b = el('button', { type: 'button', class: 'lec-tile', 'aria-pressed': String(LEC.sel === t.id) });
    if (pend) b.disabled = true;
    b.style.setProperty('--fc', LEC_COL[t.fuerza] || '#999');
    b.append(el('span', { class: 'n' }, T('lecTema', i + 1) + ' · ' + T('lecFuerza_' + t.fuerza)), el('span', { class: 't' }, tr(t, 'titulo')), el('span', { class: 'l' }, pend ? tr(t, 'pregunta') : tr(t, 'leccion')));
    if (!pend) b.append(el('span', { class: 'abrir' }, LEC.sel === t.id ? T('lecCerrar') : T('lecAbrir')));
    b.onclick = () => { const abre = LEC.sel !== t.id; LEC.sel = abre ? t.id : null; dash.draw('lecTiles'); dash.draw('lecDetalle'); dash.draw('lecPdf'); const d = document.getElementById('lec-detalle'); if (abre && d && d.scrollIntoView) setTimeout(() => d.scrollIntoView({ behavior: 'smooth', block: 'start' }), 40); };
    return b;
  }));
});
reg('lecDetalle', (box) => {
  const ts = rows('lecciones');
  box.replaceChildren();
  const t = ts.find((x) => x.id === LEC.sel);
  if (!t) return;
  const c = el('article', { class: 'lec-card' });
  c.style.setProperty('--fc', LEC_COL[t.fuerza] || '#999');
  const cerrar = el('button', { type: 'button', class: 'lec-cerrar' }, '✕ ' + T('lecCerrar'));
  cerrar.onclick = () => { LEC.sel = null; dash.draw('lecTiles'); dash.draw('lecDetalle'); dash.draw('lecPdf'); const g = document.getElementById('lec-bloque'); if (g && g.scrollIntoView) g.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const top = el('p', { class: 'q' }, tr(t, 'titulo') + ' · ' + tr(t, 'pregunta'));
  c.append(cerrar, top);
  if (!t.piloto) { c.append(el('p', { class: 'res' }, T('lecPendiente'))); box.append(c); return; }
  c.append(el('h3', { class: 'h' }, tr(t, 'leccion')));
  const pf = el('p', { style: 'margin:0 0 10px' }); pf.append(lecPill(LEC_COL[t.fuerza] || '#999', T('lecFuerza_' + t.fuerza))); c.append(pf);
  c.append(el('p', { class: 'res' }, tr(t, 'resumen')));
  const grid = el('div', { class: 'lec-grid' });
  const acc = el('div', { class: 'lec-box lec-acc' }); acc.append(el('h4', null, T('lecHacer')));
  const ul = el('ul'); (t.acciones || []).forEach((x) => ul.append(el('li', null, tr(x, 't')))); acc.append(ul);
  const ns = el('div', { class: 'lec-box' }); ns.append(el('h4', null, T('lecNoSabe')), el('p', { style: 'margin:0;font-size:13.5px;line-height:1.5' }, tr(t, 'noSabemos')), el('p', { class: 'lec-med' }, T('lecMedicion') + ': ' + tr(t, 'medicion')));
  grid.append(acc, ns); c.append(grid);
  const TCOL = { causal: 'var(--ev1)', contexto: 'var(--ev3)', guia: 'var(--ev4)' };
  ['causal', 'contexto', 'guia'].forEach((tier) => {
    const items = (t.evidencia || []).filter((e) => e.tier === tier);
    const sec = el('section', { class: 'lec-tier' });
    const h = el('h4'); const i = el('i'); i.style.background = TCOL[tier]; h.append(i, document.createTextNode(T('lecTier_' + tier) + (items.length ? ' (' + items.length + ')' : ''))); sec.append(h);
    if (!items.length) { sec.append(el('p', { class: 'vacio' }, T('lecTierVacio'))); c.append(sec); return; }
    const l = el('ul', { class: 'lec-ev' });
    items.forEach((e) => {
      const li = el('li');
      li.append(el('a', { class: 'ref', href: e.url, target: '_blank', rel: 'noopener' }, e.ref), lecPill(NIV_COL[e.nivel] || '#888', T('lecNivel', e.nivel)), document.createTextNode(tr(e, 'texto')));
      l.append(li);
    });
    sec.append(l); c.append(sec);
  });
  const MAP = LEC_MAP;
  if (MAP[t.id] && expEstudios().length) {
    const b = el('button', { type: 'button', class: 'lab-btn destacado', style: 'margin-top:14px' }, T('exExplorar'));
    b.onclick = () => { EXP.els = MAP[t.id].slice(); EXP.max = 12; expRedibujar(); const x = document.getElementById('explorar'); if (x) x.open = true; if (x && x.scrollIntoView) x.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    c.append(b);
  }
  box.append(c);
});

/* ===================== Explorador por elemento ===================== */

const EXP_GRUPOS = [['personas', ['docentes']], ['infra', ['infraestructura', 'lugar']], ['uso', ['dosis', 'diseno']], ['pedagogia', ['pedagogia']], ['eq', ['equidad', 'privacidad', 'costo']]];
const EXP_EXTRA = ['comparacion', 'medicion', 'cautelas'];
const EXP_GCOL = { personas: 'var(--g1)', infra: 'var(--g2)', uso: 'var(--g3)', pedagogia: 'var(--g4)', eq: 'var(--g5)' };
const EXP_DCOL = {};
EXP_GRUPOS.forEach(([g, ks]) => ks.forEach((k) => { EXP_DCOL[k] = EXP_GCOL[g]; }));
const EXP_COND = { formacion: (c) => c.formacionDocente === 'yes', adulto: (c) => c.adultoPresente === 'yes', compartido: (c) => c.dispositivo === 'shared', conect: (c) => c.conectividad === 'low_bandwidth' || c.conectividad === 'offline', curriculo: (c) => c.alineadoCurriculo === 'yes', equidad: (c) => !!c.equidadReportada, costo: (c) => !!c.costoReportado, privacidad: (c) => !!c.privacidadReportada };
const MATERIA = { mathematics: ['matemática', 'mathematics', 'matemática'], math: ['matemática', 'math', 'matemática'], physics: ['física', 'physics', 'física'], english: ['inglés', 'English', 'inglês'], reading: ['lectura', 'reading', 'leitura'], writing: ['escritura', 'writing', 'escrita'], science: ['ciencias', 'science', 'ciências'], programming: ['programación', 'programming', 'programação'], economics: ['economía', 'economics', 'economia'] };
const materiaTr = (m) => { const k = String(m || '').toLowerCase(); const e = MATERIA[k]; return e ? e[{ es: 0, en: 1, pt: 2 }[L]] : m; };
const EXP = { els: ['docentes'], f: { nivel: '', ingreso: '', tipo: '', lugar: '', veredicto: '', cond: '' }, q: '', solo: true, orden: 'info', cmp: [], max: 12 };
const VER_COL = { positive: 'ver', mixed: 'pro', no_effect: '', negative: 'fal' };
const txt = (o) => (o ? (o[L] || o.es || o.en || '') : '');
const expEstudios = () => rows('estudiosElementos');
function expFiltrados() {
  const q = EXP.q.trim().toLowerCase();
  return expEstudios().filter((s) => {
    const f = EXP.f;
    if (f.nivel && !(s.nivelEducativo || []).includes(f.nivel)) return false;
    if (f.ingreso && s.ingreso !== f.ingreso) return false;
    if (f.tipo && !(s.tipo || []).includes(f.tipo)) return false;
    if (f.lugar && !(s.lugar || []).includes(f.lugar)) return false;
    if (f.veredicto && s.veredicto !== f.veredicto) return false;
    if (f.cond && !(EXP_COND[f.cond] && EXP_COND[f.cond](s.codigos || {}))) return false;
    if (EXP.solo && EXP.els.length && !EXP.els.some((k) => s.elementos && s.elementos[k])) return false;
    if (q) { const hay = [s.cita, s.titulo, s.pais, s.herramienta, s.materia].concat(EXP.els.map((k) => txt(s.elementos && s.elementos[k]))).join(' ').toLowerCase(); if (!hay.includes(q)) return false; }
    return true;
  });
}
function expOrdenar(arr) {
  const info = (s) => EXP.els.filter((k) => s.elementos && s.elementos[k]).length;
  const ef = (s) => (s.efecto && typeof s.efecto.comun === 'number' ? s.efecto.comun : -9);
  return arr.slice().sort((a, b) => (EXP.orden === 'efecto' ? ef(b) - ef(a) : EXP.orden === 'cita' ? String(a.cita).localeCompare(String(b.cita)) : info(b) - info(a) || ef(b) - ef(a)));
}
const expRedibujar = () => ['expChips', 'expConteo', 'expLista', 'expComparar'].forEach((n) => dash.draw(n));
reg('expChips', (box) => {
  const all = expEstudios();
  if (!all.length) { failMsg(box, dash.data('estudiosElementos').status); return; }
  box.replaceChildren(...EXP_GRUPOS.map(([g, ks]) => {
    const d = el('div', { class: 'exp-grupo' });
    d.style.setProperty('--dc', EXP_GCOL[g]);
    d.append(el('div', { class: 'g' }, T('exGrp_' + g)));
    ks.forEach((k) => {
      const n = all.filter((s) => s.elementos && s.elementos[k]).length;
      const b = el('button', { type: 'button', class: 'exp-chip', 'aria-pressed': String(EXP.els.includes(k)) });
      b.append(document.createTextNode(T('exEl_' + k)), el('small', null, T('exDe', n, all.length)));
      b.onclick = () => { EXP.els = EXP.els.includes(k) ? EXP.els.filter((x) => x !== k) : EXP.els.concat(k); EXP.max = 12; expRedibujar(); };
      d.append(b);
    });
    return d;
  }));
});
reg('expFiltros', (box) => {
  const all = expEstudios();
  if (!all.length) { box.replaceChildren(); return; }
  const uniq = (f) => Array.from(new Set(all.flatMap((s) => [].concat(f(s) || []))).values()).filter(Boolean);
  const sel = (key, label, vals, pref) => {
    const l = el('label', null, T(label));
    const s = el('select');
    s.append(new Option(T('exTodos'), ''));
    vals.forEach((v) => s.append(new Option(T(pref + v) === pref + v ? v : T(pref + v), v)));
    s.value = EXP.f[key];
    s.onchange = () => { EXP.f[key] = s.value; EXP.max = 12; expRedibujar(); };
    l.append(s); return l;
  };
  const ordenN = ['early_childhood', 'primary', 'lower_secondary', 'upper_secondary', 'higher_education', 'adults', 'teachers'];
  const niv = uniq((s) => s.nivelEducativo).sort((a, b) => ordenN.indexOf(a) - ordenN.indexOf(b));
  const ing = ['low', 'lower_middle', 'upper_middle', 'high'].filter((v) => all.some((s) => s.ingreso === v));
  const tip = uniq((s) => s.tipo);
  const lug = ['in_class', 'school_other_time', 'after_school', 'home', 'online', 'lab'].filter((v) => all.some((s) => (s.lugar || []).includes(v)));
  const ver = ['positive', 'mixed', 'no_effect', 'negative'].filter((v) => all.some((s) => s.veredicto === v));
  const bus = el('label', null, T('exBuscar'));
  const inp = el('input', { type: 'search', placeholder: 'Copilot, India, …' }); inp.value = EXP.q;
  inp.oninput = () => { EXP.q = inp.value; EXP.max = 12; ['expConteo', 'expLista'].forEach((n) => dash.draw(n)); };
  bus.append(inp);
  const ord = el('label', null, T('exF_orden')); const so = el('select');
  ['info', 'efecto', 'cita'].forEach((v) => so.append(new Option(T('exOrd_' + v), v))); so.value = EXP.orden;
  so.onchange = () => { EXP.orden = so.value; dash.draw('expLista'); }; ord.append(so);
  const tg = el('label', { class: 'exp-tog' }); const cb = el('input', { type: 'checkbox' }); cb.checked = EXP.solo;
  cb.onchange = () => { EXP.solo = cb.checked; ['expConteo', 'expLista'].forEach((n) => dash.draw(n)); }; tg.append(cb, document.createTextNode(T('exSolo')));
  const cond = Object.keys(EXP_COND).filter((k) => all.some((s) => EXP_COND[k](s.codigos || {})));
  box.replaceChildren(sel('cond', 'exF_cond', cond, 'exCond_'), sel('nivel', 'exF_nivel', niv, 'exNiv_'), sel('ingreso', 'exF_ingreso', ing, 'exIng_'), sel('tipo', 'exF_tipo', tip, 'exTipo_'), sel('lugar', 'exF_lugar', lug, 'exLug_'), sel('veredicto', 'exF_veredicto', ver, 'exVer_'), bus, ord, tg);
});
reg('expConteo', (span) => { span.textContent = expEstudios().length ? T('exConteo', expFiltrados().length, expEstudios().length) : ''; });
function expElemento(s, k) {
  const r = el('div', { class: 'exp-el' });
  if (EXP_DCOL[k]) r.style.setProperty('--dc', EXP_DCOL[k]);
  r.append(el('span', { class: 'k' }, T('exEl_' + k)));
  const v = s.elementos && s.elementos[k];
  const c = el('span');
  if (v) { c.append(document.createTextNode(txt(v))); if (v.pag) c.append(el('span', { class: 'pg' }, '[' + v.pag + ']')); } else c.append(el('span', { class: 'ni' }, T('exNoInf')));
  r.append(c); return r;
}
function expCabecera(s, conPick) {
  const h = el('div', { class: 'exp-est-h' });
  h.append(el('a', { href: s.url, target: '_blank', rel: 'noopener' }, s.cita));
  const meta = [s.pais, (s.nivelEducativo || []).map((n) => T('exNiv_' + n)).join(', '), materiaTr(s.materia), s.herramienta].filter(Boolean).join(' · ');
  h.append(el('span', { class: 'exp-meta' }, meta));
  if (conPick) {
    const lab = el('label', { class: 'exp-pick' }); const cb = el('input', { type: 'checkbox' }); cb.checked = EXP.cmp.includes(s.id);
    cb.disabled = !cb.checked && EXP.cmp.length >= 3;
    cb.onchange = () => { EXP.cmp = cb.checked ? EXP.cmp.concat(s.id) : EXP.cmp.filter((x) => x !== s.id); ['expLista', 'expComparar'].forEach((n) => dash.draw(n)); };
    lab.append(cb, document.createTextNode(T('exComparar'))); h.append(lab);
  }
  return h;
}
function expEfecto(s) {
  const p = el('div', { class: 'exp-ef' });
  if (s.veredicto) p.append(pill(VER_COL[s.veredicto] || '', T('exVer_' + s.veredicto)), document.createTextNode(' '));
  if (s.efecto && s.efecto.texto) p.append(document.createTextNode(txt(s.efecto.texto)));
  if (s.advertenciaNivel) p.append(document.createTextNode(' '), pill('pro', T('exNivelAdv') + ' ⚠'));
  return p;
}
reg('expLista', (box) => {
  box.replaceChildren();
  if (!expEstudios().length) return;
  if (!EXP.els.length) { box.append(el('p', { class: 'lab-small lab-muted' }, T('exElegir'))); return; }
  const arr = expOrdenar(expFiltrados());
  if (!arr.length) { box.append(el('p', { class: 'lab-small lab-muted' }, T('exNada'))); return; }
  arr.slice(0, EXP.max).forEach((s) => {
    const c = el('article', { class: 'exp-est' });
    c.append(expCabecera(s, true), expEfecto(s));
    if (s.aprendizaje) { const p = el('p', { class: 'exp-take' }); p.append(el('b', null, T('exAprende') + ': '), document.createTextNode(txt(s.aprendizaje))); c.append(p); }
    EXP.els.forEach((k) => c.append(expElemento(s, k)));
    const det = el('details'); det.append(el('summary', { class: 'lab-small' }, T('exEl_comparacion') + ', ' + T('exEl_medicion').toLowerCase() + ', ' + T('exEl_cautelas').toLowerCase()));
    EXP_EXTRA.forEach((k) => det.append(expElemento(s, k))); c.append(det);
    box.append(c);
  });
  if (arr.length > EXP.max) { const b = el('button', { type: 'button', class: 'lab-btn exp-mas' }, T('exVerMas', Math.min(12, arr.length - EXP.max))); b.onclick = () => { EXP.max += 12; dash.draw('expLista'); }; box.append(b); }
});
reg('expComparar', (box) => {
  box.replaceChildren();
  const all = new Map(expEstudios().map((s) => [s.id, s]));
  const sel = EXP.cmp.map((id) => all.get(id)).filter(Boolean);
  if (!sel.length) { if (expEstudios().length) box.append(el('p', { class: 'lab-small lab-muted', style: 'margin:0 0 6px' }, T('exCmpAyuda'))); return; }
  const head = el('div', { class: 'exp-paso', style: 'margin-top:0' }); head.append(el('b', null, T('exCmpTit', sel.length)));
  const q = el('button', { type: 'button', class: 'sim-reset' }, T('exCmpQuitar')); q.onclick = () => { EXP.cmp = []; ['expLista', 'expComparar'].forEach((n) => dash.draw(n)); }; head.append(q);
  const t = el('table'); const tr0 = el('tr'); tr0.append(el('th'));
  sel.forEach((s) => { const th = el('th'); th.append(el('a', { href: s.url, target: '_blank', rel: 'noopener' }, s.cita), el('div', { class: 'exp-meta' }, [s.pais, s.herramienta].filter(Boolean).join(' · '))); tr0.append(th); });
  t.append(tr0);
  const fila = (lab, f, k) => { const r = el('tr'); const th = el('th', k && EXP_DCOL[k] ? { class: 'dim' } : null, lab); if (k && EXP_DCOL[k]) th.style.setProperty('--dc', EXP_DCOL[k]); r.append(th); sel.forEach((s) => { const td = el('td'); f(s, td); r.append(td); }); t.append(r); };
  fila(T('efecto'), (s, td) => td.append(expEfecto(s)));
  EXP.els.concat(EXP_EXTRA.slice(0, 2)).forEach((k) => fila(T('exEl_' + k), (s, td) => { const v = s.elementos && s.elementos[k]; if (v) { td.append(document.createTextNode(txt(v))); if (v.pag) td.append(el('span', { class: 'exp-meta' }, ' [' + v.pag + ']')); } else td.append(el('span', { class: 'exp-meta' }, T('exNoInf'))); }, k));
  const w = el('div', { class: 'lab-tablewrap' }); w.append(t);
  box.append(head, w);
});

/* ===================== Mapa de factores (Consensus + EvidencIA) ===================== */

// 'docente' (apoyo docente y supervisión humana) se dejó fuera del mapa a pedido: solo 8 estudios lo probaron y los resultados están divididos.
const MF_FAC = ['acceso', 'pedagogia', 'duracion', 'contexto', 'diseno', 'formacion', 'estudiantes', 'materia'];
const MF_ANIOS = [2025, 2026];
const MF_COL = { crit: 'var(--mf1)', mixto: 'var(--mf2)', menos: 'var(--mf3)' };
const MF = { f: null, y: null };
const mfEst = () => rows('mapaFactores');
const mfDe = (f, y) => mfEst().filter((s) => s.factores && s.factores[f] && (y == null || s.anio === y));
const mfCuenta = (lista, f) => { const c = { C: 0, M: 0, N: 0 }; lista.forEach((s) => { c[s.factores[f]]++; }); c.n = c.C + c.M + c.N; return c; };
const mfClase = (c) => (!c.n ? 'vacio' : c.C / c.n >= 0.6 ? 'crit' : c.N / c.n >= 0.5 ? 'menos' : 'mixto');
function mfAbrir(f, y) { MF.f = (MF.f === f && MF.y === y) ? null : f; MF.y = MF.f ? y : null; dash.draw('mfGrid'); dash.draw('mfPanel'); if (MF.f) { const p = document.querySelector('[data-draw="mfPanel"]'); if (p && p.scrollIntoView) setTimeout(() => p.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 30); } }
const mfVerde = (p) => 'color-mix(in srgb, var(--mf-hi) ' + Math.round((0.08 + 0.92 * p) * 100) + '%, var(--mf-lo))';
const mfOrden = () => MF_FAC.map((f) => { const c = mfCuenta(mfDe(f, null), f); return { f, c, p: c.n ? c.C / c.n : 0 }; }).sort((a, b) => a.p - b.p || a.c.n - b.c.n);
reg('mfGrid', (box) => {
  const all = mfEst();
  if (!all.length) { failMsg(box, dash.data('mapaFactores').status); return; }
  const eje = el('div', { class: 'mf-eje lab-small' }); eje.append(el('span', null, '← ' + T('mfMenosCrit')), el('i', { class: 'mf-grad', 'aria-hidden': 'true' }), el('span', null, T('mfMasCrit') + ' →'));
  const fila = el('div', { class: 'mf-fila', role: 'list' });
  const tipBox = el('div', { class: 'mf-tip', role: 'tooltip', id: 'mf-tip' }); tipBox.hidden = true;
  const mostrar = (b, s) => {
    tipBox.replaceChildren(el('b', null, T('mf_' + s.f)), el('div', { class: 'mf-tip-n' }, T('mfPct', Math.round(s.p * 100), s.c.n)), el('p', null, T('mft_' + s.f)), el('div', { class: 'mf-tip-n' }, T('mfToca')));
    tipBox.hidden = false;
    const r = box.getBoundingClientRect(), rb = b.getBoundingClientRect(), w = Math.min(320, box.clientWidth - 8);
    tipBox.style.width = w + 'px';
    const left = Math.max(4, Math.min(rb.left - r.left + rb.width / 2 - w / 2, box.clientWidth - w - 4));
    tipBox.style.left = left + 'px'; tipBox.style.top = (rb.bottom - r.top + 8) + 'px';
  };
  const ocultar = () => { tipBox.hidden = true; };
  mfOrden().forEach((s) => {
    const poca = s.c.n < 8;
    const b = el('button', { type: 'button', role: 'listitem', class: 'mf-tile' + (poca ? ' poca' : '') + (MF.f === s.f ? ' on' : ''), 'aria-describedby': 'mf-tip' });
    b.style.background = mfVerde(s.p); if (s.p >= 0.6) b.classList.add('osc');
    b.append(el('span', { class: 'mf-tile-n' }, T('mf_' + s.f)), el('span', { class: 'mf-tile-p' }, Math.round(s.p * 100) + ' %'), el('span', { class: 'mf-tile-s' }, T('mfTileSub', s.c.n, s.c.C)));
    if (poca) b.append(el('span', { class: 'mf-tile-poca' }, T('mfPocos')));
    b.setAttribute('aria-label', T('mf_' + s.f) + ': ' + T('mfPct', Math.round(s.p * 100), s.c.n) + '. ' + T('mft_' + s.f));
    b.addEventListener('mouseenter', () => mostrar(b, s)); b.addEventListener('focus', () => mostrar(b, s));
    b.addEventListener('mouseleave', ocultar); b.addEventListener('blur', ocultar);
    b.onclick = () => { ocultar(); mfAbrir(s.f, 'all'); };
    fila.append(b);
  });
  box.replaceChildren(eje, fila, tipBox);
});
reg('mfResumen', (box) => {
  if (!mfEst().length) { box.replaceChildren(); return; }
  const st = MF_FAC.map((f) => { const c = mfCuenta(mfDe(f, null), f); return { f, c, p: c.n ? c.C / c.n : 0 }; });
  const fuertes = st.filter((s) => s.c.n >= 8).sort((a, b) => b.p - a.p || b.c.n - a.c.n);
  const mas = fuertes.slice(0, 3);
  const menos = st.filter((s) => s.c.n >= 8 && !mas.includes(s)).sort((a, b) => a.p - b.p).slice(0, 2);
  const poca = st.filter((s) => s.c.n < 8);
  const linea = (lab, arr, fn) => { const p = el('p'); p.append(el('b', null, lab + ': ')); p.append(document.createTextNode(arr.map(fn).join('; ') + '.')); return p; };
  const pct = (s) => T('mf_' + s.f) + ' (' + T('mfPct', Math.round(s.p * 100), s.c.n) + ')';
  const out = [linea(T('mfMas'), mas, pct)];
  if (menos.length) out.push(linea(T('mfMenosR'), menos, pct));
  if (poca.length) out.push(linea(T('mfPoca'), poca, (s) => T('mf_' + s.f) + ' (' + T('mfN', s.c.n) + ')'));
  box.replaceChildren(...out);
});
reg('mfPanel', (box) => {
  if (!MF.f || !mfEst().length) { box.replaceChildren(); return; }
  const f = MF.f, y = MF.y === 'all' ? null : MF.y;
  const lista = mfDe(f, y);
  const ord = { MA: 0, SR: 1, RCT: 2, QE: 3 };
  const cerrar = el('button', { type: 'button', class: 'lab-btn mf-cerrar' }, T('mfCerrar'));
  cerrar.onclick = () => { MF.f = null; MF.y = null; dash.draw('mfGrid'); dash.draw('mfPanel'); };
  const c = mfCuenta(lista, f);
  const nodos = [cerrar, el('h4', null, T('mf_' + f) + ' · ' + (y == null ? T('mfTodos') : y)), el('p', { class: 'lab-small lab-muted' }, T('mfd_' + f) + ' ' + T('mfCuenta', c.n, c.C, c.M, c.N))];
  [['C', 'mfCrit', 'crit'], ['M', 'mfMixto', 'mixto'], ['N', 'mfMenos', 'menos']].forEach(([sig, lab, cl]) => {
    const g = lista.filter((s) => s.factores[f] === sig).sort((a, b) => (ord[a.diseno] - ord[b.diseno]) || (b.anio - a.anio) || ((b.citas || 0) - (a.citas || 0)));
    if (!g.length) return;
    const hd = el('div', { class: 'mf-grupo' }); const i = el('i'); i.style.background = MF_COL[cl]; hd.append(i, document.createTextNode(T(lab) + ' (' + g.length + ')'));
    nodos.push(hd);
    g.forEach((s) => {
      const d = el('div', { class: 'mf-est' });
      const top = el('div');
      top.append(el('span', { class: 'mf-badge' }, T('mfD_' + s.diseno)), el('span', { class: 'mf-badge' }, String(s.anio)));
      if (s.evidencia) { const eb = el('a', { class: 'mf-badge ev', href: s.evidencia.url, target: '_blank', rel: 'noopener' }, T('mfEv', s.evidencia.nivel)); top.append(eb); }
      if (s.fuenteTexto) top.append(el('span', { class: 'mf-badge src' }, T(s.fuenteTexto === 'full text' ? 'mfSrcFT' : s.fuenteTexto === 'abstract' ? 'mfSrcAb' : 'mfSrcEv')));
      if (s.acuerdo && s.acuerdo[f]) top.append(el('span', { class: 'mf-badge' }, T('mfAcuerdo', s.acuerdo[f])));
      const t = el('a', { href: s.url, target: '_blank', rel: 'noopener', title: T(String(s.url).indexOf('consensus.app') >= 0 ? 'mfConsensus' : 'mfVerEst') }, s.titulo);
      const meta = el('div', { class: 'meta' }, [s.autores, s.revista, s.citas != null ? T('mfCitas', s.citas) : null].filter(Boolean).join(' · '));
      d.append(top, t, meta, el('p', null, tr(s, 'nota')));
      nodos.push(d);
    });
  });
  box.replaceChildren(...nodos);
});

/* ===================== Resúmenes en PDF (1 o 2 páginas) ===================== */

const PDF_URL = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
const SITIO_URL = 'https://cristobalcobo-tool.github.io/eduAI/artifacts/calculator/';
let pdfLib = null;
function pdfCargar() {
  if (window.jspdf && window.jspdf.jsPDF) return Promise.resolve(window.jspdf.jsPDF);
  if (pdfLib) return pdfLib;
  pdfLib = new Promise((ok, mal) => {
    const s = document.createElement('script'); s.src = PDF_URL; s.async = true;
    s.onload = () => (window.jspdf && window.jspdf.jsPDF ? ok(window.jspdf.jsPDF) : mal(new Error('jspdf')));
    s.onerror = () => { pdfLib = null; mal(new Error('jspdf')); };
    document.head.append(s);
  });
  return pdfLib;
}
const WIN_EXTRA = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
const pdfTxt = (s) => String(s == null ? '' : s).normalize('NFC')
  .replace(/[−‐‑‒]/g, '-').replace(/≈/g, '~').replace(/[→⟶]/g, '>').replace(/π/g, 'pi').replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/[   ]/g, ' ')
  .split('').filter((c) => c.charCodeAt(0) < 256 || WIN_EXTRA.includes(c)).join('');
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const recorte = (s, n) => { s = String(s || '').trim(); if (s.length <= n) return s; const c = s.slice(0, n); const p = Math.max(c.lastIndexOf('. '), c.lastIndexOf('; ')); return (p > n * 0.5 ? c.slice(0, p + 1) : c.slice(0, c.lastIndexOf(' ')) + '…'); };
const fechaHoy = () => { const d = new Date(); const m = { es: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'], en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], pt: ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'] }[L]; return d.getDate() + ' ' + m[d.getMonth()] + ' ' + d.getFullYear(); };

function pdfNuevo(JsPDF, color, kicker, titulo, subtitulo) {
  const doc = new JsPDF({ unit: 'mm', format: 'a4' });
  const W = 210, H = 297, M = 17, CW = W - 2 * M;
  const col = hexRgb(color);
  const P = { doc, W, H, M, CW, col, y: 0, refs: [] };
  doc.setFillColor(...col); doc.rect(0, 0, W, 9, 'F');
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(255, 255, 255);
  doc.text(pdfTxt(T('pdfExtraido')), M, 6); doc.text(pdfTxt(T('pdfDescargado') + fechaHoy()), W - M, 6, { align: 'right' });
  P.y = 19;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...col);
  doc.text(pdfTxt(kicker).toUpperCase(), M, P.y); P.y += 7;
  doc.setFontSize(18); doc.setTextColor(20, 24, 33);
  const tl = doc.splitTextToSize(pdfTxt(titulo), CW); doc.text(tl, M, P.y); P.y += tl.length * 7.2;
  if (subtitulo) { doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(90, 98, 110); const sl = doc.splitTextToSize(pdfTxt(subtitulo), CW); doc.text(sl, M, P.y); P.y += sl.length * 4.6; }
  P.y += 2; doc.setDrawColor(...col); doc.setLineWidth(0.6); doc.line(M, P.y, M + 24, P.y); P.y += 7;
  return P;
}
function pdfSalto(P, h) { if (P.y + h > P.H - 20) { P.doc.addPage(); P.y = 18; } }
function pdfParrafo(P, s, o = {}) {
  const { doc } = P; const size = o.size || 10, lh = size * 0.43, x = P.M + (o.indent || 0), w = P.CW - (o.indent || 0);
  doc.setFont('helvetica', o.bold ? 'bold' : (o.italic ? 'italic' : 'normal')); doc.setFontSize(size); doc.setTextColor(...(o.color || [33, 37, 45]));
  const lines = doc.splitTextToSize(pdfTxt(s), w);
  lines.forEach((ln) => { pdfSalto(P, lh); doc.text(ln, x, P.y); P.y += lh; });
  P.y += o.after == null ? 2 : o.after;
}
function pdfTitulo(P, s) { pdfSalto(P, 14); P.y += 2; P.doc.setFont('helvetica', 'bold'); P.doc.setFontSize(11.5); P.doc.setTextColor(...P.col); P.doc.text(pdfTxt(s), P.M, P.y); P.y += 6; }
function pdfCaja(P, titulo, cuerpo) {
  const { doc } = P; doc.setFont('helvetica', 'bold'); doc.setFontSize(12); const lines = doc.splitTextToSize(pdfTxt(cuerpo), P.CW - 12); const h = 9 + lines.length * 5.2 + 4;
  pdfSalto(P, h);
  const tint = P.col.map((c) => Math.round(c + (255 - c) * 0.9));
  doc.setFillColor(...tint); doc.roundedRect(P.M, P.y, P.CW, h, 2, 2, 'F'); doc.setFillColor(...P.col); doc.rect(P.M, P.y, 1.4, h, 'F');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...P.col); doc.text(pdfTxt(titulo).toUpperCase(), P.M + 6, P.y + 6.5);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(20, 24, 33); doc.text(lines, P.M + 6, P.y + 12.5, { lineHeightFactor: 1.2 });
  P.y += h + 5;
}
function pdfVinetas(P, items, o = {}) {
  items.forEach((s) => {
    const { doc } = P; const size = o.size || 10, lh = size * 0.43;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(size);
    const lines = doc.splitTextToSize(pdfTxt(s), P.CW - 6);
    pdfSalto(P, lh * Math.min(lines.length, 2));
    doc.setFillColor(...P.col); doc.circle(P.M + 1.4, P.y - 1.2, 0.8, 'F');
    doc.setTextColor(33, 37, 45);
    lines.forEach((ln) => { pdfSalto(P, lh); doc.text(ln, P.M + 5, P.y); P.y += lh; });
    P.y += 1.4;
  });
  P.y += 1;
}
const pdfRef = (P, cita, titulo, url) => { let i = P.refs.findIndex((r) => r.url === url && r.cita === cita); if (i < 0) { P.refs.push({ cita, titulo, url }); i = P.refs.length - 1; } return i + 1; };
function pdfCerrar(P, nota) {
  const { doc } = P;
  pdfSalto(P, 20); P.y += 3; doc.setDrawColor(200, 205, 212); doc.setLineWidth(0.2); doc.line(P.M, P.y, P.W - P.M, P.y); P.y += 4.5;
  if (P.refs.length) {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(90, 98, 110); doc.text(pdfTxt(T('pdfFuentes')), P.M, P.y); P.y += 3.6;
    P.refs.forEach((r, i) => {
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(90, 98, 110);
      const base = (i + 1) + '. ' + r.cita + (r.titulo ? '. ' + r.titulo : '') + '. ';
      const lines = doc.splitTextToSize(pdfTxt(base + (r.url || '')), P.CW);
      lines.forEach((ln) => { pdfSalto(P, 3.2); doc.text(ln, P.M, P.y); P.y += 3.1; });
      if (r.url) { const n = lines.length; doc.link(P.M, P.y - n * 3.1 - 2.4, P.CW, n * 3.1, { url: r.url }); }
    });
    P.y += 1.5;
  }
  doc.setFont('helvetica', 'italic'); doc.setFontSize(6.8); doc.setTextColor(120, 126, 136);
  doc.splitTextToSize(pdfTxt(nota), P.CW).forEach((ln) => { pdfSalto(P, 3); doc.text(ln, P.M, P.y); P.y += 3; });
  pdfSalto(P, 12); P.y += 4; doc.setFillColor(...P.col); doc.rect(P.M, P.y - 3.2, 1.2, 4.4, 'F'); doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(...P.col);
  doc.text(pdfTxt(T('pdfExtraido') + '  ·  ' + T('pdfDescargado') + fechaHoy()), P.M + 3.5, P.y); P.y += 4;
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(140, 146, 156); doc.text(pdfTxt(SITIO_URL), P.M, P.H - 9); doc.text(i + ' / ' + n, P.W - P.M, P.H - 9, { align: 'right' }); doc.link(P.M, P.H - 12, 90, 4, { url: SITIO_URL }); }
}
async function pdfGuardar(doc, nombre, estado) {
  const blob = doc.output('blob');
  try {
    if (window.claude && typeof window.claude.use === 'function') {
      const dl = await Promise.race([window.claude.use('downloads'), new Promise((r) => setTimeout(() => r(null), 2500))]);
      if (dl) { await dl.save({ filename: nombre, data: blob }); estado.replaceChildren(document.createTextNode(T('pdfListo'))); return; }
    }
  } catch (e) { if (e && e.code === 'declined') { estado.replaceChildren(); return; } }
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: nombre }); document.body.append(a); a.click(); a.remove();
  estado.replaceChildren(document.createTextNode(T('pdfListo') + ' '), el('a', { href: url, target: '_blank', rel: 'noopener' }, T('pdfAbrir')));
}
function pdfBoton(box, etiqueta, ayuda, armar, nombre) {
  const b = el('button', { type: 'button', class: 'lab-btn pdf-btn' }, etiqueta);
  const estado = el('span', { class: 'lab-small pdf-estado', 'aria-live': 'polite' });
  b.onclick = async () => {
    b.disabled = true; estado.textContent = T('pdfGenerando');
    try { const JsPDF = await pdfCargar(); const doc = armar(JsPDF); await pdfGuardar(doc, nombre() + '.pdf', estado); }
    catch (e) { estado.replaceChildren(document.createTextNode(T('pdfError') + ' '), el('a', { href: SITIO_URL, target: '_blank', rel: 'noopener' }, SITIO_URL)); }
    b.disabled = false;
  };
  box.replaceChildren(b, el('span', { class: 'lab-small lab-muted pdf-ayuda' }, ayuda), estado);
}
const pdfArchivo = (base) => base + '_' + L + '_' + new Date().toISOString().slice(0, 10).replace(/-/g, '');

function pdfLeccion(JsPDF, t, i) {
  const P = pdfNuevo(JsPDF, '#1e3a8a', T('lecTema', i + 1) + ' · ' + T('lecFuerza_' + t.fuerza), tr(t, 'titulo'), tr(t, 'pregunta'));
  pdfCaja(P, T('pdfLeccion'), tr(t, 'leccion'));
  pdfTitulo(P, T('pdfLoQue')); pdfParrafo(P, String(tr(t, 'resumen') || '').replace(/^"|"$/g, ''), { after: 3 });
  pdfTitulo(P, T('pdfHacer')); pdfVinetas(P, (t.acciones || []).map((x) => tr(x, 't')));
  const evs = t.evidencia || []; const nv = (e) => (e.nivel === '1' ? 0 : e.nivel === '2' ? 1 : 2);
  const cau = evs.filter((e) => e.tier === 'causal').map((e, i) => [e, i]).sort((x, y) => nv(x[0]) - nv(y[0]) || x[1] - y[1]).map((x) => x[0]).slice(0, 6);
  const ctx = evs.filter((e) => e.tier === 'contexto').slice(0, 2);
  const ev = cau.concat(ctx, evs.filter((e) => e.tier === 'guia')).slice(0, 8);
  if (ev.length) {
    pdfTitulo(P, T('pdfClaves'));
    pdfVinetas(P, ev.map((e) => T('pdfTier_' + e.tier) + ': ' + recorte(tr(e, 'texto'), 260) + ' [' + pdfRef(P, e.ref, '', e.url) + ']'), { size: 9.2 });
  }
  pdfTitulo(P, T('lecNoSabe')); pdfParrafo(P, tr(t, 'noSabemos'), { size: 9.5 });
  pdfCerrar(P, T('pdfNotaLec'));
  return P.doc;
}
function pdfTodas(JsPDF) {
  const ts = rows('lecciones').filter((t) => t.piloto);
  const P = pdfNuevo(JsPDF, '#1e3a8a', T('pdfLeccionesK'), T('pdfTodasTit'), T('pdfTodasSub'));
  ts.forEach((t, i) => {
    pdfSalto(P, 26);
    const c = hexRgb(LEC_HEX[t.fuerza] || '#999999');
    P.doc.setFillColor(...c); P.doc.circle(P.M + 2.4, P.y - 1.3, 2.4, 'F');
    P.doc.setFont('helvetica', 'bold'); P.doc.setFontSize(7.5); P.doc.setTextColor(255, 255, 255); P.doc.text(String(i + 1), P.M + 2.4, P.y - 0.3, { align: 'center' });
    P.doc.setFontSize(8); P.doc.setTextColor(...c); P.doc.text(pdfTxt(tr(t, 'titulo').toUpperCase() + '  ·  ' + T('lecFuerza_' + t.fuerza)), P.M + 7, P.y); P.y += 5;
    pdfParrafo(P, tr(t, 'leccion'), { bold: true, size: 10.5, indent: 7, after: 1 });
    const a = (t.acciones || [])[0];
    if (a) pdfParrafo(P, T('pdfPrimero') + ': ' + tr(a, 't'), { size: 9.3, indent: 7, color: [70, 76, 88], after: 4 });
  });
  pdfCerrar(P, T('pdfNotaLec'));
  return P.doc;
}
const LEC_MAP = { infra: ['infraestructura', 'lugar'], docentes: ['docentes'], equidad: ['equidad'], privacidad: ['privacidad'], implementacion: ['dosis', 'costo'], estudiantes: ['diseno', 'equidad'], diseno: ['diseno', 'dosis'], contexto: ['lugar'] };
function expSeleccionPdf() {
  const all = new Map(expEstudios().map((s) => [s.id, s]));
  const marcados = EXP.cmp.map((id) => all.get(id)).filter(Boolean);
  const resto = expOrdenar(expFiltrados()).filter((s) => !EXP.cmp.includes(s.id));
  return marcados.concat(resto).slice(0, Math.max(marcados.length, 6));
}
function pdfConsulta(JsPDF) {
  const lista = expFiltrados(); const sel = expSeleccionPdf();
  const dims = EXP.els.map((k) => T('exEl_' + k));
  const f = EXP.f; const fil = [];
  if (f.cond) fil.push(T('exCond_' + f.cond)); if (f.nivel) fil.push(T('exNiv_' + f.nivel)); if (f.ingreso) fil.push(T('exIng_' + f.ingreso));
  if (f.tipo) fil.push(T('exTipo_' + f.tipo)); if (f.lugar) fil.push(T('exLug_' + f.lugar)); if (f.veredicto) fil.push(T('exVer_' + f.veredicto)); if (EXP.q.trim()) fil.push('"' + EXP.q.trim() + '"');
  const sub = T('pdfDims') + ': ' + (dims.join(', ') || '—') + '.  ' + T('pdfFiltros') + ': ' + (fil.join(', ') || T('pdfSinFiltros')) + '.';
  const P = pdfNuevo(JsPDF, '#c2410c', T('pdfConsultaK'), T('pdfExpTit'), sub);
  const cnt = { positive: 0, mixed: 0, no_effect: 0, negative: 0 }; lista.forEach((s) => { if (cnt[s.veredicto] != null) cnt[s.veredicto]++; });
  pdfCaja(P, T('pdfEnPocas'), T('pdfConteo', lista.length, cnt));
  const rel = rows('lecciones').filter((t) => t.piloto && (LEC_MAP[t.id] || []).some((k) => EXP.els.includes(k))).slice(0, 3);
  if (rel.length) {
    pdfTitulo(P, T('pdfLecRel'));
    pdfVinetas(P, rel.map((t) => { const a = (t.acciones || [])[0]; return tr(t, 'titulo') + ': ' + tr(t, 'leccion') + (a ? ' ' + T('pdfPrimero') + ': ' + tr(a, 't') : ''); }), { size: 9.5 });
  }
  pdfTitulo(P, T('pdfEstudios', sel.length, lista.length));
  const VCOL = { positive: [21, 128, 61], mixed: [180, 120, 0], no_effect: [100, 106, 116], negative: [185, 28, 28] };
  const dimsPdf = EXP.els.slice(0, 3);
  sel.forEach((s) => {
    const n = pdfRef(P, s.cita, s.titulo, s.url);
    pdfSalto(P, 22);
    const { doc } = P;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); doc.setTextColor(20, 24, 33);
    const head = [s.herramienta, s.pais].filter(Boolean).join(' · ');
    const hl = doc.splitTextToSize(pdfTxt(recorte(head, 120) + '  [' + n + ']'), P.CW);
    hl.forEach((ln) => { doc.text(ln, P.M, P.y); P.y += 4.6; });
    const meta = [(s.nivelEducativo || []).map((x) => T('exNiv_' + x)).join(', '), materiaTr(s.materia)].filter(Boolean).join(' · ');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...(VCOL[s.veredicto] || [90, 98, 110]));
    const vt = T('pdfVer_' + s.veredicto); doc.text(pdfTxt(vt.toUpperCase()), P.M, P.y);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(110, 116, 126); doc.text(pdfTxt('   ' + recorte(meta, 110)), P.M + doc.getTextWidth(pdfTxt(vt.toUpperCase())), P.y); P.y += 4.6;
    if (s.aprendizaje) pdfParrafo(P, txt(s.aprendizaje), { size: 10, after: 1.2 });
    dimsPdf.forEach((k) => { const v = s.elementos && s.elementos[k]; if (v) pdfParrafo(P, T('exEl_' + k) + ': ' + recorte(txt(v), 210), { size: 8.6, indent: 4, color: [80, 86, 98], after: 0.8 }); });
    P.y += 3.2;
  });
  pdfCerrar(P, T('pdfNotaExp'));
  return P.doc;
}
reg('lecPdf', (box) => {
  const ts = rows('lecciones'); if (!ts.length) { box.replaceChildren(); return; }
  const i = ts.findIndex((x) => x.id === LEC.sel); const t = ts[i];
  if (t && t.piloto) pdfBoton(box, T('pdfLecTema', tr(t, 'titulo')), T('pdfLecAyudaTema'), (J) => pdfLeccion(J, t, i), () => pdfArchivo('leccion_' + t.id));
  else pdfBoton(box, T('pdfLecTodo'), T('pdfLecAyuda'), (J) => pdfTodas(J), () => pdfArchivo('lecciones'));
});
reg('expPdf', (box) => {
  if (!expEstudios().length) { box.replaceChildren(); return; }
  pdfBoton(box, T('pdfExp'), T('pdfExpAyuda'), (J) => pdfConsulta(J), () => pdfArchivo('estudios'));
});

/* ===== Resumen ejecutivo con marca de procedencia y fecha de descarga ===== */
let pdfLibP = null;
function cargarPdfLib() {
  if (window.PDFLib) return Promise.resolve(window.PDFLib);
  if (pdfLibP) return pdfLibP;
  const intentar = (src) => new Promise((ok, mal) => { const s = document.createElement('script'); s.src = src; s.onload = () => (window.PDFLib ? ok(window.PDFLib) : mal(new Error('pdf-lib'))); s.onerror = () => mal(new Error('pdf-lib')); document.head.append(s); });
  pdfLibP = intentar('vendor/pdf-lib.min.js').catch(() => intentar(SITIO_URL + 'vendor/pdf-lib.min.js')).catch((e) => { pdfLibP = null; throw e; });
  return pdfLibP;
}
async function resumenConMarca(url, lang) {
  const PL = await cargarPdfLib();
  const bytes = await (await fetch(url, { mode: 'cors' })).arrayBuffer();
  const pdf = await PL.PDFDocument.load(bytes);
  const f = await pdf.embedFont(PL.StandardFonts.HelveticaBold);
  const i = { es: 0, en: 1, pt: 2 }[lang] || 0;
  const Lprev = L; L = lang; const fecha = fechaHoy(); L = Lprev;
  const txt = pdfTxt(D.pdfExtraido[i] + "  ·  " + D.pdfDescargado[i] + fecha);
  const pages = pdf.getPages(); const col = PL.rgb(0.118, 0.227, 0.541);
  const marca = (p, y) => { const { width } = p.getSize(); const w = f.widthOfTextAtSize(txt, 7.5); p.drawRectangle({ x: 48, y: y - 1.5, width: 3.4, height: 10, color: col }); p.drawText(txt, { x: 56, y, size: 7.5, font: f, color: col }); return w; };
  marca(pages[0], pages[0].getSize().height - 30);
  marca(pages[pages.length - 1], 44);
  return new Blob([await pdf.save()], { type: 'application/pdf' });
}
document.addEventListener('click', async (ev) => {
  const a = ev.target.closest && ev.target.closest('a.res-pdf, a.res-pdf-a');
  if (!a || ev.metaKey || ev.ctrlKey || ev.shiftKey) return;
  ev.preventDefault();
  const lang = a.getAttribute('lang') || L; const nombre = a.href.split('/').pop();
  try {
    const blob = await resumenConMarca(a.href, lang);
    if (window.claude && typeof window.claude.use === 'function') {
      try { const dl = await Promise.race([window.claude.use('downloads'), new Promise((r) => setTimeout(() => r(null), 2500))]); if (dl) { await dl.save({ filename: nombre, data: blob }); return; } } catch (e) { if (e && e.code === 'declined') return; }
    }
    const u = URL.createObjectURL(blob); const d = el('a', { href: u, download: nombre }); document.body.append(d); d.click(); d.remove();
  } catch (e) { window.open(a.href, '_blank', 'noopener'); }
});
