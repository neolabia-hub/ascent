'use client';

import { useEffect, useState } from 'react';
import { esJornada, type ActivityTypeConfig } from '@/lib/activity-type';
import { nombreConRama, type CatalogRow, type PickableUser } from '@/lib/admin-api';
import type { Modality } from '@/lib/catalog-api';
import { AYUDA_DE_LA_FORMA } from '@/lib/offering-kind';
import { GuiaComoSeHace } from './guia-como-se-hace';
import { QuienesEnVentana } from '@/components/modules/authoring/quienes-en-ventana';
import {
  EMPTY_RULE,
  previewProjected,
  type AudienceRule,
  type CompletionRequirement,
  type ExecutedBy,
  type FacetCount,
  type OfferingBody,
  type OfferingDetail,
  type OfferingKind,
  type ProjectedPreview,
} from '@/lib/delivery-api';
import { AlertTriangle, CalendarPlus, Check, CheckCircle2, Circle, CircleDashed, Pencil, Trash2 } from 'lucide-react';
import { Ayuda } from '@/components/ui/ayuda';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { cn } from '@/components/ui/cn';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { MultiSelect } from '@/components/ui/multi-select';
import { PersonPicker } from '@/components/ui/person-picker';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

/**
 * EL FORMULARIO DE LA CONVOCATORIA. Uno solo, para los tres sitios donde se programa.
 *
 * Habia DOS formularios distintos para la misma cosa: el de la pestana Programacion pedia
 * instructor, ejecutada por y observaciones y heredaba la modalidad; el del modulo y el del plan
 * no pedian instructor, fijaban "propios" y arrancaban en presencial sin heredar nada. Quien
 * programaba desde el plan no podia poner el instructor **nunca**, porque tampoco existe pantalla
 * de edicion. Dos formularios para una entidad no divergen por descuido: divergen siempre.
 *
 * LO QUE SE PREGUNTA LO DECIDE LA FORMA, y el tipo de formacion propone la forma:
 *
 *   con fecha (sesion o mixta) -> fecha, hora, lugar, instructor, ejecutada por, intensidad, cupo
 *   permanente                 -> nada de eso; a lo sumo, desde cuando y hasta cuando
 *
 * Asi una pildora no pregunta por instructor —no lo tiene— y una capacitacion del plan si. Y si
 * alguien decide dictar una pildora en una sesion presencial, los campos aparecen: manda lo que
 * se eligio, no lo que el tipo suponia.
 */

/** Formas de inscripcion que ofrece el TIPO (#213). Sin dato: citacion y abierta si, voluntaria no. */
export interface ModosDeInscripcion {
  citacion: boolean;
  abierta: boolean;
  voluntaria: boolean;
}
const MODOS_POR_DEFECTO: ModosDeInscripcion = { citacion: true, abierta: true, voluntaria: false };

export interface OfferingFormValue {
  /** Nombre opcional para distinguirla de otras jornadas de la misma formacion (Decision #187). */
  name: string;
  kind: OfferingKind;
  modality: Modality;
  /**
   * Que se exige para darla por cumplida: '' = lo que diga su modalidad (el caso normal),
   * 'ATTENDANCE', 'CONTENT' o 'BOTH'. Texto porque es lo que devuelve un `<select>`; se convierte al
   * guardar, en un solo sitio.
   */
  completionRequirement: string;
  /**
   * ¿Se toma lista? Solo se pregunta cuando lo que acredita es el CONTENIDO: en los otros dos casos
   * la lista es lo que cierra y por tanto se toma siempre. Ver `cierre-de-la-jornada.ts`.
   */
  takesAttendance: boolean;
  scheduledDate: string;
  startTime: string;
  endTime: string;
  windowStart: string;
  windowEnd: string;
  intensityTheoryHours: string;
  intensityPracticeHours: string;
  instructorUserId: string;
  instructorExternalName: string;
  executedBy: ExecutedBy;
  executedByOther: string;
  location: string;
  regionalId: string;
  capacity: string;
  observations: string;
  /** La TAJADA: a que parte de los obligados atiende. Sin facetas = a todos. */
  scope: AudienceRule;
  /** Mas fechas para elegir, creadas con la principal (solo al crear y solo si cada quien elige). */
  otrasFechas: OtraFecha[];
  /** Varias jornadas: todas cierran la inscripcion en `windowEnd` (fecha fija) o cada una en su dia. */
  hastaFechaFija: boolean;
  /** Citacion: convocar tambien a quien llegue a deberla despues (Decision #202). */
  convocaANuevos: boolean;
  /** Solo en el plan (#211): voluntaria = nadie la debe; se mide contra `estimado`. */
  voluntaria: boolean;
  estimado: string;
}

/**
 * Quien la imparte. "La empresa" es con gente propia; el resto son terceros, y de un tercero
 * importa CUAL: "la ARL Sura dicto 14 jornadas" es una metrica, "un tercero" no lo es.
 *
 * El ejemplo cambia con la opcion. Un placeholder fijo ("ARL Sura") debajo de "EPS" es ruido que
 * el usuario tiene que descartar mentalmente cada vez.
 */
const EJECUTA: Array<{ value: ExecutedBy; label: string; externa: boolean; ejemplo: string }> = [
  { value: 'PROPIOS', label: 'La empresa, con gente propia', externa: false, ejemplo: '' },
  { value: 'ARL', label: 'La ARL', externa: true, ejemplo: 'ARL Sura' },
  { value: 'EPS', label: 'La EPS', externa: true, ejemplo: 'EPS Sanitas' },
  { value: 'TEMPORALES', label: 'La temporal', externa: true, ejemplo: 'Temporal Activos' },
  { value: 'OTROS', label: 'Otro tercero', externa: true, ejemplo: 'Consultor externo' },
];

export function esExterna(executedBy: ExecutedBy): boolean {
  return EJECUTA.find((row) => row.value === executedBy)?.externa ?? false;
}

function ejemploDe(executedBy: ExecutedBy): string {
  return EJECUTA.find((row) => row.value === executedBy)?.ejemplo ?? '';
}

/** Valores iniciales de una convocatoria nueva: los que el TIPO propone. */
/**
 * QUIEN LA DICTO LA VEZ ANTERIOR, para no volver a teclearlo.
 *
 * Lo pregunto el cliente —*"¿de verdad pasa que la misma formacion la de una ARL en marzo y otra en
 * septiembre?"*— y la respuesta honesta es que pasa, pero es minoria: al cambiar de ARL, al
 * dictarla en dos ciudades con centros distintos, o cuando una sesion la cubre un instructor propio.
 *
 * Por eso el dato sigue viviendo en la CONVOCATORIA y no en la formacion —cuando cambia, cambia ahi—
 * pero se hereda de la ultima: lo normal es repetirlo, y escribirlo cada vez es teclear un dato que
 * el sistema ya tiene tres lineas mas arriba.
 */
export function quienDictoLaAnterior(
  previas: {
    scheduledDate: string | null;
    executedBy?: string;
    executedByOther?: string | null;
    instructorUserId?: string | null;
    instructorExternalName?: string | null;
  }[],
): { executedBy: string; executedByOther: string; instructorUserId: string; instructorExternalName: string } | null {
  const conEjecutor = previas.filter((o) => o.executedBy);
  if (conEjecutor.length === 0) return null;
  // La mas reciente por fecha; las que no tienen fecha van al final.
  const ultima = [...conEjecutor].sort((a, b) => (b.scheduledDate ?? '').localeCompare(a.scheduledDate ?? ''))[0];
  if (!ultima?.executedBy) return null;
  // Y QUIEN LA DICTO (2026-12-14, pedido del cliente): casi siempre es el mismo; se puede cambiar.
  return {
    executedBy: ultima.executedBy,
    executedByOther: ultima.executedByOther ?? '',
    instructorUserId: ultima.instructorUserId ?? '',
    instructorExternalName: ultima.instructorExternalName ?? '',
  };
}

export function nuevaConvocatoria(
  config: ActivityTypeConfig,
  modality: Modality,
  heredado?: { executedBy: string; executedByOther: string; instructorUserId?: string; instructorExternalName?: string } | null,
): OfferingFormValue {
  const conFecha = esJornada(config);
  return {
    name: '',
    // Si el tipo no usa la citacion (#213), una jornada nace con inscripcion abierta, y al reves.
    kind:
      config.defaultOfferingKind === 'EVENT' && !config.permiteCitacion && config.permiteInscripcionAbierta
        ? 'HYBRID'
        : config.defaultOfferingKind === 'HYBRID' && !config.permiteInscripcionAbierta && config.permiteCitacion
          ? 'EVENT'
          : config.defaultOfferingKind,
    modality,
    completionRequirement: '',
    takesAttendance: false,
    scheduledDate: '',
    startTime: conFecha ? '08:00' : '',
    endTime: conFecha ? '12:00' : '',
    windowStart: '',
    windowEnd: '',
    intensityTheoryHours: '',
    intensityPracticeHours: '',
    instructorUserId: heredado?.instructorUserId ?? '',
    instructorExternalName: heredado?.instructorExternalName ?? '',
    // Se hereda de la jornada anterior de esta formacion; 'PROPIOS' solo cuando no hay ninguna.
    executedBy: (heredado?.executedBy as ExecutedBy) ?? 'PROPIOS',
    executedByOther: heredado?.executedByOther ?? '',
    location: '',
    regionalId: '',
    capacity: '',
    observations: '',
    scope: { ...EMPTY_RULE },
    otrasFechas: [],
    hastaFechaFija: false,
    convocaANuevos: false,
    voluntaria: false,
    estimado: '',
  };
}

/** Los valores de una convocatoria que ya existe, para poder ABRIRLA y corregirla. */
export function convocatoriaExistente(offering: OfferingDetail): OfferingFormValue {
  const fecha = (value: string | null): string => (value ? value.slice(0, 10) : '');
  return {
    name: offering.name ?? '',
    kind: offering.kind,
    modality: offering.modality,
    completionRequirement: offering.completionRequirement ?? '',
    takesAttendance: offering.takesAttendance === true,
    scheduledDate: fecha(offering.scheduledDate),
    startTime: offering.startTime ?? '',
    endTime: offering.endTime ?? '',
    windowStart: fecha(offering.windowStart),
    windowEnd: fecha(offering.windowEnd),
    intensityTheoryHours: offering.intensityTheoryHours === null ? '' : String(offering.intensityTheoryHours),
    intensityPracticeHours: offering.intensityPracticeHours === null ? '' : String(offering.intensityPracticeHours),
    instructorUserId: offering.instructorUserId ?? '',
    instructorExternalName: offering.instructorExternalName ?? '',
    executedBy: offering.executedBy,
    executedByOther: offering.executedByOther ?? '',
    location: offering.location ?? '',
    regionalId: offering.regionalId ?? '',
    capacity: offering.capacity === null ? '' : String(offering.capacity),
    observations: offering.observations ?? '',
    scope: offering.audience?.rule ?? { ...EMPTY_RULE },
    otrasFechas: [],
    hastaFechaFija: Boolean(offering.windowEnd && fecha(offering.windowEnd) !== fecha(offering.scheduledDate)),
    convocaANuevos: offering.convocaANuevos === true,
    voluntaria: offering.voluntaria === true,
    estimado: offering.voluntaria && offering.projectedCount ? String(offering.projectedCount) : '',
  };
}

/**
 * ¿LO QUE ACREDITA ES SOLO EL CONTENIDO? Es lo unico que decide si la casilla de la lista se
 * pregunta o no.
 *
 * Resuelve el defecto de la modalidad aqui porque la pantalla tiene que saberlo ANTES de guardar, y
 * el `exigencia` del servidor solo existe para una convocatoria que ya se guardo. Es la misma
 * duplicacion que ya tenia el rotulo de la opcion heredada («lo que sugiere su modalidad: ...»), y
 * se queda en una sola linea a proposito: **la regla de verdad vive en `cierre-de-la-jornada.ts`** y
 * es la que aplica el servidor. Si algun dia divergen, manda aquel.
 */
function soloContenido(value: OfferingFormValue): boolean {
  if (value.kind === 'PERMANENT') return true;
  if (value.completionRequirement !== '') return value.completionRequirement === 'CONTENT';
  return value.modality === 'VIRTUAL';
}

/** Lo que se manda al servidor. Lo que no aplica a la forma elegida viaja como null, no vacio. */
export function cuerpoDeConvocatoria(value: OfferingFormValue, activityVersionId?: string): OfferingBody {
  const conFecha = value.kind !== 'PERMANENT';
  const permanente = value.kind !== 'EVENT';
  const numero = (texto: string): number | null => (texto.trim() === '' ? null : Number(texto));
  const marcado = tieneFacetas(value.scope);
  return {
    ...(activityVersionId ? { activityVersionId } : {}),
    name: value.name.trim() || null,
    kind: value.kind,
    modality: value.modality,
    completionRequirement: value.completionRequirement === '' ? null : (value.completionRequirement as CompletionRequirement),
    /*
      SOLO VIAJA CUANDO ES UNA ELECCION. Si la lista acredita, se toma por definicion y mandar un
      `false` desde aqui seria mandar un dato que el servidor tiene que ignorar — y un dato que se
      ignora acaba leyendose algun dia. `null` = que lo deduzca quien sabe la regla.
    */
    takesAttendance: soloContenido(value) ? value.takesAttendance : null,
    convocaANuevos: value.kind === 'EVENT' && !value.voluntaria ? value.convocaANuevos : false,
    voluntaria: value.voluntaria,
    proyectadoEstimado: value.voluntaria && value.estimado ? Number(value.estimado) : null,
    scheduledDate: conFecha && value.scheduledDate ? value.scheduledDate : null,
    startTime: conFecha && value.startTime ? value.startTime : null,
    endTime: conFecha && value.endTime ? value.endTime : null,
    windowStart: permanente && value.windowStart ? value.windowStart : null,
    windowEnd:
      value.kind === 'HYBRID'
        ? (value.hastaFechaFija && value.windowEnd ? value.windowEnd : value.scheduledDate) || null
        : permanente && value.windowEnd
          ? value.windowEnd
          : null,
    intensityTheoryHours: conFecha ? numero(value.intensityTheoryHours) : null,
    intensityPracticeHours: conFecha ? numero(value.intensityPracticeHours) : null,
    instructorUserId: conFecha && value.instructorUserId ? value.instructorUserId : null,
    instructorExternalName:
      conFecha && esExterna(value.executedBy) && value.instructorExternalName.trim()
        ? value.instructorExternalName.trim()
        : null,
    executedBy: conFecha ? value.executedBy : 'PROPIOS',
    executedByOther:
      conFecha && esExterna(value.executedBy) && value.executedByOther.trim() ? value.executedByOther.trim() : null,
    location: conFecha && value.location.trim() ? value.location.trim() : null,
    regionalId: value.regionalId || null,
    capacity: conFecha ? numero(value.capacity) : null,
    observations: value.observations.trim() || null,
    audienceScope: marcado ? value.scope : null,
  };
}

function tieneFacetas(scope: AudienceRule): boolean {
  return (
    scope.jobTitleIds.length > 0 ||
    scope.areaIds.length > 0 ||
    scope.regionalIds.length > 0 ||
    scope.serviceIds.length > 0
  );
}

/** Lo que falta para poder guardar, dicho en la pantalla y no al recibir un 422. */
export function loQueFaltaEnLaConvocatoria(value: OfferingFormValue): string[] {
  const falta: string[] = [];
  const conFecha = value.kind !== 'PERMANENT';
  if (conFecha && !value.scheduledDate) falta.push('La sesión necesita fecha.');
  if (value.voluntaria && !(Number(value.estimado) > 0)) falta.push('Escribe cuántas personas esperas en la jornada voluntaria.');
  if (conFecha && value.modality !== 'VIRTUAL' && !value.location.trim()) {
    falta.push('Indica el lugar: una sesión presencial sin lugar no se puede convocar.');
  }
  if (conFecha && value.startTime && value.endTime && value.startTime >= value.endTime) {
    falta.push('La hora de fin debe ser posterior a la de inicio.');
  }
  if (value.windowStart && value.windowEnd && value.windowStart > value.windowEnd) {
    falta.push('La ventana se cierra antes de abrirse.');
  }
  if (conFecha && esExterna(value.executedBy) && !value.executedByOther.trim()) {
    falta.push('Indica quien la dicta: "la ARL" sin decir cual no se puede medir después.');
  }
  return falta;
}

/**
 * EL ASISTENTE DE LA CONVOCATORIA (2026-12-14, pedido del cliente: «asistir y evitar errores»).
 *
 * Reemplaza los recuadros sueltos —«La sesión necesita fecha.» en ambar, «Los proyectados NO se
 * escriben a mano» en azul, «Para publicar falta»— por UNA lista de pasos que se marca sola mientras
 * se llena, cambia con «Cómo se hace», y lleva al campo al pulsar lo que falta. Tres niveles:
 *   - `guardar`: sin esto no se puede ni guardar (lo exige el servidor).
 *   - `publicar`: se puede guardar en borrador, pero no publicar: publicar cita a gente real.
 *   - `recomendado`: se dice y no impide, porque hay casos legitimos.
 */
export interface PasoDeLaConvocatoria {
  texto: string;
  /** Detalle corto cuando falta o cuando ya esta (p. ej. «Sin tope»). */
  detalle?: string;
  listo: boolean;
  nivel: 'guardar' | 'publicar' | 'recomendado';
  /** El id del campo al que lleva. */
  campo?: string;
}

export function pasosDeLaConvocatoria(value: OfferingFormValue, hoy: string): PasoDeLaConvocatoria[] {
  const pasos: PasoDeLaConvocatoria[] = [];
  if (value.kind !== 'PERMANENT') {
    const fechaPasada = Boolean(value.scheduledDate && value.scheduledDate < hoy);
    pasos.push({
      texto: 'Fecha de la jornada',
      listo: Boolean(value.scheduledDate),
      nivel: 'guardar',
      campo: 'o-date',
      detalle: fechaPasada ? 'Ya pasó: sirve para registrar una jornada que ya se dictó' : undefined,
    });
    const horarioBien = Boolean(value.startTime && value.endTime && value.startTime < value.endTime);
    pasos.push({
      texto: 'Hora de inicio y de fin',
      listo: horarioBien,
      nivel: value.startTime && value.endTime && value.startTime >= value.endTime ? 'guardar' : 'publicar',
      campo: 'o-start',
      detalle: value.startTime && value.endTime && !horarioBien ? 'La de fin debe ser posterior a la de inicio' : undefined,
    });
    if (value.modality !== 'VIRTUAL') {
      pasos.push({ texto: 'Lugar', listo: Boolean(value.location.trim()), nivel: 'guardar', campo: 'o-location' });
    }
    if (esExterna(value.executedBy)) {
      pasos.push({
        texto: 'Qué entidad la imparte',
        listo: Boolean(value.executedByOther.trim()),
        nivel: 'guardar',
        campo: 'o-executed-other',
        detalle: '«La ARL» sin decir cuál no se puede medir después',
      });
    }
    pasos.push({
      texto: 'Quién la dicta',
      listo: Boolean(value.instructorUserId || value.instructorExternalName.trim()),
      nivel: 'recomendado',
      campo: 'o-instructor',
      detalle: 'Recibe el aviso para tomar la lista',
    });
    const horas = (Number(value.intensityTheoryHours) || 0) + (Number(value.intensityPracticeHours) || 0);
    pasos.push({
      texto: 'Horas teóricas o prácticas',
      listo: horas > 0,
      nivel: 'recomendado',
      campo: 'o-theory',
      detalle: 'Van en la constancia y las exige el PESV',
    });
    const cupoCero = value.capacity.trim() !== '' && Number(value.capacity) <= 0;
    pasos.push({
      texto: 'Cupo',
      listo: !cupoCero,
      nivel: 'publicar',
      campo: 'o-capacity',
      detalle: cupoCero ? 'Tiene que ser mayor que cero' : value.capacity.trim() === '' ? 'Sin tope' : undefined,
    });
  }
  if (value.kind === 'HYBRID' && value.otrasFechas.length > 0) {
    const incompletas = value.otrasFechas.filter((otra) => !otra.fecha || !otra.inicio || !otra.fin || otra.inicio >= otra.fin);
    pasos.push({
      texto: `Las otras ${value.otrasFechas.length === 1 ? 'jornada' : `${value.otrasFechas.length} jornadas`}`,
      listo: incompletas.length === 0,
      nivel: 'guardar',
      detalle:
        incompletas.length > 0
          ? 'Cada una necesita fecha, y hora de fin posterior a la de inicio'
          : `Se crearán ${value.otrasFechas.length + 1} jornadas para elegir`,
    });
    /*
      LA MISMA FECHA Y HORA NO BLOQUEA (2026-12-16, lo cazo el cliente: «no deja crear jornadas el
      mismo dia»). Dos jornadas a la misma hora en salas distintas es un caso real —cuarenta personas,
      dos salones—, asi que es una RECOMENDACION, no un muro. Y compara tambien con la principal, que
      antes no miraba.
    */
    const horarios = [`${value.scheduledDate} ${value.startTime}`, ...value.otrasFechas.map((otra) => `${otra.fecha} ${otra.inicio}`)];
    if (new Set(horarios).size < horarios.length) {
      pasos.push({
        texto: 'Dos jornadas a la misma hora',
        listo: false,
        nivel: 'recomendado',
        detalle: 'El mismo día y a la misma hora: si son salas distintas, está bien; si no, cambia la hora de una.',
      });
    }
  }
  if (value.kind === 'HYBRID') {
    pasos.push({
      texto: 'Hasta cuándo pueden apuntarse',
      listo: !(value.windowEnd && value.windowEnd < hoy),
      nivel: 'publicar',
      campo: 'o-wend',
      detalle:
        value.windowEnd && value.windowEnd < hoy
          ? 'Esa fecha ya pasó'
          : !value.windowEnd
            ? 'El día de cada jornada'
            : value.scheduledDate && value.windowEnd > value.scheduledDate
              ? 'Podrán apuntarse después del día de la jornada'
              : undefined,
    });
  }
  if (value.kind === 'PERMANENT') {
    const cruzada = Boolean(value.windowStart && value.windowEnd && value.windowStart > value.windowEnd);
    const vencida = Boolean(value.windowEnd && value.windowEnd < hoy);
    pasos.push({
      texto: 'Fechas en que está disponible',
      listo: !cruzada && !vencida,
      nivel: cruzada ? 'guardar' : 'publicar',
      campo: 'o-wend',
      detalle: cruzada ? 'Se cierra antes de abrirse' : vencida ? '«Disponible hasta» ya pasó' : !value.windowEnd ? 'Sin cierre' : undefined,
    });
  }
  return pasos;
}

/** Lo que impide guardar y lo que impide publicar, para apagar los botones con el mismo criterio. */
export function bloqueosDeLaConvocatoria(value: OfferingFormValue, hoy: string) {
  const pasos = pasosDeLaConvocatoria(value, hoy);
  return {
    impideGuardar: pasos.some((paso) => !paso.listo && paso.nivel === 'guardar'),
    impidePublicar: pasos.some((paso) => !paso.listo && paso.nivel !== 'recomendado'),
  };
}

export function hoyEnBogota(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
}

export function AsistenteDeConvocatoria({ value, titulo = 'Antes de publicar' }: { value: OfferingFormValue; titulo?: string }) {
  const pasos = pasosDeLaConvocatoria(value, hoyEnBogota());
  const necesarios = pasos.filter((paso) => paso.nivel !== 'recomendado');
  const listos = necesarios.filter((paso) => paso.listo).length;
  const ir = (campo?: string) => {
    if (!campo) return;
    const el = document.getElementById(campo);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el?.focus();
  };
  return (
    <section className="rounded-xl border border-line bg-surface px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-1.5 text-sm font-medium text-ink-900">
          {titulo}
          <Ayuda sobre="lo que falta">
            «Para guardar» es lo mínimo para crearla; «Recomendado» se puede completar después, antes de que se dicte.
          </Ayuda>
        </p>
        <span className="text-xs tabular-nums text-ink-500">
          {listos} de {necesarios.length} listos
        </span>
      </div>
      <div className="mt-2 h-1 overflow-hidden rounded-full bg-paper">
        <span
          className="block h-full rounded-full transition-all duration-300"
          style={{ width: `${necesarios.length ? (listos / necesarios.length) * 100 : 100}%`, backgroundColor: 'var(--brand-primary)' }}
        />
      </div>
      <ul className="mt-2 divide-y divide-line">
        {pasos.map((paso) => {
          const Icono = paso.listo ? CheckCircle2 : paso.nivel === 'recomendado' ? CircleDashed : Circle;
          return (
            <li key={paso.texto}>
              <button
                type="button"
                onClick={() => (paso.listo ? undefined : ir(paso.campo))}
                className={cn(
                  'focus-ring flex w-full items-start gap-2.5 rounded-md py-2 text-left',
                  paso.listo ? 'cursor-default' : 'hover:bg-paper',
                )}
              >
                <Icono
                  size={16}
                  className={cn('mt-0.5 shrink-0', paso.listo ? 'text-ok' : 'text-ink-300')}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1">
                  <span className={cn('block text-sm', paso.listo ? 'text-ink-500' : 'text-ink-900')}>{paso.texto}</span>
                  {paso.detalle ? <span className="block text-xs text-ink-500">{paso.detalle}</span> : null}
                </span>
                {!paso.listo ? (
                  <span className="shrink-0 rounded-full bg-paper px-2 py-0.5 text-[11px] text-ink-500">
                    {paso.nivel === 'guardar' ? 'Para guardar' : paso.nivel === 'publicar' ? 'Para publicar' : 'Recomendado'}
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * VARIAS FECHAS DE UNA VEZ (2026-12-14, pedido del cliente). Cuando cada persona elige su jornada,
 * se crean todas las fechas en un paso en vez de duplicar. Cada fecha lleva lo que de verdad cambia
 * entre turnos —fecha, hora, cupo, lugar, quien la dicta y un nombre opcional («Turno noche»)— y
 * comparte lo demas. Sede y alcance son SIEMPRE los de la principal: si cambiaran, ya no seria el
 * mismo grupo y el plan las sumaria por separado (Decision #194).
 */
export interface OtraFecha {
  nombre: string;
  fecha: string;
  inicio: string;
  fin: string;
  cupo: string;
  lugar: string;
  instructorUserId: string;
  /** Si la imparte un tercero: la persona que vino a dictarla. */
  instructorExterno: string;
}

export function nuevaOtraFecha(value: OfferingFormValue): OtraFecha {
  // Copia la fila anterior: lo comun es el mismo dia en otro turno, y se cambia solo lo que difiere.
  const anterior = value.otrasFechas[value.otrasFechas.length - 1];
  const fecha = anterior?.fecha || value.scheduledDate;
  const inicio = anterior?.inicio || value.startTime || '08:00';
  const fin = anterior?.fin || value.endTime || '12:00';
  /*
    EL TURNO SIGUIENTE, no la misma hora (2026-12-16). Copiar la hora dejaba dos jornadas iguales y
    el asistente se quejaba de entrada. Empieza cuando termina la anterior, con la misma duracion; si
    no cabe en el dia, pasa al dia siguiente a la misma hora.
  */
  const aMinutos = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));
  const aHora = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
  const duracion = Math.max(30, aMinutos(fin) - aMinutos(inicio));
  const cabeHoy = aMinutos(fin) + duracion <= 23 * 60 + 59;
  const diaSiguiente = (dia: string) => {
    if (!dia) return dia;
    const d = new Date(`${dia}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  };
  return {
    nombre: '',
    fecha: cabeHoy ? fecha : diaSiguiente(fecha),
    inicio: cabeHoy ? fin : inicio,
    fin: cabeHoy ? aHora(aMinutos(fin) + duracion) : fin,
    cupo: anterior?.cupo ?? value.capacity,
    // Trae lo de la anterior, o lo de la principal: casi siempre es lo mismo, y se cambia si no.
    lugar: anterior?.lugar ?? value.location,
    instructorUserId: anterior?.instructorUserId ?? value.instructorUserId,
    instructorExterno: anterior?.instructorExterno ?? value.instructorExternalName,
  };
}

/**
 * Las convocatorias que salen de las otras fechas, listas para crear con `cuerpoDeConvocatoria`.
 * «Pueden apuntarse hasta» sigue a SU fecha si la principal lo tenia en su propio dia.
 */
export function convocatoriasDeLasOtrasFechas(value: OfferingFormValue): OfferingFormValue[] {
  if (value.kind !== 'HYBRID') return [];
  const hastaSuDia = !value.hastaFechaFija || !value.windowEnd;
  return value.otrasFechas
    .filter((otra) => otra.fecha)
    .map((otra) => ({
      ...value,
      otrasFechas: [],
      name: otra.nombre.trim(),
      scheduledDate: otra.fecha,
      startTime: otra.inicio,
      endTime: otra.fin,
      capacity: otra.cupo,
      location: otra.lugar.trim() || value.location,
      instructorUserId: otra.instructorUserId || value.instructorUserId,
      instructorExternalName: otra.instructorExterno.trim() || value.instructorExternalName,
      windowStart: '',
      windowEnd: hastaSuDia ? otra.fecha : value.windowEnd,
    }));
}

/**
 * MAS JORNADAS, AL FINAL (2026-12-14, pedido del cliente). Primero se configura la jornada entera
 * —fecha, lugar, quien la dicta, alcance— y al final se decide si hay otras. Cada una nueva TRAE lo
 * de la anterior (fecha, horas, cupo, lugar y quien la dicta) para cambiar solo lo que difiere;
 * solo el nombre va vacio. Con una o mas, cada persona elige la suya (se guarda como HYBRID); sin
 * ninguna, se cita como siempre. No va en una ventana aparte: verlas todas juntas es lo que evita
 * que una quede distinta por error.
 */
function MasJornadas({
  value,
  set,
  people,
  disabled,
  esEdicion,
  delPlan = false,
  modos = MODOS_POR_DEFECTO,
}: {
  value: OfferingFormValue;
  set: (patch: Partial<OfferingFormValue>) => void;
  people: PickableUser[];
  disabled: boolean;
  esEdicion: boolean;
  delPlan?: boolean;
  modos?: ModosDeInscripcion;
}) {
  const fechaFija = value.hastaFechaFija;
  /*
    CADA JORNADA SE AGREGA O EDITA EN UNA VENTANA (2026-12-14, pedido del cliente). La lista solo
    muestra resumenes; la ventana trae los campos ya llenos con lo de la anterior, y al guardar la
    jornada pasa a la lista. `indice` null = una nueva todavia sin agregar: cancelar no deja nada.
  */
  const [editor, setEditor] = useState<{ indice: number | null; borrador: OtraFecha } | null>(null);
  const dma = (iso: string) => (iso ? iso.split('-').reverse().join('/') : 'sin fecha');
  /** Hasta cuando se apunta la gente a una jornada: la fecha fija, o su propio dia. Nunca en blanco. */
  const cierre = (fechaDeLaJornada: string) =>
    fechaFija ? (value.windowEnd ? dma(value.windowEnd) : 'la fecha fija') : fechaDeLaJornada ? dma(fechaDeLaJornada) : 'su día';
  const quitar = (indice: number) => set({ otrasFechas: value.otrasFechas.filter((_, i) => i !== indice) });
  const completa = (otra: OtraFecha) => Boolean(otra.fecha && otra.inicio && otra.fin && otra.inicio < otra.fin);
  const externa = esExterna(value.executedBy);
  const presencial = value.modality !== 'VIRTUAL';
  const hay = value.kind === 'HYBRID';
  const quienDicta = (otra: OtraFecha) =>
    externa ? otra.instructorExterno : (people.find((p) => p.id === otra.instructorUserId)?.fullName ?? '');
  const iconoBoton = 'focus-ring inline-flex h-7 w-7 items-center justify-center rounded-md text-ink-500 hover:bg-surface hover:text-ink-900';
  const guardar = () => {
    if (!editor) return;
    if (editor.indice === -1) {
      // La principal: lo que se cambie aqui cambia en los campos de arriba (es la misma jornada).
      const p = editor.borrador;
      set({
        name: p.nombre,
        scheduledDate: p.fecha,
        startTime: p.inicio,
        endTime: p.fin,
        capacity: p.cupo,
        location: p.lugar,
        instructorUserId: p.instructorUserId,
        instructorExternalName: p.instructorExterno,
      });
    } else if (editor.indice === null) {
      set(
        hay
          ? { otrasFechas: [...value.otrasFechas, editor.borrador] }
          : { kind: 'HYBRID', windowStart: '', windowEnd: '', otrasFechas: [editor.borrador] },
      );
    } else {
      set({ otrasFechas: value.otrasFechas.map((otra, i) => (i === editor.indice ? editor.borrador : otra)) });
    }
    setEditor(null);
  };
  const b = editor?.borrador;
  const cambiarBorrador = (parcial: Partial<OtraFecha>) =>
    setEditor((previo) => (previo ? { ...previo, borrador: { ...previo.borrador, ...parcial } } : previo));
  const numero = editor ? (editor.indice === null ? value.otrasFechas.length + 2 : editor.indice + 2) : 0;
  const esPrincipal = editor?.indice === -1;

  return (
    <section className="rounded-xl border border-line px-4 py-3">
      {/*
        QUIEN INSCRIBE (2026-12-14, pedido del cliente). Volvio la sesion UNICA en la que cada uno se
        apunta («primeros auxilios: 20 cupos para 80 personas»), como una eleccion clara y no como una
        tercera forma. Con varias jornadas siempre se apunta cada uno: citar a todos a la vez no tiene
        a cual jornada mandarlos.
      */}
      <p className="flex items-center gap-1 text-[13px] font-medium text-ink-900">
        Cómo se inscribe la gente
        <GuiaComoSeHace
          inicial={value.voluntaria ? 'VOLUNTARIA' : value.otrasFechas.length > 0 ? 'VARIAS' : hay ? 'ABIERTA' : 'CITACION'}
          claves={[
            ...(modos.citacion ? (['CITACION'] as const) : []),
            ...(modos.abierta ? (['ABIERTA', 'VARIAS'] as const) : []),
            ...(delPlan && (modos.voluntaria || value.voluntaria) ? (['VOLUNTARIA'] as const) : []),
          ]}
        />
      </p>
      {/* VOLUNTARIA (#211): siempre se apunta cada uno; no hay nada que elegir aqui. */}
      {value.voluntaria ? (
        <p className="mt-1 text-xs text-ink-500">
          Voluntaria: cada persona del grupo la ve en Inicio y se apunta si quiere, hasta llenar el cupo. Nadie la debe.
        </p>
      ) : (
      <>
      {/*
        SOLO LOS MODOS QUE SIRVEN (2026-12-20, pedido del cliente). Con varias jornadas la citacion no
        aplica —no hay a cual mandar a cada uno—, asi que no se ofrece apagada: se dice el unico modo.
      */}
      {value.otrasFechas.length > 0 ? (
        <p className="mt-1.5 text-sm text-ink-700">
          <span className="font-medium text-ink-900">Inscripción abierta</span>: con varias jornadas, cada uno elige la suya.
        </p>
      ) : !modos.citacion || !modos.abierta ? (
        // El tipo solo usa UNA forma (#213): se dice, sin preguntar.
        <p className="mt-1.5 text-sm text-ink-700">
          {hay ? (
            <>
              <span className="font-medium text-ink-900">Inscripción abierta</span>: cada uno se apunta
            </>
          ) : (
            <>
              <span className="font-medium text-ink-900">Citación</span>: se cita a quienes la deben
            </>
          )}
        </p>
      ) : (
      <div className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-ink-700">
        <label className="flex items-center gap-1.5">
          <input
            type="radio"
            name="o-inscribe"
            className="accent-[var(--brand-primary)]"
            disabled={disabled}
            checked={!hay}
            onChange={() => set({ kind: 'EVENT', windowEnd: '', windowStart: '', hastaFechaFija: false })}
          />
          <span>
            <span className="font-medium text-ink-900">Citación</span>: se cita a quienes la deben
          </span>
        </label>
        <label className="flex items-center gap-1.5">
          <input
            type="radio"
            name="o-inscribe"
            className="accent-[var(--brand-primary)]"
            disabled={disabled}
            checked={hay}
            onChange={() => set({ kind: 'HYBRID', windowEnd: '', windowStart: '', hastaFechaFija: false })}
          />
          <span>
            <span className="font-medium text-ink-900">Inscripción abierta</span>: cada uno se apunta
          </span>
        </label>
      </div>
      )}
      <p className="mt-1 text-xs text-ink-500">
        {/* En el plan nadie la debe hasta APROBARLO (#76): lo que pasa se dice contra eso (#210). */}
        {delPlan
          ? hay || value.otrasFechas.length > 0
            ? 'Al aprobar el plan, el grupo la ve en sus pendientes y cada uno se apunta a la jornada que le sirva. El plan cuenta al grupo una sola vez.'
            : 'Al aprobar el plan, se cita sola al grupo, hasta llenar el cupo. Quien no quepa queda en «Faltan por convocar».'
          : value.otrasFechas.length > 0
          ? 'Con varias jornadas, cada persona que la debe ve todas en sus pendientes y se apunta a la que le sirva.'
          : hay
            ? 'Nadie queda citado: quienes la deben la ven en sus pendientes y se apuntan, hasta llenar el cupo.'
            : 'Al publicar se cita a quienes la deben, hasta llenar el cupo. Para repartir a la gente en varias jornadas (por ejemplo, por regional), crea otra convocatoria con su alcance.'}
      </p>
      {/*
        CONVOCAR TAMBIEN A QUIEN LLEGUE DESPUES (2026-12-16, Decision #202). Solo en citacion: en
        inscripcion abierta la persona nueva ya se apunta sola. Nace apagada: con cupo justo o una
        jornada muy cercana, puede no quererse.
      */}
      {/* En el plan no hace falta: al aprobar se cita sola (#210). */}
      {!hay && !delPlan ? (
        <label className="mt-2 flex cursor-pointer items-start gap-2 text-sm text-ink-900">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 accent-[var(--brand-primary)]"
            disabled={disabled}
            checked={value.convocaANuevos}
            onChange={(e) => set({ convocaANuevos: e.target.checked })}
          />
          <span>
            {delPlan ? 'Citar al grupo apenas se apruebe el plan' : 'Citar automáticamente a quien llegue a deberla después'}
            <span className="block text-xs text-ink-500">
              {delPlan
                ? 'Se cita solo a quien la debe y aún no tiene jornada, hasta llenar el cupo. Quien entre después no la debe: el plan ya quedó congelado.'
                : 'Un ingreso nuevo o un cambio de cargo que esta jornada atiende queda citado solo, mientras no haya pasado y haya cupo. Si otra jornada también lo atiende, lo cita la más cercana.'}
            </span>
          </span>
        </label>
      ) : null}
      </>
      )}

      {value.otrasFechas.length > 0 && !esEdicion ? (
        <div className="mt-3 space-y-2">
          <p className="text-[13px] font-medium text-ink-900">Jornadas</p>
          {[
            {
              indice: -1,
              otra: {
                nombre: value.name,
                fecha: value.scheduledDate,
                inicio: value.startTime,
                fin: value.endTime,
                cupo: value.capacity,
                lugar: value.location,
                instructorUserId: value.instructorUserId,
                instructorExterno: value.instructorExternalName,
              },
            },
            ...value.otrasFechas.map((otra, indice) => ({ indice, otra })),
          ].map(({ indice, otra }) => (
            <div key={indice} className="flex items-start gap-3 rounded-lg bg-paper px-3 py-2 text-xs">
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="font-medium text-ink-900">
                  Jornada {indice + 2}
                  {otra.nombre ? ` · ${otra.nombre}` : ''}
                </p>
                <p className="text-ink-700">
                  {dma(otra.fecha)}
                  {otra.inicio ? ` · ${otra.inicio}${otra.fin ? `–${otra.fin}` : ''}` : ''}
                  {otra.cupo ? ` · cupo ${otra.cupo}` : ' · sin tope'}
                </p>
                <p className="truncate text-ink-500">
                  {[presencial ? otra.lugar : null, quienDicta(otra) || 'sin quién la dicta', `inscripción hasta ${cierre(otra.fecha)}`]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <div className="flex shrink-0 items-center">
                <button
                  type="button"
                  disabled={disabled}
                  className={iconoBoton}
                  aria-label={`Editar la jornada ${indice + 2}`}
                  title="Editar"
                  onClick={() => setEditor({ indice: indice === -1 ? -1 : indice, borrador: { ...otra } })}
                >
                  <Pencil size={14} aria-hidden="true" />
                </button>
                {indice === -1 ? (
                  <span className="inline-flex h-7 w-7" aria-hidden="true" />
                ) : (
                  <button
                    type="button"
                    disabled={disabled}
                    className={cn(iconoBoton, 'hover:text-danger')}
                    aria-label={`Quitar la jornada ${indice + 2}`}
                    title="Quitar"
                    onClick={() => quitar(indice)}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {/* Mas jornadas solo con inscripcion abierta: con citacion no hay a cual mandar a cada quien. */}
      {!esEdicion && !disabled && hay && modos.abierta ? (
        <button
          type="button"
          onClick={() => setEditor({ indice: null, borrador: nuevaOtraFecha(value) })}
          className="focus-ring mt-3 w-full rounded-lg border border-dashed border-line-strong px-3 py-2 text-sm font-medium text-ink-700 hover:bg-paper"
        >
          + Agregar otra jornada
          <span className="ml-1 font-normal text-ink-500">(otro día u otro turno; cada uno elige la suya)</span>
        </button>
      ) : null}

      {hay ? (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-ink-700">
          <span className="text-[13px] font-medium text-ink-900">
            Pueden apuntarse hasta
            <span className="block text-xs font-normal text-ink-500">El último día para apuntarse; no cambia el día de las jornadas.</span>
          </span>
          <label className="flex items-center gap-1.5">
            <input type="radio" name="o-hasta" className="accent-[var(--brand-primary)]" disabled={disabled} checked={!fechaFija} onChange={() => set({ hastaFechaFija: false, windowEnd: '', windowStart: '' })} />
            El día de cada jornada
          </label>
          <label className="flex items-center gap-1.5">
            <input
              type="radio"
              name="o-hasta"
              className="accent-[var(--brand-primary)]"
              disabled={disabled}
              checked={fechaFija}
              onChange={() => set({ hastaFechaFija: true, windowEnd: value.windowEnd || value.scheduledDate || '', windowStart: '' })}
            />
            Una fecha fija
          </label>
          {fechaFija ? (
            <Input id="o-wend" type="date" className="h-9 w-44 text-sm" disabled={disabled} value={value.windowEnd} onChange={(e) => set({ windowEnd: e.target.value, windowStart: '' })} />
          ) : null}
        </div>
      ) : null}

      <Modal
        open={editor !== null}
        onOpenChange={(abierta) => {
          if (!abierta) setEditor(null);
        }}
        title={editor?.indice === null ? `Agregar la jornada ${numero}` : `Editar la jornada ${numero}`}
        description={
          esPrincipal
            ? 'Es la jornada de arriba: lo que cambies aquí cambia también en el formulario.'
            : 'Viene con lo de la jornada anterior: cambia solo lo que sea distinto (la hora del turno, el lugar, quién la dicta).'
        }
        icon={CalendarPlus}
        footer={
          <div className="flex items-center justify-end gap-2">
            {b && !completa(b) ? (
              <span className="mr-auto text-xs text-ink-500">Falta la fecha, o la hora de fin es anterior a la de inicio</span>
            ) : null}
            <Button variant="ghost" onClick={() => setEditor(null)}>
              Cancelar
            </Button>
            <Button onClick={guardar} disabled={!b || !completa(b)}>
              <Check size={16} aria-hidden="true" />
              Guardar
            </Button>
          </div>
        }
      >
        {b ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
            <Field htmlFor="o-of-nombre" label="Nombre" hint="Opcional: Turno noche." className="col-span-2 sm:col-span-6">
              <Input id="o-of-nombre" value={b.nombre} maxLength={80} onChange={(e) => cambiarBorrador({ nombre: e.target.value })} />
            </Field>
            <Field htmlFor="o-of-fecha" label="Fecha" required className="sm:col-span-2">
              <Input id="o-of-fecha" type="date" value={b.fecha} onChange={(e) => cambiarBorrador({ fecha: e.target.value })} />
            </Field>
            <Field htmlFor="o-of-inicio" label="Inicio" className="sm:col-span-2">
              <Input id="o-of-inicio" type="time" value={b.inicio} onChange={(e) => cambiarBorrador({ inicio: e.target.value })} />
            </Field>
            <Field htmlFor="o-of-fin" label="Fin" className="sm:col-span-2">
              <Input id="o-of-fin" type="time" value={b.fin} onChange={(e) => cambiarBorrador({ fin: e.target.value })} />
            </Field>
            <Field htmlFor="o-of-cupo" label="Cupo" hint="Vacío: sin tope." className="sm:col-span-2">
              <Input id="o-of-cupo" type="number" min={1} value={b.cupo} onChange={(e) => cambiarBorrador({ cupo: e.target.value })} />
            </Field>
            {presencial ? (
              <Field htmlFor="o-of-lugar" label="Lugar" className="col-span-2 sm:col-span-4">
                <Input id="o-of-lugar" value={b.lugar} onChange={(e) => cambiarBorrador({ lugar: e.target.value })} />
              </Field>
            ) : null}
            <Field
              htmlFor="o-of-dicta"
              label={externa ? 'Quién vino a dictarla' : 'Quién la dicta'}
              className={cn('col-span-2', presencial ? 'sm:col-span-6' : 'sm:col-span-4')}
            >
              {externa ? (
                <Input id="o-of-dicta" placeholder="Nombre y apellido" value={b.instructorExterno} onChange={(e) => cambiarBorrador({ instructorExterno: e.target.value })} />
              ) : (
                <PersonPicker id="o-of-dicta" people={people} value={b.instructorUserId || null} onChange={(personId) => cambiarBorrador({ instructorUserId: personId ?? '' })} placeholder="Quién la dicta" />
              )}
            </Field>
            <p className="col-span-2 text-xs text-ink-500 sm:col-span-6">
              Inscripción hasta {cierre(b.fecha)}. Modalidad, horas, sede y alcance son {esPrincipal ? 'los de arriba' : 'los de la jornada 1'}.
            </p>
          </div>
        ) : null}
      </Modal>
    </section>
  );
}

export interface OfferingFormCatalogs {
  regionals: CatalogRow[];
  jobTitles: CatalogRow[];
  areas: CatalogRow[];
  services: CatalogRow[];
}

export function OfferingForm({
  value,
  onChange,
  catalogs,
  people,
  /** Area sugerida para el instructor: la del proceso de la formacion, como en el responsable. */
  suggestedAreaId = null,
  /** Publicada: solo se corrige la logistica. La fecha y la tajada mueven indicadores. */
  soloLogistica = false,
  /** La version que se va a convocar: sin ella no se pueden previsualizar los proyectados. */
  activityVersionId = null,
  /** Editando una que ya existe: no se ofrecen «más fechas» (eso es al crear). */
  esEdicion = false,
  /** La formacion ya tiene su convocatoria «sin sesion» (la crea la plataforma): no se ofrece otra. */
  sinOpcionSinSesion = false,
  /** Con ella, «A quién va» abre «Quiénes» en una ventana sin salir del formulario (#204). */
  activityId = null,
  /** Capacitacion del plan: el numero es de proyectados que se congelan, no de citados. */
  delPlan = false,
  /** Editando una en borrador: aun se puede decir a cuantos citara al publicar. */
  borrador = false,
  /** Formas de inscripcion que ofrece el tipo de la formacion (#213). */
  modos = MODOS_POR_DEFECTO,
}: {
  value: OfferingFormValue;
  onChange: (value: OfferingFormValue) => void;
  catalogs: OfferingFormCatalogs;
  people: PickableUser[];
  suggestedAreaId?: string | null;
  soloLogistica?: boolean;
  activityVersionId?: string | null;
  esEdicion?: boolean;
  sinOpcionSinSesion?: boolean;
  activityId?: string | null;
  delPlan?: boolean;
  borrador?: boolean;
  modos?: ModosDeInscripcion;
}) {
  // Ya publicada no cita a nadie mas al guardar: ahi solo se dice a cuantos atiende.
  const mostrarACuantos = !soloLogistica && (!esEdicion || borrador);
  /** La tajada arranca plegada: en la mayoria de las jornadas no se toca. */
  const [tajadaAbierta, setTajadaAbierta] = useState(tieneFacetas(value.scope));
  const [quienesAbierto, setQuienesAbierto] = useState(false);
  /** Sube al cerrar «Quiénes»: vuelve a pedir los proyectados con lo que se acaba de marcar. */
  const [recargarProyectados, setRecargarProyectados] = useState(0);

  /**
   * A CUANTOS OBLIGADOS ALCANZA EL CORTE, mientras se marca.
   *
   * Los selectores decian a QUE se acota —"Conductores de Antioquia"— y no a CUANTOS, que es
   * la pregunta que se hace quien esta partiendo el reparto: si esta jornada atiende a 8 o a
   * 80 decide si cabe en una sesion. Enterarse despues de publicar, cuando el numero ya quedo
   * congelado, es la peor forma de descubrir que el corte estaba mal.
   *
   * ANTES CONTABA LO QUE NO ERA (2026-09-03). Preguntaba a cuanta gente DE LA EMPRESA encajaba
   * con las facetas, asi que con los campos vacios —el caso normal— decia la plantilla entera:
   * "cubre a 773 personas" en una formacion que obliga a nueve. Lo que se congela al publicar son
   * los OBLIGADOS que caen dentro, y eso es lo que se pregunta ahora, al mismo servicio que
   * congela. La frase de debajo ya lo decia bien; el numero de arriba la desmentia.
   *
   * Es una CONSULTA, no una decision: no crea ninguna obligacion ni toca nada.
   */
  const [proyectados, setProyectados] = useState<ProjectedPreview | null>(null);
  /*
    EL ULTIMO DIA EN QUE SE PUEDE HACER (2026-10-01): la sesion, el «disponible hasta» o, en una
    hibrida, el mas tardio de los dos. Sin cierre no hay nada que comparar.
  */
  const hasta = [value.kind !== 'PERMANENT' ? value.scheduledDate : '', value.kind !== 'EVENT' ? value.windowEnd : '']
    .filter(Boolean)
    .sort()
    .pop() ?? null;
  useEffect(() => {
    if (!activityVersionId) {
      setProyectados(null);
      return;
    }
    let cancelado = false;
    // Se espera un momento: marcar tres cargos seguidos no puede ser tres consultas.
    const timer = setTimeout(() => {
      void previewProjected({
        activityVersionId,
        scope: value.scope,
        regionalId: value.regionalId || null,
        hasta,
      })
        .then((preview) => {
          if (!cancelado) setProyectados(preview);
        })
        .catch(() => {
          if (!cancelado) setProyectados(null);
        });
    }, 250);
    return () => {
      cancelado = true;
      clearTimeout(timer);
    };
  }, [value.scope, value.regionalId, activityVersionId, hasta, recargarProyectados]);

  /**
   * LOS SELECTORES, ACOTADOS A LO QUE HAY DENTRO.
   *
   * Ofrecer los cuarenta cargos del catalogo en una formacion que obliga a tres invita a cortar
   * por uno que da cero, y ese error solo se ve despues de publicar. Se enseña lo que existe
   * ENTRE LOS OBLIGADOS, con cuantos hay de cada uno.
   *
   * Si todavia no hay ningun obligado —o no se sabe que version es— se enseña el catalogo
   * entero: acotar antes de que nazcan las obligaciones es legitimo, y una lista vacia seria un
   * callejon sin salida.
   */
  const opcionesDe = (filas: CatalogRow[], presentes: FacetCount[] | undefined, arbol?: CatalogRow[]) => {
    // `arbol` solo lo usan las AREAS: la etiqueta lleva la rama («Gestión Humana › Nómina») porque
    // la lista mezcla areas y sub-areas, y «Nómina» a secas no dice de donde cuelga. Se pasa el
    // catalogo COMPLETO y no `filas`, que aqui viene filtrado a lo que hay entre los obligados: si
    // la madre no tuviera gente propia, la rama de su hija se quedaria sin nombre.
    const rotulo = (fila: CatalogRow) => (arbol ? nombreConRama(fila, arbol) : fila.name);
    if (!presentes || presentes.length === 0) {
      return filas.map((fila) => ({ id: fila.id, label: rotulo(fila) }));
    }
    const cuantos = new Map(presentes.map((faceta) => [faceta.id, faceta.count]));
    return filas
      .filter((fila) => cuantos.has(fila.id))
      .map((fila) => ({ id: fila.id, label: rotulo(fila), hint: `${cuantos.get(fila.id)} obligados` }));
  };
  const set = (parcial: Partial<OfferingFormValue>) => onChange({ ...value, ...parcial });
  const conFecha = value.kind !== 'PERMANENT';

  return (
    <div className="space-y-4">
      {/*
        COMO SE HACE, EN TARJETAS QUE SE EXPLICAN SOLAS (2026-12-14). Era un desplegable con tres
        rotulos que nadie distinguia; la tercera opcion se uso con una ventana de un dia creyendo que
        «abierta» era el dia de la sesion. Cada tarjeta dice cuando usarla y que pide.
      */}
      <div>
        <p className="mb-1.5 flex items-center gap-1 text-[13px] font-medium text-ink-900">
          Cómo se hace <span className="text-danger">*</span>
          <GuiaComoSeHace
            claves={[
              ...(modos.citacion ? (['CITACION'] as const) : []),
              ...(modos.abierta ? (['ABIERTA', 'VARIAS'] as const) : []),
              ...(delPlan && modos.voluntaria ? (['VOLUNTARIA'] as const) : []),
              ...(sinOpcionSinSesion ? [] : (['SIN_SESION'] as const)),
            ]}
          />
        </p>
        <div role="radiogroup" aria-label="Cómo se hace" className="grid gap-2 sm:grid-cols-2">
          {(sinOpcionSinSesion ? (['EVENT'] as const) : (['EVENT', 'PERMANENT'] as const)).map((forma) => {
            // La jornada que cada quien elige sigue siendo una jornada con fecha: se marca con la casilla de abajo.
            const elegida = forma === 'EVENT' ? value.kind !== 'PERMANENT' : value.kind === 'PERMANENT';
            return (
              <button
                key={forma}
                type="button"
                role="radio"
                aria-checked={elegida}
                disabled={soloLogistica}
                onClick={() => {
                  if (forma === 'EVENT' && value.kind === 'HYBRID') return;
                  // Con fecha: la hora se propone, como al crear una de ese tipo. Una jornada sin hora no se puede citar.
                  set(
                    forma === 'EVENT'
                      ? { kind: forma, startTime: value.startTime || '08:00', endTime: value.endTime || '12:00' }
                      : { kind: forma, voluntaria: false, estimado: '' }, // una voluntaria tiene fecha (#211)
                  );
                }}
                className={cn(
                  'focus-ring rounded-xl border p-3 text-left transition-colors duration-150 disabled:opacity-60',
                  elegida
                    ? 'border-[var(--brand-primary)] bg-[var(--brand-primary-soft)]'
                    : 'border-line-strong bg-surface hover:bg-paper',
                )}
              >
                <span className="block text-sm font-semibold text-ink-900">{AYUDA_DE_LA_FORMA[forma].titulo}</span>
                <span className="mt-1 block text-xs text-ink-700">{AYUDA_DE_LA_FORMA[forma].cuando}</span>
                <span className="mt-1 block text-xs text-ink-500">Pide: {AYUDA_DE_LA_FORMA[forma].pide}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {/* El nombre junto a la modalidad: es corto y opcional, y arriba solo ocupaba una fila entera. */}
        <Field htmlFor="o-name" label="Nombre de la jornada" hint="Opcional: «Turno mañana», «Regional Antioquia».">
          <Input id="o-name" value={value.name} maxLength={80} onChange={(event) => set({ name: event.target.value })} />
        </Field>
        <Field htmlFor="o-modality" label="Modalidad" required hint="Viene de la ficha; cada jornada puede cambiarla.">
          <Select
            id="o-modality"
            disabled={soloLogistica}
            value={value.modality}
            onChange={(event) => set({ modality: event.target.value as Modality })}
          >
            <option value="PRESENCIAL">Presencial</option>
            <option value="VIRTUAL">Virtual</option>
            <option value="HIBRIDA">Hibrida</option>
          </Select>
        </Field>
      </div>

      {/*
        COMO SE REGISTRA QUE LA HICIERON — SE PREGUNTA, NO SE ADIVINA (2026-09-06, rehecho el 08).

        ─── POR QUE SE PREGUNTA ───

        La regla derivada cambio dos veces en dos dias, las dos por un caso real que la anterior no
        cubria: una capacitacion del plan con fecha pero virtual y con contenido (no lleva lista) y
        una que dicta la ARL por videollamada en vivo (si la lleva, y es virtual). La respuesta
        depende de como se dicto ESA sesion, y eso solo lo sabe quien la esta programando.

        ─── POR QUE LA MODALIDAD SUGIERE Y NO DECIDE ───

        Lo pregunto el cliente y la respuesta esta arriba: son dos hechos distintos. La modalidad es
        LOGISTICA —donde va la gente— y esto es EVIDENCIA —que queda escrito de que la hizo—. Se
        parecen tanto que invitan a deducir uno del otro, y por eso se intento dos veces y fallo dos
        veces. Sugerir sin decidir deja pasar los dos casos raros sin obligar a pensarlo en los
        cuarenta normales.

        ─── TRES OPCIONES, Y CADA UNA DICE LO QUE ES ───

        Estuvieron a punto de ser dos. Se volvio atras el 2026-09-08 porque el cliente pregunto lo
        unico que importaba: *"¿donde queda la opcion de registro automatico por contenido?"*. Con
        dos, la heredada y la automatica se pisaban en el mismo boton y no se veia cual era cual.

        Ahora son tres y ninguna esconde nada:

          · la HEREDADA dice a que resuelve —"lo que sugiere su modalidad: lista de asistencia"—,
            que es lo que le faltaba a "lo que diga su modalidad": no decia QUE decia.
          · "Con lista de asistencia": alguien la toma en la sesion.
          · "Al completar el contenido": no hay nada que marcar. La plataforma lo anota sola cuando
            la persona termina el temario y, si su tipo los pide, la evaluacion y la encuesta.

        Se dice "al completar el contenido" y no "automatico" a secas por lo mismo: "automatico" no
        dice QUE lo dispara, y lo que la gente necesita saber es que se cierra sola al terminar.
      */}
      {/*
        ─── Y DESDE EL 2026-09-21 SON DOS PREGUNTAS, NO UNA (`PENDIENTES` 2.7) ───

        Este desplegable respondia a la vez QUE ACREDITA y SI SE TOMA LISTA, y el cliente dio con el
        hueco: *"si la formacion tiene evaluacion se cierra por contenido, pero se quiere el QR, la
        firma o el acta como constancia de que estuvo presente"*. Al elegir «al completar el
        contenido» desaparecia la lista entera, y con ella los tres mecanismos.

        Ahora la evidencia documental tiene su propia casilla y deja de ser una compuerta. Y aparece
        «las dos cosas», que es lo que un auditor pide en una presencial con examen y no se podia
        pedir: hasta hoy, o acreditaba la lista y el examen no obligaba, o al reves.
      */}
      {value.kind !== 'PERMANENT' ? (
        <>
          <Field
            htmlFor="o-cierre"
            label="Qué se exige para darla por cumplida"
            ayuda="Con LISTA, alguien la toma en la sesión y esa marca cierra la formación. AL COMPLETAR EL CONTENIDO no hay nada que marcar: la plataforma la cierra sola cuando la persona termina el temario y, si su tipo los pide, la evaluación y la encuesta. LAS DOS COSAS exige venir Y aprobar: quien asiste pero reprueba sigue debiéndola. Lo sugiere la modalidad, pero manda lo que se elija aquí."
          >
            <Select
              id="o-cierre"
              disabled={soloLogistica}
              value={value.completionRequirement}
              onChange={(event) => set({ completionRequirement: event.target.value })}
            >
              <option value="">
                {value.modality === 'VIRTUAL'
                  ? 'Lo que sugiere su modalidad: al completar el contenido'
                  : 'Lo que sugiere su modalidad: con lista de asistencia'}
              </option>
              <option value="ATTENDANCE">Con lista de asistencia</option>
              <option value="CONTENT">Al completar el contenido</option>
              <option value="BOTH">Las dos cosas: asiste y aprueba</option>
            </Select>
          </Field>

          {/*
            SOLO SE PREGUNTA CUANDO ES UNA PREGUNTA. Si la lista acredita —«con lista» o «las dos
            cosas»— la lista se toma por definicion, y ofrecer un si/no ahi seria ofrecer apagar lo
            unico que puede cerrar la jornada. El servidor aplica la misma regla (`seTomaLista`).
          */}
          {soloContenido(value) ? (
            <Field
              htmlFor="o-lista"
              label="Lista de asistencia"
              ayuda="Márcalo si hubo una sesión a la que la gente fue. Habilita el QR, la firma y el acta, y todo queda en el expediente — pero no cierra la formación: la cierra el contenido."
            >
              <label className="flex items-center gap-2 text-sm text-ink-700">
                <input
                  id="o-lista"
                  type="checkbox"
                  className="focus-ring rounded"
                  disabled={soloLogistica}
                  checked={value.takesAttendance}
                  onChange={(event) => set({ takesAttendance: event.target.checked })}
                />
                {/* Corto y en el mismo idioma que «Las dos cosas: asiste y aprueba». */}
                <span>Se toma, como evidencia</span>
              </label>
            </Field>
          ) : null}
        </>
      ) : null}

      {conFecha ? (
        <>
          <div className="grid grid-cols-3 gap-3">
            <Field htmlFor="o-date" label="Fecha" required>
              <Input
                id="o-date"
                type="date"
                disabled={soloLogistica}
                value={value.scheduledDate}
                onChange={(event) => set({ scheduledDate: event.target.value })}
              />
            </Field>
            <Field htmlFor="o-start" label="Inicio">
              <Input id="o-start" type="time" value={value.startTime} onChange={(event) => set({ startTime: event.target.value })} />
            </Field>
            <Field htmlFor="o-end" label="Fin">
              <Input id="o-end" type="time" value={value.endTime} onChange={(event) => set({ endTime: event.target.value })} />
            </Field>
          </div>


          {value.modality !== 'VIRTUAL' ? (
            <Field
              htmlFor="o-location"
              label="Lugar"
              required
              hint="La dirección de ESTA jornada, no la regional. Va impresa en el acta."
            >
              <Input
                id="o-location"
                value={value.location}
                maxLength={200}
                onChange={(event) => set({ location: event.target.value })}
                placeholder="Auditorio principal, sede Norte"
              />
            </Field>
          ) : null}

          <Field htmlFor="o-executed" label="Quien la imparte" required>
            <Select
              id="o-executed"
              value={value.executedBy}
              onChange={(event) =>
                set({ executedBy: event.target.value as ExecutedBy, executedByOther: '', instructorExternalName: '' })
              }
            >
              {EJECUTA.map((row) => (
                <option key={row.value} value={row.value}>
                  {row.label}
                </option>
              ))}
            </Select>
          </Field>

          {esExterna(value.executedBy) ? (
            <>
              {/*
                DOS DATOS DISTINTOS de un tercero: la ENTIDAD, que es la que se mide —"la ARL Sura
                dicto 14 jornadas"—, y la PERSONA que vino a dictarla, que es la que firma el acta.
                Antes solo habia texto libre para "otros" y se perdian los dos.
              */}
              <Field htmlFor="o-executed-other" label="¿Cual?" required hint="La entidad. Queda para medir por proveedor.">
                <Input
                  id="o-executed-other"
                  value={value.executedByOther}
                  maxLength={160}
                  onChange={(event) => set({ executedByOther: event.target.value })}
                  placeholder={ejemploDe(value.executedBy)}
                />
              </Field>
              <Field
                htmlFor="o-instructor-external"
                label="Quien vino a dictarla"
                hint="La persona del tercero. Va en el acta; dejalo vacio si todavía no se sabe."
              >
                <Input
                  id="o-instructor-external"
                  value={value.instructorExternalName}
                  maxLength={160}
                  onChange={(event) => set({ instructorExternalName: event.target.value })}
                  placeholder="Nombre y apellido"
                />
              </Field>
            </>
          ) : (
            // La persona propia se elige como el responsable del proceso: sugiriendo su area,
            // porque un desplegable con las 116 obliga a saberse de memoria quien dicta que.
            <Field htmlFor="o-instructor" label="Quien la dicta" hint="Se propone quien dictó la última jornada de esta formación; cámbialo si esta vez es otro. Recibe el aviso al publicarla.">
              <PersonPicker
                id="o-instructor"
                people={people}
                suggestedAreaId={suggestedAreaId}
                value={value.instructorUserId || null}
                onChange={(personId) => set({ instructorUserId: personId ?? '' })}
              />
            </Field>
          )}

          <div className="grid grid-cols-3 gap-3">
            <Field htmlFor="o-theory" label="Horas teóricas" hint="El desglose lo exige el PESV.">
              <Input
                id="o-theory"
                type="number"
                min={0}
                step="0.5"
                value={value.intensityTheoryHours}
                onChange={(event) => set({ intensityTheoryHours: event.target.value })}
              />
            </Field>
            <Field htmlFor="o-practice" label="Horas prácticas">
              <Input
                id="o-practice"
                type="number"
                min={0}
                step="0.5"
                value={value.intensityPracticeHours}
                onChange={(event) => set({ intensityPracticeHours: event.target.value })}
              />
            </Field>
            <Field htmlFor="o-capacity" label="Cupo" hint="Vacio: sin tope.">
              <Input
                id="o-capacity"
                type="number"
                min={1}
                value={value.capacity}
                onChange={(event) => set({ capacity: event.target.value })}
              />
            </Field>
          </div>
        </>
      ) : null}

      {/*
        SIN SESION, LO QUE NO APLICA SE DICE (2026-12-14, pedido del cliente). Aqui no se pregunta «que
        se exige» ni la lista: sin sesion no hay a quien tomarle asistencia, y se da por cumplida al
        completar el contenido (lo fuerza el servidor, `cierre-de-la-jornada.ts`). Decirlo evita que
        el administrador busque opciones que no existen para esta forma.
      */}
      {value.kind === 'PERMANENT' ? (
        <p className="rounded-lg bg-paper px-3 py-2 text-xs text-ink-700">
          <span className="font-medium text-ink-900">Se da por cumplida al completar el contenido</span> en la plataforma
          (lecciones, videos y evaluación). Sin lista de asistencia, sin fecha, sin cupo. Lo que la vence es el plazo de cada
          persona, que sale de «Quiénes».
        </p>
      ) : null}
      {value.kind === 'PERMANENT' ? (
        <div className="grid grid-cols-2 gap-3">
          <Field htmlFor="o-wstart" label="Disponible desde" hint="Vacío: desde que se publica. Casi nunca se usa.">
            <Input
              id="o-wstart"
              type="date"
              disabled={soloLogistica}
              value={value.windowStart}
              onChange={(event) => set({ windowStart: event.target.value })}
            />
          </Field>
          <Field htmlFor="o-wend" label="Disponible hasta" hint="Vacío: abierta siempre. Solo para campañas con periodo.">
            <Input
              id="o-wend"
              type="date"
              disabled={soloLogistica}
              value={value.windowEnd}
              onChange={(event) => set({ windowEnd: event.target.value })}
            />
          </Field>
        </div>
      ) : null}

      {/*
        VENCEN ANTES DE QUE SE PUEDA HACER (2026-10-01, pedido del cliente). El vencimiento es de
        cada persona —sale de su ingreso, de su cargo o de su ronda— y la convocatoria es logistica.
        Cuando la convocatoria termina despues, esa gente sale VENCIDA aunque todavia pueda hacerla.
        Se avisa aqui, mientras se eligen las fechas, que es cuando se puede corregir.
      */}
      {proyectados?.vencimientos && proyectados.vencimientos.antes > 0 && hasta ? (
        // Tono neutro con el icono de aviso (2026-12-14): avisa sin gritar; el color fuerte se reserva.
        <div role="status" className="flex items-start gap-2.5 rounded-lg border border-line bg-surface px-3.5 py-3 text-sm text-ink-700">
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-warn" aria-hidden="true" />
          <div>
          <p>
            <strong className="font-medium text-ink-900">
              {proyectados.vencimientos.antes === 1
                ? '1 persona vence'
                : `${proyectados.vencimientos.antes} personas vencen`}{' '}
              antes del {hasta.split('-').reverse().join('/')}
            </strong>
            {proyectados.vencimientos.yaVencidas > 0
              ? ` (${proyectados.vencimientos.yaVencidas} ya están vencidas)`
              : ''}
            . Saldrán VENCIDAS aunque esta convocatoria siga abierta.
          </p>
          <p className="mt-1 text-xs text-ink-500">
            Adelanta la fecha, abre otra convocatoria antes para ellas, o ajusta su plazo en «Quiénes».
          </p>
          </div>
        </div>
      ) : null}

      {/*
        LA SEDE ES SOLO LOGISTICA: donde se dicta. No decide a quien atiende —eso esta abajo, en el
        alcance especifico—, y no se marca alli sola: automarcar la regional obligaba a acordarse
        de desmarcarla en las jornadas nacionales, que es peor que marcarla las pocas veces que
        hace falta acotar.

        PERO SE OFRECE (2026-10-08). El cliente pregunto por que hay «dos sedes». Son dos preguntas
        —donde se dicta y a quien atiende— que casi siempre tienen la misma respuesta, asi que al
        elegir la sede se ofrece acotar a ella con un toque. Es una decision que se VE, no un
        recorte que ocurre por debajo: hasta hoy el servidor recortaba a la sede en silencio
        mientras esta pantalla decia que atendia a todos.
      */}
      <Field htmlFor="o-regional" label="Dónde se dicta (sede)" hint="Solo logística: no limita a quién atiende.">
        <Select
          id="o-regional"
          disabled={soloLogistica}
          value={value.regionalId}
          onChange={(event) => set({ regionalId: event.target.value })}
        >
          <option value="">Sin sede definida</option>
          {catalogs.regionals.map((regional) => (
            <option key={regional.id} value={regional.id}>
              {regional.name}
            </option>
          ))}
        </Select>
      </Field>
      {value.regionalId && !soloLogistica && !value.scope.regionalIds.includes(value.regionalId) ? (
        <p className="-mt-2 text-xs text-ink-500">
          {value.scope.regionalIds.length === 0 ? 'Atiende a todas las regionales. ' : 'Esta sede no está entre las regionales que atiende. '}
          <button
            type="button"
            id="o-regional-acotar"
            className="focus-ring rounded font-medium text-info hover:underline"
            onClick={() => {
              set({ scope: { ...value.scope, regionalIds: [...value.scope.regionalIds, value.regionalId] } });
              setTajadaAbierta(true);
            }}
          >
            {value.scope.regionalIds.length === 0
              ? `Atender solo a ${catalogs.regionals.find((regional) => regional.id === value.regionalId)?.name ?? 'esta sede'}`
              : 'Añadirla'}
          </button>
        </p>
      ) : null}

      {/*
        LA TAJADA, PLEGADA. Cuatro selectores mas en un formulario que ya es largo asustan, y en la
        inmensa mayoria de los casos no se tocan: la jornada atiende a todos los obligados, o a los
        de la sede que ya se eligio arriba. Se enseña en una linea lo que hace ahora mismo y se
        abre solo cuando de verdad hay que partir el reparto.

        Ademas resuelve la confusion de "dos regionales": arriba se elige la sede, y esa misma
        regional se propone aqui sin que haya que elegirla otra vez.
      */}
      {/*
        «A QUIÉN VA», EN UN SOLO SITIO Y CON DOS LINEAS (2026-12-16, Decision #204). Son dos preguntas
        distintas y se guardan aparte, como en los LMS: QUIEN LA DEBE es la obligacion (Quiénes:
        dura, alcanza a quien llegue y es lo que mide el auditor) y A QUIEN ATIENDE ESTA JORNADA es
        logistica (el acotamiento). Juntarlas en un campo haria que la obligacion siguiera a la
        logistica: partir Antioquia y Cundinamarca dejaria sin obligacion a un conductor del Valle.
        Pero se ven y se tocan aqui juntas, sin salir del formulario.
      */}
      <div className="rounded-lg border border-line px-4 py-3">
        <p className="text-sm font-medium text-ink-900">{delPlan ? 'Para quiénes es esta jornada' : 'A quién va'}</p>
        {/*
          OBLIGATORIA O VOLUNTARIA (2026-12-20, #211), solo en el plan. Obligatoria: el grupo la debe
          al aprobar el plan y la cobertura se mide contra el grupo. Voluntaria (la charla de la ARL):
          nadie la debe, va quien quiera, y se mide contra cuantas personas se esperan.
        */}
        {delPlan ? (
          <div className="mt-2 space-y-1.5 text-sm text-ink-700">
            <label className="flex cursor-pointer items-start gap-2">
              <input
                type="radio"
                name="o-voluntaria"
                className="mt-1 accent-[var(--brand-primary)]"
                disabled={soloLogistica}
                checked={!value.voluntaria}
                onChange={() => set({ voluntaria: false, estimado: '' })}
              />
              <span>
                <span className="font-medium text-ink-900">Obligatoria para el grupo</span>: al aprobar el plan, todos la deben.
              </span>
            </label>
            {value.kind !== 'PERMANENT' && (modos.voluntaria || value.voluntaria) ? (
            <label className="flex cursor-pointer items-start gap-2">
              <input
                type="radio"
                name="o-voluntaria"
                className="mt-1 accent-[var(--brand-primary)]"
                disabled={soloLogistica}
                checked={value.voluntaria}
                onChange={() => set({ voluntaria: true, kind: 'HYBRID', convocaANuevos: false })}
              />
              <span>
                <span className="font-medium text-ink-900">Voluntaria</span>: nadie la debe; va quien quiera del grupo.
              </span>
            </label>
            ) : null}
            {value.voluntaria ? (
              <Field htmlFor="o-estimado" label="¿Cuántas personas esperas?" required hint="Es la meta de la cobertura de esta jornada. Se congela al publicar.">
                <Input
                  id="o-estimado"
                  type="number"
                  min={1}
                  className="w-40"
                  disabled={soloLogistica}
                  value={value.estimado}
                  onChange={(e) => set({ estimado: e.target.value })}
                />
              </Field>
            ) : null}
          </div>
        ) : null}
        {activityId ? (
          <QuienesEnVentana
            activityId={activityId}
            open={quienesAbierto}
            onOpenChange={(abierto) => {
              setQuienesAbierto(abierto);
              if (!abierto) setRecargarProyectados((n) => n + 1);
            }}
          />
        ) : null}
        {/*
          LO QUE PREGUNTA QUIEN CONVOCA (2026-12-17): «¿a cuantos va a citar esta jornada?». Antes se
          leian dos numeros sin esa respuesta —«La deben 191» y «Atiende hoy a 191»— y el cliente,
          con 173 ya citados en otra jornada, no sabia si iba a citar a 191 o a 18. Ahora el numero
          grande es el que pasa al publicar, segun como se inscribe la gente y si es del plan; el
          resto (cuantos estan obligados y cuantos ya tienen jornada) va debajo, en pequeño.
        */}
        <div className="mt-2 flex items-start justify-between gap-3">
          <div className="min-w-0">
            {proyectados === null ? (
              <p className="text-sm text-ink-500">Calculando...</p>
            ) : proyectados.source === 'NONE' && !delPlan ? (
              <p className="text-sm text-ink-700">Nadie está obligado todavía: dilo en «Quiénes».</p>
            ) : (
              <>
                <p className="text-sm text-ink-900">{loQuePasaAlPublicar(proyectados, value, delPlan, mostrarACuantos)}</p>
                {delPlan ? null : <p className="mt-0.5 text-xs text-ink-500">{elDesglose(proyectados, mostrarACuantos)}</p>}
              </>
            )}
          </div>
          {activityId && !soloLogistica && !delPlan ? (
            <button
              type="button"
              onClick={() => setQuienesAbierto(true)}
              className={cn(
                'focus-ring shrink-0 rounded text-sm font-medium hover:underline',
                proyectados?.source === 'NONE' ? 'text-[var(--brand-primary)]' : 'text-info',
              )}
            >
              {proyectados?.source === 'NONE' ? 'Decir a quién va' : 'Quiénes'}
            </button>
          ) : null}
        </div>
        <div className="mt-3 flex items-start justify-between gap-3 border-t border-line pt-3">
          <p className="min-w-0 text-xs text-ink-500">
            {tieneFacetas(value.scope)
              ? resumenDeTajada(value.scope, catalogs)
              : delPlan
                ? 'Toda la empresa. Elige cargos, áreas o regionales si es para un grupo.'
                : 'Para todas las personas obligadas. Si esta jornada es solo para una parte (una regional, un área), acótala.'}
          </p>
          {!soloLogistica ? (
            <button
              type="button"
              onClick={() => setTajadaAbierta((abierta) => !abierta)}
              className="focus-ring shrink-0 rounded text-sm font-medium text-info hover:underline"
            >
              {tajadaAbierta ? 'Listo' : delPlan ? 'Elegir grupo' : 'Acotar'}
            </button>
          ) : null}
        </div>

        {tajadaAbierta ? (
          <fieldset className="mt-4 space-y-3" disabled={soloLogistica}>
          <Field htmlFor="o-scope-jobs" label="Cargos">
            <MultiSelect
              id="o-scope-jobs"
              placeholder="Todos"
              disabled={soloLogistica}
              options={opcionesDe(catalogs.jobTitles, proyectados?.facets.jobTitles)}
              value={value.scope.jobTitleIds}
              onChange={(jobTitleIds) => set({ scope: { ...value.scope, jobTitleIds } })}
            />
          </Field>
          <Field htmlFor="o-scope-areas" label="Áreas" hint="Un área incluye también a sus sub-áreas.">
            <MultiSelect
              id="o-scope-areas"
              placeholder="Todas"
              disabled={soloLogistica}
              options={opcionesDe(catalogs.areas, proyectados?.facets.areas, catalogs.areas)}
              value={value.scope.areaIds}
              onChange={(areaIds) => set({ scope: { ...value.scope, areaIds } })}
            />
          </Field>
          <Field htmlFor="o-scope-regionals" label="Regionales a las que atiende">
            <MultiSelect
              id="o-scope-regionals"
              placeholder="Todas"
              disabled={soloLogistica}
              options={opcionesDe(catalogs.regionals, proyectados?.facets.regionals)}
              value={value.scope.regionalIds}
              onChange={(regionalIds) => set({ scope: { ...value.scope, regionalIds } })}
            />
          </Field>
          {/*
            SERVICIOS. Faltaba, y es una faceta real del negocio: hay formaciones que solo aplican
            a una linea de servicio (almacenamiento, masivo, paqueteo). Solo alcanza a quien lo
            tenga puesto en su ficha: no se adivina.
          */}
          <Field htmlFor="o-scope-services" label="Servicios" hint="Solo alcanza a quien lo tenga puesto en su ficha.">
            <MultiSelect
              id="o-scope-services"
              placeholder="Todos"
              disabled={soloLogistica}
              options={opcionesDe(catalogs.services, proyectados?.facets.services)}
              value={value.scope.serviceIds}
              onChange={(serviceIds) => set({ scope: { ...value.scope, serviceIds } })}
            />
          </Field>
          </fieldset>
        ) : null}
      </div>

      {value.kind !== 'PERMANENT' ? (
        <MasJornadas value={value} set={set} people={people} disabled={soloLogistica} esEdicion={esEdicion} delPlan={delPlan} modos={modos} />
      ) : null}

      <Field htmlFor="o-observations" label="Observaciones">
        <Textarea
          id="o-observations"
          rows={2}
          maxLength={4000}
          value={value.observations}
          onChange={(event) => set({ observations: event.target.value })}
        />
      </Field>
    </div>
  );
}

/**
 * LO QUE PASA AL PUBLICAR, en una frase (2026-12-17). Fuera del plan, a cuantos cita (o cuantos
 * podran apuntarse); en el plan, los proyectados que se congelan. Con el cupo por debajo, lo dice.
 */
function loQuePasaAlPublicar(p: ProjectedPreview, value: OfferingFormValue, delPlan: boolean, aCuantos: boolean): string {
  const gente = (n: number) => `${n} ${n === 1 ? 'persona' : 'personas'}`;
  if (delPlan && value.voluntaria) {
    const n = Number(value.estimado);
    return n > 0
      ? `Se mide contra ${gente(n)} esperadas. Pueden apuntarse las ${gente(p.count)} del grupo; quien no vaya no queda debiéndola.`
      : `Pueden apuntarse las ${gente(p.count)} del grupo. Escribe cuántas esperas: es contra lo que se mide.`;
  }
  if (delPlan) {
    // De donde sale el numero, en la misma frase (2026-12-17): un 239 suelto no se entiende.
    const de = p.alcance === 'EMPRESA' ? 'toda la empresa, porque aún no elegiste grupo' : p.alcance === 'QUIENES' ? 'los grupos que ya tiene esta formación' : 'el grupo elegido';
    return `Proyectados: ${gente(p.count)} (${de}). Se congelan al publicar; al aprobar el plan, la deben.`;
  }
  if (!aCuantos || p.sinJornada === undefined) return `Atiende a ${gente(p.count)}.`;
  if (p.sinJornada === 0) {
    return value.kind === 'EVENT' && value.convocaANuevos
      ? 'Hoy no hay nadie más por citar: todos tienen jornada. Citará a quien llegue a deberla después.'
      : 'Hoy no hay nadie más por citar: todos tienen jornada o ya la cumplieron.';
  }
  if (value.kind === 'HYBRID') return `${gente(p.sinJornada)} sin jornada podrán apuntarse.`;
  const cupo = value.capacity.trim() === '' ? null : Number(value.capacity);
  if (cupo !== null && cupo > 0 && cupo < p.sinJornada) {
    return `Al publicar cita a ${cupo} (el cupo), las que vencen primero. Quedan ${p.sinJornada - cupo} para otra jornada.`;
  }
  return `Al publicar cita a ${gente(p.sinJornada)}: las que aún no tienen jornada.`;
}

/**
 * Debajo, en pequeño: de donde sale el numero grande. «N de M» cuando la jornada esta acotada,
 * porque doce sin decir de cuantos no informa.
 */
function elDesglose(p: ProjectedPreview, aCuantos: boolean): string {
  const base = `Obligadas según «Quiénes»: ${p.count === p.total ? p.total : `${p.count} de ${p.total}`}`;
  if (!aCuantos || p.sinJornada === undefined || p.sinJornada >= p.count) return `${base}.`;
  return `${base} · ${p.count - p.sinJornada} ya citadas en otra jornada o la cumplieron.`;
}

/** Lo que hace la tajada AHORA, en una linea, para no tener que abrirla para saberlo. */
function resumenDeTajada(scope: AudienceRule, catalogs: OfferingFormCatalogs): string {
  const nombres = (ids: string[], filas: CatalogRow[]): string[] =>
    ids.map((id) => filas.find((fila) => fila.id === id)?.name ?? '?');
  // Las areas, con su rama: en una linea de resumen «Nómina» sola no distingue una sub-area de un
  // area de primer nivel, que es justo lo que hay que poder leer de un vistazo.
  const areasConRama = scope.areaIds.map((id) => {
    const fila = catalogs.areas.find((area) => area.id === id);
    return fila ? nombreConRama(fila, catalogs.areas) : '?';
  });
  const partes = [
    ...nombres(scope.jobTitleIds, catalogs.jobTitles),
    ...areasConRama,
    ...nombres(scope.regionalIds, catalogs.regionals),
    ...nombres(scope.serviceIds, catalogs.services),
  ];
  if (partes.length === 0) return "Atiende a todos los obligados de esta formacion.";
  if (partes.length <= 3) return `Solo a ${partes.join(' · ')}.`;
  return `Solo a ${partes.slice(0, 3).join(' · ')} y ${partes.length - 3} mas.`;
}
