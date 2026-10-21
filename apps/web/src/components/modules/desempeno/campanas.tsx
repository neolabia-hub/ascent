'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronRight, Info, Play, UserPlus } from 'lucide-react';
import { PERSPECTIVAS } from '@neo-pulse/shared';
import {
  MOTIVOS_SIN_EVALUADOR,
  MOTIVOS_SIN_FORMULARIO,
  asignarAMano,
  personasParaElegir,
  vistaPreviaDeCiclo,
  type Ciclo,
  type Perspectiva,
  type VistaPrevia,
} from '@/lib/performance-api';
import { ApiError, motivoDelError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Modal } from '@/components/ui/modal';
import { PersonPicker, type PersonOption } from '@/components/ui/person-picker';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';

/**
 * REVISAR ANTES DE ABRIR (2026-10-15).
 *
 * Abrir una campaña es irreversible y avisa a todos los evaluadores. Lo que sale mal al abrir —gente
 * sin jefe, cargos sin nivel, un modelo que nadie reclama— se arregla en Configuracion, ANTES. Esta
 * ventana hace la misma cuenta que la apertura sin escribir nada, y dice con nombres quien se queda
 * fuera y por que, para que abrir sea confirmar lo que ya se vio.
 */
export function RevisarAntesDeAbrir({
  ciclo,
  abriendo,
  onAbrir,
  onCerrar,
}: {
  ciclo: Ciclo;
  abriendo: boolean;
  onAbrir: () => void;
  onCerrar: () => void;
}) {
  const [vista, setVista] = useState<VistaPrevia | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void vistaPreviaDeCiclo(ciclo.id)
      .then(setVista)
      .catch((causa: unknown) => setError(motivoDelError(causa) ?? 'No se pudo calcular'));
  }, [ciclo.id]);

  const fuera = (vista?.sinEvaluador.length ?? 0) + (vista?.sinFormulario.length ?? 0);

  return (
    <Modal
      open
      onOpenChange={(valor) => {
        if (!valor) onCerrar();
      }}
      size="lg"
      icon={Play}
      title={ciclo.isTest ? 'Abrir la campaña de prueba' : 'Revisar antes de abrir'}
      description={ciclo.name}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-ink-500">
            {ciclo.isTest
              ? 'Abre sin evaluaciones: las asignas tú a las personas que quieras.'
              : 'Abrir congela los modelos y avisa a cada evaluador. No se deshace.'}
          </p>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onCerrar}>
              Cancelar
            </Button>
            <Button loading={abriendo} disabled={!vista || (!ciclo.isTest && vista.evaluaciones === 0)} onClick={onAbrir} glow>
              <Play size={14} />
              Abrir la campaña
            </Button>
          </div>
        </div>
      }
    >
      {error ? (
        <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>
      ) : !vista ? (
        <Skeleton className="h-40 w-full rounded-xl" />
      ) : ciclo.isTest ? (
        <p className="flex items-start gap-2 rounded-xl bg-paper px-4 py-3 text-sm leading-relaxed text-ink-700">
          <Info className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--brand-accent)' }} aria-hidden="true" />
          <span>
            Es una campaña de <strong>prueba</strong>: al abrirla no se genera ninguna evaluación ni se avisa a nadie.
            Después usa «Asignar a mano» para elegir a quién se evalúa, quién califica y con qué modelo. No entra en
            el histórico y se puede eliminar entera.
          </span>
        </p>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-paper p-4">
              <p className="font-display text-[28px] font-bold leading-none tabular-nums text-ink-900">{vista.personas}</p>
              <p className="mt-1 text-xs text-ink-500">personas evaluadas</p>
            </div>
            <div className="rounded-xl bg-paper p-4">
              <p className="font-display text-[28px] font-bold leading-none tabular-nums text-ink-900">{vista.evaluaciones}</p>
              <p className="mt-1 text-xs text-ink-500">evaluaciones a generar</p>
            </div>
          </div>

          <ul className="overflow-hidden rounded-xl border border-line">
            {vista.porFormulario.map((fila) => (
              <li key={fila.cycleFormId} className="flex items-baseline justify-between gap-3 border-b border-line px-4 py-2.5 last:border-0">
                <span className="min-w-0 truncate text-sm text-ink-900">{fila.name}</span>
                <span className="shrink-0 text-xs tabular-nums text-ink-500">{fila.evaluaciones} evaluaciones</span>
              </li>
            ))}
          </ul>

          {vista.pares && (vista.pares.evaluaciones > 0 || vista.pares.modelosSinGrupoDePar.length > 0) ? (
            <div className="rounded-xl bg-paper px-4 py-3 text-sm text-ink-700">
              <p>
                <strong className="tabular-nums">{vista.pares.evaluaciones}</strong> evaluaciones de pares (incluidas arriba).
                {vista.pares.sinPares > 0 ? ` ${vista.pares.sinPares} personas no tienen ningún compañero de su nivel en su sub-área o área.` : ''}
              </p>
              {vista.pares.modelosSinGrupoDePar.length > 0 ? (
                <p className="mt-1 text-warn">
                  Sin pares en: {vista.pares.modelosSinGrupoDePar.join(', ')}. Ningún grupo de ese modelo tiene «Par» en Visibilidad.
                </p>
              ) : null}
            </div>
          ) : null}

          {vista.colaboradores && (vista.colaboradores.evaluaciones > 0 || vista.colaboradores.modelosSinGrupoDeColaborador.length > 0) ? (
            <div className="rounded-xl bg-paper px-4 py-3 text-sm text-ink-700">
              <p>
                <strong className="tabular-nums">{vista.colaboradores.evaluaciones}</strong> evaluaciones de colaboradores a su jefe (incluidas arriba).
              </p>
              {vista.colaboradores.modelosSinGrupoDeColaborador.length > 0 ? (
                <p className="mt-1 text-warn">
                  Sin colaboradores en: {vista.colaboradores.modelosSinGrupoDeColaborador.join(', ')}. Ningún grupo de ese modelo tiene «Colaborador»
                  en Visibilidad.
                </p>
              ) : null}
            </div>
          ) : null}

          {ciclo.clientMode === 'NOMINATION' ? (
            <p className="rounded-xl bg-paper px-4 py-3 text-sm leading-relaxed text-ink-700">
              <strong>Clientes internos:</strong> al abrir, cada persona propone entre {ciclo.clientMin} y {ciclo.clientMax} en «Mi desempeño», y su
              jefe los aprueba. Hasta que el jefe aprueba, a nadie se le pide nada.
            </p>
          ) : ciclo.clientMode === 'MANUAL' ? (
            <p className="rounded-xl bg-paper px-4 py-3 text-sm leading-relaxed text-ink-700">
              <strong>Clientes internos:</strong> después de abrir, los asignas tú con «Asignar a mano» eligiendo la perspectiva Cliente interno.
            </p>
          ) : null}

          {fuera === 0 ? (
            <p className="flex items-center gap-2 text-sm" style={{ color: 'var(--ok)' }}>
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              Nadie se queda fuera: todos tienen modelo y quien los califique.
            </p>
          ) : (
            <>
              <QuienesFuera
                titulo="Sin quien los califique"
                ayuda="Se arregla en Configuración → Áreas (responsable) o en la ficha de la persona (jefe inmediato). También se puede asignar a mano al abrir."
                filas={vista.sinEvaluador.map((fila) => ({ nombre: fila.nombre, motivo: MOTIVOS_SIN_EVALUADOR[fila.motivo] }))}
              />
              <QuienesFuera
                titulo="Sin modelo"
                ayuda="Se arregla dándole nivel a su cargo en Configuración → Cargos, o añadiendo a la campaña un modelo general."
                filas={vista.sinFormulario.map((fila) => ({ nombre: fila.nombre, motivo: MOTIVOS_SIN_FORMULARIO[fila.motivo] }))}
              />
            </>
          )}
        </div>
      )}
    </Modal>
  );
}

/** Quien se queda fuera, agrupado por motivo y con nombres detras de un clic. */
function QuienesFuera({ titulo, ayuda, filas }: { titulo: string; ayuda: string; filas: { nombre: string | null; motivo: string }[] }) {
  const [abierto, setAbierto] = useState<string | null>(null);
  if (filas.length === 0) return null;
  const porMotivo = new Map<string, (string | null)[]>();
  for (const fila of filas) porMotivo.set(fila.motivo, [...(porMotivo.get(fila.motivo) ?? []), fila.nombre]);

  return (
    <div className="rounded-xl bg-warn-soft px-4 py-3">
      <p className="text-sm font-semibold text-warn">
        {titulo}: {filas.length}
      </p>
      <ul className="mt-2 space-y-1">
        {[...porMotivo.entries()].map(([motivo, nombres]) => (
          <li key={motivo}>
            <button
              type="button"
              aria-expanded={abierto === motivo}
              onClick={() => setAbierto(abierto === motivo ? null : motivo)}
              className="focus-ring flex items-center gap-1.5 rounded text-left text-sm text-ink-700"
            >
              {abierto === motivo ? <ChevronDown className="h-4 w-4" aria-hidden="true" /> : <ChevronRight className="h-4 w-4" aria-hidden="true" />}
              <span className="font-semibold tabular-nums">{nombres.length}</span> {motivo}
            </button>
            {abierto === motivo ? (
              <p className="ml-6 mt-1 text-xs leading-relaxed text-ink-700">
                {nombres.slice(0, 40).map((nombre) => nombre ?? 'Sin nombre').join(' · ')}
                {nombres.length > 40 ? ` y ${nombres.length - 40} más` : ''}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs leading-relaxed text-ink-700">{ayuda}</p>
    </div>
  );
}

/**
 * ASIGNAR UNA EVALUACION A MANO (2026-10-15).
 *
 * Para probar el recorrido con tres personas antes de lanzarlo a todos, para la excepcion de una
 * campaña real (quien entro despues de abrir) y para los pares y clientes del 360. Tres preguntas, en
 * el orden en que se piensan: a quien, quien califica y desde que perspectiva. El modelo, si no se
 * elige, es el que le toca por cargo o nivel.
 */
export function AsignarAMano({ ciclo, onCerrar, onAsignada }: { ciclo: Ciclo; onCerrar: () => void; onAsignada: () => void }) {
  const { showToast } = useToast();
  const [personas, setPersonas] = useState<PersonOption[]>([]);
  const [evaluado, setEvaluado] = useState<string | null>(null);
  const [evaluador, setEvaluador] = useState<string | null>(null);
  const [perspectiva, setPerspectiva] = useState<Perspectiva>('MANAGER');
  const [modelo, setModelo] = useState<string>('');
  const [guardando, setGuardando] = useState(false);
  const [hechas, setHechas] = useState(0);

  useEffect(() => {
    void personasParaElegir()
      .then(setPersonas)
      .catch(() => undefined);
  }, []);

  const esAuto = perspectiva === 'SELF';
  const listo = Boolean(evaluado) && (esAuto || (Boolean(evaluador) && evaluador !== evaluado));

  const asignar = async () => {
    if (!evaluado) return;
    setGuardando(true);
    try {
      await asignarAMano(ciclo.id, {
        subjectUserId: evaluado,
        evaluatorUserId: esAuto ? evaluado : (evaluador as string),
        reviewerRole: perspectiva,
        cycleFormId: modelo || null,
      });
      setHechas((cuantas) => cuantas + 1);
      showToast({ kind: 'success', title: 'Evaluación asignada', description: 'Ya le aparece a quien califica.' });
      // Se queda abierta para la siguiente: en una prueba se asignan varias seguidas.
      setEvaluador(null);
      onAsignada();
    } catch (error) {
      const codigo = error instanceof ApiError ? error.code : null;
      showToast({
        kind: 'danger',
        title: 'No se pudo asignar',
        description:
          codigo === 'ALREADY_ASSIGNED'
            ? 'Esa persona ya tiene esa evaluación con ese evaluador.'
            : codigo === 'NO_FORM_FOR_PERSON'
              ? 'Ningún modelo de la campaña cubre su cargo ni su nivel. Elige uno a mano.'
              : motivoDelError(error),
      });
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal
      open
      onOpenChange={(valor) => {
        if (!valor) onCerrar();
      }}
      icon={UserPlus}
      title="Asignar a mano"
      description={ciclo.name}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-ink-500">{hechas > 0 ? `${hechas} asignadas en esta ventana` : 'Se avisa a quien califica.'}</p>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onCerrar}>
              {hechas > 0 ? 'Terminar' : 'Cancelar'}
            </Button>
            <Button disabled={!listo} loading={guardando} onClick={() => void asignar()}>
              Asignar
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <Field htmlFor="a-evaluado" label="A quién se evalúa" required>
          <PersonPicker id="a-evaluado" people={personas} value={evaluado} onChange={setEvaluado} placeholder="Elige a la persona" />
        </Field>
        <Field htmlFor="a-perspectiva" label="Desde qué perspectiva" required>
          <Select id="a-perspectiva" value={perspectiva} onChange={(evento) => setPerspectiva(evento.target.value as Perspectiva)}>
            {(Object.keys(PERSPECTIVAS) as Perspectiva[]).map((clave) => (
              <option key={clave} value={clave}>
                {PERSPECTIVAS[clave].label} · {PERSPECTIVAS[clave].pregunta.toLowerCase()}
              </option>
            ))}
          </Select>
        </Field>
        {esAuto ? null : (
          <Field htmlFor="a-evaluador" label="Quién califica" required>
            <PersonPicker
              id="a-evaluador"
              people={personas.filter((persona) => persona.id !== evaluado)}
              value={evaluador}
              onChange={setEvaluador}
              placeholder="Elige a quien califica"
            />
          </Field>
        )}
        <Field htmlFor="a-modelo" label="Con qué modelo" hint="Sin elegir, el que le toca por su cargo o su nivel.">
          <Select id="a-modelo" value={modelo} onChange={(evento) => setModelo(evento.target.value)}>
            <option value="">El que le toca</option>
            {ciclo.forms.map((fila) => (
              <option key={fila.id} value={fila.id}>
                {fila.form.name}
              </option>
            ))}
          </Select>
        </Field>
        {PERSPECTIVAS[perspectiva].anonima ? (
          <p className="rounded-xl bg-paper px-3.5 py-2.5 text-xs leading-relaxed text-ink-700">
            La persona evaluada verá esta evaluación como anónima: sabrá que la escribió un {PERSPECTIVAS[perspectiva].label.toLowerCase()},
            no quién.
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
