'use client';

import { Activity, ArrowLeft, CalendarClock, CalendarPlus, ChevronRight, Download, Layers, ListChecks, PieChart, Search, X } from 'lucide-react';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ESTADOS,
  descargarEjecucionDeActividadXlsx,
  descargarEjecucionGeneralXlsx,
  getEjecucionDeActividad,
  getEjecucionGeneral,
  getProgramaDetalle,
  getProgramas,
  type FilaPrograma,
  type PersonaDePrograma,
  type EstadoEjecucion,
  type FilaGeneral,
  type CicloDePersona,
  type FilaPersona,
  type ResumenEjecucion,
  conteoPorEstado, FAMILIAS_A_MIRAR, filaEnFamilia } from '@/lib/reports-api';
import { descargarPdf } from '@/lib/certificates-api';
import { BarraEjecucion, ChipEstado } from '@/components/modules/admin/barra-ejecucion';
import { Ayuda } from '@/components/ui/ayuda';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { cn } from '@/components/ui/cn';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { useCan } from '@/components/providers/session-provider';
import { Analitica } from '@/components/modules/admin/analitica';
import { Conocimiento } from '@/components/modules/admin/conocimiento';
import { Evolucion } from '@/components/modules/admin/evolucion';
import { Vencimientos } from '@/components/modules/admin/vencimientos';
import { motivoDelError } from '@/lib/api';
import { usePaginacion } from '@/components/ui/use-paginacion';
import { AccionesDePersona, CitarAJornada, puedeCitarse, puedeEximirse, quienesQuedanFuera } from '@/components/modules/admin/acciones-de-seguimiento';
import { EximirObligacion } from '@/components/modules/admin/eximir-obligacion';
import { waiveAssignment } from '@/lib/delivery-api';

/**
 * SEGUIMIENTO DE LA EJECUCION (Decision #122).
 *
 * ─── EL HUECO QUE CIERRA ───
 *
 * Habia porcentajes —cumplimiento y cobertura del plan— y **ninguna forma de abrirlos**. Quien
 * administra veia "62%" y no podia contestar lo unico que sigue: *"el 38%, ¿quienes son?"*. Sin eso
 * el indicador no sirve para actuar: no se sabe a quien llamar, ni siquiera si hay a quien llamar.
 *
 * ─── DOS NIVELES, Y EL SEGUNDO ES EL QUE IMPORTA ───
 *
 * Arriba, todas las formaciones con obligaciones vivas, ordenadas **por lo que hay que mirar** y no
 * alfabeticamente. Dentro, persona por persona: en que va, cuantos intentos, que nota, si respondio
 * la encuesta y si tiene constancia.
 *
 * ─── LA DISTINCION QUE LO JUSTIFICA TODO ───
 *
 * "Atrasada" y "esperando convocatoria" parecen lo mismo en un porcentaje y son opuestas:
 *
 *   ATRASADA   la persona pudo entrar y no entro   ->  hay a quien llamar.
 *   ESPERANDO  nadie la convoco                    ->  no hay a quien llamar; falta programar.
 *
 * Confundirlas hace perseguir a gente que no hizo nada mal, y deja sin hacer lo unico que habria
 * arreglado el numero.
 */
/**
 * TRES PREGUNTAS, TRES PESTANAS.
 *
 *   EJECUCION     "¿como va esta formacion y quien la ha hecho?"  -> para ir detras de alguien.
 *   ANALITICA     "¿donde esta el problema?"                       -> para decidir donde mirar.
 *   VENCIMIENTOS  "¿que se me viene encima?"                       -> para programar el año.
 *   PROGRAMAS     "¿cuanta gente tiene el conjunto completo?"      -> y que lo esta frenando.
 *
 * Son publicos y momentos distintos, y por eso son pestanas y no filtros de una misma pantalla:
 * quien entra a decidir no quiere pasar antes por una lista de doscientas formaciones.
 *
 * PROGRAMAS entro el 2026-09-16 porque ninguna de las otras tres podia contestar su pregunta: todas
 * hablan de formaciones sueltas, y un programa de 8 modulos exigido a 660 personas salia como 5.280
 * renglones. El producto certifica el conjunto; el informe tenia que saberlo.
 */
type Pestana = 'ejecucion' | 'analitica' | 'vencimientos' | 'programas';

export default function ReportesPage() {
  /*
    LA PESTAÑA SE PUEDE PEDIR POR LA DIRECCION (2026-09-08).

    Inicio dice «3 acreditaciones vencidas» y su enlace tiene que llevar A ESO, no a la pantalla de
    Seguimiento con la pestaña de Ejecucion y doscientas formaciones delante. Un numero que obliga a
    buscar dos veces lo que ya te dijeron es un numero que nadie pulsa.
  */
  const search = useSearchParams();
  const pedida = search.get('vista');
  const [pestana, setPestana] = useState<Pestana>(
    pedida === 'vencimientos' || pedida === 'analitica' || pedida === 'programas' ? pedida : 'ejecucion',
  );

  return (
    <div>
      <h1 className="font-display text-[28px] font-semibold text-ink-900">Seguimiento</h1>
      <p className="mt-1 text-sm leading-relaxed text-ink-500">
        Como va la ejecucion, donde esta el problema y que se vence.
      </p>

      <div className="mt-5 mb-5 inline-flex gap-1 rounded-full bg-paper p-1">
        <TabSeguimiento id="ejecucion" activa={pestana} onSelect={setPestana} icon={Activity} label="Ejecución" />
        <TabSeguimiento id="analitica" activa={pestana} onSelect={setPestana} icon={PieChart} label="Analitica" />
        <TabSeguimiento
          id="vencimientos"
          activa={pestana}
          onSelect={setPestana}
          icon={CalendarClock}
          label="Vencimientos"
        />
        <TabSeguimiento id="programas" activa={pestana} onSelect={setPestana} icon={Layers} label="Programas" />
      </div>

      {pestana === 'programas' ? <VistaProgramas /> : null}

      {pestana === 'ejecucion' ? <VistaEjecucion /> : null}
      {/*
        LA EVOLUCION VA ENCIMA DE LOS CORTES, y en la misma pestaña (2026-09-09).

        No es una pestaña nueva porque no es un publico nuevo: quien abre «Analitica» viene a decidir,
        y lo primero que necesita para decidir es si la cosa mejora o empeora. Los cortes contestan
        DONDE esta el problema; la evolucion, si el problema es de ahora o lleva todo el año. Puestas
        al reves —el detalle antes que la tendencia— se decide sobre una foto sin saber si es la
        mejor del año o la peor.
      */}
      {pestana === 'analitica' ? (
        <div className="space-y-4">
          <Evolucion />
          <Analitica />
          <Conocimiento />
        </div>
      ) : null}
      {pestana === 'vencimientos' ? <Vencimientos /> : null}
    </div>
  );
}

function TabSeguimiento({
  id,
  activa,
  onSelect,
  label,
  icon: Icon,
}: {
  id: Pestana;
  activa: Pestana;
  onSelect: (id: Pestana) => void;
  label: string;
  icon: typeof Activity;
}) {
  const seleccionada = activa === id;
  return (
    <button
      type="button"
      onClick={() => onSelect(id)}
      aria-pressed={seleccionada}
      className={cn(
        'focus-ring flex h-9 items-center gap-2 rounded-full px-4 text-sm transition-all duration-150 ease-pulse',
        // La activa lleva el color de la empresa: una pastilla blanca sobre carril gris claro se
        // distinguia solo por una sombra de un pixel, y en una pantalla clara eso no se ve.
        seleccionada ? 'font-medium text-white shadow-btn-flat' : 'text-ink-500 hover:bg-surface hover:text-ink-900',
      )}
      style={seleccionada ? { backgroundColor: 'var(--brand-primary)' } : undefined}
    >
      <Icon size={15} strokeWidth={1.75} aria-hidden="true" />
      {label}
    </button>
  );
}

/**
 * COMO VA CADA PROGRAMA (2026-09-16).
 *
 * La columna que justifica la pantalla es **"Lo que más frena"**, no el porcentaje: de la gente que
 * no ha terminado, qué módulo es el que más personas tienen sin aprobar. Una sola convocatoria de
 * esa formación cierra el programa de decenas a la vez — y sin esa columna hay que abrir persona
 * por persona para descubrir que a casi todas les falta lo mismo.
 */
function VistaProgramas() {
  const [filas, setFilas] = useState<FilaPrograma[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [abierto, setAbierto] = useState<string | null>(null);

  useEffect(() => {
    getProgramas()
      .then(setFilas)
      .catch((e: unknown) => setError(motivoDelError(e) ?? 'No se pudo cargar'));
  }, []);

  if (error) {
    return <p className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>;
  }
  if (!filas) return <Skeleton className="h-64 w-full" />;
  if (filas.length === 0) {
    return (
      <div className="card">
        <EmptyState
          icon={Layers}
          title="Todavía no hay programas publicados"
          description="Un programa agrupa varias formaciones y se certifica como un conjunto. Aparecen aquí al publicarlos."
        />
      </div>
    );
  }

  return (
    <div className="card overflow-hidden">
      <div className="px-5 py-4">
        <h2 className="font-display text-base font-semibold text-ink-900">Cómo va cada programa</h2>
        <p className="mt-1 text-sm text-ink-500">
          Cuenta a quien se le exige el programa, haya empezado o no. Un programa se da por completo cuando su regla de
          aprobación se cumple y no le queda ningún módulo pendiente.
        </p>
      </div>
      <div className="overflow-x-auto">
        <Table>
          <THead>
            <Tr>
              {/* Los módulos van bajo el nombre y no en columna propia: con ocho columnas la tabla
                  no cabía y el nombre del programa se partía en cinco líneas. */}
              <Th className="min-w-[15rem]">Programa</Th>
              <Th className="whitespace-nowrap text-right">Se le exige a</Th>
              <Th className="whitespace-nowrap text-right">Completos</Th>
              <Th className="whitespace-nowrap text-right">A falta de 1</Th>
              <Th className="whitespace-nowrap text-right">Sin empezar</Th>
              <Th className="whitespace-nowrap text-right">Cumplimiento</Th>
              <Th className="whitespace-nowrap">Lo que más frena</Th>
            </Tr>
          </THead>
          <TBody>
            {filas.map((fila) => (
              <Fragment key={fila.id}>
                <Tr>
                  <Td className="font-medium text-ink-900">
                    <button
                      type="button"
                      onClick={() => setAbierto((actual) => (actual === fila.id ? null : fila.id))}
                      aria-expanded={abierto === fila.id}
                      className="focus-ring inline-flex items-center gap-1.5 rounded text-left font-medium text-ink-900 hover:underline"
                    >
                      <ChevronRight
                        size={15}
                        strokeWidth={2}
                        aria-hidden="true"
                        className={cn('shrink-0 text-ink-500 transition-transform duration-150', abierto === fila.id && 'rotate-90')}
                      />
                      <span className="min-w-0">
                        <span className="block">{fila.name}</span>
                        <span className="block text-xs font-normal text-ink-500">
                          {fila.modulos} {fila.modulos === 1 ? 'módulo' : 'módulos'}
                        </span>
                      </span>
                    </button>
                  </Td>
                  <Td className="text-right tabular-nums text-ink-700">{fila.alcanzados}</Td>
                  <Td className="text-right tabular-nums text-ink-700">{fila.completos}</Td>
                  {/* Dos cifras que piden acciones distintas: a quien le falta uno se le programa una
                      jornada; a quien no ha empezado hay que llamarlo. */}
                  <Td className="text-right tabular-nums text-ink-700">{fila.aFaltaDeUno}</Td>
                  <Td className="text-right tabular-nums text-ink-700">{fila.sinEmpezar}</Td>
                  <Td className="text-right tabular-nums text-ink-700">{fila.cumplimientoPct}%</Td>
                  <Td className="text-ink-700">
                    {fila.cuelloDeBotella ? (
                      <span>
                        <span className="truncate">{fila.cuelloDeBotella.name}</span>
                        <span className="ml-2 whitespace-nowrap text-xs text-ink-500">
                          {fila.cuelloDeBotella.sinHacer > 0 ? `${fila.cuelloDeBotella.sinHacer} sin hacer` : null}
                          {fila.cuelloDeBotella.sinHacer > 0 && fila.cuelloDeBotella.reprobados > 0 ? ' · ' : null}
                          {fila.cuelloDeBotella.reprobados > 0 ? `${fila.cuelloDeBotella.reprobados} reprobados` : null}
                        </span>
                      </span>
                    ) : (
                      <span className="text-ink-500">—</span>
                    )}
                  </Td>
                </Tr>
                {abierto === fila.id ? (
                  <Tr>
                    <Td colSpan={7} className="bg-paper p-0">
                      <PersonasDelPrograma pathId={fila.id} />
                    </Td>
                  </Tr>
                ) : null}
              </Fragment>
            ))}
          </TBody>
        </Table>
      </div>
    </div>
  );
}

/**
 * QUIENES FALTAN EN UN PROGRAMA, ordenados por lo que les falta.
 *
 * Los completos van al final: la lista existe para perseguir, no para felicitar. Y entre los que
 * faltan, primero los que estan mas cerca — a esos los cierra una sola convocatoria.
 */
function PersonasDelPrograma({ pathId }: { pathId: string }) {
  const [personas, setPersonas] = useState<PersonaDePrograma[] | null>(null);

  useEffect(() => {
    getProgramaDetalle(pathId)
      .then((r) => setPersonas(r?.personas ?? []))
      .catch(() => setPersonas([]));
  }, [pathId]);

  if (!personas) return <Skeleton className="m-4 h-24" />;
  if (personas.length === 0) {
    return <p className="px-5 py-4 text-sm text-ink-500">Todavía no hay nadie con este programa exigido.</p>;
  }

  return (
    <div className="overflow-x-auto border-t border-line bg-surface">
      <Table>
        <THead>
          <Tr>
            <Th>Persona</Th>
            <Th>Cargo</Th>
            <Th className="whitespace-nowrap text-right">Avance</Th>
            <Th>Le falta</Th>
          </Tr>
        </THead>
        <TBody>
          {personas.map((persona) => (
            <Tr key={persona.userId}>
              <Td>
                <span className="font-medium text-ink-900">{persona.fullName}</span>
                <span className="ml-2 font-mono text-xs text-ink-500">{persona.documentNumber}</span>
              </Td>
              <Td className="text-ink-700">{persona.jobTitle ?? '—'}</Td>
              <Td className="whitespace-nowrap text-right tabular-nums text-ink-700">
                {persona.aprobados} de {persona.exigidos}
              </Td>
              <Td className="text-ink-700">
                {persona.completo ? (
                  <span className="text-xs text-ok">Completo</span>
                ) : (
                  <span className="flex flex-wrap gap-x-2 gap-y-1 text-xs">
                    {persona.faltan.map((m) => (
                      <span key={m.activityId} className="text-ink-700">
                        {m.name}
                        {/* "Lo intentó y lo perdió" pide revisar el contenido; "no lo ha hecho",
                            programar una jornada. Sin distinguirlo, se actúa a ciegas. */}
                        <span className="ml-1 text-ink-500">{m.intentado ? '(reprobado)' : '(sin hacer)'}</span>
                      </span>
                    ))}
                  </span>
                )}
              </Td>
            </Tr>
          ))}
        </TBody>
      </Table>
    </div>
  );
}

function VistaEjecucion() {
  const router = useRouter();
  const search = useSearchParams();
  const { showToast } = useToast();
  // El boton solo para quien puede exportar: el servidor lo exige, y un boton que siempre responde
  // 403 es peor que no tenerlo.
  const puedeExportar = useCan()('reports:export');
  /** El plan enlaza una formacion concreta: `/reportes?formacion=<id>`. */
  const formacionPedida = search.get('formacion');

  const [datos, setDatos] = useState<{ items: FilaGeneral[]; resumen: ResumenEjecucion } | null>(null);
  const [abierta, setAbierta] = useState<FilaGeneral | null>(null);
  const [busqueda, setBusqueda] = useState('');
  /** El estado por el que se esta mirando. `null` = todas. */
  const [filtro, setFiltro] = useState<EstadoEjecucion | null>(null);
  /*
    POR TIPO DE FORMACION (2026-10-21). El analista sigue sobre todo el PLAN, y aqui salian mezcladas
    con la induccion, las pildoras y las demas: no se sabia cuales eran del plan. Elegir un tipo deja
    solo esas y el resumen de arriba se recalcula con ellas. Solo aparece si hay mas de un tipo.
  */
  /*
    «QUE MIRAR» (2026-12-17, #208): una FAMILIA (`f:...`) o un tipo suelto. Abre en las obligatorias sin
    pildoras: el porcentaje de arriba no puede mezclar una pildora sin hacer con una induccion vencida.
  */
  const [tipo, setTipo] = useState('f:OBLIGATORIAS');
  const coincide = useCallback(
    (fila: FilaGeneral) =>
      tipo.startsWith('f:') ? filaEnFamilia(fila.familia, tipo.slice(2)) : (fila.typeName ?? 'Sin tipo') === tipo,
    [tipo],
  );
  const queSeMira = tipo.startsWith('f:') ? FAMILIAS_A_MIRAR.find((f) => f.valor === tipo.slice(2)) : null;
  const [bajando, setBajando] = useState(false);

  /*
    LO QUE SE DESCARGA ES LO QUE SE ESTA MIRANDO —el mismo filtro de estado—, pero NO la busqueda
    por texto: esa es una forma de encontrar algo en pantalla, no un criterio del informe. Un
    archivo con las tres formaciones que contienen "altura" no es un informe de nada.
  */
  const exportar = async () => {
    setBajando(true);
    try {
      await descargarEjecucionGeneralXlsx(filtro);
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo generar el archivo', description: motivoDelError(error) });
    } finally {
      setBajando(false);
    }
  };

  useEffect(() => {
    void getEjecucionGeneral()
      .then(setDatos)
      .catch(() => setDatos({ items: [], resumen: vacio() }));
  }, []);

  /*
    EL ENLACE DEL PLAN ABRE LA FORMACION, no la lista entera.

    Llegar desde "Como va" con `?formacion=<id>` y tener que buscarla a mano entre doscientas es el
    enlace incumpliendo lo que promete. Se aplica UNA sola vez —de ahi el ref— para que cerrar el
    detalle devuelva a la lista en lugar de reabrirlo, y el parametro se retira de la URL para que
    recargar no resucite lo que se acaba de cerrar.

    Si la formacion no esta en la lista NO se abre nada y se dice por que: sin obligaciones vivas no
    hay ejecucion que seguir, y dejar la lista entera sin explicacion se lee como un enlace roto.
  */
  const enlaceAplicado = useRef(false);
  useEffect(() => {
    if (enlaceAplicado.current || !formacionPedida || !datos) return;
    enlaceAplicado.current = true;
    const fila = datos.items.find((f) => f.activityId === formacionPedida);
    if (fila) setAbierta(fila);
    else {
      showToast({
        kind: 'info',
        title: 'Esa formación todavía no tiene seguimiento',
        description: 'Nadie la tiene asignada aun, así que no hay ejecución que mostrar.',
      });
    }
    router.replace('/reportes', { scroll: false });
  }, [formacionPedida, datos, router, showToast]);

  const filtradas = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    return (datos?.items ?? []).filter((fila) => {
      /*
        AL PULSAR UN ESTADO, SOLO LAS FORMACIONES QUE LO TIENEN.

        "12 atrasadas" no sirve de nada si despues hay que recorrer doscientas filas buscando en
        cuales estan. Pulsar el chip deja las que tienen al menos una, y dentro de cada una el mismo
        chip lleva a los nombres. Del numero a la persona en dos clics.
      */
      if (!coincide(fila)) return false;
      if (filtro && conteoPorEstado(fila.resumen)[filtro] === 0) return false;
      if (!texto) return true;
      return (
        fila.activityName.toLowerCase().includes(texto) ||
        (fila.typeName ?? '').toLowerCase().includes(texto) ||
        (fila.processName ?? '').toLowerCase().includes(texto)
      );
    });
  }, [datos, busqueda, filtro, coincide]);

  const tipos = useMemo(
    () => [...new Set((datos?.items ?? []).map((fila) => fila.typeName ?? 'Sin tipo'))].sort((a, b) => a.localeCompare(b, 'es')),
    [datos],
  );
  /** El resumen de arriba: el de todo, o la suma de las formaciones del tipo elegido. */
  const resumen = useMemo(() => {
    if (!datos) return vacio();
    if (tipo === 'f:TODAS') return datos.resumen;
    const suma = vacio();
    for (const fila of datos.items) {
      if (!coincide(fila)) continue;
      for (const clave of ['total', 'terminadas', 'enCurso', 'sinEmpezar', 'atrasadas', 'reprobadas', 'esperando', 'noRealizadas', 'eximidas'] as const) {
        suma[clave] += fila.resumen[clave];
      }
    }
    const base = suma.total - suma.eximidas;
    suma.avancePct = base > 0 ? Math.round((suma.terminadas / base) * 100) : 0;
    return suma;
  }, [datos, tipo, coincide]);

  // El filtro VIAJA al detalle: quien pulso "atrasadas" y entra a una formacion viene a ver esas
  // mismas, no la lista entera. Tener que volver a filtrar dentro seria repetir el gesto.
  if (abierta) return <DetalleFormacion fila={abierta} inicial={filtro} onCerrar={() => setAbierta(null)} />;

  if (!datos) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-28 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  if (datos.items.length === 0) {
    return (
      <EmptyState
        icon={Search}
        title="Todavía no hay nada que seguir"
        description="Cuando se asignen obligaciones de formación, aquí se vera como va cada una y quien la ha hecho."
      />
    );
  }

  return (
    <div>
      {/*
        EL RESUMEN DE TODO, arriba. Es la respuesta a "¿como vamos?" antes de mirar nada mas, y la
        barra hace visible de que esta hecho ese numero: no es lo mismo un 60% con el resto atrasado
        que un 60% con el resto esperando convocatoria.
      */}
      <section className="card p-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            {/* Que universo es: no es el del plan, que tiene sus propios indicadores. */}
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-500">
              Obligaciones cumplidas
            </p>
            <p className="mt-1 font-display text-[32px] font-bold leading-none tabular-nums text-ink-900">
              {resumen.avancePct}%
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <p className="text-sm text-ink-500">
              {resumen.terminadas} de {resumen.total} {queSeMira ? `· ${queSeMira.texto.toLowerCase()}` : `en ${tipo}`}
            </p>
            {/*
              EL EXCEL ES LO QUE SE LLEVA EL AUDITOR: sigue arriba del todo, pero en la misma linea
              que el numero en vez de en una franja propia.
            */}
            {puedeExportar ? (
              <Button variant="outline" size="sm" onClick={exportar} loading={bajando}>
                <Download className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                Exportar a Excel
              </Button>
            ) : null}
          </div>
        </div>
        <div className="mt-4">
          <BarraEjecucion resumen={resumen} onFiltrar={setFiltro} activo={filtro} />
        </div>
        {queSeMira?.nota ? (
          <p className="mt-3 text-xs text-ink-500">
            {queSeMira.nota}{' '}
            {/* Del plan: un clic al Plan anual, donde estan el cumplimiento y la cobertura (2026-12-20). */}
            {queSeMira.valor === 'PLAN' ? (
              <Link href="/plan" className="font-medium text-[var(--brand-primary)] hover:underline">
                Abrir el Plan anual
              </Link>
            ) : null}
          </p>
        ) : null}
      </section>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-lg font-semibold text-ink-900">
          {filtro ? `Con ${ESTADOS[filtro].label.toLowerCase()}` : 'Por formación'}
          <span className="ml-2 text-sm font-normal text-ink-500">{filtradas.length}</span>
        </h2>
        {/*
          FILTRO Y BUSCADOR JUNTOS, A LA DERECHA (2026-12-20). Con tres piezas en una fila repartida, el
          selector caia en medio, separado del buscador con el que trabaja; ahora van en un grupo.
        */}
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:flex-nowrap">
        <Select aria-label="Qué mirar" className="w-full sm:w-64" value={tipo} onChange={(evento) => setTipo(evento.target.value)}>
          <optgroup label="Qué mirar">
            {FAMILIAS_A_MIRAR.map((f) => (
              <option key={f.valor} value={`f:${f.valor}`}>
                {f.texto}
              </option>
            ))}
          </optgroup>
          {tipos.length > 1 ? (
            <optgroup label="Un tipo">
              {tipos.map((nombre) => (
                <option key={nombre} value={nombre}>
                  {nombre}
                </option>
              ))}
            </optgroup>
          ) : null}
        </Select>
        <div className="relative w-full sm:w-72">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-300"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <Input
            className="pl-9"
            placeholder="Buscar formación, tipo o proceso"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
          />
        </div>
        </div>
      </div>

      {/*
        ORDENADAS POR LO QUE HAY QUE MIRAR —primero lo atrasado, despues lo que espera convocatoria—
        y no alfabeticamente. Con doscientas formaciones, una lista alfabetica obliga a recorrerla
        entera para encontrar el problema, y entonces no se recorre.
      */}
      <div className="mt-3 space-y-2">
        {filtradas.length === 0 ? (
          <p className="py-10 text-center text-sm text-ink-300">Ninguna coincide con la busqueda.</p>
        ) : (
          filtradas.map((fila) => (
            <button
              key={fila.activityId}
              type="button"
              onClick={() => setAbierta(fila)}
              className="focus-ring w-full rounded-xl border border-line bg-surface p-4 text-left shadow-card transition-all duration-150 hover:-translate-y-px hover:shadow-card-hover"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: fila.typeColor ?? 'var(--brand-primary)' }}
                    />
                    <p className="truncate font-display text-[15px] font-semibold text-ink-900">{fila.activityName}</p>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-ink-500">
                    {[fila.typeName, fila.processName].filter(Boolean).join(' · ')}
                  </p>
                </div>
              <div className="shrink-0 text-right">
                  {/*
                    EL NUMERO GRANDE ES SIEMPRE EL AVANCE, tambien con un filtro puesto.

                    Antes cambiaba de significado —con "Atrasadas" pasaba a ser cuantas atrasadas— y
                    eso obliga a releer la tarjeta cada vez para saber que se esta mirando: el mismo
                    sitio, el mismo tamaño y dos magnitudes distintas. El % queda de ancla estable y
                    el conteo del estado va al lado, mas pequeño y con su color, que es donde el ojo
                    lo busca cuando ya sabe que filtro puso.
                  */}
                  <div className="flex items-baseline justify-end gap-2">
                    {filtro ? (
                      <span
                        className="whitespace-nowrap text-sm font-semibold tabular-nums"
                        style={{ color: ESTADOS[filtro].punto }}
                      >
                        {conteoPorEstado(fila.resumen)[filtro]} {ESTADOS[filtro].label.toLowerCase()}
                      </span>
                    ) : null}
                    <p className="font-display text-lg font-bold leading-none tabular-nums text-ink-900">
                      {fila.resumen.avancePct}%
                    </p>
                  </div>
                  <p className="mt-0.5 text-xs text-ink-500">
                    {fila.resumen.terminadas}/{fila.resumen.total}
                  </p>
                </div>
              </div>
              <div className="mt-3">
                <BarraEjecucion resumen={fila.resumen} compacta />
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  );
}

function DetalleFormacion({
  fila,
  inicial,
  onCerrar,
}: {
  fila: FilaGeneral;
  inicial: EstadoEjecucion | null;
  onCerrar: () => void;
}) {
  const { showToast } = useToast();
  const puedeExportar = useCan()('reports:export');
  const [datos, setDatos] = useState<{ items: FilaPersona[]; resumen: ResumenEjecucion } | null>(null);
  const [filtro, setFiltro] = useState<EstadoEjecucion | null>(inicial);
  const [busqueda, setBusqueda] = useState('');
  /** Ver solo a quien estuvo en UNA convocatoria, con lo que saco en ella. '' = todas. */
  const [convocatoria, setConvocatoria] = useState('');
  const [bajando, setBajando] = useState(false);

  const exportar = async () => {
    setBajando(true);
    try {
      await descargarEjecucionDeActividadXlsx(fila.activityId, fila.activityName, filtro);
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo generar el archivo', description: motivoDelError(error) });
    } finally {
      setBajando(false);
    }
  };

  const cargar = useCallback(() => {
    void getEjecucionDeActividad(fila.activityId)
      .then(setDatos)
      .catch(() => setDatos({ items: [], resumen: vacio() }));
  }, [fila.activityId]);
  useEffect(() => {
    cargar();
  }, [cargar]);

  /*
    EXIMIR A VARIAS DE UNA VEZ (2026-12-20, #218). El caso que lo pidio: una formacion que ya no se
    va a dar y deja a medio grupo «Esperando». Se filtra, se marcan y se eximen con un solo motivo.
  */
  const can = useCan();
  const puedeEximir = can('assignments:manage');
  const puedeCitar = can('offerings:manage');
  /*
    LA SELECCION SE ENCIENDE A PROPOSITO (2026-12-20, #219). Una columna de casillas siempre a la
    vista se leia como parte de los datos, y sobre filas que no admiten nada (terminadas) era ruido.
    Ahora «Seleccionar» la abre, y solo llevan casilla las filas con algo que hacer.
  */
  const [seleccionando, setSeleccionando] = useState(false);
  /** Por defecto, lo que pide atención primero; un clic en un título ordena por esa columna (#221). */
  const [orden, setOrden] = useState<OrdenDePersonas>({ columna: 'estado', asc: true });
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [eximirVarias, setEximirVarias] = useState(false);
  const [citarVarias, setCitarVarias] = useState(false);
  const terminarSeleccion = () => {
    setSeleccionando(false);
    setMarcadas(new Set());
  };
  const alternar = (assignmentId: string) =>
    setMarcadas((antes) => {
      const despues = new Set(antes);
      if (despues.has(assignmentId)) despues.delete(assignmentId);
      else despues.add(assignmentId);
      return despues;
    });

  /*
    LAS CONVOCATORIAS DE ESTA FORMACION, sacadas de lo que la gente curso (2026-10-06). Tambien las
    de ciclos anteriores: quien estuvo en la jornada de marzo el año pasado sigue saliendo en ella.
  */
  const convocatorias = useMemo(() => {
    const vistas = new Map<string, string>();
    for (const persona of datos?.items ?? []) {
      if (persona.convocatoriaId && persona.convocatoria) vistas.set(persona.convocatoriaId, persona.convocatoria);
      for (const ciclo of persona.historial) {
        if (ciclo.convocatoriaId && ciclo.convocatoria) vistas.set(ciclo.convocatoriaId, ciclo.convocatoria);
      }
    }
    return [...vistas.entries()].map(([id, nombre]) => ({ id, nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre));
  }, [datos]);

  const personas = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    /*
      CON UNA CONVOCATORIA ELEGIDA, LA FILA ES LA DE ESA CONVOCATORIA: lo que la persona saco ALLI,
      aunque hoy vaya por otro ciclo. Es la respuesta a «quienes estuvieron en esta y que sacaron».
    */
    const base = (datos?.items ?? []).flatMap((persona) => {
      if (!convocatoria) return [persona];
      if (persona.convocatoriaId === convocatoria) return [persona];
      const enEsa = persona.historial.find((ciclo) => ciclo.convocatoriaId === convocatoria);
      return enEsa ? [{ ...persona, ...enEsa }] : [];
    });
    const filtradas = base.filter((persona) => {
      if (filtro && persona.estado !== filtro) return false;
      if (!texto) return true;
      return (
        persona.fullName.toLowerCase().includes(texto) ||
        persona.documentNumber.includes(texto) ||
        (persona.area ?? '').toLowerCase().includes(texto)
      );
    });
    return ordenarPersonas(filtradas, orden);
  }, [datos, filtro, busqueda, convocatoria, orden]);

  const { visibles: personasVisibles, paginador: paginadorPersonas } = usePaginacion(personas);
  const seleccionable = (p: FilaPersona) => (puedeEximir && puedeEximirse(p)) || (puedeCitar && puedeCitarse(p));
  const seleccionables = personas.filter(seleccionable);
  const todasMarcadas = seleccionables.length > 0 && seleccionables.every((p) => marcadas.has(p.assignmentId));
  const lasMarcadas = (datos?.items ?? []).filter((p) => marcadas.has(p.assignmentId));
  const aEximir = puedeEximir ? lasMarcadas.filter(puedeEximirse) : [];
  const aCitar = puedeCitar ? lasMarcadas.filter(puedeCitarse) : [];
  const cuantas = (n: number) => (n === 1 ? '1 persona' : `${n} personas`);
  const fueraDeCitar = quienesQuedanFuera(lasMarcadas, 'citar');
  const fueraDeEximir = quienesQuedanFuera(lasMarcadas, 'eximir');

  return (
    <div>
      <button onClick={onCerrar} className="focus-ring mb-4 inline-flex items-center gap-1 text-sm text-ink-500 hover:text-ink-700">
        <ArrowLeft size={14} />
        Seguimiento
      </button>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-[26px] font-semibold text-ink-900">{fila.activityName}</h1>
          <p className="mt-1 text-sm text-ink-500">{[fila.typeName, fila.processName].filter(Boolean).join(' · ')}</p>
        </div>
        {/* La lista nominal: cedula, area, estado, nota y constancia. Es la evidencia de la carpeta. */}
        {puedeExportar ? (
          <Button variant="ghost" onClick={exportar} loading={bajando}>
            <Download className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            Exportar a Excel
          </Button>
        ) : null}
      </div>

      {!datos ? (
        <Skeleton className="mt-6 h-64 w-full rounded-xl" />
      ) : (
        <>
          {/* Los chips filtran la tabla: es la forma de pasar del numero a la gente en un clic. */}
          <section className="card mt-6 p-5">
            <BarraEjecucion resumen={datos.resumen} onFiltrar={setFiltro} activo={filtro} />
          </section>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-500">
              {personas.length} de {datos.items.length} personas
              {filtro ? ` · ${ESTADOS[filtro].label}` : ''}
            </p>
            <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
            {convocatorias.length > 0 ? (
              <Select
                aria-label="Convocatoria"
                className="w-60"
                value={convocatoria}
                onChange={(e) => setConvocatoria(e.target.value)}
              >
                <option value="">Todas las convocatorias</option>
                {convocatorias.map((c) => (
                  <option key={c.id} value={c.id}>{c.nombre}</option>
                ))}
              </Select>
            ) : null}
            <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-300"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <Input
                className="pl-9"
                placeholder="Buscar por nombre, cedula o area"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
              />
            </div>
            {(puedeEximir || puedeCitar) && !seleccionando ? (
              <button
                type="button"
                onClick={() => setSeleccionando(true)}
                disabled={seleccionables.length === 0}
                aria-label="Seleccionar"
                title="Seleccionar a varias para citarlas o eximirlas"
                className="focus-ring flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-line bg-surface text-ink-500 shadow-card transition-colors duration-150 hover:text-ink-900 disabled:opacity-45"
              >
                <ListChecks size={18} strokeWidth={1.75} aria-hidden="true" />
              </button>
            ) : null}
            </div>
          </div>

          {seleccionando ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-paper px-3.5 py-2.5 text-sm">
              <span className="flex items-center gap-2 text-ink-700">
                {/* Salir de la seleccion: una X al principio, como al cerrar cualquier modo. */}
                <button
                  type="button"
                  onClick={terminarSeleccion}
                  aria-label="Salir de la selección"
                  title="Salir de la selección"
                  className="focus-ring flex h-8 w-8 items-center justify-center rounded-full text-ink-500 transition-colors duration-150 hover:bg-surface hover:text-ink-900"
                >
                  <X size={16} strokeWidth={2} aria-hidden="true" />
                </button>
                {marcadas.size === 0 ? 'Marca a quienes quieras citar o eximir' : `${cuantas(marcadas.size)} marcada${marcadas.size === 1 ? '' : 's'}`}
              </span>
              <span className="flex flex-wrap gap-2">
                {puedeCitar ? (
                  <Button variant="outline" size="sm" disabled={aCitar.length === 0} onClick={() => setCitarVarias(true)}>
                    <CalendarPlus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    Citar a otra jornada{aCitar.length > 0 ? ` (${aCitar.length})` : ''}
                  </Button>
                ) : null}
                {puedeEximir ? (
                  <Button size="sm" disabled={aEximir.length === 0} onClick={() => setEximirVarias(true)}>
                    Eximir{aEximir.length > 0 ? ` (${aEximir.length})` : ''}
                  </Button>
                ) : null}
              </span>
              {/*
                A QUIEN NO LE LLEGA CADA ACCION, Y POR QUE (2026-12-20). Con varias marcadas, el numero
                del boton dice a cuantas alcanza; esto dice quienes se quedan fuera y que hacer con ellas.
              */}
              {marcadas.size > 0 && ((puedeCitar && fueraDeCitar) || (puedeEximir && fueraDeEximir)) ? (
                <div className="w-full space-y-0.5 border-t border-line pt-2 text-xs text-ink-500">
                  {puedeCitar && fueraDeCitar ? <p>Citar no les llega a: {fueraDeCitar}.</p> : null}
                  {puedeEximir && fueraDeEximir ? <p>Eximir no les llega a: {fueraDeEximir}.</p> : null}
                </div>
              ) : null}
            </div>
          ) : null}
          <EximirObligacion
            open={eximirVarias}
            onOpenChange={setEximirVarias}
            personName={cuantas(aEximir.length)}
            activityName={fila.activityName}
            onConfirm={async (motivo) => {
              let fallidas = 0;
              for (const persona of aEximir) {
                try {
                  await waiveAssignment(persona.assignmentId, motivo);
                } catch {
                  fallidas += 1;
                }
              }
              showToast(
                fallidas === 0
                  ? { kind: 'success', title: aEximir.length === 1 ? 'Eximida' : `${aEximir.length} eximidas` }
                  : { kind: 'danger', title: `${fallidas} no se pudieron eximir`, description: 'Las demás quedaron eximidas.' },
              );
              setEximirVarias(false);
              terminarSeleccion();
              cargar();
            }}
          />
          <CitarAJornada
            open={citarVarias}
            onOpenChange={setCitarVarias}
            personas={aCitar.map((p) => ({ userId: p.userId, fullName: p.fullName }))}
            activityId={fila.activityId}
            onHecho={() => {
              setCitarVarias(false);
              terminarSeleccion();
              cargar();
            }}
          />

          <div className="card mt-3 overflow-x-auto">
            <Table>
              <THead>
                <Tr>
                  {seleccionando ? (
                    <Th>
                      <input
                        type="checkbox"
                        aria-label="Marcar a todas"
                        className="h-4 w-4 accent-[var(--brand-primary)]"
                        checked={todasMarcadas}
                        onChange={() => setMarcadas(todasMarcadas ? new Set() : new Set(seleccionables.map((p) => p.assignmentId)))}
                      />
                    </Th>
                  ) : null}
                  <ThOrden columna="nombre" orden={orden} onOrdenar={setOrden}>Nombre</ThOrden>
                  <Th>Área</Th>
                  <ThOrden columna="estado" orden={orden} onOrdenar={setOrden}>Estado</ThOrden>
                  <ThOrden columna="vence" orden={orden} onOrdenar={setOrden}>Vence</ThOrden>
                  <ThOrden columna="intentos" orden={orden} onOrdenar={setOrden}>Intentos</ThOrden>
                  <ThOrden columna="nota" orden={orden} onOrdenar={setOrden}>Nota</ThOrden>
                  <Th>Encuesta</Th>
                  <ThOrden columna="constancia" orden={orden} onOrdenar={setOrden}>Constancia</ThOrden>
                  <Th><span className="sr-only">Acciones</span></Th>
                </Tr>
              </THead>
              <TBody>
                {personas.length === 0 ? (
                  <Tr>
                    <Td colSpan={seleccionando ? 10 : 9}>
                      <p className="py-8 text-center text-sm text-ink-300">Nadie en este filtro.</p>
                    </Td>
                  </Tr>
                ) : (
                  personasVisibles.map((persona) => (
                    <FilaPersonaTabla
                      key={persona.assignmentId}
                      persona={persona}
                      marca={
                        seleccionando
                          ? { marcada: marcadas.has(persona.assignmentId), habilitada: seleccionable(persona), alternar: () => alternar(persona.assignmentId) }
                          : null
                      }
                      acciones={<AccionesDePersona persona={persona} activityId={fila.activityId} activityName={fila.activityName} onHecho={cargar} />}
                    />
                  ))
                )}
              </TBody>
            </Table>
            {paginadorPersonas}
          </div>
        </>
      )}
    </div>
  );
}

/*
  ORDENAR LA TABLA SIN FILTRAR (2026-12-21, #221). Lo pidio el usuario: ver a quien necesita algo
  —mas intentos, su constancia, su nota— sin perder a los demas. Por defecto la tabla va por lo que
  pide atencion: primero quien se quedo sin intentos, luego lo atrasado, lo que espera convocatoria,
  lo sin empezar, lo en curso, las terminadas a las que les falta la constancia, y al final lo
  cerrado. El titulo de cada columna se pulsa para ordenar por ella; otro clic invierte.
*/
type ColumnaOrdenable = 'nombre' | 'estado' | 'vence' | 'intentos' | 'nota' | 'constancia';
type OrdenDePersonas = { columna: ColumnaOrdenable; asc: boolean };

const ATENCION: Record<string, number> = {
  REPROBADA: 0,
  ATRASADA: 1,
  ESPERANDO: 2,
  SIN_EMPEZAR: 3,
  EN_CURSO: 4,
  NO_REALIZADA: 6,
  TERMINADA: 7,
  EXIMIDA: 8,
};

function ordenarPersonas(personas: FilaPersona[], orden: OrdenDePersonas): FilaPersona[] {
  const valor = (p: FilaPersona): number | string => {
    switch (orden.columna) {
      case 'nombre':
        return p.fullName.toLowerCase();
      case 'estado':
        // La terminada a la que le falta la constancia sube por encima de las cerradas.
        return p.faltaConstancia ? 5 : (ATENCION[p.estado] ?? 9);
      case 'vence':
        return p.dueAt ? new Date(p.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
      case 'intentos':
        // Los agotados primero, despues por cuantos lleva.
        return (p.intentosMaximos ? 1000 : 0) + p.intentos;
      case 'nota':
        return p.mejorNota ?? -1;
      case 'constancia':
        return p.faltaConstancia ? 0 : p.certificadoId ? 2 : p.estado === 'TERMINADA' ? 3 : 1;
    }
  };
  // En intentos y nota, el primer clic pone arriba lo mas alto (agotados, mejor nota).
  const alReves = orden.columna === 'intentos' || orden.columna === 'nota';
  const signo = (orden.asc ? 1 : -1) * (alReves ? -1 : 1);
  return [...personas].sort((a, b) => {
    const va = valor(a);
    const vb = valor(b);
    const cmp = typeof va === 'string' && typeof vb === 'string' ? va.localeCompare(vb, 'es') : (va as number) - (vb as number);
    if (cmp !== 0) return cmp * signo;
    // Empate: la que vence antes, y despues por nombre.
    const fa = a.dueAt ? new Date(a.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
    const fb = b.dueAt ? new Date(b.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
    return fa - fb || a.fullName.localeCompare(b.fullName, 'es');
  });
}

function ThOrden({
  columna,
  orden,
  onOrdenar,
  children,
}: {
  columna: ColumnaOrdenable;
  orden: OrdenDePersonas;
  onOrdenar: (orden: OrdenDePersonas) => void;
  children: React.ReactNode;
}) {
  const activa = orden.columna === columna;
  return (
    <Th aria-sort={activa ? (orden.asc ? 'ascending' : 'descending') : 'none'}>
      <button
        type="button"
        onClick={() => onOrdenar({ columna, asc: activa ? !orden.asc : true })}
        // Un boton no hereda las mayusculas del titulo de la tabla: se las pone el mismo, para que los
        // titulos ordenables y los demas se lean igual (2026-12-21).
        className={cn(
          'focus-ring inline-flex items-center gap-1 rounded text-xs font-semibold uppercase tracking-[0.04em] hover:text-ink-900',
          activa && 'text-ink-900',
        )}
        title={`Ordenar por ${String(children).toLowerCase()}`}
      >
        {children}
        {activa ? (
          <ChevronRight size={12} className={cn('transition-transform', orden.asc ? 'rotate-90' : '-rotate-90')} aria-hidden="true" />
        ) : null}
      </button>
    </Th>
  );
}

function FilaPersonaTabla({
  persona,
  marca = null,
  acciones = null,
}: {
  persona: FilaPersona;
  marca?: { marcada: boolean; habilitada: boolean; alternar: () => void } | null;
  acciones?: React.ReactNode;
}) {
  const [bajando, setBajando] = useState(false);
  const [verCiclos, setVerCiclos] = useState(false);

  return (
    <>
    <Tr>
      {marca ? (
        <Td>
          {/* Sin nada que hacer con ella (terminada, eximida), sin casilla: una apagada solo estorba. */}
          {marca.habilitada ? (
            <input
              type="checkbox"
              aria-label={`Marcar a ${persona.fullName}`}
              className="h-4 w-4 accent-[var(--brand-primary)]"
              checked={marca.marcada}
              onChange={marca.alternar}
            />
          ) : null}
        </Td>
      ) : null}
      <Td>
        <p className="flex items-center gap-1.5 font-medium text-ink-900">
          {/*
            EL NOMBRE ABRE SU FICHA (2026-10-06). Es adonde va quien administra con alguien atrasado o
            sin empezar: alli se exime, se da un intento mas y se lee toda su trayectoria.
          */}
          <Link href={`/usuarios/${persona.userId}`} className="focus-ring rounded hover:underline">
            {persona.fullName}
          </Link>
          {/*
            LA FILA YA ES UNA SOLA POR PERSONA (no una por ronda): esto solo dice que hubo historia
            detras, sin obligar a abrir el perfil para saberlo. Sin badge cuando rondas=1: un "(1)"
            en cada fila no informaria nada, solo repetiria ruido.
          */}
          {persona.historial.length > 1 ? (
            <button
              type="button"
              onClick={() => setVerCiclos((visible) => !visible)}
              aria-expanded={verCiclos}
              className="focus-ring inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full bg-paper px-2 py-0.5 text-[11px] font-medium text-ink-700 hover:text-ink-900"
              title="Esta persona ha debido esta formación más de una vez. La fila muestra el ciclo de hoy; aquí se ven todos."
            >
              Ciclo {persona.cycleNumber} de {persona.historial.length}
              <ChevronRight size={12} className={cn('transition-transform', verCiclos && 'rotate-90')} aria-hidden="true" />
            </button>
          ) : null}
        </p>
        <p className="text-xs tabular-nums text-ink-500">{persona.documentNumber}</p>
      </Td>
      <Td>
        <p className="text-sm text-ink-700">{persona.area ?? '—'}</p>
        <p className="text-xs text-ink-500">{persona.jobTitle ?? ''}</p>
      </Td>
      <Td>
        <span className="inline-flex items-center gap-1.5">
          <ChipEstado estado={persona.estado} />
          {/*
            REINICIADA POR VERSION NUEVA. Los intentos, la nota y la encuesta de la fila son solo de
            la version que cursa hoy; lo que hizo en la anterior se cuenta aqui, detras del icono,
            para que «sin empezar» no esconda que la persona ya habia presentado.
          */}
          {persona.reinicio ? (
            <Ayuda sobre={`el reinicio de ${persona.fullName}`}>
              <p className="font-semibold text-ink-900">Reiniciada por versión nueva</p>
              <p className="mt-1">
                El{' '}
                {new Date(persona.reinicio.fecha).toLocaleDateString('es-CO', {
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                })}{' '}
                se publicó una versión nueva de esta formación con la opción de reiniciar a quienes iban a
                mitad, y esta persona volvió a empezar.
              </p>
              <p className="mt-2 font-medium text-ink-900">
                {persona.reinicio.desdeVersion === null
                  ? 'En la versión anterior'
                  : `En la versión ${persona.reinicio.desdeVersion}`}
              </p>
              <ul className="mt-0.5 space-y-0.5">
                <li>Intentos: {persona.reinicio.intentosAnteriores}</li>
                <li>
                  Mejor nota:{' '}
                  {persona.reinicio.mejorNotaAnterior === null
                    ? 'sin nota'
                    : `${Math.round(persona.reinicio.mejorNotaAnterior)}%`}
                </li>
                <li>Encuesta: {persona.reinicio.respondioEncuestaAnterior ? 'respondida' : 'sin responder'}</li>
              </ul>
              <p className="mt-2">Estos datos no cuentan para la versión vigente.</p>
            </Ayuda>
          ) : null}
        </span>
        {/*
          DE QUE CONVOCATORIA SALE EL DATO, BAJO EL ESTADO (2026-10-06). Una formacion puede tener
          varias —la permanente y las jornadas— y la fila es una por persona: sin esto no habia como
          saber en cual esta. Va aqui y no en una columna propia porque la tabla ya tenia ocho: su
          nombre, pequeño, que al pulsarlo abre la convocatoria; la clase y la fecha, al pasar el cursor.
        */}
        {persona.jornadaPerdida ? (
          <p className="mt-0.5 text-xs font-medium text-warn">{textoDeJornadaPerdida(persona.jornadaPerdida)}</p>
        ) : null}
        <EnlaceDeConvocatoria nombre={persona.convocatoria} id={persona.convocatoriaId} />
      </Td>
      <Td>
        {/*
          A quien NO puede entrar no se le enseña fecha limite: es la misma acusacion absurda que se
          corrigio en la pantalla del aprendiz —reclamar un plazo a quien nunca pudo empezar—.
        */}
        <span className={cn('text-sm', persona.estado === 'ATRASADA' ? 'font-medium text-warn' : 'text-ink-700')}>
          {persona.estado === 'ESPERANDO' || !persona.dueAt
            ? '—'
            : new Date(persona.dueAt).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: '2-digit' })}
        </span>
      </Td>
      <Td>
        {/* Agotados: «3 de 3» en rojo, para verlo sin filtrar (2026-12-21, #221). */}
        {persona.intentosMaximos ? (
          <span className="whitespace-nowrap text-sm font-medium tabular-nums text-danger" title="Se le acabaron los intentos: dale uno más desde su menú">
            {persona.intentos} de {persona.intentosMaximos}
            <span className="block text-[11px] font-normal">agotados</span>
          </span>
        ) : (
          <span className="text-sm tabular-nums text-ink-700">{persona.intentos > 0 ? persona.intentos : '—'}</span>
        )}
      </Td>
      <Td>
        {/* `null` no es cero: es que no hubo examen. Un 0% diria que lo fallo entero. */}
        <span className="text-sm font-medium tabular-nums text-ink-900">
          {persona.mejorNota === null ? '—' : `${Math.round(persona.mejorNota)}%`}
        </span>
      </Td>
      <Td>
        {!persona.respondioEncuesta ? (
          <span className="text-sm text-ink-300">—</span>
        ) : (
          <span
            className={cn(
              'inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold',
              persona.encuesta === 'NEGATIVE' ? 'bg-warn-soft text-warn' : 'bg-ok-soft text-ok',
            )}
          >
            {persona.encuesta === 'NEGATIVE' ? 'Negativa' : persona.encuesta === 'NA' ? 'Respondida' : 'Positiva'}
          </span>
        )}
      </Td>
      <Td>
        {persona.certificadoId ? (
          <Button
            variant="ghost"
            size="sm"
            loading={bajando}
            aria-label={`Descargar la constancia de ${persona.fullName}`}
            onClick={async () => {
              setBajando(true);
              try {
                await descargarPdf(`/certificates/${persona.certificadoId}/pdf`, `${persona.fullName}.pdf`);
              } finally {
                setBajando(false);
              }
            }}
          >
            <Download className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </Button>
        ) : persona.faltaConstancia ? (
          /*
            DEBIA EMITIRSE Y NO ESTA (2026-12-21, #221). Antes salia el mismo icono gris que «no
            entrega», y escondia justo el caso que importa: un papel que le falta a alguien.
          */
          <span
            className="inline-flex whitespace-nowrap rounded-full bg-warn-soft px-2 py-0.5 text-[11px] font-semibold text-warn"
            title="Debía emitirse y no está. Revisa que haya una plantilla de constancia activa."
          >
            Falta
          </span>
        ) : persona.estado === 'TERMINADA' ? (
          // Terminada y su formacion no acredita: no es un error. Dicho en palabras, no con un icono.
          <span className="whitespace-nowrap text-xs text-ink-500" title="Esta formación no entrega constancia">
            No entrega
          </span>
        ) : (
          <span className="text-sm text-ink-300">—</span>
        )}
      </Td>
      <Td>{acciones}</Td>
    </Tr>
    {/*
      LOS CICLOS, COMO FILAS DE LA MISMA TABLA (2026-10-06). El «2×» que habia no decia que era ni
      dejaba ver nada, y la primera version de esto era un renglon de texto corrido. Asi cada dato
      cae bajo SU columna —estado, convocatoria, vencimiento, intentos, nota, encuesta, constancia— y
      se lee igual que la fila de arriba. Es la trazabilidad que pide un auditor, sin salir de aqui.
      Quien solo ha tenido un ciclo no lleva boton ni filas de mas: su fila ya lo dice todo.
    */}
    {verCiclos
      ? persona.historial.map((ciclo) => (
          <FilaDeCiclo
            key={ciclo.assignmentId}
            ciclo={ciclo}
            nombre={persona.fullName}
            esElDeHoy={ciclo.assignmentId === persona.assignmentId}
            conMarca={!!marca}
          />
        ))
      : null}
    </>
  );
}

/** Una vuelta de la formacion para una persona, alineada con las columnas de la tabla. */
function FilaDeCiclo({ ciclo, nombre, esElDeHoy, conMarca = false }: { ciclo: CicloDePersona; nombre: string; esElDeHoy: boolean; conMarca?: boolean }) {
  const [bajando, setBajando] = useState(false);
  const fecha = (valor: string) =>
    new Date(valor).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: '2-digit' });

  return (
    <Tr className="bg-paper hover:bg-paper">
      {conMarca ? <Td /> : null}
      <Td>
        <p className="flex items-center gap-1.5 whitespace-nowrap pl-5 text-sm font-medium text-ink-700">
          Ciclo {ciclo.cycleNumber}
          {esElDeHoy ? (
            <span className="rounded-full bg-surface px-1.5 py-0.5 text-[11px] font-normal text-ink-500">el de hoy</span>
          ) : null}
        </p>
      </Td>
      <Td>
        {/* Bajo «Área» no hay nada que repetir: se aprovecha para decir cuando la termino. */}
        <span className="whitespace-nowrap text-xs text-ink-500">
          {ciclo.completedAt ? `Terminada el ${fecha(ciclo.completedAt)}` : ''}
        </span>
      </Td>
      <Td>
        <ChipEstado estado={ciclo.estado} />
        <EnlaceDeConvocatoria nombre={ciclo.convocatoria} id={ciclo.convocatoriaId} />
      </Td>
      <Td>
        <span className="whitespace-nowrap text-sm text-ink-700">{ciclo.dueAt ? fecha(ciclo.dueAt) : '—'}</span>
      </Td>
      <Td>
        <span className="text-sm tabular-nums text-ink-700">{ciclo.intentos > 0 ? ciclo.intentos : '—'}</span>
      </Td>
      <Td>
        <span className="text-sm font-medium tabular-nums text-ink-900">
          {ciclo.mejorNota === null ? '—' : `${Math.round(ciclo.mejorNota)}%`}
        </span>
      </Td>
      <Td>
        {!ciclo.respondioEncuesta ? (
          <span className="text-sm text-ink-300">—</span>
        ) : (
          <span
            className={cn(
              'inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold',
              ciclo.encuesta === 'NEGATIVE' ? 'bg-warn-soft text-warn' : 'bg-ok-soft text-ok',
            )}
          >
            {ciclo.encuesta === 'NEGATIVE' ? 'Negativa' : ciclo.encuesta === 'NA' ? 'Respondida' : 'Positiva'}
          </span>
        )}
      </Td>
      <Td>
        {/* La constancia de ESE ciclo se baja igual que la de la fila de arriba. */}
        {ciclo.certificadoId ? (
          <Button
            variant="ghost"
            size="sm"
            loading={bajando}
            aria-label={`Descargar la constancia de ${nombre}, ciclo ${ciclo.cycleNumber}`}
            onClick={async () => {
              setBajando(true);
              try {
                await descargarPdf(`/certificates/${ciclo.certificadoId}/pdf`, `${nombre} - ciclo ${ciclo.cycleNumber}.pdf`);
              } finally {
                setBajando(false);
              }
            }}
          >
            <Download className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </Button>
        ) : (
          <span className="text-sm text-ink-300">—</span>
        )}
      </Td>
      <Td />
    </Tr>
  );
}

/** El nombre de la convocatoria, pequeño y bajo el estado, que abre la convocatoria. Sin ella, nada. */
/**
 * QUE LE PASO EN SU JORNADA, en una frase (2026-12-20, #219). Seguimiento decia «Atrasada» o «Sin
 * empezar» y no por que: la razon solo la veian el aprendiz y la pantalla de convocar.
 */
function textoDeJornadaPerdida(j: NonNullable<FilaPersona['jornadaPerdida']>): string {
  const dia = j.fecha
    ? new Date(`${j.fecha}T12:00:00`).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })
    : null;
  const el = dia ? ` el ${dia}` : '';
  switch (j.motivo) {
    case 'AUSENTE':
      return `No asistió${el}`;
    case 'JUSTIFICADA':
      return `Justificó su falta${el}`;
    case 'SIN_MARCAR':
      return `No consta su asistencia${el}`;
    case 'ASISTIO_SIN_TERMINAR':
      return `Asistió${el}, le falta terminar`;
    case 'REPROBO':
      return 'Reprobó';
    case 'CANCELADA':
      return `Se canceló su jornada${el}`;
  }
}

function EnlaceDeConvocatoria({ nombre, id }: { nombre: string | null; id: string | null }) {
  if (!nombre || !id) return null;
  return (
    <Link
      href={`/convocatorias/${id}`}
      title={nombre}
      className="focus-ring mt-1 block w-fit whitespace-nowrap rounded font-mono text-[11px] text-ink-500 hover:text-ink-900 hover:underline"
    >
      {convocatoriaCorta(nombre)}
    </Link>
  );
}

/**
 * LA CONVOCATORIA SE DICE POR SU NOMBRE, que es su codigo (2026-10-06): «CONV-2026-0012». Es lo que
 * la identifica en Convocatorias, en el plan y en el acta. La clase y la fecha —«Jornada del 6 de
 * octubre», «Permanente»— quedan al pasar el cursor: afuera solo va lo que la distingue de las demas.
 */
function convocatoriaCorta(nombre: string): string {
  return nombre.includes(' · ') ? nombre.slice(0, nombre.indexOf(' · ')) : nombre;
}

function vacio(): ResumenEjecucion {
  return {
    total: 0, terminadas: 0, enCurso: 0, sinEmpezar: 0, atrasadas: 0,
    reprobadas: 0, esperando: 0, noRealizadas: 0, eximidas: 0, avancePct: 0,
  };
}
