import {
  brechaDeAutoevaluacion,
  calcularNotaPorGrupos,
  gruposDelSnapshot,
  gruposParaPerspectiva,
  jefeDe,
  notaFinal,
  perspectivasVisibles,
  planificarColaboradores,
  planificarPares,
  problemasDeReparto,
  repartirFormularios,
  type GrupoCongelado,
} from './performance-scoring.js';

/**
 * DESEMPEÑO POR COMPETENCIAS (2026-10-15): niveles de cargo, grupos con grados, jefe inmediato y nota
 * final por perspectiva. Ver `docs/modulos/desempeno.md` §10.
 */

describe('repartirFormularios con niveles', () => {
  const formularios = [
    { cycleFormId: 'conductores', jobTitleIds: ['cargo-conductor'], jobLevelIds: [] },
    { cycleFormId: 'auxiliares', jobTitleIds: [], jobLevelIds: ['nivel-auxiliar'] },
    { cycleFormId: 'general', jobTitleIds: [], jobLevelIds: [] },
  ];

  it('el cargo manda sobre el nivel', () => {
    // El conductor es de nivel auxiliar, pero su cargo tiene modelo propio.
    const { asignaciones } = repartirFormularios(
      [{ userId: 'u1', jobTitleId: 'cargo-conductor', jobLevelId: 'nivel-auxiliar' }],
      formularios,
    );
    expect(asignaciones.get('u1')).toBe('conductores');
  });

  it('sin modelo de cargo, el de su nivel', () => {
    const { asignaciones } = repartirFormularios(
      [{ userId: 'u2', jobTitleId: 'cargo-aux-bodega', jobLevelId: 'nivel-auxiliar' }],
      formularios,
    );
    expect(asignaciones.get('u2')).toBe('auxiliares');
  });

  it('sin cargo ni nivel reclamados, el general', () => {
    const { asignaciones } = repartirFormularios(
      [{ userId: 'u3', jobTitleId: 'cargo-analista', jobLevelId: 'nivel-profesional' }],
      formularios,
    );
    expect(asignaciones.get('u3')).toBe('general');
  });

  it('un formulario con solo niveles NO es el general', () => {
    const { sinFormulario } = repartirFormularios(
      [{ userId: 'u4', jobTitleId: 'cargo-analista', jobLevelId: null }],
      [{ cycleFormId: 'auxiliares', jobTitleIds: [], jobLevelIds: ['nivel-auxiliar'] }],
    );
    expect(sinFormulario).toEqual([{ userId: 'u4', motivo: 'CARGO_SIN_FORMULARIO' }]);
  });

  it('dos modelos con el mismo nivel no se pueden repartir', () => {
    const problemas = problemasDeReparto([
      { cycleFormId: 'a', jobTitleIds: [], jobLevelIds: ['nivel-auxiliar'] },
      { cycleFormId: 'b', jobTitleIds: [], jobLevelIds: ['nivel-auxiliar'] },
    ]);
    expect(problemas.nivelesSolapados).toEqual(['nivel-auxiliar']);
    expect(problemas.generales).toBe(0);
  });
});

describe('jefeDe', () => {
  const responsables = new Map([
    ['gh', 'jefa-gh'],
    ['nomina', 'jefe-nomina'],
  ]);
  const padres = new Map<string, string | null>([
    ['gh', null],
    ['nomina', 'gh'],
  ]);

  it('el jefe inmediato de la ficha manda sobre el area', () => {
    expect(jefeDe({ userId: 'p', areaId: 'nomina', managerUserId: 'supervisor' }, responsables, padres)).toEqual({
      jefe: 'supervisor',
    });
  });

  it('sin jefe inmediato, el responsable de su sub-area', () => {
    expect(jefeDe({ userId: 'p', areaId: 'nomina' }, responsables, padres)).toEqual({ jefe: 'jefe-nomina' });
  });

  it('quien dirige una sub-area la evalua quien dirige el area madre', () => {
    expect(jefeDe({ userId: 'jefe-nomina', areaId: 'nomina' }, responsables, padres)).toEqual({ jefe: 'jefa-gh' });
  });

  it('quien dirige un area sin madre se reporta, no se inventa', () => {
    expect(jefeDe({ userId: 'jefa-gh', areaId: 'gh' }, responsables, padres)).toEqual({ motivo: 'ES_SU_PROPIO_JEFE' });
  });

  it('un jefe inmediato que es la propia persona no cuenta', () => {
    expect(jefeDe({ userId: 'p', areaId: 'nomina', managerUserId: 'p' }, responsables, padres)).toEqual({
      jefe: 'jefe-nomina',
    });
  });
});

describe('calcularNotaPorGrupos', () => {
  it('pondera entre grupos por el peso del grupo, no por cuantas competencias tiene', () => {
    // Valores (peso 30): 100. Laborales (peso 70): tres competencias en 40.
    const nota = calcularNotaPorGrupos([
      { peso: 30, respuestas: [{ pct: 100, peso: 1 }] },
      { peso: 70, respuestas: [{ pct: 40, peso: 1 }, { pct: 40, peso: 1 }, { pct: 40, peso: 1 }] },
    ]);
    // 100*0.3 + 40*0.7 = 58
    expect(nota).toBe(58);
  });

  it('«No aplica» sale del promedio, no cuenta como cero', () => {
    const nota = calcularNotaPorGrupos([{ peso: 1, respuestas: [{ pct: 70, peso: 1 }, { pct: null, peso: 1 }] }]);
    expect(nota).toBe(70);
  });

  it('un grupo de peso 0 se pregunta y no cuenta', () => {
    const nota = calcularNotaPorGrupos([
      { peso: 1, respuestas: [{ pct: 100, peso: 1 }] },
      { peso: 0, respuestas: [{ pct: 0, peso: 1 }] },
    ]);
    expect(nota).toBe(100);
  });

  it('un grupo sin respuestas con nota no arrastra a los demas', () => {
    const nota = calcularNotaPorGrupos([
      { peso: 50, respuestas: [{ pct: 80, peso: 1 }] },
      { peso: 50, respuestas: [{ pct: null, peso: 1 }] },
    ]);
    expect(nota).toBe(80);
  });

  it('sin nada calificable la nota es null, no cero', () => {
    expect(calcularNotaPorGrupos([{ peso: 1, respuestas: [{ pct: null, peso: 1 }] }])).toBeNull();
  });
});

describe('notaFinal', () => {
  it('pondera las perspectivas con los pesos de la campaña', () => {
    expect(notaFinal({ MANAGER: [60], SELF: [90] }, { MANAGER: 70, SELF: 30 })).toBe(69);
  });

  it('sin autoevaluacion entregada, la nota final es la del jefe y no el 70 % de ella', () => {
    expect(notaFinal({ MANAGER: [60] }, { MANAGER: 70, SELF: 30 })).toBe(60);
  });

  it('varios pares son UNA voz: se promedian antes de ponderar', () => {
    // Pares: (40 + 80) / 2 = 60. Jefe 90. Pesos iguales -> 75.
    expect(notaFinal({ MANAGER: [90], PEER: [40, 80] }, { MANAGER: 50, PEER: 50 })).toBe(75);
  });

  it('si solo hay lo que no pesa, todavia no hay nota final', () => {
    expect(notaFinal({ SELF: [90] }, { MANAGER: 100, SELF: 0 })).toBeNull();
  });
});

describe('gruposDelSnapshot', () => {
  it('una copia de antes se lee como UN grupo sin grados', () => {
    const grupos = gruposDelSnapshot({
      name: 'Conductores',
      items: [{ competencyId: 'c1', name: 'Seguridad', description: null, scale: 'ONE_TO_FIVE', weight: 1 }],
    });
    expect(grupos).toHaveLength(1);
    expect(grupos[0]?.name).toBe('Conductores');
    expect(grupos[0]?.grades).toBeNull();
    expect(grupos[0]?.perspectives).toContain('SELF');
    expect(grupos[0]?.perspectives).toContain('MANAGER');
  });

  it('solo se responden los grupos de la propia perspectiva', () => {
    const base: Omit<GrupoCongelado, 'name' | 'perspectives'> = {
      description: null,
      weight: 1,
      grades: [{ label: 'Bueno', value: 70 }],
      commentMode: 'OPTIONAL',
      items: [],
    };
    const grupos: GrupoCongelado[] = [
      { ...base, name: 'Valores', perspectives: ['SELF', 'MANAGER'] },
      { ...base, name: 'Objetivos', perspectives: ['MANAGER'] },
    ];
    expect(gruposParaPerspectiva(grupos, 'SELF').map((grupo) => grupo.name)).toEqual(['Valores']);
    expect(gruposParaPerspectiva(grupos, 'MANAGER')).toHaveLength(2);
  });
});

describe('planificarPares', () => {
  const persona = (userId: string, areaId: string | null, jobLevelId: string | null, jobTitleId = 'cargo-x', cycleFormId = 'f1') => ({
    userId,
    areaId,
    jobLevelId,
    jobTitleId,
    cycleFormId,
  });

  it('pares = mismo nivel y misma sub-area; nadie se evalua a si mismo', () => {
    const { evaluaciones } = planificarPares(
      [persona('a', 'nomina', 'aux'), persona('b', 'nomina', 'aux'), persona('c', 'nomina', 'aux'), persona('d', 'seleccion', 'aux')],
      2,
    );
    expect(evaluaciones.every((fila) => fila.subjectUserId !== fila.evaluatorUserId)).toBe(true);
    // d esta en otra sub-area: ni evalua ni la evaluan.
    expect(evaluaciones.some((fila) => fila.subjectUserId === 'd' || fila.evaluatorUserId === 'd')).toBe(false);
    expect(evaluaciones.filter((fila) => fila.subjectUserId === 'a')).toHaveLength(2);
  });

  it('rotando: nadie califica a mas de N personas', () => {
    const gente = ['a', 'b', 'c', 'd', 'e'].map((id) => persona(id, 'bodega', 'aux'));
    const { evaluaciones } = planificarPares(gente, 2);
    for (const id of ['a', 'b', 'c', 'd', 'e']) {
      expect(evaluaciones.filter((fila) => fila.evaluatorUserId === id)).toHaveLength(2);
      expect(evaluaciones.filter((fila) => fila.subjectUserId === id)).toHaveLength(2);
    }
  });

  it('distinto nivel en la misma area no son pares', () => {
    const { evaluaciones, sinPares } = planificarPares([persona('a', 'bodega', 'aux'), persona('b', 'bodega', 'analistas')], 3);
    expect(evaluaciones).toHaveLength(0);
    expect(sinPares.sort()).toEqual(['a', 'b']);
  });

  it('sin nivel, el mismo cargo', () => {
    const { evaluaciones } = planificarPares([persona('a', 'bodega', null, 'cargo-1'), persona('b', 'bodega', null, 'cargo-1'), persona('c', 'bodega', null, 'cargo-2')], 3);
    expect(evaluaciones.map((fila) => `${fila.evaluatorUserId}>${fila.subjectUserId}`).sort()).toEqual(['a>b', 'b>a']);
  });

  it('con menos gente que N, cada quien evalua a todos los demas y no mas', () => {
    const { evaluaciones } = planificarPares([persona('a', 'x', 'n'), persona('b', 'x', 'n')], 5);
    expect(evaluaciones).toHaveLength(2);
  });

  it('solo entre quienes responden el mismo modelo', () => {
    const { evaluaciones } = planificarPares([persona('a', 'x', 'n', 'c', 'f1'), persona('b', 'x', 'n', 'c', 'f2')], 2);
    expect(evaluaciones).toHaveLength(0);
  });

  it('con 0 no genera nada', () => {
    expect(planificarPares([persona('a', 'x', 'n'), persona('b', 'x', 'n')], 0).evaluaciones).toHaveLength(0);
  });
});

describe('planificarColaboradores', () => {
  const gente = [
    { userId: 'jefa', jefe: 'gerente', cycleFormId: 'f-coord' },
    { userId: 'a', jefe: 'jefa', cycleFormId: 'f-aux' },
    { userId: 'b', jefe: 'jefa', cycleFormId: 'f-aux' },
    { userId: 'c', jefe: 'jefa', cycleFormId: 'f-aux' },
    { userId: 'gerente', jefe: null, cycleFormId: 'f-ger' },
  ];

  it('quienes la tienen como jefe la califican, con el modelo de ELLA', () => {
    const evaluaciones = planificarColaboradores(gente, 100);
    const deLaJefa = evaluaciones.filter((fila) => fila.subjectUserId === 'jefa');
    expect(deLaJefa.map((fila) => fila.evaluatorUserId).sort()).toEqual(['a', 'b', 'c']);
    expect(deLaJefa.every((fila) => fila.reviewerRole === 'DIRECT_REPORT' && fila.cycleFormId === 'f-coord')).toBe(true);
    // Y la jefa califica a su gerente.
    expect(evaluaciones.some((fila) => fila.subjectUserId === 'gerente' && fila.evaluatorUserId === 'jefa')).toBe(true);
  });

  it('con tope, solo hasta N y siempre los mismos', () => {
    const una = planificarColaboradores(gente, 2).filter((fila) => fila.subjectUserId === 'jefa');
    const otra = planificarColaboradores(gente, 2).filter((fila) => fila.subjectUserId === 'jefa');
    expect(una).toHaveLength(2);
    expect(una).toEqual(otra);
  });

  it('con 0 no genera nada, y quien no tiene modelo no recibe colaboradores', () => {
    expect(planificarColaboradores(gente, 0)).toHaveLength(0);
    const sinModelo = planificarColaboradores([{ userId: 'x', jefe: null, cycleFormId: null }, { userId: 'y', jefe: 'x', cycleFormId: 'f' }], 100);
    expect(sinModelo).toHaveLength(0);
  });
});

describe('perspectivasVisibles', () => {
  it('jefe y autoevaluacion siempre; las anonimas solo con el minimo', () => {
    const visibles = perspectivasVisibles({ MANAGER: 1, SELF: 1, PEER: 3, DIRECT_REPORT: 1, CLIENT: 2 }, 3);
    expect([...visibles].sort()).toEqual(['MANAGER', 'PEER', 'SELF']);
  });
  it('con minimo 1 se ve todo lo que haya', () => {
    expect(perspectivasVisibles({ DIRECT_REPORT: 1 }, 1).has('DIRECT_REPORT')).toBe(true);
  });
});

describe('brecha con 360', () => {
  it('un par no se confunde con el jefe', () => {
    const brecha = brechaDeAutoevaluacion([
      { subjectUserId: 'p', subjectName: 'Persona', reviewerRole: 'SELF', status: 'SUBMITTED', score: 90 },
      { subjectUserId: 'p', subjectName: 'Persona', reviewerRole: 'PEER', status: 'SUBMITTED', score: 40 },
    ]);
    expect(brecha).toHaveLength(0);
  });
});
