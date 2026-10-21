'use client';

import { useEffect, useState } from 'react';
import { Check, ChevronRight, Clock, PenLine, ShieldCheck, UserRound } from 'lucide-react';
import { PERSPECTIVAS } from '@neo-pulse/shared';
import {
  ESCALAS,
  firmarEvaluacion,
  misNominaciones,
  quienMeEvalua,
  sobreMi,
  type Evaluacion,
  type MisNominaciones,
  type QuienMeEvalua,
} from '@/lib/performance-api';
import { Ayuda } from '@/components/ui/ayuda';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { useToast } from '@/components/ui/toast';
import { motivoDelError } from '@/lib/api';
import { ProponerClientesDe, usePersonasParaNominar } from './clientes-internos';

/**
 * TU EVALUACION (Decision #134; un solo bloque desde 2026-10-21).
 *
 * ─── ERAN TRES BLOQUES Y DECIAN LO MISMO ───
 *
 * «Quien te evalua», «Lo tuyo» y «Tus clientes internos» hablaban de la misma cosa —la evaluacion
 * de uno mismo— y repetian al jefe y a la autoevaluacion. El cliente lo dijo: *«dicen lo mismo, que
 * no se confunda quien vea esto»*. Ahora es UN bloque por campaña:
 *
 *   - arriba, la nota final cuando la hay;
 *   - una fila por cada quien te evalua: tu jefe (con nombre), tu autoevaluacion, y pares,
 *     colaboradores y clientes (anonimos, solo contados);
 *   - cada fila dice si esta pendiente o cuantas respondieron, y cuando hay algo que leer se abre
 *     para leerlo y, la del jefe, firmarla;
 *   - en la fila de clientes internos, si la campaña lo pide, se proponen ahi mismo.
 *
 * Lo que la persona HACE por otros (calificar, aprobar clientes de su equipo) va abajo, aparte.
 *
 * ─── FIRMAR NO ES ESTAR DE ACUERDO ───
 *
 * Es reconocer que la conversacion ocurrio, y por eso no hay boton de rechazar. Se dice con esas
 * palabras: alguien que cree que firmar es aceptar una nota que le parece injusta, no firma — y
 * entonces la empresa se queda sin la evidencia que necesita.
 */
export function MiDesempeno() {
  const [filas, setFilas] = useState<Evaluacion[] | null>(null);
  const [abiertas, setAbiertas] = useState<QuienMeEvalua[] | null>(null);
  const [nominaciones, setNominaciones] = useState<MisNominaciones[]>([]);
  const personas = usePersonasParaNominar(nominaciones.length > 0);

  const cargar = () => {
    void sobreMi()
      .then(setFilas)
      .catch(() => setFilas([]));
    void quienMeEvalua()
      .then(setAbiertas)
      .catch(() => setAbiertas([]));
    void misNominaciones()
      .then(setNominaciones)
      .catch(() => setNominaciones([]));
  };
  useEffect(cargar, []);

  if (filas === null || abiertas === null) return null;

  // Primero las campañas abiertas (lo que esta en curso), despues las que ya tienen resultados.
  const ids = [...new Set([...abiertas.map((campana) => campana.ciclo.id), ...filas.map((fila) => fila.cycleId)])];
  // Sin nada que mostrar no se pinta nada: una tarjeta vacia solo dice «aqui falta algo».
  if (ids.length === 0) return null;

  return (
    <>
      {ids.map((cycleId) => (
        <TuEvaluacion
          key={cycleId}
          abierta={abiertas.find((campana) => campana.ciclo.id === cycleId) ?? null}
          filas={filas.filter((fila) => fila.cycleId === cycleId)}
          nominacion={nominaciones.find((campana) => campana.ciclo.id === cycleId) ?? null}
          personas={personas}
          onNominaciones={setNominaciones}
          onCambio={cargar}
        />
      ))}
    </>
  );
}

const ANONIMAS: { rol: 'PEER' | 'DIRECT_REPORT' | 'CLIENT'; nombre: string; uno: string }[] = [
  { rol: 'PEER', nombre: 'Pares', uno: 'Par' },
  { rol: 'DIRECT_REPORT', nombre: 'Colaboradores', uno: 'Colaborador' },
  { rol: 'CLIENT', nombre: 'Clientes internos', uno: 'Cliente interno' },
];

function TuEvaluacion({
  abierta,
  filas,
  nominacion,
  personas,
  onNominaciones,
  onCambio,
}: {
  abierta: QuienMeEvalua | null;
  filas: Evaluacion[];
  nominacion: MisNominaciones | null;
  personas: Parameters<typeof ProponerClientesDe>[0]['personas'];
  onNominaciones: (filas: MisNominaciones[]) => void;
  onCambio: () => void;
}) {
  const { showToast } = useToast();
  const [leyendo, setLeyendo] = useState<Evaluacion | null>(null);

  const nombre = abierta?.ciclo.name ?? filas[0]?.cycle?.name ?? 'Evaluación';
  const minimo = abierta?.ciclo.anonymityMin ?? null;
  const notaFinal = filas.find((fila) => fila.notaFinal != null)?.notaFinal ?? null;
  const delJefe = filas.filter((fila) => fila.reviewerRole === 'MANAGER');
  const propia = filas.find((fila) => fila.reviewerRole === 'SELF') ?? null;
  const sinFirmar = delJefe.some((fila) => fila.signedAt === null && fila.cycle?.requiresSignature !== false);
  /*
    LO QUE FALTA PROPONER SE DICE ARRIBA (2026-10-21). Proponer va dentro de la fila de clientes —es
    parte de TU evaluacion y asi no se confunde con «por aprobar», que es del jefe—, pero abajo en la
    fila se podia pasar por alto. En la cabecera se dice cuantos faltan, y la fila se resalta.
  */
  const faltanPorProponer = nominacion ? Math.max(0, nominacion.ciclo.clientMin - nominacion.propuestas.length) : 0;

  // El jefe: los de la campaña abierta (con nombre aunque no haya entregado) o, si ya cerro, los que escribieron.
  const jefes = abierta
    ? abierta.jefes.map((jefe) => ({ nombre: jefe.nombre, fila: delJefe.find((fila) => fila.evaluatorName === jefe.nombre) ?? null }))
    : delJefe.map((fila) => ({ nombre: fila.evaluatorName, fila }));

  return (
    <section className="card">
      {/*
        LO TUYO LLEVA EL COLOR SECUNDARIO DE LA EMPRESA. Debajo, lo que calificas va en el principal,
        que en todo el producto significa «esto es la accion». Dos trabajos distintos en la misma
        pantalla se distinguen antes de leer nada si no son del mismo color.
      */}
      <div className="flex items-center gap-3 rounded-t-2xl border-b border-line px-5 py-4" style={{ backgroundColor: 'var(--brand-accent-soft)' }}>
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
          style={{ backgroundColor: 'var(--brand-accent)', color: '#ffffff' }}
          aria-hidden="true"
        >
          <UserRound className="h-5 w-5" strokeWidth={1.75} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-1.5 font-display text-base font-semibold text-ink-900">
            Tu evaluación
            <Ayuda sobre="tu evaluación">
              Aquí ves quién te evalúa y cómo vas. Tu jefe te evalúa con su nombre; cuando la entregue, la lees y la firmas. Firmar no es estar
              de acuerdo: es dejar constancia de que la leíste. Pares, colaboradores y clientes internos son anónimos: nunca sabrás quién
              respondió qué.
              {minimo !== null
                ? ` Para que no se pueda adivinar, solo ves sus respuestas cuando responden al menos ${minimo} de cada grupo. Si son menos, no las ves por separado, pero sí cuentan en tu nota final.`
                : ''}
            </Ayuda>
          </h2>
          <p className="truncate text-xs text-ink-700">
            {nombre}
            {sinFirmar ? ' · te falta firmar la de tu jefe' : abierta ? ' · en curso' : ''}
          </p>
          {faltanPorProponer > 0 ? (
            <p className="mt-0.5 text-xs font-medium" style={{ color: 'var(--warn)' }}>
              Te {faltanPorProponer === 1 ? 'falta' : 'faltan'} proponer {faltanPorProponer}{' '}
              {faltanPorProponer === 1 ? 'cliente interno' : 'clientes internos'}: hazlo abajo, en su fila.
            </p>
          ) : null}
        </div>
        {notaFinal !== null ? (
          <span className="shrink-0 text-right">
            <span className="block text-[11px] text-ink-500">Nota final</span>
            <span className="font-display text-2xl font-bold tabular-nums" style={{ color: 'var(--brand-accent)' }}>
              {Math.round(Number(notaFinal))}%
            </span>
          </span>
        ) : null}
      </div>

      <ul className="divide-y divide-line px-5">
        {jefes.map((jefe, indice) => (
          <Fila
            key={`jefe-${indice}`}
            titulo="Tu jefe"
            detalle={jefe.nombre ?? 'Sin nombre'}
            fila={jefe.fila}
            pendiente="Aún no te evalúa"
            firma
            onLeer={setLeyendo}
          />
        ))}
        {propia || abierta?.autoevaluacion ? (
          <Fila
            titulo="Tú"
            detalle="Tu autoevaluación"
            fila={propia}
            pendiente="Pendiente: la respondes abajo"
            onLeer={setLeyendo}
          />
        ) : null}

        {ANONIMAS.map(({ rol, nombre: grupo, uno }) => {
          const suyas = filas.filter((fila) => fila.reviewerRole === rol);
          const cuenta = abierta?.anonimas.find((fila) => fila.rol === rol) ?? null;
          const proponer = rol === 'CLIENT' && nominacion !== null;
          if (!cuenta && suyas.length === 0 && !proponer) return null;
          const asignadas = cuenta?.asignadas ?? suyas.length;
          const respondidas = cuenta?.respondidas ?? suyas.length;
          const explicacion =
            asignadas === 0
              ? proponer
                ? `Propón entre ${nominacion.ciclo.clientMin} y ${nominacion.ciclo.clientMax} personas de otras áreas a las que atiendes; tu jefe las aprueba y entonces se les pide que te evalúen.`
                : 'Aún no hay ninguno asignado.'
              : minimo !== null && asignadas < minimo
                ? `Son menos de ${minimo}: no verás sus respuestas por separado, pero cuentan en tu nota final.`
                : suyas.length > 0
                  ? 'Sus respuestas, sin nombres:'
                  : minimo !== null
                    ? `Verás sus respuestas, sin nombres, cuando respondan al menos ${minimo}.`
                    : 'Aún no hay respuestas que puedas ver.';
          return (
            <li
              key={rol}
              className={proponer && faltanPorProponer > 0 ? '-mx-5 px-5 py-3' : 'py-3'}
              style={proponer && faltanPorProponer > 0 ? { backgroundColor: 'var(--warn-soft)' } : undefined}
            >
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-ink-900">{grupo} (anónimos)</p>
                  <p className="text-xs leading-relaxed text-ink-700">{explicacion}</p>
                </div>
                {asignadas > 0 ? (
                  <Estado listo={respondidas === asignadas} texto={`${respondidas} de ${asignadas} respondieron`} />
                ) : null}
              </div>
              {suyas.length > 0 ? (
                <ul className="mt-2 space-y-1">
                  {suyas.map((fila, indice) => (
                    <li key={fila.id}>
                      <button
                        type="button"
                        onClick={() => setLeyendo(fila)}
                        className="focus-ring flex w-full items-center gap-3 rounded-lg bg-paper px-3 py-2 text-left hover:bg-line/40"
                      >
                        <span className="min-w-0 flex-1 truncate text-sm text-ink-900">
                          {uno} {indice + 1}
                        </span>
                        <span className="shrink-0 font-display text-base font-bold tabular-nums text-ink-900">
                          {fila.score === null ? '—' : `${Math.round(Number(fila.score))}%`}
                        </span>
                        <ChevronRight className="h-4 w-4 shrink-0 text-ink-300" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
              {proponer && nominacion ? <ProponerClientesDe campana={nominacion} personas={personas} onCambio={onNominaciones} /> : null}
            </li>
          );
        })}
      </ul>

      {leyendo ? (
        <Detalle
          evaluacion={leyendo}
          onCerrar={() => setLeyendo(null)}
          onFirmada={() => {
            setLeyendo(null);
            onCambio();
            showToast({ kind: 'success', title: 'Firmada' });
          }}
        />
      ) : null}
    </section>
  );
}

/** Una fila con nombre: el jefe o la autoevaluacion. Si ya hay algo que leer, se abre. */
function Fila({
  titulo,
  detalle,
  fila,
  pendiente,
  firma = false,
  onLeer,
}: {
  titulo: string;
  detalle: string;
  fila: Evaluacion | null;
  pendiente: string;
  firma?: boolean;
  onLeer: (fila: Evaluacion) => void;
}) {
  if (!fila) {
    return (
      <li className="flex items-center gap-3 py-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink-900">{titulo}</p>
          <p className="truncate text-xs text-ink-700">{detalle}</p>
        </div>
        <Estado listo={false} texto={pendiente} />
      </li>
    );
  }
  const faltaFirma = firma && fila.signedAt === null && fila.cycle?.requiresSignature !== false;
  return (
    <li>
      <button type="button" onClick={() => onLeer(fila)} className="focus-ring flex w-full items-center gap-3 py-3 text-left">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink-900">{titulo}</p>
          <p className="flex flex-wrap items-center gap-1.5 text-xs text-ink-700">
            <span className="truncate">{detalle}</span>
            {firma ? (
              faltaFirma ? (
                <span className="font-medium" style={{ color: 'var(--warn)' }}>
                  · te falta firmarla
                </span>
              ) : fila.signedAt ? (
                <span className="inline-flex items-center gap-1" style={{ color: 'var(--ok)' }}>
                  · <Check className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" /> firmada
                </span>
              ) : null
            ) : null}
          </p>
        </div>
        <span className="shrink-0 font-display text-xl font-bold tabular-nums text-ink-900">
          {fila.score === null ? '—' : `${Math.round(Number(fila.score))}%`}
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-ink-300" strokeWidth={1.75} aria-hidden="true" />
      </button>
    </li>
  );
}

function Estado({ listo, texto }: { listo: boolean; texto: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 text-xs font-medium ${listo ? '' : 'text-ink-500'}`} style={listo ? { color: 'var(--ok)' } : undefined}>
      {listo ? <Check className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" /> : <Clock className="h-3.5 w-3.5" aria-hidden="true" />}
      {texto}
    </span>
  );
}

function Detalle({
  evaluacion,
  onCerrar,
  onFirmada,
}: {
  evaluacion: Evaluacion;
  onCerrar: () => void;
  onFirmada: () => void;
}) {
  const { showToast } = useToast();
  const [firmando, setFirmando] = useState(false);

  // Solo se firma la del jefe: firmar la propia no significa nada.
  const puedeFirmar =
    evaluacion.reviewerRole === 'MANAGER' &&
    evaluacion.signedAt === null &&
    evaluacion.cycle?.requiresSignature !== false;

  const firmar = async () => {
    setFirmando(true);
    try {
      await firmarEvaluacion(evaluacion.id);
      onFirmada();
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo firmar', description: motivoDelError(error) });
    } finally {
      setFirmando(false);
    }
  };

  return (
    <Modal
      open
      onOpenChange={(abierto) => {
        if (!abierto) onCerrar();
      }}
      icon={evaluacion.reviewerRole === 'SELF' ? UserRound : ShieldCheck}
      title={evaluacion.reviewerRole === 'SELF' ? 'Tu autoevaluación' : 'Tu evaluación'}
      description={
        evaluacion.reviewerRole === 'SELF'
          ? evaluacion.cycle?.name
          : evaluacion.reviewerRole === 'MANAGER'
            ? `${evaluacion.cycle?.name ?? ''} · la escribió ${evaluacion.evaluatorName ?? 'tu jefe'}`
            : `${evaluacion.cycle?.name ?? ''} · ${PERSPECTIVAS[evaluacion.reviewerRole].label.toLowerCase()}, anónimo`
      }
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          {evaluacion.signedAt ? (
            <p className="text-xs text-ink-500">
              Firmada el {new Date(evaluacion.signedAt).toLocaleDateString('es-CO')}
            </p>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onCerrar}>
              Cerrar
            </Button>
            {puedeFirmar ? (
              <Button loading={firmando} onClick={firmar} glow>
                <PenLine size={16} />
                Firmar
              </Button>
            ) : null}
          </div>
        </div>
      }
    >
      {evaluacion.score !== null ? (
        <div className="mb-5 rounded-xl bg-paper p-4">
          <p className="font-display text-[30px] font-bold leading-none tabular-nums text-ink-900">
            {Math.round(Number(evaluacion.score))}%
          </p>
          <p className="mt-1 text-xs text-ink-500">
            Promedio de lo calificado, según cuánto pesa cada grupo y cada competencia
          </p>
        </div>
      ) : null}

      <div className="space-y-4">
        {(evaluacion.answers ?? []).map((respuesta) => {
          const item = evaluacion.cycleForm?.formSnapshot?.items?.find(
            (candidata) => candidata.competencyId === respuesta.competencyId,
          );
          const tope = item ? ESCALAS[item.scale].tope : null;
          return (
            <div key={respuesta.competencyId}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-display text-[15px] font-semibold text-ink-900">{respuesta.competencyName}</p>
                {respuesta.gradeLabel ? (
                  // Con grados se enseña el TITULO del grado («Bueno»): es como se marco.
                  <p className="text-sm font-medium" style={{ color: 'var(--brand-primary)' }}>
                    {respuesta.gradeLabel}
                  </p>
                ) : respuesta.value !== null ? (
                  <p className="text-sm tabular-nums text-ink-700">
                    {/* Se ensena "4 de 5" y no "80%": es como se respondio, y es como se recuerda. */}
                    {item?.scale === 'YES_NO'
                      ? respuesta.value === 1
                        ? 'Cumple'
                        : 'No cumple'
                      : `${respuesta.value}${tope ? ` de ${tope}` : ''}`}
                  </p>
                ) : null}
              </div>
              {respuesta.comment ? (
                <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-ink-700">{respuesta.comment}</p>
              ) : null}
            </div>
          );
        })}

        {evaluacion.comment ? (
          <div className="rounded-xl bg-paper p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-500">Comentario general</p>
            <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-ink-700">{evaluacion.comment}</p>
          </div>
        ) : null}
      </div>

      {puedeFirmar ? (
        <p className="mt-5 rounded-xl bg-info-soft px-4 py-3 text-sm leading-relaxed text-info">
          Firmar <strong>no es estar de acuerdo</strong>: es dejar constancia de que leíste tu
          evaluación y de que la conversación ocurrió. Si algo te parece injusto, háblalo — la firma
          no lo da por bueno.
        </p>
      ) : null}
    </Modal>
  );
}
