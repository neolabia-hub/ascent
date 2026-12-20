'use client';

import {
  ArrowLeft, Award, BadgeCheck, BellRing, CalendarRange, ClipboardCheck, Eye, EyeOff, FileCheck2, Lock, Pencil, Plus,
  Layers, SlidersHorizontal, Target, Trash2,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState, Fragment } from 'react';
import { ApiError, motivoDelError } from '@/lib/api';
import { frasearUso, leerEnUso, type EnUso } from '@/lib/catalog-en-uso';
import { createCatalogRow, deleteCatalogRow, listCatalog, tiposConHistoria, updateCatalogRow, type CatalogRow } from '@/lib/admin-api';
import { listSurveys, type SurveyTemplate } from '@/lib/surveys-api';
import type { LucideIcon } from 'lucide-react';
import { Ayuda } from '@/components/ui/ayuda';
import { Button } from '@/components/ui/button';
import { cn } from '@/components/ui/cn';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Drawer } from '@/components/ui/drawer';
import { MesDia } from '@/components/ui/mes-dia';
import { Modal } from '@/components/ui/modal';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';

/**
 * TIPOS DE FORMACION: la clase de cada formacion y lo que esa clase exige (Decisiones #111 y #116).
 *
 * ─── ESTA PANTALLA REEMPLAZA A DOS ───
 *
 * Habia "Tipos de actividad" como un catalogo mas —crear, renombrar, borrar— y ademas esta, que
 * decia que exige cada tipo. **La misma tabla vista de dos maneras**, con dos nombres distintos
 * para la misma cosa, y ninguna completa: en el catalogo se podia renombrar pero no decir que
 * exige; aqui se podia decir que exige pero no renombrarlo.
 *
 * Ahora es una sola. Se llama "formacion" y no "actividad" porque es la palabra que usa el cliente
 * y la que aparece en el resto del producto.
 *
 * ─── POR QUE LAS REGLAS VIVEN AQUI Y NO EN CADA FORMACION ───
 *
 * La pregunta "¿esto lleva evaluacion? ¿lleva encuesta? ¿entrega constancia?" es por CLASE de
 * formacion, no por formacion: una pildora de tres minutos no acredita nada y una induccion si, y
 * eso no cambia entre las doscientas formaciones de una empresa —cambia entre sus seis tipos—.
 * Lo que hay que marcar doscientas veces se olvida, y el olvido se descubre en la auditoria.
 *
 * Cada formacion puede desviarse de su tipo desde su propia ficha. Aqui se pone el criterio.
 *
 * ─── ES POR EMPRESA ───
 *
 * `activity_types` tiene `tenant_id`: lo que decida Transprensa no toca a nadie mas.
 */

interface TipoConfig {
  requiresAssessment?: boolean;
  requiresSurvey?: boolean;
  issuesCertificate?: boolean;
  /** La acredita un tercero: la jornada pide entidad, numero y vencimiento (Decision #157). */
  tracksExternalCertificate?: boolean;
  /** Punto de partida de la eficacia. Cada formacion puede desviarse (Decision #118). */
  requiresEfficacy?: boolean;
  /** Se puede dar por cumplida con el papel de otro empleo (via C). Por defecto NO. */
  admiteConvalidacion?: boolean;
  /** CUAL encuesta usa este tipo. Se engancha sola al final al publicar (Decision #116). */
  surveyTemplateId?: string | null;
  isMicro?: boolean;
  /**
   * CADA CUANTO VUELVE. Las dos son excluyentes y con las dos puestas manda la fecha:
   * "cada año antes del 31 de marzo" (campaña) o "cada N meses desde que cada quien la hizo".
   */
  defaultAnnualDate?: string | null;
  defaultRecurrenceMonths?: number | null;
  /** Con `defaultRecurrenceMonths`: desde que la completo, o desde su fecha de INGRESO (2026-10-06). */
  defaultRecurrenceAnchor?: 'COMPLETED' | 'HIRE' | 'INDUCTION';
  /** Con cuantos dias de antelacion aparece cada ronda. Eran 60 fijos y no se veian. */
  defaultWindowDays?: number;
  /** Dias de gracia: el plazo cuando la fecha ya paso o cae encima. Eran 30 fijos en el codigo. */
  defaultGraceDays?: number;
  /** Que pasa si llega la ronda siguiente y no hizo la anterior (Decision #142). */
  defaultOnExpiry?: 'CIERRA' | 'ACUMULA' | 'ESPERA';
  /** No se le exige a quien entro hace menos de N meses. 0 = no se excluye a nadie. */
  exemptRecentHiresMonths?: number;
  /**
   * COMO SE CONVOCA por defecto (2026-10-01: se ve y se cambia aqui; antes solo existia en la semilla).
   * PERMANENT = disponible siempre: al publicar se abre sola una convocatoria permanente, y se vuelve
   * a abrir si la cierran. EVENT = sesion con fecha: la convocatoria la crea una persona.
   */
  defaultOfferingKind?: 'PERMANENT' | 'EVENT' | 'HYBRID';
  /** Formas de inscripcion que ofrece (#213). Sin dato: citacion y abierta si, voluntaria no. */
  permiteCitacion?: boolean;
  permiteInscripcionAbierta?: boolean;
  permiteVoluntaria?: boolean;
  /** El plazo de la regla automatica, en dias. `null` = 8 al ingresar, 30 a la plantilla. */
  defaultDueDays?: number | null;
  /** Quien decide a quien se le exige (2026-09-30: se puede cambiar aqui). Ver `aQuienSeExige`. */
  defaultAssignmentMode?: 'ON_HIRE' | 'BY_JOB_TITLE' | 'MANUAL';
  /** Con ON_HIRE: si alcanza solo a quien ingresa (8 dias desde el ingreso) o a toda la plantilla. */
  requiresBeforeHire?: boolean;
  /** Con que empieza «Se le exige» en Quienes, en los tipos por cargo o a mano. `null` = lo de siempre. */
  defaultTrigger?: 'ON_HIRE' | 'ON_JOIN' | null;
  /** Si puede ir dentro de un programa. `null` = si, salvo los del plan. */
  allowsPrograms?: boolean | null;
  [clave: string]: unknown;
}

interface TipoDeFormacion extends CatalogRow {
  config: TipoConfig;
  /** Tiene formaciones que ya obligaron a alguien o estan en un plan (lo manda el servidor). */
  conHistoria?: boolean;
}

/**
 * QUE CLASE DE OBLIGACION CREA CADA FORMA DE REPETIR (2026-09-05).
 *
 * Una palabra, no una explicacion. "Cada año en una fecha fija" y "cada N meses" se leen igual de
 * bien y crean cosas muy distintas: una hace que todos venzan el mismo dia —lo que el auditor
 * pregunta como "¿hicieron la de este año?"— y la otra le da a cada quien su aniversario, que es lo
 * que necesita una recertificacion por norma.
 */
const COMO_SE_REPITE: Record<string, string> = {
  NO: 'Se hace una vez y no vuelve.',
  ANUAL: 'CAMPAÑA: todos vencen el mismo día, sea cuando sea que la hicieran.',
  MESES: 'ANIVERSARIO: cada persona vence en su propia fecha, contada desde que la completó.',
  INGRESO: 'AUTOMÁTICA: quien ya cumplió los meses desde su ingreso la debe al publicar; los demás, al cumplirlos.',
  INDUCCION: 'AUTOMÁTICA: igual, pero los meses se cuentan desde que terminó su inducción de ingreso.',
};

/**
 * Las reglas, con lo que significa cada una de verdad y no con su nombre tecnico.
 *
 * `detalle` es el renglon que se lee siempre y tiene que caber en uno; `ayuda` es el desarrollo,
 * detras del icono de informacion. La regla la pidio el cliente el 2026-09-06 para toda la
 * aplicacion —*nada de textos largos a la vista*— y aqui pesa el doble: son cinco interruptores
 * seguidos, y con tres renglones cada uno el cajon deja de leerse de un vistazo.
 */
const REGLAS: ReadonlyArray<{
  clave:
    | 'requiresAssessment'
    | 'requiresSurvey'
    | 'issuesCertificate'
    | 'requiresEfficacy'
    | 'isMicro'
    | 'tracksExternalCertificate'
    | 'admiteConvalidacion';
  icono: LucideIcon;
  titulo: string;
  detalle: string;
  ayuda?: string;
}> = [
  {
    clave: 'requiresAssessment' as const,
    icono: FileCheck2,
    titulo: 'Se evalúa',
    // Se explica la CONSECUENCIA, no la regla: "exige evaluacion" deja pensando si es un capricho
    // del sistema; "sin nota no hay nada que ensenarle a un auditor" no se discute.
    detalle: 'No se puede publicar sin una evaluación. Sin nota no hay nada que enseñarle a un auditor.',
  },
  {
    clave: 'requiresSurvey' as const,
    icono: ClipboardCheck,
    titulo: 'Lleva encuesta',
    detalle: 'La encuesta elegida se agrega sola al final de cada formación de este tipo.',
  },
  {
    clave: 'issuesCertificate' as const,
    icono: Award,
    titulo: 'Entrega constancia',
    detalle: 'Al terminarla se emite el papel. Una píldora de tres minutos normalmente no acredita nada.',
  },
  {
    clave: 'requiresEfficacy' as const,
    icono: Target,
    titulo: 'Se mide la eficacia',
    /*
      APAGADA EN TODAS Y ES LO CORRECTO HOY (Decision #118). Transprensa no quiere que los jefes
      encuesten por ahora, y el interruptor existe para que la funcion no quede a medias: otro
      cliente la enciende y funciona, sin tocar codigo.

      Y es el PUNTO DE PARTIDA, no la decision final: cada formacion puede desviarse desde su
      ficha. Dentro del mismo tipo conviven alturas —donde importa si usa el arnes— y una
      actualizacion documental, donde preguntarle al jefe a los 30 dias no dice nada.
    */
    detalle: 'A los 30 días, el jefe del área responde si la persona aplica lo aprendido.',
    ayuda:
      'Es el punto de partida, no la decision final: cada formación puede desviarse desde su ficha. Dentro del mismo tipo conviven una de alturas —donde importa si usa el arnes— y una actualizacion documental, donde preguntarle al jefe a los 30 días no dice nada.',
  },
  /*
    «MICROAPRENDIZAJE», DICHO POR LO QUE HACE (2026-12-16). Existia en la configuracion sin pantalla y
    su nombre prometia mas de lo que hace: solo enciende los avisos de pildora (`pill-nudge.worker`).
    El repaso espaciado NO depende de esto: se alimenta de las preguntas falladas en cualquier
    evaluacion.
  */
  {
    clave: 'isMicro' as const,
    icono: BellRing,
    titulo: 'Recordarla en su horario',
    detalle: 'A quien la tiene pendiente y dejó de entrar se le recuerda a la hora en que suele estudiar, sin pasar el tope semanal de la empresa.',
    ayuda:
      'Es distinto del aviso de vencimiento: ese llega cuando se acerca el plazo; este recuerda antes, en su horario, a quien dejó de entrar, para crear el hábito. Conviene en lo corto y sin urgencia (píldoras, cápsulas). En una inducción o en lo que vence sobra: ya tiene sus avisos. Solo funciona si la empresa tiene activas las píldoras en sus ajustes.',
  },
  {
    clave: 'tracksExternalCertificate' as const,
    icono: BadgeCheck,
    titulo: 'Pide el certificado del tercero que la dicta',
    /*
      APAGADO EN SEIS DE LOS SIETE, y encendido solo en Recertificacion (Decision #157).

      Es la clase de formacion donde el papel NO lo emite la empresa: alturas, espacios confinados,
      montacargas, manipulacion de alimentos. La norma exige el certificado de un organismo
      acreditado y la empresa es RECEPTORA — lo que necesita saber es cuando vence.

      Se explica la consecuencia y no la regla, como los otros cuatro: lo que le importa a quien
      lee es que la fecha del papel gana, porque es la que va a mover su indicador.
    */
    /*
      ─── ES UN PUNTO DE PARTIDA, Y EL TEXTO TIENE QUE DECIRLO (2026-09-06) ───

      Lo cazo el cliente: *"desde el tipo solo activa pero no especificas una configuracion... la
      guia dice que viene desde el tipo pero no viene nada"*. Tenia razon en la queja y la respuesta
      no es quitar el interruptor: es que decia mas de lo que hace.

      Aqui NO se configura ningun certificado. Se dice que esta CLASE de formacion normalmente la
      acredita alguien de fuera, que es el valor con el que nacen sus formaciones — y cada una puede
      desviarse desde su ficha, que es donde se decide de verdad. Igual que "Entrega constancia".

      Y QUIEN lo expide no se dice ni aqui ni en la ficha: se dice en la CONVOCATORIA, porque cambia
      de una jornada a otra. La misma habilitacion la puede dictar la ARL en marzo y un centro de
      entrenamiento en septiembre.
    */
    // Corto a proposito: la fila del tipo tiene el mismo alto que las otras cuatro y el detalle
    // largo la partia en tres lineas. Lo que hace falta saber para decidir cabe en una frase; el
    // resto vive en la ficha, que es donde de verdad se elige.
    detalle: 'La certifica alguien de fuera (la ARL, un centro acreditado): en la lista se registra el número de su papel y su vigencia manda. Cada formación lo puede cambiar en su ficha.',
    ayuda:
      'Aquí no se configura ningún certificado: se dice que esta CLASE de formación normalmente la acredita alguien de fuera, y con ese valor nacen sus formaciones. QUIEN lo expide no se dice ni aquí ni en la ficha, sino en cada convocatoria: la misma habilitacion la puede dictar la ARL en marzo y un centro de entrenamiento en septiembre.',
  },
  {
    clave: 'admiteConvalidacion' as const,
    icono: FileCheck2,
    titulo: 'Acepta certificación previa de otra empresa',
    detalle: 'Quien llega ya certificado no la repite: se registra su papel y queda cumplida.',
    ayuda:
      'Solo tiene sentido cuando el papel es TRANSFERIBLE por norma —alturas, montacargas, espacios confinados—, donde la ley ya da por hecha la formación y repetirla es gastar dinero dos veces. Apagado significa que hay que hacerla AQUÍ aunque traiga papel, que es lo correcto en una inducción o en cualquier formación sobre procedimientos propios: ningún certificado ajeno enseña como se trabaja en esta empresa. Y aun encendido, aceptar cada papel concreto sigue siendo una decision de quien lo registra, con su motivo y su nombre.',
  },
];

export default function TiposDeFormacionPage() {
  const { showToast } = useToast();
  const [tipos, setTipos] = useState<TipoDeFormacion[] | null>(null);
  const [verDesactivados, setVerDesactivados] = useState(false);
  const [encuestas, setEncuestas] = useState<SurveyTemplate[]>([]);
  const [creando, setCreando] = useState(false);
  const [nuevo, setNuevo] = useState({ code: '', name: '' });
  /*
    EL BORRADO QUE NO SE PUEDE, CON SU MOTIVO Y CON SU SALIDA (2026-09-04).

    Esta pantalla tiene su propio borrado —no pasa por `CatalogManager`— y se habia quedado sin lo
    que aquel si hacia: leer el desglose del 409 y ofrecer desactivar. El cliente intento borrar un
    tipo que dejo un script de demo y solo vio 'Conflict Exception', que ademas invita a reintentar.

    Se guarda el tipo Y el motivo juntos porque la ventana los necesita a la vez: de que tipo se
    habla y que lo esta usando.
  */
  const [enUso, setEnUso] = useState<{ tipo: TipoDeFormacion; motivo: EnUso } | null>(null);

  useEffect(() => {
    void recargar();
    void listSurveys('SATISFACTION')
      .then((filas) => setEncuestas(filas.filter((f) => f.active)))
      .catch(() => setEncuestas([]));
  }, []);

  async function recargar() {
    // «Con historia» va aparte y no frena el listado: es una consulta mas pesada (#200).
    const [filas, conHistoria] = await Promise.all([
      listCatalog('activity-types').catch(() => [] as CatalogRow[]),
      tiposConHistoria().catch(() => null),
    ]);
    const historia = new Set(conHistoria ?? []);
    // Si la consulta falla, se trata como CON historia: la casilla queda bloqueada, que es lo seguro.
    setTipos(filas.map((fila) => ({ ...fila, conHistoria: conHistoria === null ? true : historia.has(fila.id) })) as TipoDeFormacion[]);
  }

  /** Guarda un cambio pintandolo antes de que responda el servidor, y lo devuelve si falla. */
  async function guardar(tipo: TipoDeFormacion, cambio: Partial<CatalogRow> & { config?: TipoConfig }) {
    setTipos((previos) => previos?.map((t) => (t.id === tipo.id ? ({ ...t, ...cambio } as TipoDeFormacion) : t)) ?? null);
    try {
      await updateCatalogRow('activity-types', tipo.id, cambio as Record<string, unknown>);
    } catch (error) {
      // Dejarlo movido seria decir que se guardo algo que no se guardo.
      setTipos((previos) => previos?.map((t) => (t.id === tipo.id ? tipo : t)) ?? null);
      showToast({ kind: 'danger', title: 'No se pudo guardar', description: motivoDelError(error) });
    }
  }

  async function crear() {
    if (!nuevo.code.trim() || !nuevo.name.trim()) return;
    try {
      await createCatalogRow('activity-types', {
        code: nuevo.code.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_'),
        name: nuevo.name.trim(),
        active: true,
        displayOrder: (tipos?.length ?? 0) + 1,
        colorHex: '#64748b',
        // Un tipo nuevo nace SIN exigir nada. Es la direccion segura: si naciera exigiendo
        // evaluacion, nadie podria publicar con el hasta descubrir por que.
        config: { requiresAssessment: false, requiresSurvey: false, issuesCertificate: false, requiresEfficacy: false },
      });
      setNuevo({ code: '', name: '' });
      setCreando(false);
      await recargar();
    } catch (error) {
      showToast({
        kind: 'danger',
        title: 'No se pudo crear',
        description: error instanceof ApiError ? error.message : undefined,
      });
    }
  }

  return (
    <div className="max-w-3xl">
      <Link href="/configuracion" className="focus-ring mb-4 inline-flex items-center gap-1 text-sm text-ink-500 hover:text-ink-700">
        <ArrowLeft size={14} />
        Configuración
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-[28px] font-semibold text-ink-900">Tipos de formación</h1>
          <p className="mt-1 text-sm leading-relaxed text-ink-500">
            Que exige y que entrega cada clase de formacion. Es el criterio de la empresa; cada formacion puede
            desviarse desde su propia ficha.
          </p>
        </div>
        {!creando ? (
          <Button variant="outline" onClick={() => setCreando(true)}>
            <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            Nuevo tipo
          </Button>
        ) : null}
      </div>

      {creando ? (
        <div className="card mt-5 p-4">
          <div className="grid gap-3 sm:grid-cols-[160px_1fr]">
            <Field htmlFor="t-code" label="Código" hint="No se puede cambiar después.">
              <Input
                id="t-code"
                value={nuevo.code}
                maxLength={40}
                placeholder="REFUERZO"
                onChange={(e) => setNuevo({ ...nuevo, code: e.target.value })}
              />
            </Field>
            <Field htmlFor="t-name" label="Nombre">
              <Input
                id="t-name"
                value={nuevo.name}
                maxLength={120}
                placeholder="Refuerzo operativo"
                onChange={(e) => setNuevo({ ...nuevo, name: e.target.value })}
              />
            </Field>
          </div>
          {/*
            EL CODIGO NO SE PUEDE CAMBIAR y hay que decirlo al crearlo, no despues: los snapshots
            historicos y la semilla referencian por codigo, asi que renombrarlo romperia el pasado.
          */}
          <div className="mt-3 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setCreando(false)}>
              Cancelar
            </Button>
            <Button onClick={() => void crear()} disabled={!nuevo.code.trim() || !nuevo.name.trim()} glow>
              Crear
            </Button>
          </div>
        </div>
      ) : null}

      <p className="mt-5 rounded-lg border border-line bg-paper px-3.5 py-3 text-sm leading-relaxed text-ink-700">
        Cambiar esto afecta a lo que se publique <strong>de aquí en adelante</strong>. Las versiones ya publicadas
        conservan lo que regia cuando se publicaron, y por eso una constancia emitida sigue explicandose.
      </p>

      <div className="mt-6 space-y-3">
        {tipos === null ? (
          <>
            <Skeleton className="h-44 w-full rounded-xl" />
            <Skeleton className="h-44 w-full rounded-xl" />
          </>
        ) : (
          /*
            LOS DESACTIVADOS, GUARDADOS (2026-12-20). Se listaban todos, solo mas claros: en dev eran
            407 desactivados debajo de 7 activos. Se ensenan los activos y, aparte, un boton con
            cuantos hay desactivados para quien necesite reactivar uno.
          */
          tipos.filter((tipo) => tipo.active || verDesactivados).map((tipo) => (
            <Tarjeta
              key={tipo.id}
              tipo={tipo}
              encuestas={encuestas}
              onGuardar={(cambio) => void guardar(tipo, cambio)}
              onBorrar={async () => {
                try {
                  await deleteCatalogRow('activity-types', tipo.id);
                  await recargar();
                } catch (error) {
                  // En uso: la ventana dice QUE lo usa y ofrece desactivarlo, que es lo que se
                  // queria hacer. Un toast rojo deja a quien administra donde empezo.
                  const motivo = leerEnUso(error);
                  if (motivo) {
                    setEnUso({ tipo, motivo });
                    return;
                  }
                  showToast({
                    kind: 'danger',
                    title: 'No se pudo eliminar',
                    description: error instanceof ApiError ? error.message : undefined,
                  });
                }
              }}
            />
          ))
        )}
        {tipos !== null && tipos.some((tipo) => !tipo.active) ? (
          <button
            type="button"
            onClick={() => setVerDesactivados((v) => !v)}
            className="focus-ring w-full rounded-xl border border-dashed border-line-strong px-4 py-3 text-sm font-medium text-ink-700 hover:bg-paper"
          >
            {verDesactivados
              ? 'Ocultar los desactivados'
              : `Ver los ${tipos.filter((tipo) => !tipo.active).length} desactivados`}
          </button>
        ) : null}
      </div>

      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <Link href="/configuracion/encuestas">
          <Button variant="outline">Disenar las encuestas</Button>
        </Link>
        <Link href="/configuracion/constancias">
          <Button variant="outline">Disenar la constancia</Button>
        </Link>
      </div>

      {/*
        NO SE PUEDE BORRAR: QUE LO USA Y QUE HACER EN SU LUGAR.

        La regla del servidor es correcta —lo que otras filas referencian no se borra— pero un 409
        pelado parece un fallo del sistema. Aqui se dice cuantas formaciones lo usan y se ofrece la
        unica salida que existe de verdad: desactivarlo, que lo saca de las listas de aqui en
        adelante y deja como esta lo que ya lo usaba.
      */}
      <Modal
        open={enUso !== null}
        onOpenChange={(abierto) => !abierto && setEnUso(null)}
        icon={Trash2}
        title="No se puede eliminar"
        description={enUso?.tipo.name}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setEnUso(null)}>
              Cerrar
            </Button>
            {enUso?.tipo.active ? (
              // Ofrecer desactivar lo que ya esta desactivado es ruido.
              <Button
                onClick={async () => {
                  const tipo = enUso.tipo;
                  setEnUso(null);
                  await guardar(tipo, { active: false });
                  await recargar();
                }}
              >
                <EyeOff size={15} />
                Desactivar el tipo
              </Button>
            ) : null}
          </div>
        }
      >
        <div className="space-y-3 text-sm text-ink-700">
          <p>
            <span className="font-semibold">{enUso?.tipo.name}</span> lo usan{' '}
            <span className="font-semibold">{enUso ? frasearUso(enUso.motivo.usedBy) : ''}</span>. Borrarlo dejaria
            esos registros apuntando a un tipo que ya no existe, y por eso no se permite.
          </p>
          <p>
            {enUso?.tipo.active
              ? 'Al desactivarlo deja de ofrecerse al crear formaciones nuevas, y las que ya lo usan se quedan como estan. Es lo que se hace cuando un tipo deja de utilizarse.'
              : `Ya esta desactivado: no se ofrece para elegir y lo que ya lo usa se queda como esta. Para borrarlo del todo habria que cambiarles el tipo antes a esas ${enUso?.motivo.references ?? 0} formaciones.`}
          </p>
        </div>
      </Modal>
    </div>
  );
}

function Tarjeta({
  tipo,
  encuestas,
  onGuardar,
  onBorrar,
}: {
  tipo: TipoDeFormacion;
  encuestas: SurveyTemplate[];
  onGuardar: (cambio: Partial<CatalogRow> & { config?: TipoConfig }) => void;
  onBorrar: () => void;
}) {
  const [nombre, setNombre] = useState(tipo.name);
  /** El nombre se lee; solo se vuelve campo al pulsarlo. Ver la cabecera de la tarjeta. */
  const [editandoNombre, setEditandoNombre] = useState(false);

  const alternar = (clave: string, valor: boolean) => onGuardar({ config: { ...tipo.config, [clave]: valor } });

  /*
    COMO SE REPITE: una sola pregunta con tres respuestas, no dos campos que se contradicen.

    Por debajo son dos claves excluyentes —`defaultAnnualDate` y `defaultRecurrenceMonths`— y con
    las dos puestas manda la fecha. Ofrecerlas sueltas dejaria configurar un tipo que dice dos cosas
    a la vez y del que solo una es verdad, asi que al elegir una se limpia la otra.
  */
  const [configurando, setConfigurando] = useState(false);
  const modoRepite = tipo.config.defaultAnnualDate
    ? 'ANUAL'
    : tipo.config.defaultRecurrenceMonths
      ? tipo.config.defaultRecurrenceAnchor === 'HIRE' ? 'INGRESO' : tipo.config.defaultRecurrenceAnchor === 'INDUCTION' ? 'INDUCCION' : 'MESES'
      : 'NO';
  /** Vuelve por aniversario de la persona: de su ingreso o de su induccion. */
  const porAniversario = modoRepite === 'INGRESO' || modoRepite === 'INDUCCION';
  const cambiarRepeticion = (modo: string) => {
    if (modo === modoRepite) return;
    if (modo === 'NO') {
      onGuardar({ config: { ...tipo.config, defaultAnnualDate: null, defaultRecurrenceMonths: null } });
      return;
    }
    if (modo === 'ANUAL') {
      onGuardar({
        config: { ...tipo.config, defaultAnnualDate: tipo.config.defaultAnnualDate ?? '03-31', defaultRecurrenceMonths: null },
      });
      return;
    }
    // Las dos de «cada N meses» comparten los meses; lo que cambia es desde donde se cuentan.
    onGuardar({
      config: {
        ...tipo.config,
        defaultRecurrenceMonths: tipo.config.defaultRecurrenceMonths ?? 12,
        defaultAnnualDate: null,
        defaultRecurrenceAnchor: modo === 'INGRESO' ? 'HIRE' : modo === 'INDUCCION' ? 'INDUCTION' : 'COMPLETED',
        // Por ingreso alcanza a toda la plantilla y a cada quien cuando le toca: «solo a quien
        // ingrese» dejaria fuera para siempre a la gente que ya esta.
        ...(modo === 'INGRESO' || modo === 'INDUCCION' ? { requiresBeforeHire: false } : {}),
      },
    });
  };

  return (
    <section className={cn('card p-5 transition-opacity', !tipo.active && 'opacity-60')}>
      <div className="group flex flex-wrap items-center gap-3">
        {/*
          EL COLOR identifica el tipo en las listas, en el indice del reproductor y en la biblioteca
          del aprendiz. Se cambia aqui porque es parte de que ES el tipo, no una preferencia suelta.

          REDONDO Y CON EL COLOR DENTRO (2026-09-04). Era el `input type="color"` crudo: un cuadrado
          gris del sistema con una franja de color dentro, que no se parece a nada del producto y ni
          siquiera se lee como pulsable. Ahora el circulo ES el color —que es como se ve luego en las
          listas— y el `input` va encima, transparente, para no perder el selector nativo ni el
          teclado. El lapiz aparece al pasar por encima: sin el, un circulo de color es un adorno.
        */}
        <span className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center">
          <span
            aria-hidden="true"
            className="h-10 w-10 rounded-full ring-1 ring-inset ring-black/10 transition-transform group-hover:scale-105"
            style={{ backgroundColor: tipo.colorHex ?? '#64748b' }}
          />
          <Pencil
            aria-hidden="true"
            className="pointer-events-none absolute h-4 w-4 text-white opacity-70 mix-blend-difference transition-opacity group-hover:opacity-100"
            strokeWidth={2}
          />
          <input
            type="color"
            aria-label={`Color de ${tipo.name}`}
            value={tipo.colorHex ?? '#64748b'}
            onChange={(e) => onGuardar({ colorHex: e.target.value })}
            className="focus-ring absolute inset-0 h-full w-full cursor-pointer rounded-full opacity-0"
          />
        </span>

        {/*
          EL NOMBRE SE LEE, Y SE EDITA AL PULSARLO (2026-09-04).

          Estaba SIEMPRE en un campo abierto: siete recuadros de formulario en una pantalla donde lo
          normal es leer los tipos, no renombrarlos. Un campo abierto tambien invita a escribir sin
          querer en el nombre de la clase de la que cuelga todo lo demas. Ahora es un titulo, y se
          convierte en campo al pulsarlo — lo mismo que hace el resto del producto con lo que se
          edita en sitio.
        */}
        {editandoNombre ? (
          <Input
            autoFocus
            aria-label={`Nombre de ${tipo.name}`}
            className="min-w-[180px] flex-1 font-display text-base font-semibold"
            value={nombre}
            maxLength={120}
            onChange={(e) => setNombre(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
              // Escape descarta: escribir encima de un nombre y no poder deshacerlo es peor que no
              // poder editarlo.
              if (e.key === 'Escape') {
                setNombre(tipo.name);
                setEditandoNombre(false);
              }
            }}
            // Se guarda al salir del campo y no en cada tecla: una peticion por letra tecleada.
            onBlur={() => {
              setEditandoNombre(false);
              if (nombre.trim() && nombre !== tipo.name) onGuardar({ name: nombre.trim() });
              else setNombre(tipo.name);
            }}
          />
        ) : (
          <button
            type="button"
            onClick={() => setEditandoNombre(true)}
            title="Pulsa para renombrar"
            className="focus-ring flex min-w-0 flex-1 items-center gap-2 rounded-md px-1 py-1 text-left"
          >
            <span className="truncate font-display text-base font-semibold text-ink-900">{tipo.name}</span>
            <Pencil
              className="h-3.5 w-3.5 shrink-0 text-ink-300 opacity-0 transition-opacity group-hover:opacity-100"
              strokeWidth={2}
              aria-hidden="true"
            />
          </button>
        )}

        {/*
          DESACTIVAR Y ELIMINAR SON DOS BOTONES, no uno (2026-09-04).

          Habia solo la papelera, y desactivar era algo que se descubria DENTRO del aviso de "no se
          puede eliminar": para apagar un tipo habia que pulsar Eliminar y leerse un error. El
          cliente lo dijo con esas palabras. Son dos decisiones distintas —una es reversible y la
          otra no— y merecen dos controles.

          El estado se lee en el propio boton: ojo tachado = "esta activo, pulsa para apagarlo";
          ojo abierto en la pastilla = "esta apagado, pulsa para encenderlo". La pastilla se queda
          porque sin ella un tipo desactivado se ve igual que uno activo.
        */}
        {!tipo.active ? (
          /*
            EL ICONO DICE LA ACCION; EL ROTULO, EL ESTADO (2026-09-04).

            Los dos estados llevaban el MISMO ojo tachado, asi que el icono no distinguia nada: en
            uno significaba "esto esta apagado" y en el otro "pulsa para apagarlo". Ahora el ojo
            ABIERTO solo sale donde la accion es encender, y el tachado solo donde es apagar. El
            rotulo "Desactivado" —y la tarjeta atenuada— dicen en cual de los dos se esta.
          */
          <button
            type="button"
            onClick={() => onGuardar({ active: true })}
            title="Este tipo no se ofrece al crear formaciones nuevas. Pulsa para volver a activarlo."
            className="focus-ring inline-flex shrink-0 items-center gap-1 rounded-full bg-warn-soft px-2.5 py-1 text-[11px] font-semibold text-warn transition-opacity hover:opacity-80"
          >
            <Eye className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
            Desactivado · activar
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onGuardar({ active: false })}
            aria-label={`Desactivar ${tipo.name}`}
            title="Deja de ofrecerse al crear formaciones nuevas. Las que ya lo usan se quedan como estan."
            className="focus-ring shrink-0 rounded-lg p-2 text-ink-500 transition-colors hover:text-ink-900"
          >
            <EyeOff className="h-4 w-4" strokeWidth={1.75} />
          </button>
        )}
        {tipo.isSystem ? (
          <span
            className="inline-flex shrink-0 items-center gap-1 rounded-full bg-paper px-2.5 py-1 text-[11px] font-semibold text-ink-500"
            title="Los tipos del sistema no se eliminan: el producto los referencia por código."
          >
            <Lock className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
            Del sistema
          </span>
        ) : (
          <button
            type="button"
            onClick={onBorrar}
            aria-label={`Eliminar ${tipo.name}`}
            title="Borra el tipo. Solo se puede si ninguna formación lo usa."
            className="focus-ring shrink-0 rounded-lg p-2 text-ink-500 transition-colors hover:text-danger"
          >
            <Trash2 className="h-4 w-4" strokeWidth={1.75} />
          </button>
        )}
      </div>

      {/*
        LA TARJETA SE LEE; LO QUE SE CONFIGURA VIVE EN UN CAJON (2026-09-04).

        Estaban las cuatro casillas con su explicacion, el selector de encuesta que aparece al
        encender una de ellas, y la linea de "cada cuanto vuelve" con su propio boton. Por tipo. Con
        siete tipos eran siete pantallas de alto de formulario para algo que se decide una vez y se
        queda años, y lo que uno viene a hacer aqui casi siempre es MIRAR que exige cada clase.

        Ahora la tarjeta dice en una linea lo que el tipo exige y entrega, y todo lo que se toca esta
        detras de "Configurar". Es la regla del sistema de diseno: si tiene campos, cajon; si es para
        leer, ventana (Decision #131). De paso desaparece el segundo boton: habia "Ajustar" para la
        repeticion y nada para las casillas, que estaban sueltas en la tarjeta.
      */}
      <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
        <p className="min-w-0 flex-1 text-sm leading-relaxed text-ink-500">{resumenDelTipo(tipo.config, encuestas)}</p>
        <Button variant="outline" size="sm" onClick={() => setConfigurando(true)}>
          <SlidersHorizontal size={15} />
          Configurar
        </Button>
      </div>

      <Drawer
        open={configurando}
        onOpenChange={setConfigurando}
        title="Configuración del tipo"
        description={tipo.name}
        footer={
          <div className="flex justify-end">
            <Button onClick={() => setConfigurando(false)}>Listo</Button>
          </div>
        }
      >
      {/*
        EN EL ORDEN EN QUE SE HACE UNA FORMACION (2026-12-16, pedido del cliente: «que se clasifique
        bien»): que lleva cada una, sus certificados de afuera, a quien se le exige y cada cuanto
        vuelve (la pestaña Quiénes), y como se convoca (la pestaña Convocatorias).
      */}
      <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-500">Qué lleva cada formación</p>
      <div className="mt-3 space-y-2.5">
        {REGLAS.map((regla) => {
          const marcada = tipo.config[regla.clave] === true;
          const Icono = regla.icono;
          return (
            <Fragment key={regla.clave}>
            {regla.clave === 'tracksExternalCertificate' ? (
              <p className="!mt-6 border-t border-line pt-5 text-xs font-semibold uppercase tracking-[0.08em] text-ink-500">
                Certificados de afuera
              </p>
            ) : null}
            <div key={regla.clave}>
              <div className="flex items-start gap-2">
              <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={marcada}
                  onChange={(e) => alternar(regla.clave, e.target.checked)}
                  className="mt-1 h-4 w-4 shrink-0 accent-[var(--brand-primary)]"
                />
                <Icono
                  className="mt-0.5 h-[18px] w-[18px] shrink-0"
                  strokeWidth={1.75}
                  aria-hidden="true"
                  style={{ color: marcada ? 'var(--brand-primary)' : 'var(--ink-300)' }}
                />
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-ink-900">{regla.titulo}</span>
                  <span className="block text-xs leading-relaxed text-ink-500">{regla.detalle}</span>
                </span>
              </label>
              {regla.ayuda ? (
                <span className="mt-0.5 shrink-0">
                  <Ayuda sobre={regla.titulo}>{regla.ayuda}</Ayuda>
                </span>
              ) : null}
              </div>
              {/*
                EL DESARROLLO, DETRAS DEL ICONO — y FUERA del <label> (2026-09-06).

                Dentro heredaria su comportamiento y pulsarlo encenderia ademas el interruptor: se
                pediria una explicacion y se cambiaria la configuracion del tipo. Va en una fila
                aparte, sangrada hasta debajo del texto, para que se lea como parte de esta regla y
                no de la siguiente.
              */}

              {/*
                CUAL encuesta, justo debajo de la casilla que la enciende. Aparte seria una lista
                desplegable suelta que nadie relaciona con la regla de arriba.
              */}
              {regla.clave === 'requiresSurvey' && marcada ? (
                <div className="ml-10 mt-2">
                  {encuestas.length === 0 ? (
                    <p className="rounded-lg border border-warn/30 bg-warn-soft px-3 py-2 text-xs leading-relaxed text-ink-700">
                      No hay ninguna encuesta de satisfaccion activa.{' '}
                      <Link href="/configuracion/encuestas" className="focus-ring font-medium text-primary hover:underline">
                        Crea una
                      </Link>{' '}
                      o este tipo no se podra publicar.
                    </p>
                  ) : (
                    <Select
                      aria-label={`Encuesta de ${tipo.name}`}
                      className="max-w-sm"
                      value={tipo.config.surveyTemplateId ?? ''}
                      onChange={(e) => onGuardar({ config: { ...tipo.config, surveyTemplateId: e.target.value || null } })}
                    >
                      <option value="">Elegir encuesta...</option>
                      {encuestas.map((encuesta) => (
                        <option key={encuesta.id} value={encuesta.id}>
                          {encuesta.name}
                        </option>
                      ))}
                    </Select>
                  )}
                </div>
              ) : null}
            </div>
            </Fragment>
          );
        })}
      </div>
      {/*
        PLAN ANUAL Y PROGRAMAS (2026-12-16, #200): en que AGRUPACION puede entrar una formacion de
        este tipo. Las dos se excluyen —lo del plan nunca va en un programa— y por eso van juntas.
        «Cuenta para el plan anual» no tenia pantalla: otra empresa no podia crear su propio tipo
        del plan. Se decide el tipo por esta casilla y no por su nombre, asi que una empresa puede
        tener varios («Plan SST», «Plan PESV») con el nombre que quiera.
      */}
      <div className="mt-6 border-t border-line pt-5">
        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-500">Plan anual y programas</p>
        <div className="mt-3 space-y-3">
          <div className="flex items-start gap-2">
            <label
              className={cn(
                'flex min-w-0 flex-1 items-start gap-3',
                tipo.conHistoria === true ? 'cursor-not-allowed opacity-70' : 'cursor-pointer',
              )}
            >
              <input
                type="checkbox"
                checked={tipo.config.participatesInPlan === true}
                disabled={tipo.conHistoria === true}
                onChange={(e) => alternar('participatesInPlan', e.target.checked)}
                className="mt-1 h-4 w-4 shrink-0 accent-[var(--brand-primary)]"
              />
              <CalendarRange
                className="mt-0.5 h-[18px] w-[18px] shrink-0"
                strokeWidth={1.75}
                aria-hidden="true"
                style={{ color: tipo.config.participatesInPlan === true ? 'var(--brand-primary)' : 'var(--ink-300)' }}
              />
              <span className="min-w-0">
                <span className="block text-sm font-medium text-ink-900">Cuenta para el plan anual</span>
                <span className="block text-xs leading-relaxed text-ink-500">
                  {tipo.conHistoria === true
                    ? 'Sus formaciones ya obligaron a personas: no se puede cambiar. Si necesitas lo contrario, crea otro tipo.'
                    : 'Programar una jornada la pone sola en el plan de su año, en su mes; las obligaciones nacen al aprobar el plan y no se repite.'}
                </span>
              </span>
            </label>
            <span className="mt-0.5 shrink-0">
              <Ayuda sobre="Cuenta para el plan anual">
                Varios tipos pueden contar para el plan, con el nombre que quiera la empresa: «Capacitación SST», «Capacitación PESV». Todos van al mismo plan anual —hay uno por año— y se ven por proceso para cada auditor. Lo que decide que es del plan es esta casilla, no el nombre. Se puede cambiar mientras ninguna formación del tipo haya obligado a alguien.
              </Ayuda>
            </span>
          </div>
          {/*
            ¿PUEDE IR DENTRO DE UN PROGRAMA? (2026-12-14). Lo decide el tipo; los del plan nunca, y
            ahi no se ofrece la casilla: se dice por que. Sin ella, la ficha no pregunta «¿es parte de
            un programa?» y el programa no la ofrece. Ver `admitePrograma`.
          */}
          {tipo.config.participatesInPlan ? (
            <p className="rounded-lg bg-paper px-3 py-2 text-sm text-ink-500">
              No va dentro de un programa: una capacitación del plan cuelga del plan anual, que es quien la programa y la mide.
            </p>
          ) : (
            <label className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 shrink-0 accent-[var(--brand-primary)]"
                checked={tipo.config.allowsPrograms ?? true}
                onChange={(e) => onGuardar({ config: { ...tipo.config, allowsPrograms: e.target.checked } })}
              />
              <Layers
                className="mt-0.5 h-[18px] w-[18px] shrink-0"
                strokeWidth={1.75}
                aria-hidden="true"
                style={{ color: (tipo.config.allowsPrograms ?? true) ? 'var(--brand-primary)' : 'var(--ink-300)' }}
              />
              <span className="min-w-0">
                <span className="block text-sm font-medium text-ink-900">Puede formar parte de un programa</span>
                <span className="block text-xs leading-relaxed text-ink-500">
                  Si no, su ficha no pregunta si es parte de un programa y no se ofrece al armar uno.
                </span>
              </span>
            </label>
          )}
        </div>
      </div>

      {/*
        CADA CUANTO VUELVE, Y QUE PASA SI NO LA HIZO (2026-09-04).

        Vivia solo en la semilla, y la consecuencia era doble: la reinduccion decia "cada año antes
        del 31 de marzo" y esa fecha no se podia cambiar desde ninguna pantalla, y un cliente que NO
        trabaje por campana —que los hay: "cada 12 meses desde que cada quien la hizo"— no tenia
        forma de decirlo sin tocar la base.

        Va aqui y no en cada formacion porque es politica de EMPRESA: si cada reinduccion eligiera su
        propia fecha no habria "la reinduccion de 2026" que ensenarle a un auditor. Una formacion
        suelta puede apartarse en Quiénes -> Ajustar, y ahi queda con su novedad.
      */}
      {/*
        PLEGADO, Y DICIENDO LO QUE HACE (2026-09-04).

        Tres campos desplegados en cada una de las siete tarjetas eran cuatro pantallas de alto de
        controles que casi nunca se tocan: la repeticion se decide una vez y se queda años. Y los
        cuatro tipos que NO se repiten ensenaban un desplegable en "No se repite" para no decir
        nada.

        Ahora la tarjeta dice en una linea lo que hace —"Cada año antes del 31 de marzo · si no la
        hizo, se cierra y nace la nueva"— y los campos salen al pulsar Ajustar. Es lo mismo que hace
        la encuesta debajo de su casilla: se enseña la decision, no el formulario.
      */}
      {/*
        A QUIEN SE LE EXIGE (2026-09-30).

        Lo decidia el tipo desde la semilla y no se podia ver ni cambiar en ninguna pantalla —la
        misma historia que la repeticion antes del 2026-09-04—. El cliente pregunto si la induccion
        debia asignarse sola o dejarlo a quien la crea, y la respuesta es que eso es politica de cada
        empresa: aqui se dice.

        Dos preguntas y no una, porque «se exige sola» tiene dos formas muy distintas: la induccion
        de INGRESO (solo a quien entra, antes de su primer dia: la gente que ya esta no esta
        ingresando) y la obligacion de TODA la plantilla (la reinduccion). Confundirlas es obligar a
        mil personas o a ninguna.

        Rige para lo que se publique DESDE AHORA: la regla de una formacion ya publicada se creo con la
        politica de entonces y no se reescribe por la espalda. Para cambiarla, esta Quiénes -> Ajustar.
      */}
      <div className="mt-6 border-t border-line pt-5">
        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-500">A quién se le exige</p>
        <div className="mt-3 space-y-2.5">
          {tipo.config.participatesInPlan === true ? (
            <p className="rounded-lg bg-paper px-3 py-2 text-sm text-ink-500">
              La elige quien crea la formación, en Quiénes. Las obligaciones nacen al aprobar el plan.
            </p>
          ) : (
          <Field
            htmlFor={`t-asigna-${tipo.id}`}
            label="Cómo se decide"
            hint={
              tipo.config.participatesInPlan === true
                ? 'En un tipo del plan la obligación nace al aprobar el plan: en Quiénes solo se elige a quiénes.'
                : 'Cada formación lo puede ajustar en su pestaña Quiénes.'
            }
          >
            <Select
              id={`t-asigna-${tipo.id}`}
              disabled={tipo.config.participatesInPlan === true}
              value={tipo.config.defaultAssignmentMode ?? 'MANUAL'}
              onChange={(e) =>
                onGuardar({
                  config: {
                    ...tipo.config,
                    defaultAssignmentMode: e.target.value as NonNullable<TipoConfig['defaultAssignmentMode']>,
                  },
                })
              }
            >
              <option value="ON_HIRE">Sola al publicar: a toda la empresa</option>
              <option value="BY_JOB_TITLE">Por cargo: la matriz de cargos</option>
              <option value="MANUAL">La elige quien crea la formación, en Quiénes</option>
            </Select>
          </Field>
          )}

          {/*
            SOLO LO QUE DECIDE ALGO (2026-10-06, pedido del cliente: «no mostrar cosas que confundan»).
            Cuando vuelve por aniversario de ingreso no hay nada que elegir aqui: alcanza a toda la
            plantilla y a cada quien le aparece cuando le toca. Y el plazo en dias no se usa ni ahi ni
            en la campaña de fecha fija, donde la fecha la pone el calendario.
          */}
          {(tipo.config.defaultAssignmentMode ?? 'MANUAL') === 'ON_HIRE' && porAniversario ? (
            <p className="rounded-lg bg-paper px-3 py-2 text-sm text-ink-500">
              Alcanza a toda la plantilla: quien ya cumplió los meses la debe al publicar; los demás, al cumplirlos.
            </p>
          ) : null}
          {(tipo.config.defaultAssignmentMode ?? 'MANUAL') === 'ON_HIRE' && !porAniversario ? (
            <Field
              htmlFor={`t-alcance-${tipo.id}`}
              label="Al publicar, a quién alcanza"
              hint={
                tipo.config.requiresBeforeHire
                  ? 'A la gente que ya está no se le exige. Se le puede dar a un grupo o a personas desde Quiénes.'
                  : 'Se le exige a todas las personas activas en cuanto se publica.'
              }
            >
              <Select
                id={`t-alcance-${tipo.id}`}
                value={tipo.config.requiresBeforeHire ? 'INGRESO' : 'PLANTILLA'}
                onChange={(e) =>
                  onGuardar({ config: { ...tipo.config, requiresBeforeHire: e.target.value === 'INGRESO' } })
                }
              >
                <option value="INGRESO">Solo a quien ingrese, con plazo desde su fecha de ingreso</option>
                <option value="PLANTILLA">A toda la plantilla, con plazo desde que se publica</option>
              </Select>
            </Field>
          ) : null}
          {/*
            EL PLAZO, ELEGIBLE AQUI (2026-10-01, pedido del cliente). Era fijo: 8 al ingresar, 30 a
            la plantilla. Al ingresar el minimo es 1 dia: antes o el mismo dia, a quien se crea la
            vispera de su ingreso le nace vencida.
          */}
          {(tipo.config.defaultAssignmentMode ?? 'MANUAL') === 'ON_HIRE' &&
          !porAniversario &&
          !(modoRepite === 'ANUAL' && !tipo.config.requiresBeforeHire) ? (
            <Field
              htmlFor={`t-plazo-${tipo.id}`}
              label={tipo.config.requiresBeforeHire ? 'Días después de su fecha de ingreso' : 'Días de plazo desde que se publica'}
              hint={
                tipo.config.requiresBeforeHire
                  ? 'Mínimo 1. Por defecto 8. Rige para lo que se publique desde ahora.'
                  : 'Por defecto 30. Rige para lo que se publique desde ahora.'
              }
            >
              <Input
                id={`t-plazo-${tipo.id}`}
                type="number"
                min={1}
                max={365}
                defaultValue={plazoDelTipo(tipo.config)}
                key={`${tipo.id}-${plazoDelTipo(tipo.config)}-${tipo.config.requiresBeforeHire ? 'i' : 'p'}`}
                onBlur={(e) => {
                  const dias = Math.round(Number(e.target.value));
                  if (!Number.isFinite(dias) || dias < 1 || dias > 365 || dias === plazoDelTipo(tipo.config)) return;
                  onGuardar({ config: { ...tipo.config, defaultDueDays: dias } });
                }}
              />
            </Field>
          ) : null}
          {/*
            «SE LE EXIGE», POR DEFECTO (2026-12-14). En los tipos donde lo decide una persona —por
            cargo o a mano— la pestaña Quienes pregunta si se exige al ingresar o desde ahora, y cada
            formacion lo puede cambiar alli. Esto es con que empieza marcada. No sale en la
            capacitacion del plan: ahi la fecha la pone el mes del plan.
          */}
          {(tipo.config.defaultAssignmentMode ?? 'MANUAL') !== 'ON_HIRE' && !tipo.config.participatesInPlan ? (
            <>
              <Field
                htmlFor={`t-exige-${tipo.id}`}
                label="Desde cuándo cuenta el plazo, por defecto"
                hint="Cada formación lo puede cambiar en su pestaña Quiénes."
                ayuda="Desde la fecha de ingreso: el plazo se cuenta desde que cada persona entró a la empresa, así que a quien lleva años se le dan los días de gracia. Desde que se le exige: el plazo se cuenta desde el día en que se le exige a cada quien. Es solo con qué empieza la pestaña Quiénes; lo que ya está exigido no cambia."
              >
                <Select
                  id={`t-exige-${tipo.id}`}
                  value={tipo.config.defaultTrigger ?? (tipo.config.requiresBeforeHire ? 'ON_HIRE' : 'ON_JOIN')}
                  onChange={(e) =>
                    onGuardar({ config: { ...tipo.config, defaultTrigger: e.target.value === 'ON_HIRE' ? 'ON_HIRE' : 'ON_JOIN' } })
                  }
                >
                  <option value="ON_HIRE">Desde la fecha de ingreso de cada persona</option>
                  <option value="ON_JOIN">Desde que se le exige</option>
                </Select>
              </Field>
              <Field
                htmlFor={`t-plazo-m-${tipo.id}`}
                label="Días de plazo, por defecto"
                hint="Mínimo 1. Cada formación lo puede cambiar."
              >
                <Input
                  id={`t-plazo-m-${tipo.id}`}
                  type="number"
                  min={1}
                  max={365}
                  defaultValue={tipo.config.defaultDueDays ?? ''}
                  placeholder={(tipo.config.defaultTrigger ?? (tipo.config.requiresBeforeHire ? 'ON_HIRE' : 'ON_JOIN')) === 'ON_HIRE' ? '8' : '30'}
                  key={`${tipo.id}-m-${tipo.config.defaultDueDays ?? 'x'}`}
                  onBlur={(e) => {
                    const crudo = e.target.value.trim();
                    const dias = crudo === '' ? null : Math.round(Number(crudo));
                    if (dias !== null && (!Number.isFinite(dias) || dias < 1 || dias > 365)) return;
                    if (dias === (tipo.config.defaultDueDays ?? null)) return;
                    onGuardar({ config: { ...tipo.config, defaultDueDays: dias } });
                  }}
                />
              </Field>
            </>
          ) : null}
        </div>
      </div>

      <div className="mt-6 border-t border-line pt-5">
        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-500">Cada cuánto vuelve</p>
        {/*
          EN UN TIPO DEL PLAN NO SE REPITE (2026-12-16): el servidor ignora la repeticion de lo que
          cuenta para el plan, y ofrecerla dejaba elegir «cada 12 meses» sin que pasara nada. Se decide
          por la casilla «Cuenta para el plan anual», no por el nombre del tipo.
        */}
        {tipo.config.participatesInPlan === true ? (
          <p className="mt-2 rounded-lg bg-paper px-3 py-2 text-sm text-ink-500">
            No se repite: la del año siguiente se programa en el plan de ese año.
          </p>
        ) : (
        <>
        <p className="mb-3 mt-1 text-sm text-ink-700">{comoSeRepite(tipo.config)}</p>
        <div className="space-y-2.5">
          <Field htmlFor={`t-modo-${tipo.id}`} label="Cómo vuelve" hint={COMO_SE_REPITE[modoRepite]}>
            <Select
              id={`t-modo-${tipo.id}`}
              value={modoRepite}
              onChange={(e) => cambiarRepeticion(e.target.value)}
            >
              <option value="NO">No se repite</option>
              <option value="INGRESO">Cada N meses, desde la fecha de ingreso de cada persona</option>
              {tipo.config.requiresBeforeHire && (tipo.config.defaultAssignmentMode ?? 'MANUAL') === 'ON_HIRE' && modoRepite !== 'INDUCCION' ? null : (
                <option value="INDUCCION">Cada N meses, desde que terminó su inducción de ingreso</option>
              )}
              <option value="ANUAL">Cada año, antes de una fecha fija</option>
              <option value="MESES">Cada N meses, desde que cada quien hizo esta misma formación</option>
            </Select>
          </Field>

          {modoRepite === 'ANUAL' ? (
            <Field
              htmlFor={`t-fecha-${tipo.id}-mes`}
              label="Antes de qué fecha"
              hint="Todos vencen el mismo día: es una campaña, no un aniversario por persona."
            >
              {/*
                DOS LISTAS, NO UN CAMPO DE TEXTO (2026-09-04).

                Aqui se escribia "03-31" a mano, y el tenant acabo con la reinduccion en `09-31`.
                Septiembre tiene 30 dias: la fecha se desbordaba al mes siguiente en silencio y la
                campaña vencia el 1 de octubre mientras esta pantalla seguia diciendo 09-31.
                Con los dias saliendo del mes, el 31 de septiembre no existe para elegirlo.
              */}
              <MesDia
                idBase={`t-fecha-${tipo.id}`}
                value={tipo.config.defaultAnnualDate ?? '03-31'}
                onChange={(valor) => {
                  if (valor === tipo.config.defaultAnnualDate) return;
                  onGuardar({ config: { ...tipo.config, defaultAnnualDate: valor, defaultRecurrenceMonths: null } });
                }}
              />
            </Field>
          ) : null}

          {modoRepite === 'MESES' || porAniversario ? (
            <Field
              htmlFor={`t-meses-${tipo.id}`}
              label="Cada cuántos meses"
              hint={
                porAniversario
                  ? modoRepite === 'INDUCCION'
                    ? 'Se cuenta desde que terminó su inducción de ingreso: con 12, vence en cada aniversario.'
                    : 'Se cuenta desde la fecha de ingreso: con 12, vence en cada aniversario de ingreso.'
                  : 'Se cuenta desde que cada persona la completó, así que cada uno tiene su fecha.'
              }
              ayuda={
                porAniversario
                  ? 'Quien ya cumplió los meses la debe al publicar, con los días de gracia. Quien no, la recibe cuando se acerque la fecha, y después en cada aniversario. Si falta la fecha elegida se usa la otra (ingreso o inducción) y, si tampoco, la de entrada al grupo. Las novedades se asignan a mano desde Quiénes.'
                  : undefined
              }
            >
              <Input
                id={`t-meses-${tipo.id}`}
                type="number"
                min={1}
                defaultValue={tipo.config.defaultRecurrenceMonths ?? 12}
                onBlur={(e) => {
                  const meses = Number(e.target.value);
                  if (!Number.isInteger(meses) || meses < 1) return;
                  if (meses === tipo.config.defaultRecurrenceMonths) return;
                  onGuardar({ config: { ...tipo.config, defaultRecurrenceMonths: meses, defaultAnnualDate: null } });
                }}
              />
            </Field>
          ) : null}

          {/*
            LOS DIAS DE GRACIA, CONFIGURABLES (2026-10-06, pedido del cliente). Eran 30 fijos en el
            codigo. Por TIPO y no general: una reinduccion de media hora y una recertificacion de
            dos dias no se ponen al dia en el mismo plazo.
          */}
          {modoRepite !== 'NO' ? (
            <Field
              htmlFor={`t-gracia-${tipo.id}`}
              label="Días de gracia"
              hint="Plazo que se le da a quien, al exigírsela, ya tiene la fecha vencida o casi: por ejemplo, alguien que lleva años."
              ayuda="Ejemplo: se publica hoy y una persona ya cumplió sus 12 meses, o su fecha es dentro de 5 días. En vez de nacer vencida o con 5 días, se le dan estos días contados desde hoy. Rige para las reglas que se creen o se ajusten desde ahora."
            >
              <Input
                id={`t-gracia-${tipo.id}`}
                type="number"
                min={1}
                max={365}
                defaultValue={tipo.config.defaultGraceDays ?? 30}
                key={`${tipo.id}-gracia-${tipo.config.defaultGraceDays ?? 30}`}
                onBlur={(e) => {
                  const dias = Math.round(Number(e.target.value));
                  if (!Number.isFinite(dias) || dias < 1 || dias > 365) return;
                  if (dias === (tipo.config.defaultGraceDays ?? 30)) return;
                  onGuardar({ config: { ...tipo.config, defaultGraceDays: dias } });
                }}
              />
            </Field>
          ) : null}

          {/*
            LA ANTELACION, A LA VISTA (2026-10-06). Eran 60 dias fijos en el servidor: la del 31 de
            marzo aparecia el 30 de enero y ninguna pantalla lo decia. Lo pregunto el cliente.
          */}
          {modoRepite !== 'NO' ? (
            <Field
              htmlFor={`t-ventana-${tipo.id}`}
              label="Le aparece a la persona, días antes de vencer"
              hint="Rige para las reglas que se creen o se ajusten desde ahora."
            >
              <Input
                id={`t-ventana-${tipo.id}`}
                type="number"
                min={1}
                max={365}
                defaultValue={tipo.config.defaultWindowDays ?? 60}
                key={`${tipo.id}-ventana-${tipo.config.defaultWindowDays ?? 60}`}
                onBlur={(e) => {
                  const dias = Math.round(Number(e.target.value));
                  if (!Number.isFinite(dias) || dias < 1 || dias > 365) return;
                  if (dias === (tipo.config.defaultWindowDays ?? 60)) return;
                  onGuardar({ config: { ...tipo.config, defaultWindowDays: dias } });
                }}
              />
            </Field>
          ) : null}

          {/*
            SOLO TIENE SENTIDO SI VUELVE. Sin repeticion no hay "ronda siguiente" de la que
            preguntarse nada, y ensenarlo invita a configurar algo que no se va a usar.
          */}
          {modoRepite !== 'NO' ? (
            <Field
              htmlFor={`t-vencer-${tipo.id}`}
              label="Si llega la siguiente y no hizo la anterior"
              hint={
                (tipo.config.defaultOnExpiry ?? 'ESPERA') === 'ESPERA'
                  ? 'Ojo: quien nunca la hace deja de contar en los años siguientes, y la cobertura sale mejor de lo que es.'
                  : undefined
              }
            >
              <Select
                id={`t-vencer-${tipo.id}`}
                value={tipo.config.defaultOnExpiry ?? 'ESPERA'}
                onChange={(e) =>
                  onGuardar({
                    config: { ...tipo.config, defaultOnExpiry: e.target.value as TipoConfig['defaultOnExpiry'] },
                  })
                }
              >
                <option value="CIERRA">La anterior se cierra como no realizada y nace la nueva</option>
                <option value="ACUMULA">Nace la nueva y sigue debiendo la anterior</option>
                <option value="ESPERA">No nace la nueva hasta que haga la anterior</option>
              </Select>
            </Field>
          ) : null}

          {/*
            A QUIEN ACABA DE ENTRAR NO SE LE PIDE (2026-09-04).

            El motor ya lo respetaba desde esta mañana, pero el campo no estaba en ninguna pantalla:
            solo se podia poner en la semilla. El cliente pregunto "¿desde donde se configura?" y la
            respuesta honesta era "desde ningun sitio". Una opcion que existe y no se puede tocar es
            una opcion que no existe.

            Solo tiene sentido si la formacion VUELVE: sin ciclo no hay "dentro del ciclo".
          */}
          {modoRepite !== 'NO' && !porAniversario ? (
            <Field
              htmlFor={`t-recien-${tipo.id}`}
              label="No se le exige a quien entró hace menos de"
              hint="Su inducción es su actualización de ese año. En cero, se le exige a todo el mundo."
            >
              <Select
                id={`t-recien-${tipo.id}`}
                value={String(tipo.config.exemptRecentHiresMonths ?? 0)}
                onChange={(e) =>
                  onGuardar({
                    config: { ...tipo.config, exemptRecentHiresMonths: Number(e.target.value) },
                  })
                }
              >
                <option value="0">No excluir a nadie</option>
                <option value="3">3 meses</option>
                <option value="6">6 meses</option>
                <option value="9">9 meses</option>
                <option value="12">12 meses</option>
              </Select>
            </Field>
          ) : null}
        </div>
        </>
        )}
      </div>

      {/*
        COMO SE CONVOCA (2026-10-01). Existia en la configuracion y decidia algo importante —si al
        publicar se abre sola una convocatoria— pero no se veia en ninguna pantalla. El cliente
        preguntaba «¿donde dice que es disponible siempre?» y no habia donde.
      */}
      <div className="mt-6 border-t border-line pt-5">
        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-500">Cómo se convoca</p>
        <div className="mt-3">
          <Field
            htmlFor={`t-convoca-${tipo.id}`}
            label="Por defecto"
            hint={
              porAniversario && (tipo.config.defaultOfferingKind ?? 'PERMANENT') !== 'PERMANENT'
                ? 'Con la vuelta automática conviene «Disponible: sin sesión»: cada persona la hace cuando le aparece.'
                : (tipo.config.defaultOfferingKind ?? 'PERMANENT') === 'PERMANENT'
                ? 'La convocatoria se crea sola al publicar el contenido. Cada formación puede agregar además una jornada con fecha.'
                : 'Alguien programa cada jornada: fecha, lugar, quién la dicta y cupo. Si es citación o inscripción abierta se elige en cada una.'
            }
          >
            {/*
              DOS OPCIONES Y NO TRES (2026-12-16). «Jornada con fecha y abierta» (HYBRID) era la tercera;
              desde el 2026-12-14 citación o inscripción abierta se decide en CADA jornada, no en el tipo.
              Un tipo que ya la tenga guardada se ve como «Jornada con fecha» y su dato no se toca.
            */}
            <Select
              id={`t-convoca-${tipo.id}`}
              value={(tipo.config.defaultOfferingKind ?? 'PERMANENT') === 'PERMANENT' ? 'PERMANENT' : 'EVENT'}
              onChange={(e) =>
                onGuardar({
                  config: { ...tipo.config, defaultOfferingKind: e.target.value as 'PERMANENT' | 'EVENT' | 'HYBRID' },
                })
              }
            >
              <option value="PERMANENT">Disponible: sin sesión (se crea sola al publicar)</option>
              <option value="EVENT">Jornada con fecha (la programa una persona)</option>
            </Select>
          </Field>
          {/*
            QUE FORMAS DE INSCRIPCION OFRECE (2026-12-20, #213): cada empresa usa las suyas, y la jornada
            solo ofrece las encendidas —en el formulario y en la guia del icono—. Al menos una de las
            dos primeras queda encendida: sin ninguna no habria forma de convocar.
          */}
          <p className="mt-4 text-[13px] font-medium text-ink-900">Formas de inscripción que se ofrecen</p>
          {/*
            En un tipo «sin sesión» la convocatoria en linea no tiene inscripcion: estas formas solo
            aplican a las jornadas con fecha que se le agreguen. Se dice para que nadie crea que
            cambiarlas toca la convocatoria en linea (2026-12-20).
          */}
          {(tipo.config.defaultOfferingKind ?? 'PERMANENT') === 'PERMANENT' ? (
            <p className="mt-0.5 text-xs text-ink-500">
              Solo para las jornadas con fecha que se agreguen. La convocatoria en línea no cambia.
            </p>
          ) : null}
          <div className="mt-2 space-y-2 text-sm text-ink-700">
            <label className="flex cursor-pointer items-start gap-2">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 accent-[var(--brand-primary)]"
                checked={tipo.config.permiteCitacion ?? true}
                disabled={(tipo.config.permiteCitacion ?? true) && !(tipo.config.permiteInscripcionAbierta ?? true)}
                onChange={(e) => alternar('permiteCitacion', e.target.checked)}
              />
              <span>
                <span className="font-medium text-ink-900">Citación</span>: se cita a quienes la deben.
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-2">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 accent-[var(--brand-primary)]"
                checked={tipo.config.permiteInscripcionAbierta ?? true}
                disabled={(tipo.config.permiteInscripcionAbierta ?? true) && !(tipo.config.permiteCitacion ?? true)}
                onChange={(e) => alternar('permiteInscripcionAbierta', e.target.checked)}
              />
              <span>
                <span className="font-medium text-ink-900">Inscripción abierta</span>: cada uno se apunta, en una o varias jornadas.
              </span>
            </label>
            {tipo.config.participatesInPlan ? (
              <label className="flex cursor-pointer items-start gap-2">
                <input
                  type="checkbox"
                  className="mt-1 h-4 w-4 accent-[var(--brand-primary)]"
                  checked={tipo.config.permiteVoluntaria ?? false}
                  onChange={(e) => alternar('permiteVoluntaria', e.target.checked)}
                />
                <span>
                  <span className="font-medium text-ink-900">Voluntaria</span>: nadie la debe; va quien quiera y se mide contra cuántas
                  personas se esperan. Para charlas opcionales, como las de la ARL.
                </span>
              </label>
            ) : null}
          </div>
        </div>
      </div>
      </Drawer>
    </section>
  );
}

/**
 * LO QUE EXIGE Y ENTREGA EL TIPO, en una linea que se lee de un vistazo.
 *
 * Es lo que sustituye a las cuatro casillas desplegadas en la tarjeta. Se nombra la CONSECUENCIA y
 * no la clave —"Entrega constancia", no `issuesCertificate`— y la encuesta se dice con su nombre,
 * porque "lleva encuesta" sin decir cual obliga a abrir el cajon para saber si es la que toca.
 *
 * Un tipo que no exige nada tampoco se queda mudo: decirlo es informacion, y ademas es un aviso —un
 * tipo sin nada marcado se publica sin examen y no acredita nada—.
 */
function resumenDelTipo(config: TipoConfig, encuestas: SurveyTemplate[]): string {
  const partes: string[] = [];
  if (config.requiresAssessment) partes.push('Se evalúa');
  if (config.requiresSurvey) {
    const encuesta = encuestas.find((e) => e.id === config.surveyTemplateId);
    partes.push(encuesta ? `Lleva "${encuesta.name}"` : 'Lleva encuesta (sin elegir)');
  }
  if (config.issuesCertificate) partes.push('Entrega constancia');
  if (config.requiresEfficacy) partes.push('Se mide la eficacia');
  if (config.isMicro) partes.push('Se recuerda en su horario');
  if (partes.length === 0) partes.push('No exige nada: se publica sin evaluación y no acredita');
  return `${partes.join(' · ')} · ${aQuienSeExige(config)} · ${comoSeRepite(config)}`;
}

/**
 * LO QUE HACE LA REPETICION, en una linea.
 *
 * La tarjeta enseña la DECISION y no el formulario: "cada año antes del 31 de marzo · si no la
 * hizo, se cierra y nace la nueva" se lee de un vistazo, y tres desplegables en siete tarjetas no.
 */
function comoSeRepite(config: TipoConfig): string {
  const MESES = [
    'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
    'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
  ];
  if (config.defaultAnnualDate) {
    const [mes, dia] = config.defaultAnnualDate.split('-').map(Number);
    const cuando = MESES[(mes ?? 1) - 1] ? `${dia} de ${MESES[(mes ?? 1) - 1]}` : config.defaultAnnualDate;
    return `Cada año antes del ${cuando} · ${alVencer(config)}`;
  }
  if (config.defaultRecurrenceMonths && config.defaultRecurrenceAnchor === 'INDUCTION') {
    return `Cada ${config.defaultRecurrenceMonths} meses desde que terminó su inducción de ingreso · ${alVencer(config)}`;
  }
  if (config.defaultRecurrenceMonths && config.defaultRecurrenceAnchor === 'HIRE') {
    return `Cada ${config.defaultRecurrenceMonths} meses desde la fecha de ingreso de cada persona · ${alVencer(config)}`;
  }
  if (config.defaultRecurrenceMonths) {
    return `Cada ${config.defaultRecurrenceMonths} meses desde que cada quien la hizo · ${alVencer(config)}`;
  }
  return 'No se repite: se hace una vez.';
}

/** El plazo de la regla automatica: el elegido, o 8 al ingresar / 30 a la plantilla. */
function plazoDelTipo(config: TipoConfig): number {
  return config.defaultDueDays ?? (config.requiresBeforeHire ? 8 : 30);
}

/** A quien se le exige, en una linea: lo que la tarjeta dice sin abrir el cajon. */
function aQuienSeExige(config: TipoConfig): string {
  const modo = config.defaultAssignmentMode ?? 'MANUAL';
  if (modo === 'ON_HIRE' && !config.defaultAnnualDate && config.defaultRecurrenceMonths && (config.defaultRecurrenceAnchor === 'HIRE' || config.defaultRecurrenceAnchor === 'INDUCTION')) {
    return 'Se exige sola: a quien ya cumplió los meses, al publicar; a los demás, al cumplirlos';
  }
  if (modo === 'ON_HIRE') {
    return config.requiresBeforeHire
      ? `Se exige sola a quien ingrese, con ${plazoDelTipo(config)} días desde su ingreso`
      : 'Se exige sola a toda la plantilla al publicar';
  }
  if (modo === 'BY_JOB_TITLE') return 'Se exige a los cargos que la tengan en su matriz';
  return 'La decide quien la crea';
}

/** La segunda mitad de la frase: que pasa si llega la siguiente y no hizo la anterior. */
function alVencer(config: TipoConfig): string {
  const politica = config.defaultOnExpiry ?? 'ESPERA';
  if (politica === 'CIERRA') return 'si no la hizo, se cierra y nace la nueva';
  if (politica === 'ACUMULA') return 'si no la hizo, las debe las dos';
  return 'si no la hizo, la nueva no nace';
}
