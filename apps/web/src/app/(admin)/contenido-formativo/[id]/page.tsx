'use client';

import { admitePrograma, seHaceEnLinea } from '@neo-pulse/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  FileText,
  Layers,
  Link2,
  Lock,
  Package,
  Pencil,
  Plus,
  Power,
  Presentation,
  Trash2,
  Users,
  Video,
} from 'lucide-react';
import { ApiError, me, motivoDelError } from '@/lib/api';
import {
  createNextVersion,
  discardDraft,
  getActivity,
  deleteActivity,
  eliminarFormacionDePrueba,
  getVersion,
  publishVersion,
  enviarARevision,
  aprobarRevision,
  devolverRevision,
  removeContent,
  reorderContents,
  type ActivityDetail,
  type ContentType,
  type MigrationPolicy,
  type VersionContent,
  type VersionDetail,
  updateActivity,
  uploadMedia,
} from '@/lib/catalog-api';
import { loQueExigeElTipo, quienDecide, readTypeConfig } from '@/lib/activity-type';
import {
  cambiarEnLinea,
  enrollOffering,
  getExigenciaAlPublicar,
  listActivityRequirements,
  listOfferings,
  publishOffering,
  type ExigenciaAlPublicar,
} from '@/lib/delivery-api';
import { exigenciaDelTipo, resumenDeLaExigencia } from '@/lib/exigencia';
import { Ayuda } from '@/components/ui/ayuda';
import { ActivityCover } from '@/components/modules/activity-cover';
import { ActivityPlanCard } from '@/components/modules/delivery/activity-plan-card';
import { ActivityAudienceTab } from '@/components/modules/authoring/activity-audience-tab';
import { ActivityInfoTab } from '@/components/modules/authoring/activity-info-tab';
import { ProgramasDeLaFormacion } from '@/components/modules/authoring/programas-de-la-formacion';
import { ActivityScheduleTab } from '@/components/modules/authoring/activity-schedule-tab';
import { AddContentDrawer } from '@/components/modules/authoring/add-content-drawer';
import { EditContentDrawer } from '@/components/modules/authoring/edit-content-drawer';
import { Button } from '@/components/ui/button';
import { cn } from '@/components/ui/cn';
import { ViewTabs } from '@/components/ui/view-tabs';
import { Drawer } from '@/components/ui/drawer';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusPill } from '@/components/ui/status-pill';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';

/**
 * LA FORMACION, EN UN SOLO SITIO.
 *
 * Antes esta pantalla solo mostraba la lista de contenidos, y todo lo demas vivia en modulos
 * sueltos: la ficha se llenaba a medias al crearla, las lecciones en "Lecciones", los examenes en
 * "Evaluaciones", la asignacion en "Asignaciones" y la fecha en "Convocatorias". Cinco sitios
 * para una sola cosa, y el autor tenia que acordarse de visitarlos todos.
 *
 * Ahora es una ficha con pestanas, que es como lo resuelven las plataformas del sector: el curso
 * es el contenedor y todo cuelga de el. El orden de las pestanas es el orden en que se hace el
 * trabajo: describir, armar, asignar, programar, publicar.
 */

const CONTENT_META: Record<ContentType, { label: string; icon: typeof FileText }> = {
  LESSON: { label: 'Lección en tarjetas', icon: Layers },
  VIDEO: { label: 'Video', icon: Video },
  PRESENTATION: { label: 'Presentacion', icon: Presentation },
  DOCUMENT: { label: 'Documento de apoyo', icon: FileText },
  ASSESSMENT: { label: 'Evaluación', icon: ClipboardCheck },
  SURVEY: { label: 'Encuesta', icon: ClipboardCheck },
  SCORM: { label: 'Paquete SCORM', icon: Package },
  LINK: { label: 'Enlace', icon: Link2 },
};

const MIGRATION_LABEL: Record<MigrationPolicy, { title: string; detail: string }> = {
  MOVE_NOT_STARTED: {
    title: 'Solo quiénes no han empezado pasan a la versión nueva',
    detail: 'Recomendado. Quien va a mitad termina con el contenido que ya conocia.',
  },
  FINISH_OLD: {
    title: 'Todos los inscritos terminan en la versión anterior',
    detail: 'La versión nueva solo aplica a inscripciones futuras.',
  },
  RESTART_NEW: {
    title: 'Quiénes van a mitad reinician en la versión nueva',
    detail: 'Uselo cuando el cambio es tan importante que lo anterior ya no sirve.',
  },
};

/**
 * La pestana se llama CONVOCATORIAS, igual que el modulo, y no "Programacion".
 *
 * Eran dos nombres para la misma cosa —lo que el glosario existe para evitar—: quien lee
 * "Programacion" aqui y "Convocatorias" en el menu se pregunta si son cosas distintas. La clave
 * interna se queda en 'programacion' a proposito: es la que viaja en `?tab=` y cambiarla
 * romperia los enlaces que ya existan.
 */
type TabKey = 'info' | 'contenido' | 'quienes' | 'programacion' | 'versiones';

const TABS: Array<{ key: TabKey; label: string; icon: typeof FileText }> = [
  { key: 'info', label: 'Ficha', icon: FileText },
  { key: 'contenido', label: 'Contenido', icon: Layers },
  { key: 'quienes', label: 'Quiénes', icon: Users },
  { key: 'programacion', label: 'Convocatorias', icon: CalendarDays },
  { key: 'versiones', label: 'Versiones', icon: Package },
];

/**
 * LO QUE FALTA PARA PUBLICAR, dicho ANTES de pulsar y nombrando cada pieza.
 *
 * El servidor ya validaba esto y devolvia hasta los titulos de los contenidos incompletos
 * (`items`), pero la pantalla los tiraba y mostraba una frase generica DESPUES de intentarlo. Con
 * siete piezas en una formacion, "hay contenidos sin material asignado" obliga a abrirlas una por
 * una para encontrar cual.
 *
 * Repite la regla del servidor a proposito (`isContentComplete` en `versioning.service.ts`): aqui
 * sirve para GUIAR, alli para DECIDIR. Si alguna vez discrepan, manda el servidor y el error
 * detallado sigue apareciendo igual.
 */
function loQueFaltaParaPublicar(contents: VersionContent[]): string[] {
  if (contents.length === 0) return ['Agrega al menos un contenido: una version vacia no se publica.'];

  const completo = (content: VersionContent): boolean => {
    const config = content.config as { externalUrl?: string; href?: string };
    switch (content.type) {
      case 'LESSON':
        return Boolean(content.lessonId);
      case 'VIDEO':
        return Boolean(content.contentPackageId) || Boolean(config.externalUrl);
      case 'PRESENTATION':
      case 'DOCUMENT':
      case 'SCORM':
        return Boolean(content.contentPackageId);
      case 'ASSESSMENT':
        return Boolean(content.assessmentId);
      case 'SURVEY':
        return Boolean(content.surveyTemplateId);
      case 'LINK':
        return Boolean(config.href);
      default:
        return false;
    }
  };

  return contents
    .filter((content) => !completo(content))
    .map((content) => `"${content.title}" no tiene su material asignado.`);
}

export default function ActividadDetallePage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const activityId = params.id;
  const { showToast } = useToast();

  const [tab, setTab] = useState<TabKey>('info');
  const [activity, setActivity] = useState<ActivityDetail | null>(null);
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  const [version, setVersion] = useState<VersionDetail | null>(null);
  const [busy, setBusy] = useState(false);

  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<VersionContent | null>(null);
  const [publishOpen, setPublishOpen] = useState(false);
  /** Devolver exige motivo, asi que va en dialogo y no en un boton suelto (2026-09-22). */
  const [devolverOpen, setDevolverOpen] = useState(false);
  const [motivoDevolucion, setMotivoDevolucion] = useState('');
  /** Confirmacion de borrado: eliminar una formacion no puede ser un clic suelto. */
  const [borrarOpen, setBorrarOpen] = useState(false);
  const [migrationPolicy, setMigrationPolicy] = useState<MigrationPolicy>('MOVE_NOT_STARTED');
  const [publishError, setPublishError] = useState<string | null>(null);
  const [justification, setJustification] = useState('');
  const [canPublish, setCanPublish] = useState(true);
  /**
   * ELIMINAR UNA FORMACION DE PRUEBA YA USADA (2026-09-30). Solo con el permiso individual
   * `catalog:force_delete` (Papelera), por rol o por persona. `modoPrueba` se enciende cuando el borrado normal
   * se niega por estar en uso: ahi, y solo ahi, se ofrece el camino de la papelera con motivo.
   */
  const [puedeEliminarPrueba, setPuedeEliminarPrueba] = useState(false);
  const [modoPrueba, setModoPrueba] = useState(false);
  const [confirmacion, setConfirmacion] = useState('');
  const [motivoPrueba, setMotivoPrueba] = useState('');

  // Al volver del editor de tarjetas se aterriza en Contenido, que es de donde se salio.
  useEffect(() => {
    const requested = searchParams.get('tab');
    if (requested && TABS.some((item) => item.key === requested)) setTab(requested as TabKey);
  }, [searchParams]);

  const loadActivity = useCallback(async () => {
    try {
      const detail = await getActivity(activityId);
      setActivity(detail);
      setSelectedVersionId((current) => {
        if (current && detail.versions.some((row) => row.id === current)) return current;
        const draft = detail.versions.find((row) => row.status === 'DRAFT');
        return draft?.id ?? detail.versions[0]?.id ?? null;
      });
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo cargar la formación', description: motivoDelError(error) });
    }
  }, [activityId, showToast]);

  useEffect(() => {
    void loadActivity();
  }, [loadActivity]);

  useEffect(() => {
    if (!selectedVersionId) return;
    setVersion(null);
    void getVersion(selectedVersionId)
      .then(setVersion)
      // Se avisa en vez de tragarselo: un fallo silencioso aqui dejaba la pestana de contenido
      // cargando para siempre y sin explicacion.
      .catch((error: unknown) => showToast({ kind: 'danger', title: 'No se pudo cargar el contenido de esta versión', description: motivoDelError(error) }));
  }, [selectedVersionId, showToast]);

  useEffect(() => {
    void me()
      .then((session) => {
        setCanPublish(session.permissions.includes('catalog:publish'));
        setPuedeEliminarPrueba(session.permissions.includes('catalog:force_delete'));
      })
      .catch(() => undefined);
  }, []);

  /**
   * El estado de la version sale del LISTADO que ya trae la actividad, no del detalle que se
   * pide aparte.
   *
   * Antes dependia de `version`, que es una segunda peticion: si esa peticion iba lenta o
   * fallaba, `version` se quedaba en null y desaparecian LOS DOS botones de la cabecera —
   * "Publicar version" y "Nueva version"—, dejando la pantalla sin ninguna accion posible y sin
   * decir por que. Las acciones principales no pueden depender de una peticion secundaria.
   */
  const selectedSummary = activity?.versions.find((row) => row.id === selectedVersionId) ?? null;
  const isDraft = selectedSummary?.status === 'DRAFT';
  /** En que punto del traspaso esta este borrador (2026-09-22). Ver `revision.service.ts`. */
  const revision = selectedSummary?.reviewStatus ?? 'SIN_ENVIAR';
  /** Publicar esto la exige sola a toda la empresa: hay que decirlo ANTES. */
  const seExigiraSola =
    activity !== null && quienDecide(readTypeConfig(activity.activityType.config)) === 'TODOS';
  /** Una induccion de INGRESO no alcanza a quien ya lleva años: su induccion se hizo al entrar. */
  const esInduccionDeIngreso =
    activity !== null && readTypeConfig(activity.activityType.config).requiresBeforeHire;
  /*
    LO QUE PUBLICAR VA A EXIGIR, MIRADO Y NO SUPUESTO (2026-12-16). Antes se anunciaba siempre en
    los tipos que se exigen solos, tambien al publicar la version 2 —cuando la regla ya existe y no
    pasa nada— y con un plazo escrito a mano que no era el real. Ahora se mira si ya se exige y se
    usa lo que de verdad aplicara el servidor: el ajuste de la formacion o lo del tipo.
  */
  const [alPublicar, setAlPublicar] = useState<{ yaSeExige: boolean; ajuste: ExigenciaAlPublicar | null } | null>(null);
  const activityIdParaExigir = activity?.id ?? null;
  useEffect(() => {
    if (!publishOpen || !seExigiraSola || !activityIdParaExigir) {
      setAlPublicar(null);
      return;
    }
    void Promise.all([listActivityRequirements(activityIdParaExigir), getExigenciaAlPublicar(activityIdParaExigir)])
      .then(([reglas, ajuste]) => setAlPublicar({ yaSeExige: reglas.length > 0, ajuste: ajuste.exigencia }))
      .catch(() => setAlPublicar(null));
  }, [publishOpen, seExigiraSola, activityIdParaExigir]);

  /*
    ¿TAMBIEN EN LINEA, O SOLO EN LAS JORNADAS? (2026-12-17, #205). Si al publicar ya hay jornadas con
    fecha y todavia no hay convocatoria sin sesion, se pregunta aqui, que es cuando importa: antes se
    abria la sin sesion sin decir nada (o, por un error, no se abria). Se pregunta UNA vez: despues
    queda guardado en la formacion.
  */
  const enLineaEfectivo =
    activity !== null && seHaceEnLinea(readTypeConfig(activity.activityType.config), activity.seHaceEnLinea ?? null);
  /*
    SIN «QUIENES» EN UNA CAPACITACION DEL PLAN (2026-12-20, #210). Ahi el grupo se dice en cada jornada
    y la pestaña quedo de solo lectura: un paso del recorrido donde no hay nada que hacer hace pensar
    que falta algo. Lo que mostraba (grupos y quien la debe) esta en la jornada, el plan y Seguimiento.
  */
  const esDelPlan = activity !== null && readTypeConfig(activity.activityType.config).participatesInPlan;
  const pestanas = esDelPlan ? TABS.filter((item) => item.key !== 'quienes') : TABS;
  useEffect(() => {
    if (esDelPlan && tab === 'quienes') setTab('programacion');
  }, [esDelPlan, tab]);
  const [preguntarEnLinea, setPreguntarEnLinea] = useState(false);
  const [tambienEnLinea, setTambienEnLinea] = useState(true);
  /*
    LAS JORNADAS EN BORRADOR SE PUBLICAN CON EL CONTENIDO (2026-12-17, pedido del cliente: «seria mas
    trabajo»). Se pueden crear antes de publicar el contenido (#77) pero no publicarlas; antes habia
    que volver a cada una y publicarla a mano. Ahora el cajon lo ofrece, marcado, y cada jornada con
    citacion cita a quienes la deben, igual que «Crear y publicar».
  */
  const [borradores, setBorradores] = useState<Array<{ id: string; kind: 'EVENT' | 'HYBRID' | 'PERMANENT' }>>([]);
  const [publicarBorradores, setPublicarBorradores] = useState(true);
  useEffect(() => {
    if (!publishOpen || !activityIdParaExigir) {
      setPreguntarEnLinea(false);
      setBorradores([]);
      return;
    }
    void listOfferings({ activityId: activityIdParaExigir, pageSize: 100 })
      .then((pagina) => {
        const vivas = pagina.items.filter((o) => o.status !== 'CANCELLED' && o.status !== 'COMPLETED');
        const hayJornadas = vivas.some((o) => o.kind !== 'PERMANENT');
        const haySinSesion = vivas.some((o) => o.kind === 'PERMANENT');
        setPreguntarEnLinea(enLineaEfectivo && hayJornadas && !haySinSesion);
        setTambienEnLinea(true);
        setBorradores(vivas.filter((o) => o.status === 'DRAFT' && o.kind !== 'PERMANENT').map((o) => ({ id: o.id, kind: o.kind })));
        setPublicarBorradores(true);
      })
      .catch(() => {
        setPreguntarEnLinea(false);
        setBorradores([]);
      });
  }, [publishOpen, activityIdParaExigir, enLineaEfectivo]);

  /** Lo que impide publicar HOY. Vacio = se puede publicar. */
  const faltaParaPublicar = version ? loQueFaltaParaPublicar(version.contents) : [];
  /**
   * Lo que el TIPO pide y esta version no trae. **SI impide publicar** (2026-09-22).
   *
   * Se pintaba aparte y con otra voz —«Se puede publicar, pero... normalmente lleva mas»— porque
   * arrastraba la Decision #74, de cuando el tenant no podia cambiar la configuracion del tipo
   * desde la interfaz. Ya puede, y el servidor rechaza la publicacion. Asi que el panel prometia
   * que se podia y al pulsar salia un error: se junta con lo demas que falta, que es lo que es.
   */
  const loQuePideElTipo =
    activity && version
      ? loQueExigeElTipo(activity.activityType.config, version.contents)
      : [];
  const faltaTodo = [...faltaParaPublicar, ...loQuePideElTipo];

  const refreshVersion = useCallback(async () => {
    if (!selectedVersionId) return;
    setVersion(await getVersion(selectedVersionId));
  }, [selectedVersionId]);

  const move = async (index: number, direction: -1 | 1) => {
    if (!version) return;
    const ids = version.contents.map((content) => content.id);
    const target = index + direction;
    if (target < 0 || target >= ids.length) return;
    const swapped = [...ids];
    const current = swapped[index] as string;
    swapped[index] = swapped[target] as string;
    swapped[target] = current;
    try {
      await reorderContents(version.id, swapped);
      await refreshVersion();
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo reordenar', description: motivoDelError(error) });
    }
  };

  const doRemoveContent = async (contentId: string) => {
    try {
      await removeContent(contentId);
      await refreshVersion();
      showToast({ kind: 'success', title: 'Contenido eliminado' });
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo eliminar el contenido', description: motivoDelError(error) });
    }
  };


  /**
   * ELIMINAR LA FORMACION. El servidor ya lo permitia y ninguna pantalla lo llamaba —el mismo
   * agujero que tenia corregir una convocatoria—: una formacion creada por error se quedaba en el
   * catalogo para siempre.
   *
   * No borra: la marca como borrada, asi que el historico de quien la curso sigue en pie. Y se
   * niega si tiene convocatorias, porque ahi hay gente citada: eso se desactiva, no se elimina.
   */
  const eliminarFormacion = async () => {
    if (!activity) return;
    setBusy(true);
    try {
      await deleteActivity(activity.id);
      showToast({ kind: 'success', title: 'Formación eliminada' });
      router.push('/contenido-formativo');
    } catch (error) {
      // En uso y con el permiso individual: el cajon se queda abierto y ofrece la papelera.
      if (error instanceof ApiError && error.code === 'ACTIVITY_IN_USE' && puedeEliminarPrueba) {
        setModoPrueba(true);
        return;
      }
      showToast({
        kind: 'danger',
        title:
          error instanceof ApiError && error.code === 'ACTIVITY_IN_USE'
            ? 'Tiene convocatorias: no se puede eliminar'
            : 'No se pudo eliminar',
        description:
          error instanceof ApiError && error.code === 'ACTIVITY_IN_USE'
            ? 'Hay gente citada o inscrita. Cancela sus convocatorias primero, o desactivala.'
            : undefined,
      });
      setBorrarOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const eliminarComoPrueba = async () => {
    if (!activity) return;
    setBusy(true);
    try {
      const r = await eliminarFormacionDePrueba(activity.id, { confirmacion, motivo: motivoPrueba });
      showToast({
        kind: 'success',
        title: 'Formación de prueba eliminada',
        description: `Va a la papelera. ${r.constanciasAnuladas} constancia(s) anulada(s) y ${r.obligacionesEximidas} obligación(es) eximida(s), con tu motivo.`,
      });
      router.push('/contenido-formativo');
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo eliminar', description: motivoDelError(error) });
    } finally {
      setBusy(false);
    }
  };

  /*
    LAS TRES DEL TRASPASO (2026-09-22). Comparten forma a proposito: hacen la llamada, recargan y
    dicen en el aviso QUE pasa ahora — no «listo», que no informa de nada.
  */
  const doEnviarARevision = async () => {
    if (!version) return;
    setBusy(true);
    try {
      await enviarARevision(version.id);
      await loadActivity();
      await refreshVersion();
      showToast({
        kind: 'success',
        title: 'Enviada a revisión',
        description: 'Quien administra el catálogo ya fue avisado. Mientras la revisa no se puede editar.',
      });
    } catch (error) {
      // El motivo del servidor manda: dice QUE falta («Bienvenida no tiene su material asignado»).
      showToast({ kind: 'danger', title: 'No se pudo enviar', description: motivoDelError(error) });
    } finally {
      setBusy(false);
    }
  };

  const doAprobar = async () => {
    if (!version) return;
    setBusy(true);
    try {
      await aprobarRevision(version.id);
      await loadActivity();
      await refreshVersion();
      showToast({
        kind: 'success',
        title: 'Aprobada',
        description: 'Quien la hizo ya fue avisado. Publicar sigue siendo un paso aparte.',
      });
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo aprobar', description: motivoDelError(error) });
    } finally {
      setBusy(false);
    }
  };

  const doDevolver = async () => {
    if (!version) return;
    setBusy(true);
    try {
      await devolverRevision(version.id, motivoDevolucion.trim());
      setDevolverOpen(false);
      setMotivoDevolucion('');
      await loadActivity();
      await refreshVersion();
      showToast({
        kind: 'success',
        title: 'Devuelta para corregir',
        description: 'Quien la hizo recibió el motivo y ya puede editarla.',
      });
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo devolver', description: motivoDelError(error) });
    } finally {
      setBusy(false);
    }
  };

  const doPublish = async () => {
    if (!version) return;
    setBusy(true);
    setPublishError(null);
    try {
      // «Solo en las jornadas»: se guarda ANTES de publicar, para que no se abra la sin sesion (#205).
      if (preguntarEnLinea && !tambienEnLinea && activity) {
        await cambiarEnLinea(activity.id, false);
      }
      const result = await publishVersion(version.id, migrationPolicy, justification.trim() || undefined);
      // Las jornadas en borrador, en el mismo paso (ver arriba). Una que falle no tumba a las demas.
      let jornadas = 0;
      let citadas = 0;
      if (result.executed && publicarBorradores && borradores.length > 0 && activity) {
        const delPlan = readTypeConfig(activity.activityType.config).participatesInPlan;
        for (const b of borradores) {
          try {
            const pub = await publishOffering(b.id, {});
            if (!pub.executed) continue;
            jornadas += 1;
            if (b.kind === 'EVENT' && !delPlan) citadas += (await enrollOffering(b.id, { allAssigned: true })).enrolled;
          } catch {
            // Se queda en borrador y se ve en Convocatorias.
          }
        }
      }
      setPublishOpen(false);
      await loadActivity();
      await refreshVersion();
      if (result.executed) {
        showToast({
          kind: 'success',
          title: `Versión ${version.versionNumber} publicada`,
          description:
            jornadas > 0
              ? `Y ${jornadas === 1 ? 'su jornada' : `sus ${jornadas} jornadas`}${citadas > 0 ? `: ${citadas} ${citadas === 1 ? 'persona citada' : 'personas citadas'}` : ''}.`
              : 'El contenido quedo congelado: lo que se cursa ya no puede cambiar.',
        });
      } else {
        showToast({
          kind: 'info',
          title: 'Solicitud enviada a aprobación',
          description: 'Un administrador debe aprobarla. Se publicara automaticamente al aprobarse.',
        });
      }
    } catch (error) {
      if (error instanceof ApiError) {
        // Cada motivo con su frase, y la del examen incluida: `NOT_ENOUGH_QUESTIONS` no estaba en
        // el mapa, asi que una seccion aleatoria que pedia mas preguntas de las que hay salia con
        // el mensaje crudo del servidor.
        const map: Record<string, string> = {
          VERSION_EMPTY: 'La versión necesita al menos un contenido.',
          CONTENT_INCOMPLETE: 'Hay contenidos sin material asignado. Completalos antes de publicar.',
          NOT_ENOUGH_QUESTIONS:
            'Una seccion del examen pide mas preguntas de las que hay en su categoría. Agrega preguntas o baja cuantas pide.',
          VERSION_NOT_DRAFT: 'Esta versión ya esta publicada. Para cambiar algo, crea una nueva.',
        };
        /*
          EL RESPALDO ES LA FRASE DEL SERVIDOR, NO EL CODIGO (2026-09-22).

          Decia `No se pudo publicar (TYPE_REQUIREMENTS_MISSING).` y asi lo vio el cliente. Lo
          absurdo es que la API **si mandaba la explicacion entera** —«este tipo pide encuesta y no
          tiene ninguna elegida; elige cual en Configuracion > Tipos de formacion»— y esta pantalla
          la tiraba para imprimir el nombre interno del error. El mapa de arriba sigue mandando
          cuando hay una frase mejor que la del servidor; el codigo pelado no se enseña nunca.
        */
        setPublishError(
          map[error.code] ?? motivoDelError(error) ?? 'No se pudo publicar. Revisa lo que falta y vuelve a intentarlo.',
        );
      } else {
        setPublishError('No se pudo publicar: no hubo respuesta del servidor.');
      }
    } finally {
      setBusy(false);
    }
  };

  const doCreateNextVersion = async () => {
    setBusy(true);
    try {
      const draft = await createNextVersion(activityId);
      await loadActivity();
      setSelectedVersionId(draft.id);
      setTab('contenido');
      showToast({
        kind: 'success',
        title: `Versión ${draft.versionNumber} creada en borrador`,
        description: 'La versión publicada no se modifico.',
      });
    } catch (error) {
      showToast({
        kind: 'danger',
        title:
          error instanceof ApiError && error.code === 'DRAFT_ALREADY_EXISTS'
            ? 'Ya existe una versión en borrador.'
            : 'No se pudo crear la versión.',
      });
    } finally {
      setBusy(false);
    }
  };

  /**
   * DESACTIVAR / REACTIVAR (2026-09-30), como el «ocultar» de Moodle. La API ya lo aceptaba y
   * ninguna pantalla lo ofrecia: el cliente preguntaba «¿donde se desactiva?» y no habia donde.
   * Desactivada = nadie NUEVO la recibe (ni a mano ni por regla) y no se puede inscribir uno solo;
   * quien ya la tiene la termina. Se deshace con el mismo boton. Para lo creado por error esta
   * Eliminar, que es otra cosa.
   */
  const alternarActiva = async () => {
    if (!activity) return;
    const activa = !activity.active;
    setBusy(true);
    try {
      await updateActivity(activity.id, { active: activa });
      setActivity((previa) => (previa ? { ...previa, active: activa } : previa));
      showToast({
        kind: 'success',
        title: activa ? 'Formación reactivada' : 'Formación desactivada',
        description: activa
          ? 'Vuelve a asignarse a quien le corresponda.'
          : 'Nadie nuevo la recibe. Quien ya la tiene puede terminarla.',
      });
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo cambiar', description: motivoDelError(error) });
    } finally {
      setBusy(false);
    }
  };

  const doDiscardDraft = async () => {
    if (!version) return;
    try {
      await discardDraft(version.id);
      await loadActivity();
      showToast({ kind: 'success', title: 'Borrador descartado' });
    } catch (error) {
      showToast({
        kind: 'danger',
        title:
          error instanceof ApiError && error.code === 'LAST_VERSION'
            ? 'No se puede descartar la única versión.'
            : 'No se pudo descartar.',
      });
    }
  };

  if (!activity) return <Skeleton className="h-96 w-full" />;

  const publishedVersion = activity.versions.find((row) => row.status === 'PUBLISHED');
  const hasDraft = activity.versions.some((row) => row.status === 'DRAFT');

  return (
    <div>
      {/*
        Se vuelve por DONDE SE VINO. Quien llego aqui desde el plan a crear una capacitacion tiene
        que poder regresar cuando la publique, sin acordarse de la ruta ni pasar por el listado.
      */}
      <Link
        href={searchParams.get('volverA') ?? '/contenido-formativo'}
        className="focus-ring mb-4 inline-flex items-center gap-1 text-sm text-ink-500 hover:text-ink-700"
      >
        <ArrowLeft size={14} />
        {searchParams.get('volverA')?.startsWith('/plan') ? 'Volver al plan' : 'Formaciones'}
      </Link>

      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 gap-4">
          {/*
            LA PORTADA, al lado del nombre (Decision #88). Es lo que ve el empleado en "Hoy", asi
            que ponerla en una pestana de ajustes seria esconder la cara de la formacion. Debajo
            hay SIEMPRE una portada generada, asi que esto no es un campo obligatorio: es una
            mejora, y por eso se ofrece sin asterisco y se puede quitar.
          */}
          <PortadaFormacion
            activityId={activity.id}
            seed={activity.id}
            coverKey={activity.coverKey}
            colorHex={activity.activityType.colorHex}
            onChange={(coverKey) => setActivity((previa) => (previa ? { ...previa, coverKey } : previa))}
          />
          <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-[28px] font-semibold text-ink-900">{activity.name}</h1>
            <span
              className="rounded-full px-2 py-0.5 text-xs font-medium"
              style={{
                backgroundColor: `color-mix(in srgb, ${activity.activityType.colorHex ?? '#5b6572'} 12%, white)`,
                color: activity.activityType.colorHex ?? 'var(--ink-700)',
              }}
            >
              {activity.activityType.name}
            </span>
            {/*
              SI ESTA EN BORRADOR O PUBLICADA, ARRIBA Y EN DOS PALABRAS.
              Lo unico que lo decia era "Editando la version 1 en borrador", dentro de la pestana
              Contenido: quien no entraba ahi no tenia forma de saber si su formacion ya existia
              para la gente o seguia siendo un borrador que no ve nadie. Es el dato que mas cambia
              lo que significa todo lo demas de la pantalla, asi que va junto al nombre.
            */}
            {/*
              UNA sola pastilla, y corta. El estado es el de la FORMACION y no el de la version que
              se este mirando: lo que alguien necesita saber al entrar es si esto ya existe para la
              gente.
              Aqui llego a haber una segunda —"CON CAMBIOS SIN PUBLICAR"— y sobraba: cuando eso es
              cierto, al lado hay un boton que dice "Descartar cambios" y otro "Publicar cambios".
              Decir lo mismo dos veces en la misma linea no informa mas, solo llena.
            */}
            <StatusPill
              kind={publishedVersion ? 'ok' : 'warn'}
              label={publishedVersion ? `PUBLICADA v${publishedVersion.versionNumber}` : 'EN BORRADOR'}
            />
            {/*
              Y EN QUE PUNTO DEL TRASPASO VA (2026-09-22). Solo cuando hay algo que decir: «sin
              enviar» es el estado normal de un borrador y anunciarlo seria ruido en la unica linea
              que se lee entera.
            */}
            {!activity.active ? <StatusPill kind="neutral" label="DESACTIVADA" /> : null}
            {isDraft && revision !== 'SIN_ENVIAR' ? (
              <StatusPill
                kind={revision === 'EN_REVISION' ? 'info' : revision === 'APROBADA' ? 'ok' : 'warn'}
                label={revision === 'EN_REVISION' ? 'EN REVISIÓN' : revision === 'APROBADA' ? 'APROBADA' : 'DEVUELTA'}
              />
            ) : null}
          </div>
          <p className="mt-1 font-mono text-xs text-ink-500">
            {activity.code} · {activity.process.name}
          </p>
          {/*
            Y lo que ese estado SIGNIFICA, en una linea. "Borrador" a secas no dice lo que importa:
            que todavia no lo ve nadie y que no se puede convocar.
          */}
          <p className="mt-1 text-xs text-ink-500">
            {!activity.active
              ? 'Desactivada: nadie nuevo la recibe y no se puede inscribir. Quien ya la tiene puede terminarla.'
              : publishedVersion
              ? hasDraft
                ? 'La gente cursa la versión publicada. Los cambios en curso no la afectan hasta publicarlos.'
                : 'La gente ya puede cursarla y se puede programar en convocatorias.'
              : 'Todavía no la ve nadie y no se puede programar. Se publica cuando este lista.'}
          </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {publishedVersion && !hasDraft ? (
            <Button variant="outline" onClick={() => void doCreateNextVersion()} loading={busy}>
              <Pencil size={16} />
              Editar el contenido
            </Button>
          ) : null}
          {/*
            DESCARTAR EL BORRADOR, AQUI. Estaba abajo del todo, en la columna lateral, donde no lo
            veia nadie: la accion opuesta a publicar tiene que estar al lado de publicar.
          */}
          {isDraft && activity.versions.length > 1 ? (
            <Button variant="ghost" className="text-danger" onClick={() => void doDiscardDraft()} disabled={busy}>
              <Trash2 size={16} />
              Descartar cambios
            </Button>
          ) : null}
          {isDraft ? (
            // NO SE BLOQUEA. Un boton apagado que no dice por que es un callejon sin salida:
            // se pasa el raton por encima y no pasa nada. Se deja pulsable y el dialogo dice
            // exactamente que falta —"Bienvenida no tiene su material asignado"—, que es la
            // informacion que hace falta para arreglarlo.
            // EN EL COLOR PRINCIPAL DEL TENANT, NO EN EL DE ACENTO (2026-09-09).
            //
            // Llevo un dia en acento —"la accion que lleva el trabajo a su siguiente estado"— y el
            // cliente lo tumbo mirandolo: en TRANSPRENSA el acento es verde (#367d17) y un boton
            // verde entre botones neutros no se lee como "el siguiente paso", se lee como otra cosa.
            // El verde de esta empresa se queda para los si/no de la ficha, que es donde el color SI
            // significa algo. Decision #166, retirada.
            /*
              ─── Y EL TRASPASO, DESDE EL 2026-09-22 ───

              Aqui habia UN boton que decia «Enviar a aprobación» a quien no podia publicar.
              Funcionaba —creaba la solicitud— pero no era un traspaso: quien la escribia no sabia
              en que punto estaba lo suyo, y quien revisaba no distinguia «este termino su trabajo»
              de «este quiere saltarse una regla».

              Ahora la barra ofrece SOLO lo que le toca a quien mira, y el estado se ve ademas en
              una pastilla junto al nombre:

                quien escribe   Enviar a revisión  ·  «Esperando revisión» mientras esta fuera
                quien publica   Devolver · Aprobar  ·  Publicar cambios
            */
            revision === 'EN_REVISION' ? (
              canPublish ? (
                <>
                  <Button variant="outline" onClick={() => setDevolverOpen(true)} disabled={busy}>
                    Devolver
                  </Button>
                  <Button onClick={() => void doAprobar()} loading={busy}>
                    Aprobar
                  </Button>
                </>
              ) : (
                <span className="text-sm text-info">Esperando revisión</span>
              )
            ) : canPublish ? (
              <Button onClick={() => setPublishOpen(true)}>Publicar cambios</Button>
            ) : revision === 'APROBADA' ? (
              <span className="text-sm text-ok">Aprobada · pendiente de publicar</span>
            ) : (
              <Button onClick={() => void doEnviarARevision()} loading={busy}>
                Enviar a revisión
              </Button>
            )
          ) : null}
          <Button
            variant="ghost"
            onClick={() => void alternarActiva()}
            disabled={busy}
            title={
              activity.active
                ? 'Nadie nuevo la recibe; quien ya la tiene la termina'
                : 'Vuelve a asignarse a quien le corresponda'
            }
          >
            <Power size={16} />
            {activity.active ? 'Desactivar' : 'Reactivar'}
          </Button>
          <Button variant="ghost" className="text-danger" onClick={() => setBorrarOpen(true)} disabled={busy}>
            <Trash2 size={16} />
            Eliminar
          </Button>
        </div>
      </div>

      {/*
        VA ARRIBA DE LAS PESTANAS, no dentro de una. Si estuviera en "Programacion" solo lo veria
        quien ya sabe que tiene que ir ahi, y el problema es justo el contrario: quien crea una
        capacitacion del plan cree que con crearla ya cuenta para el plan.
      */}
      <ActivityPlanCard
        activityId={activity.id}
        typeConfig={readTypeConfig(activity.activityType.config)}
        publishedVersion={
          publishedVersion ? { id: publishedVersion.id, versionNumber: publishedVersion.versionNumber } : null
        }
      />

      {/*
        LAS CINCO VISTAS, EN PASTILLAS Y EN SU PROPIA FILA (2026-09-09).

        Cuarta forma en tres días, y la decisión de fondo no era el dibujo: era DÓNDE estaban. Las
        tres primeras —subrayadas, pastilla suelta, recorrido por etapas— compartían fila con
        Publicar y Eliminar, y la queja del cliente fue siempre la misma: *«el botón se parece a esos
        selectores»*. Con el selector en su propia banda, encima del contenido y separado de las
        acciones, esa confusión no puede darse.

        Y la forma vuelve a la PASTILLA rellena, que es la del resto del producto —el plan,
        Seguimiento, los informes—: una fila de vistas hermanas se contesta con área de color, y el
        recorrido por etapas afirmaba un orden que ninguna otra pantalla afirma. La banda gris que
        las contiene es lo que las hace legibles como UN control y no como cinco botones sueltos.
      */}
      <div className="mb-6 overflow-x-auto">
        <ViewTabs tabs={pestanas} value={tab} onChange={setTab} />
      </div>

      {/*
        A QUÉ PROGRAMA PERTENECE, en la pestaña Ficha (2026-09-16).

        Va aquí y no en una pestaña propia porque no es un trabajo, es un DATO de la formación —y
        uno que cambia lo que significa todo lo demás: si es módulo de un programa publicado, esta
        formación deja de emitir constancia individual. Quien no lo sabe lo vive como un fallo.
      */}
      {tab === 'info' ? (
        <div className="space-y-4">
          {/* Solo si su tipo admite programas: una capacitacion del plan es del plan (2026-12-14). */}
          {admitePrograma(activity.activityType.config as { allowsPrograms?: boolean | null; participatesInPlan?: boolean }) ? (
            <ProgramasDeLaFormacion activityId={activity.id} />
          ) : null}
          <ActivityInfoTab activity={activity} onSaved={loadActivity} canEdit />
        </div>
      ) : null}

      {tab === 'quienes' ? (
        <ActivityAudienceTab
          activityId={activity.id}
          activityName={activity.name}
          typeConfig={readTypeConfig(activity.activityType.config)}
          hayContenidoPublicado={publishedVersion !== undefined}
        />
      ) : null}

      {tab === 'programacion' ? (
        <ActivityScheduleTab
          activityId={activity.id}
          publishedVersionId={publishedVersion?.id ?? null}
          draftVersionId={activity.versions.find((row) => row.status === 'DRAFT')?.id ?? null}
          activityModality={activity.modality}
          typeConfig={readTypeConfig(activity.activityType.config)}
          seHaceEnLineaDeLaFormacion={activity.seHaceEnLinea ?? null}
          onCambioDeFormacion={() => void loadActivity()}
        />
      ) : null}

      {tab === 'contenido' ? (
        !version ? (
          <Skeleton className="h-80 w-full" />
        ) : (
          <div>
            {!isDraft ? (
              <div className="mb-4 flex items-start gap-2 rounded-lg bg-info-soft px-4 py-3 text-sm text-info">
                <Lock size={16} className="mt-0.5 shrink-0" />
                <p>
                  Estas viendo la version {version.versionNumber}, {version.status === 'PUBLISHED' ? 'publicada' : 'retirada'} e
                  inmutable: es exactamente lo que vio quien ya la curso. Para cambiar algo, crea una version nueva.
                </p>
              </div>
            ) : (
              <div className="mb-4 flex items-center justify-between gap-3 rounded-lg bg-paper px-4 py-2.5 text-sm text-ink-500">
                <span>
                  Editando la <strong className="font-medium text-ink-900">version {version.versionNumber}</strong> en borrador.
                </span>
                <Button size="sm" onClick={() => setAddOpen(true)}>
                  <Plus size={14} />
                  Agregar contenido
                </Button>
              </div>
            )}

            {version.contents.length === 0 ? (
              <div className="card">
                <EmptyState
                  icon={Layers}
                  title="Todavía no hay contenido"
                  description="Agrega lecciones, videos, documentos y la evaluación. Todo se crea aquí mismo."
                  action={
                    isDraft ? (
                      <Button onClick={() => setAddOpen(true)}>
                        <Plus size={16} />
                        Agregar contenido
                      </Button>
                    ) : undefined
                  }
                />
              </div>
            ) : (
              <ol className="space-y-2">
                {version.contents.map((content, index) => {
                  const meta = CONTENT_META[content.type];
                  const Icon = meta.icon;
                  return (
                    <li key={content.id} className="card card-hover flex items-center gap-3 p-4">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-paper text-sm font-medium text-ink-500">
                        {index + 1}
                      </span>
                      <Icon size={18} className="shrink-0 text-ink-500" strokeWidth={1.75} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-ink-900">{content.title}</p>
                        <p className="truncate text-xs text-ink-500">
                          {meta.label}
                          {content.lesson ? ` · ${content.lesson._count.cards} tarjetas` : ''}
                          {content.contentPackage ? ` · ${content.contentPackage.originalName}` : ''}
                          {content.assessment ? ` · ${content.assessment.title}` : ''}
                          {!content.isRequired ? ' · opcional' : ''}
                        </p>
                      </div>
                      {/*
                        EDITAR, para cualquier tipo. Antes solo la leccion tenia como abrirse: el
                        video, el documento, el enlace y la evaluacion habia que BORRARLOS y
                        volver a crearlos para corregir un titulo, y eso ademas les cambiaba el
                        sitio en el orden.
                      */}
                      {isDraft ? (
                        <Button variant="ghost" size="sm" onClick={() => setEditing(content)}>
                          Editar
                        </Button>
                      ) : null}
                      {content.type === 'LESSON' && content.lessonId ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            router.push(
                              // `formacion` va aparte de `volverA`: con ella, una leccion ya
                              // publicada puede ofrecer lo que resuelve el problema (crear la
                              // version siguiente) en vez de una copia suelta en la biblioteca.
                              `/lecciones/${content.lessonId}?volverA=${encodeURIComponent(`/contenido-formativo/${activityId}?tab=contenido`)}&formacion=${activityId}`,
                            )
                          }
                        >
                          {isDraft ? 'Editar tarjetas' : 'Ver'}
                        </Button>
                      ) : null}
                      {/*
                        LA EVALUACION SE ABRE DESDE AQUI, igual que una leccion.
                        Faltaba, y era lo que dejaba invisible el constructor: desde el contenido de
                        una formacion solo se podia ELEGIR una evaluacion de un desplegable, asi que
                        para escribirle las preguntas habia que salirse al modulo, buscarla por
                        nombre entre todas y volver. Se va con `volverA`, como todo lo demas.
                      */}
                      {content.type === 'ASSESSMENT' && content.assessment ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            router.push(
                              `/evaluaciones/${content.assessment?.sourceId ?? content.assessment?.id}?volverA=${encodeURIComponent(`/contenido-formativo/${activityId}?tab=contenido`)}`,
                            )
                          }
                        >
                          {isDraft ? 'Armar preguntas' : 'Ver evaluación'}
                        </Button>
                      ) : null}
                      {isDraft ? (
                        <div className="flex items-center gap-0.5">
                          <Button variant="ghost" size="sm" onClick={() => void move(index, -1)} disabled={index === 0} aria-label="Subir">
                            <ChevronUp size={14} />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => void move(index, 1)}
                            disabled={index === version.contents.length - 1}
                            aria-label="Bajar"
                          >
                            <ChevronDown size={14} />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-danger"
                            onClick={() => void doRemoveContent(content.id)}
                            aria-label="Eliminar"
                          >
                            <Trash2 size={14} />
                          </Button>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        )
      ) : null}

      {tab === 'versiones' ? (
        <div>
          <section>
            <h2 className="mb-3 font-display text-lg font-semibold text-ink-900">Historial de versiones</h2>
            <p className="mb-4 text-sm text-ink-500">
              Cada publicacion congela el contenido. Un auditor puede preguntar que examen presento una persona en marzo, y
              la respuesta tiene que ser exacta.
            </p>
            <ul className="space-y-2">
              {activity.versions.map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedVersionId(row.id)}
                    className={cn(
                      'focus-ring card card-hover flex w-full items-center gap-3 p-4 text-left',
                      row.id === selectedVersionId && 'border-primary',
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-ink-900">Versión {row.versionNumber}</p>
                      <p className="text-xs text-ink-500">
                        {row.publishedAt ? `Publicada el ${new Date(row.publishedAt).toLocaleDateString('es-CO')}` : 'Sin publicar'}
                        {row._count ? ` · ${row._count.contents} contenidos` : ''}
                      </p>
                    </div>
                    <StatusPill
                      kind={row.status === 'PUBLISHED' ? 'ok' : row.status === 'DRAFT' ? 'neutral' : 'info'}
                      label={row.status === 'PUBLISHED' ? 'PUBLICADA' : row.status === 'DRAFT' ? 'BORRADOR' : 'RETIRADA'}
                    />
                  </button>
                </li>
              ))}
            </ul>
          </section>

          {/*
            SIN «REGLAS DE LA VERSIÓN» (2026-10-01, pedido del cliente). Aqui se pedian otra vez la nota
            minima y los intentos, que ya se piden en la evaluacion («Cómo se califica»): dos sitios
            para lo mismo y la pregunta de siempre, cual manda. Ahora los valores de partida son los de
            la empresa (Configuración > Preferencias) y el unico sitio para cambiarlos es la evaluacion,
            como en Moodle. La version conserva su copia congelada de los de la empresa, como respaldo.
          */}
        </div>
      ) : null}

      {selectedVersionId ? (
        <AddContentDrawer
          open={addOpen}
          onOpenChange={setAddOpen}
          versionId={selectedVersionId}
          activityId={activityId}
          onAdded={refreshVersion}
        />
      ) : null}

      <EditContentDrawer
        content={editing}
        open={editing !== null}
        onOpenChange={(open) => { if (!open) setEditing(null); }}
        onSaved={refreshVersion}
      />

      {/*
        DEVOLVER PIDE MOTIVO, y por eso es un cajon y no un boton suelto (2026-09-22).

        Devolver sin decir por que convierte la revision en un muro: quien la escribio vuelve a
        mandarla igual, o adivina. El servidor lo exige tambien —no es solo la pantalla— y el minimo
        es el mismo criterio que la convalidacion de un papel ajeno.
      */}
      <Drawer
        open={devolverOpen}
        onOpenChange={setDevolverOpen}
        title="Devolver para corregir"
        description="Quien la hizo recibe este texto y podrá volver a editarla."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDevolverOpen(false)} disabled={busy}>
              Cancelar
            </Button>
            <Button onClick={() => void doDevolver()} loading={busy} disabled={motivoDevolucion.trim().length < 15}>
              Devolver
            </Button>
          </div>
        }
      >
        <Field
          htmlFor="motivo-devolucion"
          label="Qué hay que corregir"
          required
          hint="Concreto: qué falta o qué está mal. Es lo único que va a leer quien la arregle."
        >
          <Textarea
            id="motivo-devolucion"
            rows={4}
            value={motivoDevolucion}
            onChange={(event) => setMotivoDevolucion(event.target.value)}
            maxLength={2000}
            placeholder="Falta la evaluación final, y el vídeo de la lección 2 no abre."
          />
        </Field>
      </Drawer>

      <Drawer
        open={publishOpen}
        onOpenChange={setPublishOpen}
        title={canPublish ? `Publicar version ${version?.versionNumber ?? ''}` : 'Enviar a aprobación'}
        description={
          canPublish
            ? 'Publicar congela el contenido. No se puede deshacer.'
            : 'Tu rol no publica directamente: un administrador debe aprobarlo.'
        }
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setPublishOpen(false)}>
              Cancelar
            </Button>
            <Button
              onClick={() => void doPublish()}
              loading={busy}
              disabled={faltaTodo.length > 0 || (!canPublish && justification.trim().length < 10)}
            >
              {canPublish ? 'Publicar y congelar' : 'Enviar solicitud'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {/*
            LO QUE PUBLICAR VA A PROVOCAR, dicho ANTES de pulsar, y sin preguntar nada.

            Que ocurra sin decirlo convertiria una decision correcta en magia: el usuario ve
            aparecer obligaciones y no sabe quien las creo. Pero tampoco se pregunta: a quien
            alcanza lo decide el TIPO —una induccion es parte del ingreso y no se le exige a quien
            lleva anos; una reinduccion es la obligacion anual de todos—, y pedirle al usuario que
            decida lo que el sistema ya sabe es una pregunta en la que se puede acertar mal.
          */}
          {/*
            Lo que falta, ARRIBA del todo y antes de pulsar. Publicar es irreversible: enterarse de
            que faltaba algo despues de intentarlo, con una frase que no dice cual, es la peor
            forma de descubrirlo.
          */}
          {faltaTodo.length > 0 ? (
            <div className="rounded-lg border border-warn bg-warn-soft px-4 py-3">
              <p className="text-sm font-medium text-warn">Falta esto para poder publicar</p>
              <ul className="mt-1.5 space-y-1">
                {faltaTodo.map((linea) => (
                  <li key={linea} className="text-sm text-ink-700">
                    {linea}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {seExigiraSola && alPublicar && !alPublicar.yaSeExige && activity ? (
            <div className="rounded-lg border border-line bg-paper px-4 py-3">
              <p className="flex items-center gap-1.5 text-sm font-medium text-ink-900">
                Al publicar se exigirá sola
                <Ayuda sobre="lo que se exigirá al publicar">
                  {esInduccionDeIngreso
                    ? 'Es una inducción de ingreso: se exige a quien ingrese a la empresa desde que se publica, según su fecha de ingreso. A quien ya estaba no se le exige, salvo que esta formación se haya ajustado a «todos».'
                    : 'Se exige a toda la empresa y a quien entre después. No hay que marcar a nadie.'}{' '}
                  Se puede ajustar antes de publicar, o después, en Quiénes.
                </Ayuda>
              </p>
              <p className="mt-0.5 text-sm text-ink-700">
                {resumenDeLaExigencia(alPublicar.ajuste ?? exigenciaDelTipo(readTypeConfig(activity.activityType.config)))}
                {alPublicar.ajuste ? ' · ajustado para esta formación' : ''}
              </p>
            </div>
          ) : null}
          {/*
            LAS JORNADAS, EN UN SOLO BLOQUE (2026-12-17): «¿tambien en linea?» y «publicar las que estan
            en borrador» son la misma conversacion —como se va a hacer esta formacion— y sueltas
            parecian dos cosas sin relacion. La casilla se queda (marcada): una jornada en borrador
            puede estar a medias a proposito, y publicarla cita a gente real. Si se desmarca y no hay
            en linea, se avisa: nadie podria hacerla.
          */}
          {borradores.length > 0 || preguntarEnLinea ? (
            <div className="rounded-lg border border-line bg-paper px-4 py-3">
              <p className="text-sm font-medium text-ink-900">Cómo se va a hacer</p>
              {preguntarEnLinea ? (
                <div className="mt-2 space-y-1.5 text-sm text-ink-700">
                  <label className="flex cursor-pointer items-start gap-2">
                    <input type="radio" name="p-en-linea" className="mt-1 accent-[var(--brand-primary)]" checked={tambienEnLinea} onChange={() => setTambienEnLinea(true)} />
                    <span>
                      <span className="font-medium text-ink-900">En línea y en jornadas</span>: cada persona elige.
                    </span>
                  </label>
                  <label className="flex cursor-pointer items-start gap-2">
                    <input type="radio" name="p-en-linea" className="mt-1 accent-[var(--brand-primary)]" checked={!tambienEnLinea} onChange={() => setTambienEnLinea(false)} />
                    <span>
                      <span className="font-medium text-ink-900">Solo en jornadas</span>: no se abre en línea. Se puede cambiar después.
                    </span>
                  </label>
                </div>
              ) : null}
              {borradores.length > 0 ? (
                <label className={`flex cursor-pointer items-start gap-2 text-sm text-ink-700 ${preguntarEnLinea ? 'mt-3 border-t border-line pt-3' : 'mt-2'}`}>
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4 accent-[var(--brand-primary)]"
                    checked={publicarBorradores}
                    onChange={(e) => setPublicarBorradores(e.target.checked)}
                  />
                  <span>
                    <span className="font-medium text-ink-900">
                      Publicar {borradores.length === 1 ? 'su jornada en borrador' : `sus ${borradores.length} jornadas en borrador`}
                    </span>
                    <span className="block text-xs text-ink-500">Las de citación citan a quienes la deben.</span>
                  </span>
                </label>
              ) : null}
              {preguntarEnLinea && !tambienEnLinea && borradores.length > 0 && !publicarBorradores ? (
                <p className="mt-2 text-xs font-medium text-warn">Así nadie podrá hacerla hasta que publiques una jornada.</p>
              ) : null}
            </div>
          ) : null}
          {/* En la primera version nadie la esta cursando: la pregunta no decide nada (2026-12-16). */}
          {activity?.versions.some((row) => row.status !== 'DRAFT') ? (
          <div>
            <p className="mb-2 text-sm font-medium text-ink-900">Qué pasa con quienes ya la estaban cursando</p>
            <div className="space-y-2">
              {(Object.keys(MIGRATION_LABEL) as MigrationPolicy[]).map((policy) => (
                <label
                  key={policy}
                  className={cn(
                    'flex cursor-pointer gap-3 rounded-lg border p-3 text-sm',
                    migrationPolicy === policy ? 'border-primary bg-primary-soft' : 'border-line-strong',
                  )}
                >
                  <input
                    type="radio"
                    name="migration"
                    checked={migrationPolicy === policy}
                    onChange={() => setMigrationPolicy(policy)}
                    className="mt-0.5 h-4 w-4 accent-[var(--brand-primary)]"
                  />
                  <span>
                    <span className="block font-medium text-ink-900">{MIGRATION_LABEL[policy].title}</span>
                    <span className="block text-ink-500">{MIGRATION_LABEL[policy].detail}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
          ) : null}

          {!canPublish ? (
            <Field htmlFor="p-justification" label="Justificación" required hint="La lee quien aprueba. Mínimo 10 caracteres.">
              <Textarea
                id="p-justification"
                rows={3}
                value={justification}
                onChange={(event) => setJustification(event.target.value)}
              />
            </Field>
          ) : null}

          {publishError ? (
            <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
              {publishError}
            </p>
          ) : null}
        </div>
      </Drawer>

      <Drawer
        open={borrarOpen}
        onOpenChange={(abierto) => {
          setBorrarOpen(abierto);
          if (!abierto) {
            setModoPrueba(false);
            setConfirmacion('');
            setMotivoPrueba('');
          }
        }}
        title={modoPrueba ? 'Eliminar como formación de prueba' : 'Eliminar esta formación'}
        description={
          modoPrueba
            ? 'Ya se usó, así que no se borra: va a la papelera y se retira de todas partes.'
            : 'Deja de aparecer en el catálogo. Lo que ya curso alguien no se borra.'
        }
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setBorrarOpen(false)}>
              Cancelar
            </Button>
            {/* Se repite el objeto en el boton: "Si" a secas sobre algo destructivo no dice que se borra. */}
            {modoPrueba ? (
              <Button
                variant="danger"
                onClick={() => void eliminarComoPrueba()}
                loading={busy}
                disabled={confirmacion.trim().length === 0 || motivoPrueba.trim().length < 15}
              >
                Eliminar formación de prueba
              </Button>
            ) : (
              <Button variant="danger" onClick={() => void eliminarFormacion()} loading={busy}>
                Eliminar formacion
              </Button>
            )}
          </div>
        }
      >
        {modoPrueba ? (
          <div className="space-y-4">
            <p className="text-sm text-ink-700">
              <span className="font-medium text-ink-900">{activity.name}</span> tiene convocatorias o personas que ya la
              hicieron. Como formación de prueba:
            </p>
            <ul className="space-y-1 text-sm text-ink-500">
              <li>Va a la papelera y deja de aparecer para todos, también para el aprendiz.</li>
              <li>Sus convocatorias se cancelan y lo pendiente se exime con tu motivo.</li>
              <li>Sus constancias quedan ANULADAS con tu motivo: el código de verificación lo dirá.</li>
              <li>Nada se borra de la base, y queda en la auditoría con tu nombre.</li>
            </ul>
            <Field htmlFor="prueba-motivo" label="Motivo" required hint="Queda escrito en cada constancia anulada.">
              <Textarea
                id="prueba-motivo"
                rows={2}
                value={motivoPrueba}
                onChange={(e) => setMotivoPrueba(e.target.value)}
                placeholder="Formación de prueba creada por error"
              />
            </Field>
            <Field htmlFor="prueba-confirmacion" label={`Para confirmar, escribe su nombre: ${activity.name}`} required>
              <Input id="prueba-confirmacion" value={confirmacion} onChange={(e) => setConfirmacion(e.target.value)} />
            </Field>
          </div>
        ) : (
        <div className="space-y-3">
          <p className="text-sm text-ink-700">
            Se va a eliminar <span className="font-medium text-ink-900">{activity.name}</span>.
          </p>
          <ul className="space-y-1 text-sm text-ink-500">
            <li>Desaparece del catálogo y no se le puede exigir a nadie mas.</li>
            <li>El historico de quien la curso se conserva: la evidencia no se borra.</li>
            <li>Si tiene convocatorias, el sistema no la deja: primero se cancelan.</li>
          </ul>
        </div>
        )}
      </Drawer>
    </div>
  );
}

/**
 * LA PORTADA de la formacion (Decision #88).
 *
 * Debajo hay SIEMPRE una portada generada a partir del id, asi que esto no es un campo
 * obligatorio ni un hueco que rellenar: es una mejora. Por eso no lleva asterisco, se puede
 * quitar, y el texto dice que sin foto tambien se ve bien —si no, alguien subiria una foto
 * borrosa de WhatsApp solo por quitarse el aviso de encima, y eso se ve peor que la generada—.
 *
 * Se guarda AL INSTANTE y no espera al boton de guardar de la ficha: una foto no es evidencia y
 * no forma parte del borrador de la version (por eso vive en la actividad).
 */
function PortadaFormacion({
  activityId,
  seed,
  coverKey,
  colorHex,
  onChange,
}: {
  activityId: string;
  seed: string;
  coverKey: string | null;
  colorHex: string | null;
  onChange: (coverKey: string | null) => void;
}) {
  const { showToast } = useToast();
  const [subiendo, setSubiendo] = useState(false);
  const input = useRef<HTMLInputElement | null>(null);

  const guardar = async (clave: string | null) => {
    setSubiendo(true);
    try {
      await updateActivity(activityId, { coverKey: clave });
      onChange(clave);
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo guardar la portada', description: motivoDelError(error) });
    } finally {
      setSubiendo(false);
    }
  };

  return (
    <div className="group relative w-40 shrink-0">
      <ActivityCover seed={seed} colorHex={colorHex} coverKey={coverKey} variant="tile" className="w-full" />
      <div className="absolute inset-0 flex items-center justify-center gap-1.5 rounded-lg bg-black/55 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
        <button
          type="button"
          disabled={subiendo}
          onClick={() => input.current?.click()}
          className="focus-ring rounded-md bg-white/95 px-2.5 py-1.5 text-xs font-medium text-ink-900 disabled:opacity-60"
        >
          {subiendo ? 'Subiendo...' : coverKey ? 'Cambiar' : 'Subir foto'}
        </button>
        {coverKey ? (
          <button
            type="button"
            disabled={subiendo}
            onClick={() => void guardar(null)}
            className="focus-ring rounded-md bg-white/20 px-2.5 py-1.5 text-xs font-medium text-white disabled:opacity-60"
          >
            Quitar
          </button>
        ) : null}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={async (event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file) return;
          setSubiendo(true);
          try {
            const subido = await uploadMedia(file, 'cover');
            await guardar(subido.storageKey);
          } catch (error) {
            showToast({ kind: 'danger', title: 'No se pudo subir la imagen', description: motivoDelError(error) });
            setSubiendo(false);
          }
        }}
      />
      <p className="mt-1.5 text-center text-[11px] leading-tight text-ink-300">
        {coverKey ? 'Portada propia' : 'Sin foto se ve la portada generada'}
      </p>
    </div>
  );
}
