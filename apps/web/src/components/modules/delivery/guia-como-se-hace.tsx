'use client';

import { CalendarDays, CalendarRange, Hand, Heart, Info, Laptop, Megaphone, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/components/ui/cn';
import { Modal } from '@/components/ui/modal';

/**
 * GUIA DE «COMO SE HACE» (2026-12-14, pedido del cliente: «visual e intuitiva»). A la izquierda las
 * cuatro situaciones, cada una con su icono; al elegir una, a la derecha el ejemplo COMPLETO paso a
 * paso: que se hace en el formulario, que ve la persona y que ve el administrador despues. Se abre
 * en la opcion que corresponde a lo que se esta llenando (`inicial`).
 */
export type ClaveDeCaso = 'CITACION' | 'ABIERTA' | 'VARIAS' | 'VOLUNTARIA' | 'SIN_SESION';

interface Caso {
  clave: ClaveDeCaso;
  icono: LucideIcon;
  grupo: 'Jornada con fecha' | 'Disponible: sin sesión';
  titulo: string;
  resumen: string;
  /** «Úsala cuando» (2026-12-20, pedido del cliente): la situación en una frase, para decidir rápido. */
  usala: string;
  ejemplo: string;
  enElFormulario: string[];
  laPersona: string[];
  elAdministrador: string[];
}

const CASOS: Caso[] = [
  {
    clave: 'CITACION',
    icono: Megaphone,
    grupo: 'Jornada con fecha',
    titulo: 'Citación: una jornada',
    resumen: 'Al publicar, se cita a quienes la deben hasta llenar el cupo. Ese día se toma la lista.',
    usala: 'Hay un día, una hora y un lugar, y el grupo cabe. Tú decides quién va; nadie tiene que elegir nada.',
    ejemplo: '«Cambio normativo PESV» para los 40 conductores, el 10 de marzo a las 8:00 en la Sala 1.',
    enElFormulario: [
      'Cómo se hace: «Jornada con fecha».',
      'Fecha 10/03, de 8:00 a 10:00, lugar Sala 1, quién la dicta, cupo 40.',
      'Cómo se inscribe la gente: «Citación».',
      'Pulsar «Crear y publicar».',
    ],
    laPersona: ['Recibe el aviso y ve en sus pendientes la fecha, la hora y el lugar a los que la citaron.'],
    elAdministrador: [
      'Ve 40 inscritos. El día de la jornada toma la lista con QR, firma o a mano, y la cierra.',
      'Quien faltó aparece en la jornada siguiente, en «No la cumplieron».',
    ],
  },
  {
    clave: 'ABIERTA',
    icono: Hand,
    grupo: 'Jornada con fecha',
    titulo: 'Inscripción abierta: una jornada',
    resumen: 'Nadie queda citado: quienes la deben se apuntan desde sus pendientes, hasta llenar el cupo.',
    usala: 'El grupo es más grande que el cupo y no quieres decidir tú quién va primero: entran los que se apunten. Todos la siguen debiendo.',
    ejemplo: '«Primeros auxilios»: 20 cupos para 80 personas que la deben. Entran los primeros 20 que puedan ir.',
    enElFormulario: [
      'Cómo se hace: «Jornada con fecha».',
      'Fecha, hora, lugar y cupo 20.',
      'Cómo se inscribe la gente: «Inscripción abierta».',
      'Pueden apuntarse hasta: el día de la jornada, o una fecha fija para saber antes cuántos van.',
      'Pulsar «Crear y publicar».',
    ],
    laPersona: ['En sus pendientes, el botón «Apuntarme»: ve la fecha, el lugar y los cupos que quedan, y se apunta.', 'Cuando se llenan los 20, deja de ofrecerse.'],
    elAdministrador: ['Ve cuántos se apuntaron. Los 60 restantes siguen debiéndola y salen en «Faltan por convocar» para la próxima jornada.'],
  },
  {
    clave: 'VARIAS',
    icono: CalendarRange,
    grupo: 'Jornada con fecha',
    titulo: 'Inscripción abierta: varias jornadas',
    resumen: 'La misma formación en varios días o turnos para la misma gente. Cada uno se apunta a una.',
    usala: 'El grupo no cabe en un solo turno, o trabaja en horarios distintos: cada uno elige el que le sirve. El plan cuenta a cada persona una vez.',
    ejemplo: '«Manejo defensivo» para 30 conductores: turno mañana, tarde y noche del 4 de noviembre.',
    enElFormulario: [
      'Cómo se hace: «Jornada con fecha». Se llena la primera completa: nombre «Turno mañana», fecha, hora, lugar, quién la dicta, cupo 10.',
      'Cómo se inscribe la gente: «Inscripción abierta».',
      'Al final, «+ Agregar otra jornada»: se abre una ventana con todo copiado. Se cambia el nombre a «Turno tarde» y la hora, y se guarda.',
      'Lo mismo para «Turno noche».',
      'Pulsar «Crear y publicar»: se crean y publican las tres.',
    ],
    laPersona: ['Ve «Elige tu jornada» con los tres turnos, el lugar y los cupos que quedan, y se apunta al que le permita su operación.'],
    elAdministrador: [
      'En la pestaña «Convocatorias» de la formación las ve agrupadas: cuántos se apuntaron y cuántos faltan por elegir.',
      'Arriba, «Cómo va esta formación» cuenta a cada persona una sola vez.',
    ],
  },
  {
    clave: 'VOLUNTARIA',
    icono: Heart,
    grupo: 'Jornada con fecha',
    titulo: 'Voluntaria (solo en el plan)',
    resumen: 'Nadie la debe. Quien quiera del grupo se apunta; se mide contra cuántas personas se esperan.',
    usala: 'Es opcional y no se espera que vaya todo el grupo: una charla de la ARL, una actividad de bienestar.',
    ejemplo: '«Pausas activas ARL» para toda la empresa, el 15 de abril; se esperan 30 personas.',
    enElFormulario: [
      'Cómo se hace: «Jornada con fecha». Fecha, hora, lugar y cupo.',
      'Para quiénes es esta jornada: el grupo, y «Voluntaria».',
      '¿Cuántas personas esperas?: 30.',
      'Publicar, y aprobar el plan.',
    ],
    laPersona: ['No la tiene en pendientes. La ve en Inicio, en «Puedes apuntarte», y pulsa «Apuntarme» si quiere ir.'],
    elAdministrador: ['La cobertura es asistentes ÷ 30. Quien no fue no queda incumplido: nunca la debió.'],
  },
  {
    clave: 'SIN_SESION',
    icono: Laptop,
    grupo: 'Disponible: sin sesión',
    titulo: 'Disponible: sin sesión',
    resumen: 'No hay día ni lugar. Se hace en la plataforma, en cualquier momento antes de su vencimiento.',
    usala: 'Se aprende sola, a su ritmo: un curso virtual, una inducción en línea, una píldora. No hay sesión en vivo.',
    ejemplo: '«Inducción corporativa SST» o una píldora de 5 minutos: cada persona la hace desde su celular.',
    enElFormulario: [
      'Cómo se hace: «Disponible: sin sesión».',
      'Si se quiere, «disponible desde / hasta». Nada más: sin fecha, lugar ni cupo.',
      'Pulsar «Crear y publicar». En la inducción general y las píldoras se abre sola al publicar el contenido.',
    ],
    laPersona: ['Ve la formación en sus pendientes con el botón «Empezar», y la hace cuando pueda.'],
    elAdministrador: ['En Seguimiento ve quién la empezó, quién la terminó y quién está por vencer.'],
  },
];

/**
 * SOLO LOS CASOS QUE SIRVEN AQUI (2026-12-20, pedido del cliente): `claves` dice cuales se ensenan
 * —sin «Voluntaria» si la jornada no es del plan o el tipo no la usa, sin «sin sesion» donde no se
 * ofrece—. Ensenar una opcion que no se puede elegir confunde mas de lo que explica.
 */
export function GuiaComoSeHace({ inicial, claves }: { inicial?: ClaveDeCaso; claves?: ClaveDeCaso[] }) {
  const casos = claves ? CASOS.filter((c) => claves.includes(c.clave)) : CASOS;
  const indiceDe = (clave?: ClaveDeCaso) => Math.max(0, casos.findIndex((c) => c.clave === clave));
  const [abierta, setAbierta] = useState(false);
  const [elegido, setElegido] = useState(indiceDe(inicial));
  const caso = casos[elegido] ?? casos[0]!;
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setElegido(indiceDe(inicial));
          setAbierta(true);
        }}
        className="focus-ring inline-flex h-6 w-6 items-center justify-center rounded-full text-ink-500 hover:bg-paper hover:text-ink-900"
        aria-label="Ver la guía de cómo se hace, con ejemplos paso a paso"
        title="¿Cuál elijo? Ver ejemplos"
      >
        <Info size={15} aria-hidden="true" />
      </button>
      <Modal
        open={abierta}
        onOpenChange={setAbierta}
        title="¿Cuál elijo?"
        description="Lo primero es si hay sesión: un día, una hora y un lugar, o una transmisión en vivo. Elige una opción para ver el ejemplo completo."
        icon={CalendarDays}
        size="lg"
      >
        <div className="grid gap-4 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
          <div role="tablist" aria-label="Opciones" className="space-y-3">
            {(['Jornada con fecha', 'Disponible: sin sesión'] as const).filter((grupo) => casos.some((c) => c.grupo === grupo)).map((grupo) => (
              <div key={grupo}>
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-500">{grupo}</p>
                <div className="space-y-1">
                  {casos.map((opcion, indice) =>
                    opcion.grupo === grupo ? (
                      <button
                        key={opcion.titulo}
                        type="button"
                        role="tab"
                        aria-selected={indice === elegido}
                        onClick={() => setElegido(indice)}
                        className={cn(
                          'focus-ring flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-sm transition-colors',
                          indice === elegido
                            ? 'border-[var(--brand-primary)] bg-[var(--brand-primary-soft)] text-ink-900'
                            : 'border-line bg-surface text-ink-700 hover:bg-paper',
                        )}
                      >
                        <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-surface text-[var(--brand-primary)]">
                          <opcion.icono size={15} aria-hidden="true" />
                        </span>
                        <span className="font-medium leading-tight">{opcion.titulo}</span>
                      </button>
                    ) : null,
                  )}
                </div>
              </div>
            ))}
          </div>

          <div role="tabpanel" className="space-y-3 rounded-xl border border-line bg-surface p-4">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]">
                <caso.icono size={18} aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-semibold text-ink-900">{caso.titulo}</p>
                <p className="text-xs text-ink-500">{caso.resumen}</p>
              </div>
            </div>
            <p className="rounded-md border border-[var(--brand-primary)] bg-[var(--brand-primary-soft)] px-3 py-2 text-sm text-ink-900">
              <span className="font-semibold">Úsala cuando: </span>
              {caso.usala}
            </p>
            <p className="rounded-md bg-paper px-3 py-2 text-sm text-ink-700">
              <span className="font-medium text-ink-900">Ejemplo: </span>
              {caso.ejemplo}
            </p>
            <Pasos titulo="1. En el formulario" pasos={caso.enElFormulario} numerados />
            <Pasos titulo="2. Lo que ve la persona" pasos={caso.laPersona} />
            <Pasos titulo="3. Lo que ve el administrador después" pasos={caso.elAdministrador} />
          </div>
        </div>
      </Modal>
    </>
  );
}

function Pasos({ titulo, pasos, numerados = false }: { titulo: string; pasos: string[]; numerados?: boolean }) {
  const Lista = numerados ? 'ol' : 'ul';
  return (
    <div>
      <p className="text-xs font-semibold text-ink-900">{titulo}</p>
      <Lista className={cn('mt-1 space-y-1 pl-5 text-sm text-ink-700', numerados ? 'list-decimal' : 'list-disc')}>
        {pasos.map((paso) => (
          <li key={paso}>{paso}</li>
        ))}
      </Lista>
    </div>
  );
}
