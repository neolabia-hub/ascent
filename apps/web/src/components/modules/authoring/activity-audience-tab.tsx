'use client';

import { Info, ShieldCheck, ShieldOff, ShieldX, SlidersHorizontal, UserPlus, Users } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { exigenciaInicial, quienDecide, type ActivityTypeConfig } from '@/lib/activity-type';
import { listCatalog, listPickableUsers, nombreConRama, type CatalogRow, type PickableUser } from '@/lib/admin-api';
import {
  createAssignments,
  EMPTY_RULE,
  listActivityRequirements,
  getExigenciaAlPublicar,
  guardarExigenciaAlPublicar,
  type ExigenciaAlPublicar,
  listAssignments,
  todasLasObligacionesDeLaFormacion,
  previewAudience,
  retireActivityRequirement,
  setActivityRequirement,
  waiveAssignment,
  type ActivityRequirement,
  type AssignmentRow,
  type AudiencePreview,
  type AudienceRule,
} from '@/lib/delivery-api';
import { formatDate } from '@/lib/format';
import { exigenciaDelTipo, resumenDeLaExigencia } from '@/lib/exigencia';
import { Ayuda } from '@/components/ui/ayuda';
import { EximirObligacion } from '@/components/modules/admin/eximir-obligacion';
import { SinFechaDeIngreso } from '@/components/modules/admin/sin-fecha-de-ingreso';
import { cn } from '@/components/ui/cn';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { MesDia } from '@/components/ui/mes-dia';
import { MultiSelect } from '@/components/ui/multi-select';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusPill } from '@/components/ui/status-pill';
import { TBody, THead, Table, Td, Th, Tr } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { motivoDelError } from '@/lib/api';
import { PLAZO_INDUCCION_DE_INGRESO } from '@neo-pulse/shared';
import { usePaginacion } from '@/components/ui/use-paginacion';

/**
 * QUIENES — a quien se le exige esta formacion, decidido AQUI y no en otra pantalla.
 *
 * Antes esto solo sabia crear obligaciones sueltas (una fila por persona, origen MANUAL). Para
 * lo que de verdad hace falta —"esto lo hacen los conductores, y quien entre de conductor mañana
 * tambien"— habia que salir al modulo de Asignaciones, crear una AUDIENCIA con nombre, volver y
 * crear un REQUISITO eligiendola de una lista: dos palabras que no son del negocio y tres
 * pantallas para decir una sola cosa.
 *
 * Ahora la pregunta se hace una vez y el sistema decide por debajo si eso es una audiencia nueva,
 * una que ya existia o la casilla de la matriz por cargo.
 *
 * Y LO QUE SE PREGUNTA DEPENDE DEL TIPO (`activity_types.config`, sembrado en el Sprint 1 y que
 * hasta ahora no leia nadie):
 *
 *   Induccion general / reinduccion  -> es para TODOS: no se ofrece marcar a nadie, porque
 *                                       marcar a mano a 116 personas solo puede salir mal.
 *   Induccion especifica             -> lo dice la matriz de cargos; se edita con novedad.
 *   Plan / extraordinaria / pildora  -> lo decide el analista, y por eso ahi si hay que marcarlo.
 */
/**
 * QUE CLASE DE OBLIGACION CREA CADA FORMA DE REPETIR.
 *
 * Una palabra, no una explicacion: la diferencia entre las dos que repiten no esta en el texto de
 * la opcion —"cada año" y "cada N meses" se leen igual de bien— sino en si todos vencen el mismo
 * dia o cada quien tiene el suyo. Eso es lo que hay que poder ver de un vistazo.
 */
type ModoRepite = 'NO' | 'MESES' | 'ANUAL' | 'INGRESO' | 'INDUCCION';

const COMO_SE_REPITE: Record<ModoRepite, string> = {
  INGRESO: 'AUTOMÁTICA: quien ya cumplió los meses desde su ingreso la debe al publicar; los demás, al cumplirlos.',
  INDUCCION: 'AUTOMÁTICA: igual, pero los meses se cuentan desde que terminó su inducción de ingreso.',
  NO: 'Se hace una vez y no vuelve.',
  ANUAL: 'CAMPANA: todos vencen el mismo día, sea cuando sea que la hicieran.',
  MESES: 'ANIVERSARIO: cada persona vence en su propia fecha, contada desde que la completo.',
};

/** Marca del panel de ajuste cuando lo que se ajusta es lo que se aplicara al publicar. */
const AL_PUBLICAR = 'al-publicar';

export function ActivityAudienceTab({
  activityId,
  activityName,
  typeConfig,
  hayContenidoPublicado,
}: {
  activityId: string;
  activityName: string;
  typeConfig: ActivityTypeConfig;
  /** Sin contenido publicado no se exige nada: obligar a algo que nadie puede hacer es peor. */
  hayContenidoPublicado: boolean;
}) {
  const { showToast } = useToast();
  const decide = quienDecide(typeConfig);
  /**
   * UNA CAPACITACION DEL PLAN NO PREGUNTA CUANDO VENCE NI SI SE REPITE (Decision #76).
   *
   * Los tres campos del plazo no significan nada aqui, y uno de ellos hacia daño:
   *   - "se le exige desde ahora / al ingresar": no cuelga del ingreso ni de entrar a un grupo,
   *     pasa el mes que diga el plan;
   *   - "vence a los N dias": inventaba un vencimiento que COMPETIA con el mes del plan, y de
   *     ahi salia que cada persona acabara con dos obligaciones de la misma formacion;
   *   - "se repite": la del año que viene es otro plan, no otra ronda de esta.
   *
   * Asi que aqui solo se pregunta A QUIENES, que es la unica decision real. El servidor fuerza
   * el disparador PLAN aunque el formulario mandara otra cosa: no es una preferencia de la
   * pantalla, es una consecuencia del tipo.
   */
  const esDelPlan = typeConfig.participatesInPlan;

  const [rows, setRows] = useState<AssignmentRow[] | null>(null);
  // `?? []` porque el hook va SIEMPRE, tambien mientras carga: un hook detras de un return
  // condicional se salta en el primer render y React lo castiga con "rendered fewer hooks".
  const { visibles: obligadosVisibles, paginador: paginadorObligados } = usePaginacion(rows ?? []);
  const [total, setTotal] = useState(0);
  const [requirements, setRequirements] = useState<ActivityRequirement[] | null>(null);
  /** Cuantas obligaciones se pusieron A MANO, sin regla detras. Ver `load`. */
  const [sueltas, setSueltas] = useState(0);
  const [catalogs, setCatalogs] = useState<{
    jobTitles: CatalogRow[];
    areas: CatalogRow[];
    regionals: CatalogRow[];
    services: CatalogRow[];
  } | null>(null);
  const [people, setPeople] = useState<PickableUser[]>([]);
  const [peopleError, setPeopleError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  /** El alcance en construccion. La induccion general no necesita facetas: es toda la empresa. */
  const [scope, setScope] = useState<AudienceRule>({ ...EMPTY_RULE });
  const [reach, setReach] = useState<number | null>(null);
  /** Una muestra de a quienes alcanza, para poder ENSENARLOS y no solo contarlos. */
  const [muestra, setMuestra] = useState<AudiencePreview['sample']>([]);
  const [verAlcance, setVerAlcance] = useState(false);
  const [plazo, setPlazo] = useState({
    /** ON_HIRE ancla en la fecha de ingreso; ON_JOIN, en el momento en que se empieza a exigir. */
    // Lo que diga el tipo en Configuracion (2026-12-14); si no dice nada, lo de siempre.
    trigger: exigenciaInicial(typeConfig).trigger,
    dias: String(exigenciaInicial(typeConfig).dias),
    everyMonths: typeConfig.defaultRecurrenceMonths ? String(typeConfig.defaultRecurrenceMonths) : '',
    /** Como se repite: no, cada N meses, o cada año en una fecha fija (campaña anual). */
    modoRepite: (typeConfig.defaultAnnualDate
      ? 'ANUAL'
      : typeConfig.defaultRecurrenceMonths
        ? typeConfig.defaultRecurrenceAnchor === 'HIRE' ? 'INGRESO' : typeConfig.defaultRecurrenceAnchor === 'INDUCTION' ? 'INDUCCION' : 'MESES'
        : 'NO') as ModoRepite,
    fixedDate: typeConfig.defaultAnnualDate ?? '',
    /** A quien alcanza: solo los nuevos (desde que se exigio) o tambien los que ya estan. */
    alcance: 'TODOS' as 'NUEVOS' | 'TODOS',
  });
  const [novedad, setNovedad] = useState('');
  /** El requisito que se esta corrigiendo, si hay alguno. */
  const [ajustando, setAjustando] = useState<string | null>(null);
  /*
    UN GRUPO ADEMAS DE TODA LA EMPRESA (2026-09-30), en los tipos que se exigen solos.

    La induccion de ingreso alcanza a quien entre desde que se publico, y la gente que ya estaba no
    la tiene. El cliente pidio poder dársela a un grupo —«a todo bodega, que ya esta»— como en los
    demas tipos. Se hace con una regla APARTE, al lado de la automatica, que no se toca: esa es la
    que garantiza que ningun ingreso se quede sin induccion.

    `porGrupo` vale tambien al AJUSTAR una de esas reglas de grupo: su alcance tiene facetas, y hay
    que enseñarlas para poder cambiarlas. La automatica no tiene ninguna, y por eso no las enseña.

    ─── TAMBIEN EN LA REINDUCCION (2026-10-06) ───

    Se dejo fuera con el argumento de que «ya alcanza a todos», y no siempre es cierto: la gracia
    por ingreso reciente deja fuera a quien entro hace poco, y si la automatica se retira no queda
    forma de exigirla solo a una parte. El cliente pidio que se comporte igual que la induccion
    general. El motor no duplica: a quien ya la debe por la regla de toda la empresa, la del grupo
    no le crea otra.
  */
  const [grupoAbierto, setGrupoAbierto] = useState(false);
  /** «Solo en una parte del cargo», plegado: casi siempre la matriz es nacional (#206). */
  const [acotarCargo, setAcotarCargo] = useState(false);
  /*
    COMO SE EXIGIRA AL PUBLICAR, ajustado para ESTA formacion (2026-12-16, Decision #199).

    En los tipos que se exigen solos, lo del tipo es el defecto. Si esta formacion necesita otra
    cosa, se ajusta ANTES de publicar —con los mismos campos de «Ajustar»— y el servidor lo aplica
    al publicar. Antes habia que publicarla con lo del tipo y corregir despues, y en ese rato ya se
    exigia de una forma que no era la que se queria.
  */
  const [alPublicar, setAlPublicar] = useState<ExigenciaAlPublicar | null>(null);
  const ajustandoAlPublicar = ajustando === AL_PUBLICAR;
  /**
   * Si lo que se AJUSTA es una regla de grupo. Se guarda al abrir el ajuste y no se deduce del
   * alcance que se esta editando: si se dedujera, desmarcar todos los campos convertiria el ajuste
   * en «toda la empresa» y el guardado pisaria la regla automatica.
   */
  const [ajustandoGrupo, setAjustandoGrupo] = useState(false);
  const porGrupo = decide === 'TODOS' && (grupoAbierto || (ajustando !== null && ajustandoGrupo));

  // Lo ajustado para publicar solo importa antes de publicar y en los tipos que se exigen solos.
  useEffect(() => {
    if (decide !== 'TODOS' || hayContenidoPublicado || esDelPlan) {
      setAlPublicar(null);
      return;
    }
    void getExigenciaAlPublicar(activityId)
      .then((respuesta) => setAlPublicar(respuesta.exigencia))
      .catch(() => setAlPublicar(null));
  }, [activityId, decide, hayContenidoPublicado, esDelPlan]);

  /** Obligaciones sueltas: el atajo para cuando no hay regla que lo cubra. */
  const [manual, setManual] = useState<{ userIds: string[]; dueAt: string }>({ userIds: [], dueAt: '' });

  const load = useCallback(async () => {
    try {
      const [page, reqs, aMano] = await Promise.all([
        // Todas, no la primera pagina: con mas de 20 obligados el resto no se podia ver ni eximir.
        todasLasObligacionesDeLaFormacion(activityId),
        listActivityRequirements(activityId),
        /*
          LAS SUELTAS, CONTADAS APARTE (2026-09-04).

          "Lo que se exige hoy" listaba SOLO reglas, y la tabla de abajo cuenta a todo el mundo. Al
          agregar tres personas por "O a personas concretas", el total de abajo pasaba de 460 a 463
          y arriba no cambiaba nada: tres obligaciones vivas sin un solo renglon que dijera de donde
          salen. Lo reporto el cliente, que hizo la suma y no le cuadro.

          Se le pide el conteo al SERVIDOR en vez de contarlo sobre `page.items`, porque esa lista
          viene paginada: con 463 personas, las sueltas pueden estar en cualquier pagina.
        */
        listAssignments({ targetId: activityId, source: 'MANUAL' }),
      ]);
      setRows(page.items);
      setTotal(page.total);
      setRequirements(reqs);
      setSueltas(aMano.total);
    } catch {
      setRows([]);
      setRequirements([]);
      setSueltas(0);
    }
  }, [activityId]);

  /*
    SE VUELVE A PREGUNTAR AL PUBLICAR (2026-09-03).

    Publicar crea SOLO el requisito que pide el tipo —la induccion se exige sola, sin que nadie
    pulse nada—, y eso pasa en la cabecera de la pantalla, no aqui. Esta pestana cargaba una vez al
    montarse: si estabas en ella al publicar, seguia ensenando "no se le exige a nadie" sobre algo
    que acababa de exigirse, y solo se corregia al irse a otra pestana y volver. Reportado asi
    mismo por el cliente.
  */
  useEffect(() => {
    void load();
  }, [load, hayContenidoPublicado]);

  useEffect(() => {
    void Promise.all([
      listCatalog('job-titles'),
      listCatalog('areas'),
      listCatalog('regionals'),
      listCatalog('services'),
    ])
      .then(([jobTitles, areas, regionals, services]) =>
        setCatalogs({
          jobTitles: jobTitles.filter((row) => row.active),
          areas: areas.filter((row) => row.active),
          regionals: regionals.filter((row) => row.active),
          services: services.filter((row) => row.active),
        }),
      )
      .catch(() => undefined);
    // `listUsers({ pageSize: 200 })` devolvia 422 SIEMPRE (el servidor topa en 100) y el catch
    // vacio lo escondia: el selector salia sin nadie dentro y parecia que no habia personas.
    void listPickableUsers()
      .then(setPeople)
      .catch(() => setPeopleError('No se pudo cargar la lista de personas.'));
  }, [load]);

  /**
   * Los cargos que YA tienen esta formacion exigida, para que la induccion especifica se abra con
   * lo que hay puesto y no en blanco. Es la matriz por cargo, vista de lado.
   */
  useEffect(() => {
    if (!requirements || decide !== 'POR_CARGO') return;
    const marcados = [...new Set(requirements.flatMap((requirement) => requirement.scope.jobTitleIds))];
    setScope((previo) => (previo.jobTitleIds.length === 0 ? { ...previo, jobTitleIds: marcados } : previo));
  }, [requirements, decide]);

  /**
   * A cuanta gente alcanza el alcance que se esta armando, ANTES de guardarlo. Sin esta cifra,
   * crear un requisito es firmar a ciegas: la primera señal de que alcanzaba a 116 personas
   * llegaria cuando ya les hubiera llegado el aviso a las 116.
   */
  useEffect(() => {
    const todaLaEmpresa = decide === 'TODOS' && !porGrupo;
    const consultar = todaLaEmpresa ? EMPTY_RULE : scope;
    if (!todaLaEmpresa && sinMarcar(scope)) {
      setReach(null);
      return;
    }
    void previewAudience(consultar)
      .then((preview) => {
        setReach(preview.count);
        setMuestra(preview.sample);
      })
      .catch(() => setReach(null));
  }, [scope, decide, porGrupo]);



  const exigir = async () => {
    setBusy(true);
    try {
      if (ajustandoAlPublicar) {
        const guardada = await guardarExigenciaAlPublicar(activityId, {
          trigger: plazo.trigger,
          dueDaysAfterTrigger: Number(plazo.dias || 0),
          everyMonths:
            (plazo.modoRepite === 'MESES' || plazo.modoRepite === 'INGRESO' || plazo.modoRepite === 'INDUCCION') && plazo.everyMonths
              ? Number(plazo.everyMonths)
              : null,
          fixedDate: plazo.modoRepite === 'ANUAL' && plazo.fixedDate ? plazo.fixedDate : null,
          recurrenceAnchor:
            plazo.modoRepite === 'INGRESO' ? 'HIRE' : plazo.modoRepite === 'INDUCCION' ? 'INDUCTION' : 'COMPLETED',
          alcance: plazo.alcance,
        });
        setAlPublicar(guardada.exigencia);
        setAjustando(null);
        showToast({
          kind: 'success',
          title: 'Ajuste guardado',
          description: 'Se aplicará al publicar el contenido. Hasta entonces no se le exige a nadie.',
        });
        return;
      }
      const result = await setActivityRequirement(activityId, {
        // El grupo NUNCA viaja vacio (el boton lo impide): vacio seria «toda la empresa» y pisaria
        // la regla automatica en vez de crear otra al lado.
        scope: decide === 'TODOS' && !porGrupo ? EMPTY_RULE : scope,
        trigger: plazo.trigger,
        dueDaysAfterTrigger: Number(plazo.dias || 0),
        everyMonths:
          (plazo.modoRepite === 'MESES' || plazo.modoRepite === 'INGRESO' || plazo.modoRepite === 'INDUCCION') && plazo.everyMonths
            ? Number(plazo.everyMonths)
            : null,
        fixedDate: plazo.modoRepite === "ANUAL" && plazo.fixedDate ? plazo.fixedDate : null,
        recurrenceAnchor:
          plazo.modoRepite === 'INGRESO' ? 'HIRE' : plazo.modoRepite === 'INDUCCION' ? 'INDUCTION' : 'COMPLETED',
        alcance: plazo.alcance,
        reason: novedad.trim() || null,
      });
      setNovedad('');
      setAjustando(null);
      if (decide === 'TODOS') {
        setAjustandoGrupo(false);
        setGrupoAbierto(false);
        setScope({ ...EMPTY_RULE });
      }
      await load();
      showToast({
        kind: 'success',
        title: result.updated ? 'Alcance actualizado' : `Se le exige a ${result.audienceName}`,
        /**
         * En una capacitacion del plan NO nace ninguna obligacion aqui, y decir "nadie nuevo quedo
         * obligado" —que es lo que salia— se lee como que algo fallo. No fallo: es que todavia no
         * toca. Nacen al aprobar el plan, y eso es lo que hay que decir.
         */
        description: esDelPlan
          ? reach !== null
            ? `${reach} personas quedan en el alcance. Sus obligaciones nacen al aprobar el plan.`
            : 'Sus obligaciones nacen al aprobar el plan.'
          : (result.retiradas ?? 0) > 0
            ? `Se retiró lo pendiente a ${result.retiradas} ${result.retiradas === 1 ? 'persona antigua' : 'personas antiguas'}: ahora es solo para los nuevos.`
            : result.created > 0
            ? `Nacieron ${result.created} obligaciones para quienes ya estan.`
            : plazo.modoRepite === 'INGRESO' || plazo.modoRepite === 'INDUCCION'
              ? 'Nadie cumple todavía los meses: le aparecerá a cada persona cuando los cumpla.'
              : 'Nadie nuevo quedo obligado: los que estan ya la tenian.',
      });
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo guardar a quien se le exige', description: motivoDelError(error) });
    } finally {
      setBusy(false);
    }
  };


  /**
   * Abrir el panel con lo que ese requisito tiene puesto, para corregirlo.
   *
   * Guardar encima lo ACTUALIZA en vez de crear otro —la audiencia es la misma, y se reconoce por
   * su forma—, asi que cambiar "vence a los 30 dias" por "a los 15" no toca las obligaciones ya
   * vivas: solo cambia la regla de las que nazcan.
   */
  const abrirAjuste = (requirement: ActivityRequirement) => {
    setScope(requirement.scope);
    setPlazo({
      trigger: requirement.trigger === 'ON_HIRE' ? 'ON_HIRE' : 'ON_JOIN',
      dias: String(requirement.dueDaysAfterTrigger),
      modoRepite: requirement.fixedDate
        ? 'ANUAL'
        : requirement.everyMonths
          ? requirement.recurrenceAnchor === 'HIRE' ? 'INGRESO' : requirement.recurrenceAnchor === 'INDUCTION' ? 'INDUCCION' : 'MESES'
          : 'NO',
      everyMonths: requirement.everyMonths ? String(requirement.everyMonths) : '',
      fixedDate: requirement.fixedDate ?? '',
      alcance: requirement.soloNuevos ? 'NUEVOS' : 'TODOS',
    });
    setAjustando(requirement.id);
    setAjustandoGrupo(!sinMarcar(requirement.scope));
    setGrupoAbierto(false);
  };

  /** El ajuste antes de publicar: abre con lo ya ajustado o, si no hay, con lo del tipo. */
  const abrirAjusteAlPublicar = () => {
    const base = alPublicar ?? exigenciaDelTipo(typeConfig);
    setScope({ ...EMPTY_RULE });
    setPlazo({
      trigger: base.trigger,
      dias: String(base.dueDaysAfterTrigger),
      modoRepite: base.fixedDate
        ? 'ANUAL'
        : base.everyMonths
          ? base.recurrenceAnchor === 'HIRE' ? 'INGRESO' : base.recurrenceAnchor === 'INDUCTION' ? 'INDUCCION' : 'MESES'
          : 'NO',
      everyMonths: base.everyMonths ? String(base.everyMonths) : '',
      fixedDate: base.fixedDate ?? '',
      alcance: base.alcance,
    });
    setAjustando(AL_PUBLICAR);
    setAjustandoGrupo(false);
    setGrupoAbierto(false);
  };

  const volverALoDelTipo = async () => {
    setBusy(true);
    try {
      await guardarExigenciaAlPublicar(activityId, null);
      setAlPublicar(null);
      setAjustando(null);
      showToast({ kind: 'success', title: 'Vuelve a lo del tipo', description: 'Al publicar se exigirá como dice el tipo de formación.' });
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo deshacer el ajuste', description: motivoDelError(error) });
    } finally {
      setBusy(false);
    }
  };

  /** Abre el panel para exigirla ADEMAS a un grupo. Por defecto «desde ahora»: es para quien ya esta. */
  const abrirGrupo = () => {
    setScope({ ...EMPTY_RULE });
    setPlazo((previo) => ({ ...previo, trigger: 'ON_JOIN', dias: '30' }));
    setAjustando(null);
    setGrupoAbierto(true);
  };
  const cerrarGrupo = () => {
    setScope({ ...EMPTY_RULE });
    setGrupoAbierto(false);
  };

  const retirar = async (requirement: ActivityRequirement) => {
    setBusy(true);
    try {
      await retireActivityRequirement(activityId, requirement.id);
      await load();
      showToast({
        kind: 'success',
        title: 'Requisito retirado',
        description: 'Lo pendiente queda retirado; lo que ya se cumplio no se toca.',
      });
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo retirar', description: motivoDelError(error) });
    } finally {
      setBusy(false);
    }
  };

  /*
    EXIMIR A UNA PERSONA, DESDE LA LISTA EN LA QUE SE LA ESTA MIRANDO (2026-09-03).

    "Retirar" quita el requisito ENTERO —deja de exigirsele al cargo— y no habia forma de sacar a
    UNA persona sin salir a Asignaciones, filtrar y encontrarla otra vez. La pregunta se hace aqui:
    se esta leyendo "Quienes la tienen que hacer" y se ve el nombre de quien no puede hacerla.

    Es la misma ventana y el mismo endpoint que Asignaciones. La obligacion no se borra: queda
    eximida con motivo, que es lo que se enseña en una auditoria.
  */
  const [eximiendo, setEximiendo] = useState<AssignmentRow | null>(null);
  const eximir = async (motivo: string) => {
    if (!eximiendo) return;
    try {
      await waiveAssignment(eximiendo.id, motivo);
      await load();
      showToast({
        kind: 'success',
        title: 'Obligación eximida',
        description: 'Deja de contar para el cumplimiento y queda con el motivo en el registro.',
      });
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo eximir', description: motivoDelError(error) });
    }
  };

  const asignarPersonas = async () => {
    setBusy(true);
    try {
      const result = await createAssignments({
        targetId: activityId,
        userIds: manual.userIds,
        dueAt: manual.dueAt || null,
      });
      setManual({ userIds: [], dueAt: '' });
      await load();
      showToast({
        kind: 'success',
        title: `${result.created} obligaciones creadas`,
        description: result.skipped > 0 ? `${result.skipped} ya la tenian pendiente.` : undefined,
      });
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo asignar', description: motivoDelError(error) });
    } finally {
      setBusy(false);
    }
  };

  const yaEsDeTodos = (requirements ?? []).some((requirement) => requirement.reachesEveryone);
  /** Se exige sola y todavia no: lo que se ve es lo que pasara al publicar. */
  const antesDePublicar = decide === 'TODOS' && !hayContenidoPublicado && !esDelPlan && !yaEsDeTodos;
  /** El tipo vuelve por aniversario de INGRESO: la reinduccion automatica (2026-10-06). */
  const porIngreso =
    !typeConfig.defaultAnnualDate &&
    typeConfig.defaultRecurrenceMonths !== null &&
    (typeConfig.defaultRecurrenceAnchor === 'HIRE' || typeConfig.defaultRecurrenceAnchor === 'INDUCTION');
  /*
    «SE LE EXIGE» Y «VENCE A LOS» NO SE PREGUNTAN CUANDO LA FECHA LA PONE EL CALENDARIO (2026-10-06).
    En una campaña vence en la fecha de la campaña, y por ingreso en el aniversario de cada quien:
    los dos campos no deciden nada ahi. Lo pregunto el cliente viendo la reinduccion.
  */
  const fechaDeCalendario =
    plazo.modoRepite === 'ANUAL' || plazo.modoRepite === 'INGRESO' || plazo.modoRepite === 'INDUCCION';
  /**
   * LA AUTOMATICA SE RETIRO (2026-09-30): publicada, del tipo que se exige solo, y sin regla de toda
   * la empresa viva. La lista de «Lo que se exige hoy» solo trae las activas, asi que una retirada
   * desaparecia sin rastro y no habia forma de volver a encenderla. Paso en produccion.
   */
  const retirada = decide === 'TODOS' && hayContenidoPublicado && requirements !== null && !yaEsDeTodos && !esDelPlan;

  /**
   * Vuelve a exigirla a toda la empresa con el plazo QUE PONE EL TIPO, el mismo que al publicar: -1
   * dia del ingreso en la de ingreso (D1072: previa al inicio), un mes en las demas. El servidor
   * reconoce la regla por su alcance y la REACTIVA en vez de crear otra, con su corte de «solo
   * nuevos» intacto, y devuelve lo que ella misma habia retirado.
   */
  const volverAExigir = async () => {
    setBusy(true);
    try {
      await setActivityRequirement(activityId, {
        scope: EMPTY_RULE,
        trigger: typeConfig.requiresBeforeHire ? 'ON_HIRE' : 'ON_JOIN',
        // El plazo del TIPO, el mismo con el que la crea la publicacion (2026-10-01).
        dueDaysAfterTrigger:
          (typeConfig as { defaultDueDays?: number | null }).defaultDueDays ??
          (typeConfig.requiresBeforeHire ? PLAZO_INDUCCION_DE_INGRESO : 30),
        everyMonths: typeConfig.defaultAnnualDate ? null : typeConfig.defaultRecurrenceMonths,
        fixedDate: typeConfig.defaultAnnualDate,
        recurrenceAnchor: typeConfig.defaultRecurrenceAnchor,
        // Como al publicar: la de ingreso, solo a los nuevos; las demas, a todos (2026-12-14).
        alcance: typeConfig.requiresBeforeHire ? 'NUEVOS' : 'TODOS',
        reason: null,
      });
      await load();
      showToast({
        kind: 'success',
        title: 'Se vuelve a exigir',
        description: typeConfig.requiresBeforeHire
          ? 'Como al publicarla: solo a quienes ingresen. Para incluir también a los antiguos, usa «Ajustar».'
          : 'A toda la empresa.',
      });
    } catch (error) {
      showToast({ kind: 'danger', title: 'No se pudo volver a exigir', description: motivoDelError(error) });
    } finally {
      setBusy(false);
    }
  };
  /** Todas sus reglas obligan solo a quien entre desde ahora: hoy puede no haber NADIE, y esta bien. */
  const soloParaNuevos =
    (requirements ?? []).length > 0 && (requirements ?? []).every((requirement) => requirement.soloNuevos);
  /*
    LA NOVEDAD SE PIDE AL CAMBIAR, NO AL DECLARAR (2026-09-03).

    Montar la matriz del piloto son decenas de casillas seguidas, y ahi no hay ninguna novedad que
    contar: se esta escribiendo el documento, no modificandolo. Pedirla en cada una convierte el
    control en un tramite que se rellena con "carga inicial" cuarenta veces, y un campo que
    siempre dice lo mismo deja de informar.

    Cuando la casilla YA existe —se ajusta el plazo, se cambia el alcance, se vuelve a exigir algo
    que se habia retirado— si la hay, y es la frase que va a leer el auditor. El servidor exige lo
    mismo, para que no dependa de esta pantalla.
  */
  const claveDeAlcance = (rule: AudienceRule): string =>
    [
      rule.match,
      [...rule.jobTitleIds].sort().join('|'),
      [...rule.jobTitleTypeIds].sort().join('|'),
      [...rule.areaIds].sort().join('|'),
      [...rule.regionalIds].sort().join('|'),
      [...rule.serviceIds].sort().join('|'),
      [...rule.employmentTypes].sort().join('|'),
      [...rule.roadActors].sort().join('|'),
    ].join('#');
  const esCambio =
    ajustando !== null ||
    (requirements ?? []).some((requirement) => claveDeAlcance(requirement.scope) === claveDeAlcance(scope));
  const pideNovedad = decide === 'POR_CARGO' && esCambio;
  const novedadLista = !pideNovedad || novedad.trim().length >= 10;
  const puedeExigir =
    !busy &&
    novedadLista &&
    (porGrupo
      ? !sinMarcar(scope)
      : ajustando !== null || (decide === 'TODOS' ? !yaEsDeTodos : !sinMarcar(scope)));

  return (
    <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
      <div className="space-y-4">
        {/*
          EN EL PLAN, «QUIENES» SE LEE, NO SE LLENA (2026-12-17, #210). El grupo se elige en cada
          jornada y llega aqui solo; tener ademas el editor era el doble trabajo del que se quejo el
          cliente, y dos sitios para decir lo mismo acaban diciendo cosas distintas.
        */}
        {esDelPlan ? (
          <section className="card p-5">
            <h2 className="font-display text-base font-semibold text-ink-900">A quién va</h2>
            <p className="mt-2 text-sm text-ink-700">
              En una capacitación del plan se dice en cada jornada: al programarla eliges <strong>para quiénes es</strong>, y
              ese grupo aparece aquí solo.
            </p>
            <p className="mt-2 text-sm text-ink-500">
              Las obligaciones nacen al aprobar el plan, con el vencimiento del mes en que quedó programada. Quien entre
              después no la debe.
            </p>
          </section>
        ) : (
        <>
        <section className="card p-5">
          <h2 className="font-display text-base font-semibold text-ink-900">A quien se le exige</h2>

          {!catalogs ? (
            <Skeleton className="mt-4 h-64 w-full" />
          ) : (
            <div className="mt-4 space-y-4">
              {decide === 'TODOS' ? (
                <div className="rounded-lg border border-line bg-paper px-4 py-3">
                  <div className="flex items-start gap-2">
                    <ShieldCheck
                      size={16}
                      className={cn('mt-0.5 shrink-0', yaEsDeTodos ? 'text-ok' : 'text-info')}
                      strokeWidth={1.75}
                    />
                    <div>
                      {/*
                        ANTES DE PUBLICAR, UNA LINEA (2026-12-16, pedido del cliente: «dice mucho»). Lo que
                        va a pasar —a quien y cuando vence— en una frase, igual que el cajon de publicar
                        (`lib/exigencia.ts`). El porque, detras del icono.
                      */}
                      {antesDePublicar ? (
                        <>
                          <p className="flex items-center gap-1.5 text-sm font-medium text-ink-900">
                            {alPublicar ? 'Ajustada para esta formación' : 'Al publicar se exigirá sola'}
                            <Ayuda sobre="cómo se exige al publicar">
                              {typeConfig.requiresBeforeHire
                                ? 'Es una inducción de ingreso: se exige a quien ingrese a la empresa desde que se publica, según su fecha de ingreso y no el día en que se carga a la plataforma. A quien ya estaba no se le exige: su inducción se hizo cuando entró; lo que le toca cada año es la reinducción. No hay que marcar a nadie.'
                                : porIngreso
                                  ? 'Vuelve en el aniversario de cada persona: quien ya cumplió los meses la debe al publicar, y los demás cuando los cumplan. No hay que marcar a nadie.'
                                  : 'Se exige a toda la empresa al publicar, y a quien entre después. No hay que marcar a nadie.'}{' '}
                              {alPublicar
                                ? 'Esta formación tiene un ajuste propio: manda sobre lo que dice el tipo.'
                                : 'Si esta formación necesita otra cosa, usa «Ajustar»: las demás de este tipo no cambian.'}
                            </Ayuda>
                          </p>
                          <p className="mt-0.5 text-sm text-ink-500">
                            {resumenDeLaExigencia(alPublicar ?? exigenciaDelTipo(typeConfig))}
                          </p>
                        </>
                      ) : (
                        <>
                      <p className="text-sm font-medium text-ink-900">
                        {yaEsDeTodos ? 'Ya se le exige a toda la empresa' : retirada ? 'La regla automática está retirada' : 'Es para toda la empresa'}
                      </p>
                      <p className="mt-0.5 text-sm text-ink-500">
                        {yaEsDeTodos
                          ? 'Se aplicó sola al publicar. Para cambiarla, «Ajustar» en lo que se exige hoy.'
                          : retirada
                            ? typeConfig.requiresBeforeHire
                              ? 'Hoy no se le exige a quien ingresa. Vuelve a exigirla para que ningún ingreso se quede sin ella.'
                              : 'Hoy no se le exige a nadie por esta regla. Vuelve a exigirla a toda la empresa.'
                            : 'Se exige a toda la empresa.'}
                      </p>
                        </>
                      )}
                      {/*
                        LO QUE VA A PASAR AL PUBLICAR, DICHO ANTES (2026-09-03).

                        Los campos de plazo y recurrencia no se enseñan aqui a proposito —no hay
                        nada que decidir: lo pone el tipo— pero de ahi se paso a no decir NADA, y
                        una reinduccion publicada obliga a la empresa entera con un vencimiento y
                        una campaña anual que el usuario no vio en ninguna parte. No tener que
                        rellenar un campo no es lo mismo que no tener derecho a saberlo.
                      */}
                      {!yaEsDeTodos && porIngreso && !antesDePublicar ? (
                        <p className="mt-1 text-sm text-ink-500">
                          Vuelve cada {typeConfig.defaultRecurrenceMonths} meses, contados desde{' '}
                          <strong className="font-medium text-ink-700">
                            {typeConfig.defaultRecurrenceAnchor === 'INDUCTION' ? 'su inducción de ingreso' : 'su fecha de ingreso'}
                          </strong>
                          .
                        </p>
                      ) : null}
                      {!yaEsDeTodos && !typeConfig.requiresBeforeHire && !porIngreso && !antesDePublicar ? (
                        <p className="mt-1 text-sm text-ink-500">
                          Vencera <strong className="font-medium text-ink-700">al mes</strong> de publicarla
                          {typeConfig.defaultAnnualDate
                            ? `, y se repetira cada año antes del ${diaYMes(typeConfig.defaultAnnualDate)}.`
                            : typeConfig.defaultRecurrenceMonths
                              ? `, y se repetira cada ${typeConfig.defaultRecurrenceMonths} meses.`
                              : ', y no se repite.'}
                        </p>
                      ) : null}
                      {/*
                        CUANTAS Y QUIENES, antes de publicar. Saber "a todos" no es saber a cuantos:
                        el numero es lo que hace que alguien mire dos veces antes de publicar algo
                        que va a obligar a la empresa entera.

                        NO SE ENSENA EN UNA INDUCCION DE INGRESO (2026-09-03). Ahi ese numero es el
                        tamaño de la audiencia, no a cuanta gente va a obligar — que hoy es CERO,
                        porque solo alcanza a quien entre a partir de ahora. Ensenar "768" al lado
                        de "se exigira a quien entre desde ahora" son dos frases que se contradicen,
                        y la salvaguarda de "mira dos veces antes de obligar a la empresa entera"
                        no tiene nada que vigilar cuando no obliga a nadie.
                      */}
                      {!yaEsDeTodos && !typeConfig.requiresBeforeHire && !porIngreso && reach !== null ? (
                        <button
                          type="button"
                          onClick={() => setVerAlcance((visible) => !visible)}
                          className="focus-ring mt-1 rounded text-xs font-medium text-info hover:underline"
                        >
                          {verAlcance ? 'Ocultar quiénes son' : `Ver quienes son (${reach})`}
                        </button>
                      ) : null}
                    </div>
                  </div>
                  {antesDePublicar && ajustando === null ? (
                    <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-line pt-3">
                      <Button variant="outline" size="sm" onClick={abrirAjusteAlPublicar} disabled={busy}>
                        <SlidersHorizontal size={14} aria-hidden="true" />
                        {alPublicar ? 'Cambiar el ajuste' : 'Ajustar para esta formación'}
                      </Button>
                      {alPublicar ? (
                        <button
                          type="button"
                          onClick={() => void volverALoDelTipo()}
                          disabled={busy}
                          className="focus-ring rounded text-xs font-medium text-ink-500 hover:text-ink-900 hover:underline"
                        >
                          Volver a lo del tipo
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                  {/* La lista, si la piden. Nombres, no un numero suelto. */}
                  {verAlcance && muestra.length > 0 ? (
                    <ul className="mt-3 max-h-48 space-y-1 overflow-y-auto border-t border-line pt-3">
                      {muestra.map((persona) => (
                        <li key={persona.id} className="text-xs text-ink-700">
                          {persona.fullName}
                          <span className="text-ink-500"> · {persona.jobTitle.name}</span>
                        </li>
                      ))}
                      {reach !== null && reach > muestra.length ? (
                        <li className="pt-1 text-xs text-ink-500">y {reach - muestra.length} personas mas.</li>
                      ) : null}
                    </ul>
                  ) : null}
                </div>
              ) : null}

              {decide === 'POR_CARGO' ? (
                <Field
                  htmlFor="q-jobs"
                  label="Cargos que la deben hacer"
                  ayuda="Es la matriz de competencia: quien entre con uno de estos cargos la tendra sin que nadie la asigne."
                >
                  <MultiSelect
                    id="q-jobs"
                    placeholder="Ningún cargo"
                    options={catalogs.jobTitles.map((row) => ({
                      id: row.id,
                      label: row.name,
                      hint: row.jobTitleType?.name,
                    }))}
                    value={scope.jobTitleIds}
                    onChange={(jobTitleIds) => setScope({ ...scope, jobTitleIds })}
                  />
                </Field>
              ) : null}

              {/*
                SOLO EN UNA PARTE DEL CARGO (2026-12-17, #206, la consulta de corporativo: «solo los
                auxiliares de bodega de Bucaramanga»). La matriz sigue siendo POR CARGO; esto es un filtro
                opcional que se CRUZA con el cargo. Plegado: lo normal es que sea para todo el cargo, y
                con las jornadas acotadas basta cuando lo que cambia es solo donde se dicta.
              */}
              {decide === 'POR_CARGO' && !esDelPlan ? (
                acotarCargo || scope.regionalIds.length + scope.areaIds.length + scope.serviceIds.length > 0 ? (
                  <div className="space-y-3 rounded-lg border border-line px-3 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[13px] font-medium text-ink-900">Solo en una parte del cargo</p>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setScope({ ...scope, regionalIds: [], areaIds: [], serviceIds: [] });
                          setAcotarCargo(false);
                        }}
                      >
                        Para todo el cargo
                      </Button>
                    </div>
                    <Field htmlFor="q-cargo-regionals" label="Solo en estas regionales">
                      <MultiSelect
                        id="q-cargo-regionals"
                        placeholder="Todas"
                        options={catalogs.regionals.map((row) => ({ id: row.id, label: row.name }))}
                        value={scope.regionalIds}
                        onChange={(regionalIds) => setScope({ ...scope, regionalIds })}
                      />
                    </Field>
                    <Field htmlFor="q-cargo-areas" label="Solo en estas áreas">
                      <MultiSelect
                        id="q-cargo-areas"
                        placeholder="Todas"
                        options={catalogs.areas.map((row) => ({ id: row.id, label: nombreConRama(row, catalogs.areas) }))}
                        value={scope.areaIds}
                        onChange={(areaIds) => setScope({ ...scope, areaIds })}
                      />
                    </Field>
                    <Field htmlFor="q-cargo-services" label="Solo en estos servicios" hint="Solo alcanza a quien lo tenga puesto en su ficha.">
                      <MultiSelect
                        id="q-cargo-services"
                        placeholder="Todos"
                        options={catalogs.services.map((row) => ({ id: row.id, label: row.name }))}
                        value={scope.serviceIds}
                        onChange={(serviceIds) => setScope({ ...scope, serviceIds })}
                      />
                    </Field>
                    <p className="text-xs text-ink-500">
                      Se cruza con el cargo: la deben solo quienes tengan el cargo <strong>y</strong> estén en lo marcado. Si lo
                      que cambia es solo dónde se dicta, basta acotar la jornada en Convocatorias.
                    </p>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setAcotarCargo(true)}
                    className="focus-ring rounded text-xs font-medium text-ink-500 hover:text-ink-900 hover:underline"
                  >
                    Solo en una parte del cargo (una regional, un área, un servicio)
                  </button>
                )
              ) : null}

              {retirada && ajustando === null && !grupoAbierto ? (
                <Button className="w-full" onClick={() => void volverAExigir()} loading={busy}>
                  <ShieldCheck size={16} />
                  Volver a exigirla a toda la empresa
                </Button>
              ) : null}

              {/*
                ADEMAS, A UN GRUPO: solo en los tipos que se exigen solos, y solo publicada (antes no
                hay contenido que hacer). Plegado detras de un boton: lo normal es que la regla
                automatica baste, y el formulario abierto invitaria a tocar algo que no hace falta.
              */}
              {decide === 'TODOS' && hayContenidoPublicado && ajustando === null && !esDelPlan ? (
                grupoAbierto ? (
                  <div className="flex items-center justify-between gap-2 border-t border-line pt-4">
                    <p className="text-sm font-medium text-ink-900">
                      {typeConfig.requiresBeforeHire ? 'Además, a un grupo de los que ya están' : 'Además, a un grupo'}
                    </p>
                    <Button variant="ghost" size="sm" onClick={cerrarGrupo}>
                      Cancelar
                    </Button>
                  </div>
                ) : (
                  <Button variant="outline" className="w-full" onClick={abrirGrupo}>
                    <Users size={16} />
                    Exigirla además a un grupo
                  </Button>
                )
              ) : null}

              {decide === 'EL_ANALISTA' || porGrupo ? (
                <>
                  <Field htmlFor="q-jobs" label="A todos los de un cargo">
                    <MultiSelect
                      id="q-jobs"
                      placeholder="Ningún cargo"
                      options={catalogs.jobTitles.map((row) => ({
                        id: row.id,
                        label: row.name,
                        hint: row.jobTitleType?.name,
                      }))}
                      value={scope.jobTitleIds}
                      onChange={(jobTitleIds) => setScope({ ...scope, jobTitleIds })}
                    />
                  </Field>
                  {/*
                    CON LA RAMA, Y DICIENDO QUE EL ÁREA ARRASTRA A SUS HIJAS (2026-09-21).

                    Las opciones se pintaban con el nombre pelado, así que desde que hay sub-áreas
                    la lista enseñaba «Gestión Humana», «Nómina» y «Selección» como tres áreas
                    hermanas. Quien marca «Gestión Humana» no tenía forma de saber si Nómina entra
                    —entra, `audience-rule.ts`— y quien quería acotar a Nómina no sabía si estaba
                    marcando algo dentro de otra cosa.

                    Los dos datos son necesarios y ninguno sustituye al otro: la rama dice DÓNDE
                    está cada área, y la ayuda dice QUÉ hace marcarla. Con la rama sola, alguien
                    marcaría la madre y las dos hijas «por si acaso» —que es inofensivo pero
                    delata que no se entiende—; con la ayuda sola, «Nómina» sigue sin decir de
                    quién cuelga.
                  */}
                  <Field
                    htmlFor="q-areas"
                    label="A toda un área"
                    hint="Marcar un área incluye también a sus sub-áreas. Para acotar, marca la sub-área."
                  >
                    <MultiSelect
                      id="q-areas"
                      placeholder="Ninguna área"
                      options={catalogs.areas.map((row) => ({ id: row.id, label: nombreConRama(row, catalogs.areas) }))}
                      value={scope.areaIds}
                      onChange={(areaIds) => setScope({ ...scope, areaIds })}
                    />
                  </Field>
                  <Field htmlFor="q-regionals" label="A una regional">
                    <MultiSelect
                      id="q-regionals"
                      placeholder="Ninguna regional"
                      options={catalogs.regionals.map((row) => ({ id: row.id, label: row.name }))}
                      value={scope.regionalIds}
                      onChange={(regionalIds) => setScope({ ...scope, regionalIds })}
                    />
                  </Field>
                  <Field htmlFor="q-services" label="A un servicio" hint="Solo alcanza a quien lo tenga puesto en su ficha.">
                    <MultiSelect
                      id="q-services"
                      placeholder="Ningún servicio"
                      options={catalogs.services.map((row) => ({ id: row.id, label: row.name }))}
                      value={scope.serviceIds}
                      onChange={(serviceIds) => setScope({ ...scope, serviceIds })}
                    />
                  </Field>
                  {/*
                    Los criterios se CRUZAN. Decirlo aqui y no en una ayuda aparte, porque
                    "cargo: conductor" + "regional: Neiva" son los conductores DE Neiva, y leerlo
                    como "los conductores mas todo Neiva" son cientos de personas obligadas que
                    nadie quiso obligar.
                  */}
                  {contarFacetas(scope) > 1 ? (
                    <p className="text-xs text-ink-500">Se cruzan: hay que cumplir todo lo marcado a la vez.</p>
                  ) : null}
                </>
              ) : null}

              {/*
                EL PLAZO SOLO SE ENSENA DONDE SE DECIDE.

                En una induccion general no se decide: lo pone la norma —antes de empezar a
                trabajar— y el sistema lo aplica solo. Tener los campos ahi, y encima antes de
                publicar, hace creer que hay algo que rellenar y que sin rellenarlo no pasara nada.
                Aparecen solo al pulsar "Ajustar", que es cuando de verdad se estan cambiando.
              */}
              {(decide !== 'TODOS' || ajustando !== null || grupoAbierto) && !esDelPlan ? (
                <>
              {fechaDeCalendario ? null : (
              <div className="grid grid-cols-2 gap-3">
                {/*
                  DOS PREGUNTAS Y NO UNA (2026-12-14, pedido del cliente). «Se le exige: desde ahora /
                  al ingresar» mezclaba A QUIEN alcanza con DESDE CUANDO cuenta el plazo, y cambiar
                  una cambiaba la otra sin decirlo: una induccion quedaba para toda la empresa
                  diciendo «al ingresar». Ahora cada una se elige aparte (ver `alcance.ts`).
                */}
                <Field
                  htmlFor="q-alcance"
                  label="A quién alcanza"
                  className="col-span-2"
                  ayuda="«Solo a los nuevos»: a quien ingrese a la empresa (o entre al grupo) desde que se empezó a exigir; a los antiguos no. «A todos»: también a quienes ya están; a los antiguos les nace con 30 días de plazo, nunca vencida."
                >
                  <Select
                    id="q-alcance"
                    value={plazo.alcance}
                    onChange={(event) => setPlazo({ ...plazo, alcance: event.target.value as 'NUEVOS' | 'TODOS' })}
                  >
                    <option value="NUEVOS">Solo a los nuevos: quienes ingresen desde que se exigió</option>
                    <option value="TODOS">A todos, también a quienes ya están</option>
                  </Select>
                </Field>
                <Field htmlFor="q-trigger" label="Desde cuándo cuenta el plazo">
                  <Select
                    id="q-trigger"
                    value={plazo.trigger}
                    onChange={(event) => setPlazo({ ...plazo, trigger: event.target.value as 'ON_HIRE' | 'ON_JOIN' })}
                  >
                    <option value="ON_HIRE">Desde la fecha de ingreso de cada persona</option>
                    <option value="ON_JOIN">Desde hoy (o desde que entra al grupo)</option>
                  </Select>
                </Field>
                <Field
                  htmlFor="q-dias"
                  label="Vence a los"
                  hint="Días."
                  ayuda="Se cuentan desde la fecha que diga «Desde cuándo cuenta el plazo». Mínimo 1."
                >
                  <Input
                    id="q-dias"
                    type="number"
                    min={1}
                    value={plazo.dias}
                    onChange={(event) => setPlazo({ ...plazo, dias: event.target.value })}
                  />
                </Field>
              </div>
              )}

              {/*
                LA TRAMPA DEL ANCLAJE, dicha antes de caer en ella. "Al ingresar" cuenta desde la
                fecha de ingreso de cada persona: para quien lleva cuatro años en la empresa esa
                fecha ya paso, y la obligacion nace VENCIDA. Es lo correcto para la induccion de
                quien entra mañana y un desastre para estrenar un requisito con la plantilla
                actual; en pantalla las dos opciones se parecen demasiado como para no avisar.
              */}
              {/* Lo que pasa con los antiguos, dicho con la combinacion elegida (2026-12-14). */}
              {plazo.trigger === 'ON_HIRE' && plazo.alcance === 'TODOS' && !fechaDeCalendario ? (
                <p className="flex items-start gap-2 rounded-md bg-paper px-3 py-2 text-xs text-ink-700">
                  <Info size={14} className="mt-0.5 shrink-0 text-ink-500" strokeWidth={2} />
                  A quien ya lleva tiempo, su fecha de ingreso pasó hace mucho: no le nace vencida, le nace con 30 días de plazo.
                </p>
              ) : null}

              {/*
                DOS FORMAS DE REPETIR, y la diferencia se nota al arrancar el sistema.

                "Cada N meses" cuenta desde que cada persona la completo: la fecha de cada uno
                acaba donde caiga. Si se estrena subiendo 116 usuarios el mismo dia, los 116
                vencen el mismo dia, que no se parece a como funciona una empresa.

                "Cada año en una fecha" es la CAMPANA anual, que es como se hace de verdad la
                reinduccion y como la pregunta el auditor: "¿hicieron la reinduccion de 2026?".
              */}
              {/*
                LA PALABRA QUE NOMBRA LO ELEGIDO, debajo (2026-09-05).

                Las tres opciones se leen parecido —"cada año en una fecha fija" y "cada N meses"—
                y la diferencia entre ellas no esta en las palabras sino en QUE clase de obligacion
                crean: una hace que todos venzan el mismo dia y la otra le da a cada quien su propio
                aniversario. Lo pidio el cliente: una linea corta que lo nombre.
              */}
              <Field htmlFor="q-repite-modo" label="Se repite" hint={COMO_SE_REPITE[plazo.modoRepite]}>
                <Select
                  id="q-repite-modo"
                  value={plazo.modoRepite}
                  onChange={(event) =>
                    setPlazo({
                      ...plazo,
                      modoRepite: event.target.value as ModoRepite,
                      everyMonths:
                        event.target.value === 'MESES' || event.target.value === 'INGRESO' || event.target.value === 'INDUCCION' ? plazo.everyMonths || '12' : '',
                      fixedDate: event.target.value === 'ANUAL' ? plazo.fixedDate || '03-31' : '',
                    })
                  }
                >
                  <option value="NO">No se repite</option>
                  <option value="INGRESO">Cada N meses desde su fecha de ingreso</option>
                  <option value="INDUCCION">Cada N meses desde que terminó su inducción</option>
                  <option value="ANUAL">Cada año, en una fecha fija</option>
                  <option value="MESES">Cada N meses desde que hizo esta misma formación</option>
                </Select>
              </Field>

              {/*
                PONERLE RECURRENCIA A UN TIPO QUE NO SE REPITE: SE PUEDE, Y CONVIENE DECIR QUE ES
                (2026-09-05).

                No se quita la opcion, y es deliberado. El motor lee la recurrencia del REQUISITO,
                no del tipo, asi que hacerla repetir funciona entero —rondas, ventana, vigencia de
                la constancia— y hay casos legitimos: una induccion especifica de un puesto que la
                empresa decide refrescar cada dos años.

                Lo que si cambia es COMO SE LEE. El tipo es la palabra que usa el auditor: una
                induccion contesta "¿se la hicieron cuando llego?" y una recertificacion "¿esta
                vigente HOY?". Una induccion con recurrencia caduca de hecho pero sigue contando
                en los informes como induccion, y averiguar cual es cual obliga a abrir formacion
                por formacion. Asi que se avisa una vez, aqui, y se deja decidir.

                Y hay una diferencia que NO se puede arreglar desde esta pantalla: "que pasa si
                llega la siguiente y no hizo la anterior" y la gracia por ingreso reciente los pone
                el TIPO, no el requisito. Quien haga repetir una induccion se lleva la politica de
                las inducciones, no la de las habilitaciones.
              */}
              {plazo.modoRepite !== 'NO' && !typeConfig.defaultRecurrenceMonths && !typeConfig.defaultAnnualDate ? (
                <p className="flex items-start gap-2 rounded-md bg-info-soft px-3 py-2 text-sm text-info">
                  <Info size={15} className="mt-0.5 shrink-0" strokeWidth={2} />
                  <span>
                    Este tipo de formacion normalmente <strong>no se repite</strong>. Hacerla repetir funciona, y su
                    constancia pasara a vencer — pero en los informes seguira leyendose como lo que dice su tipo. Si es
                    una <strong>habilitacion legal que hay que renovar</strong> —montacargas, alturas, manipulacion de
                    alimentos—, va mejor como <strong>Recertificación</strong>: ahi se busca por vigencia, no por «¿se
                    la hicieron?».
                  </span>
                </p>
              ) : null}

              {plazo.modoRepite === 'MESES' || plazo.modoRepite === 'INGRESO' || plazo.modoRepite === 'INDUCCION' ? (
                <Field
                  htmlFor="q-repite"
                  label="Cada cuantos meses"
                  hint={
                    plazo.modoRepite === 'INDUCCION'
                      ? 'Se cuenta desde que cada persona terminó su inducción de ingreso.'
                      : plazo.modoRepite === 'INGRESO'
                      ? 'Se cuenta desde la fecha de ingreso de cada persona.'
                      : 'Se cuenta desde que cada persona la completo.'
                  }
                >
                  <Input
                    id="q-repite"
                    type="number"
                    min={1}
                    value={plazo.everyMonths}
                    onChange={(event) => setPlazo({ ...plazo, everyMonths: event.target.value })}
                  />
                </Field>
              ) : null}

              {plazo.modoRepite === 'ANUAL' ? (
                <Field
                  htmlFor="q-repite-fecha-mes"
                  label="Antes de que fecha, cada año"
                  hint="Todos vencen el mismo día, que es como se hace una campaña anual."
                >
                  <MesDia
                    idBase="q-repite-fecha"
                    value={plazo.fixedDate || '03-31'}
                    onChange={(valor) => setPlazo({ ...plazo, fixedDate: valor })}
                  />
                </Field>
              ) : null}
                </>
              ) : null}

              {/*
                Y EN SU LUGAR, LA RESPUESTA A LA PREGUNTA QUE ESOS CAMPOS DEJAN ABIERTA.
                Quitar tres campos sin decir nada deja a alguien pensando "¿y cuando vence esto?".
                Se contesta antes de que lo pregunte, que es lo unico que hace que quitarlos sea
                una simplificacion y no un hueco.
              */}
              {esDelPlan ? (
                <p className="flex items-start gap-2 rounded-md bg-info-soft px-3 py-2 text-sm text-info">
                  <Info size={15} className="mt-0.5 shrink-0" strokeWidth={2} />
                  <span>
                    {/* #210: en el plan no hace falta llenar esto antes de convocar. */}
                    <strong>No hace falta llenarlo:</strong> al programar cada jornada se elige para quiénes es, y
                    ese grupo queda aquí solo. El vencimiento lo pone el mes del plan, y las obligaciones nacen al
                    aprobarlo.
                  </span>
                </p>
              ) : null}

              {pideNovedad ? (
                <Field
                  htmlFor="q-novedad"
                  label="Novedad"
                  required
                  hint="Por que cambia lo que se le exige a este cargo. Queda en el registro."
                >
                  <Textarea
                    id="q-novedad"
                    rows={2}
                    value={novedad}
                    onChange={(event) => setNovedad(event.target.value)}
                    placeholder="Mínimo 10 caracteres"
                  />
                </Field>
              ) : null}

              {/*
                En una induccion general NO hay boton de exigir, ni antes ni despues de publicar:
                lo hace el sistema al publicar y era redundante en los dos momentos. Antes de
                publicar, ofrecerlo adelantaria la obligacion a una formacion sin contenido;
                despues, confirmaria lo unico posible. Solo aparece al pulsar "Ajustar".
              */}
              {/*
                QUE ALCANZA UN AJUSTE, dicho antes de pulsarlo (2026-09-03).

                Cambiar el plazo NO mueve la fecha de quien ya la tiene asignada: su vencimiento se
                calculo el dia que le nacio la obligacion y se queda como esta. El plazo nuevo rige
                para las que nazcan a partir de ahora. Es lo correcto —a nadie se le adelanta un
                vencimiento por la espalda— pero no se veia en ninguna parte, y quien lo cambiaba se
                quedaba sin saber si habia movido cien fechas o ninguna.
              */}
              {/*
                LO QUE NO SE AJUSTA AQUI, y donde se ajusta (2026-12-16). El cliente comparo con Tipos de
                formacion y vio menos campos: los que faltan son politica de la empresa —gracia, aviso
                antes de vencer, que pasa si no hizo la anterior, quien queda fuera por ingreso reciente—
                y valen para todas las formaciones del tipo, como en los LMS (la politica de
                recertificacion agrupa cursos). Una empresa que necesita otra para un grupo crea otro tipo.
              */}
              {ajustando !== null && plazo.modoRepite !== 'NO' ? (
                <p className="text-xs leading-relaxed text-ink-500">
                  Los días de gracia, el aviso antes de vencer y qué pasa si no hizo la anterior son de la empresa y valen
                  para todo el tipo: se cambian en{' '}
                  <Link href="/configuracion/tipos-de-formacion" className="focus-ring rounded font-medium text-info hover:underline">
                    Tipos de formación
                  </Link>
                  .
                </p>
              ) : null}
              {ajustandoAlPublicar ? (
                <p className="rounded-lg bg-paper px-3 py-2 text-xs leading-relaxed text-ink-500">
                  Se guarda para esta formación y <strong>se aplica al publicar el contenido</strong>. Hasta entonces no se
                  le exige a nadie. Lo que dice el tipo no cambia para las demás.
                </p>
              ) : ajustando !== null ? (
                <p className="rounded-lg bg-paper px-3 py-2 text-xs leading-relaxed text-ink-500">
                  El plazo nuevo rige para las obligaciones que <strong>nazcan desde ahora</strong>. A quien ya la
                  tiene asignada no se le mueve la fecha.
                  {plazo.trigger === 'ON_JOIN' ? ' Y al pasar a "al entrar al grupo", se le exigira tambien a quien ya esta.' : ''}
                </p>
              ) : null}

              {ajustando !== null || decide !== 'TODOS' || grupoAbierto ? (
                <Button className="w-full" onClick={() => void exigir()} loading={busy} disabled={!puedeExigir}>
                  <ShieldCheck size={16} />
                  {/*
                    El boton no repite el titulo de la tarjeta. Encima pone "A quien se le exige" y
                    debajo estan los cargos marcados: "Guardar a quien se le exige" decia por
                    tercera vez lo que ya se estaba mirando, y en 380px se partia en dos lineas.
                  */}
                  {ajustandoAlPublicar ? 'Guardar para cuando se publique' : ajustando !== null ? 'Guardar el ajuste' : grupoAbierto ? 'Exigirla a este grupo' : 'Exigirla'}
                </Button>
              ) : null}
              {ajustandoAlPublicar ? (
                <Button variant="ghost" className="w-full" onClick={() => setAjustando(null)} disabled={busy}>
                  Cancelar
                </Button>
              ) : null}

              {(decide !== 'TODOS' || porGrupo) && sinMarcar(scope) ? (
                <p className="text-center text-xs text-ink-500">Marca al menos un cargo, area, regional o servicio.</p>
              ) : null}
              {(decide !== 'TODOS' || porGrupo) && !sinMarcar(scope) && reach !== null ? (
                <p className="text-center text-xs text-ink-500">Alcanza a {reach} personas hoy.</p>
              ) : null}
            </div>
          )}
        </section>

        {/*
          LAS PERSONAS SUELTAS, en segundo plano y a proposito. Es una obligacion sin regla: no
          alcanza a quien entre manana ni vuelve el ano que viene. Sirve para el caso puntual —"a
          estos tres, por la novedad de la semana"— y ponerla al mismo nivel que el requisito
          invita a resolver con ella cosas que deberian ser permanentes.

          En una REINDUCCION no se ofrecia («ya se exige a toda la empresa»). Desde el 2026-10-06 si,
          igual que en la de ingreso y tambien solo publicada: la regla deja fuera a los recien
          ingresados (la gracia del tipo), puede estar retirada, y a quien se eximio por error no
          habia como devolversela. A quien ya la tiene pendiente no le nace otra.

          ─── EN LA INDUCCION DE INGRESO SI, UNA VEZ PUBLICADA (2026-09-30) ───

          Antes tampoco se ofrecia, con el argumento de que «ya se exige a todos». Es falso para la
          de ingreso: su regla solo alcanza a quien entre DESDE que se publico, asi que la gente que
          ya estaba no la tiene, y no habia forma de darsela a unos pocos. El cliente lo pidio para
          las pruebas —*"asignarle la induccion a algunos, no a todos, y ese alguien puede ser un
          usuario antiguo"*— y pasa igual con las novedades: alguien que se reintegra, un traslado.

          Se descarto la otra salida que se penso, cambiar la regla a «desde ahora»: se la exigiria a
          la plantilla ENTERA. Y abrir aqui cargo, area y regional tambien: la regla de la induccion
          es y debe seguir siendo «toda la empresa, al ingresar», que es lo que hace que nadie nuevo
          se quede sin ella. La obligacion suelta es justo la herramienta del caso puntual, y el
          motor no la duplica: si mañana la regla se amplia, quien ya la tenia no recibe otra.

          Solo despues de publicar: antes no hay contenido que hacer, y asignarla seria obligar a
          algo imposible.
        */}
        {decide === 'TODOS' && !hayContenidoPublicado ? null : (
        <section className="card p-5">
          <h2 className="font-display text-base font-semibold text-ink-900">O a personas concretas</h2>
          <p className="mb-4 mt-1 text-sm text-ink-500">
            {decide !== 'TODOS'
              ? 'Obligación suelta: no alcanza a quien entre después.'
              : typeConfig.requiresBeforeHire
                ? 'Para quien ya estaba en la empresa: la regla solo alcanza a quien ingresó a la empresa desde que se publicó.'
                : 'Para quien la regla no alcanza hoy. Quien ya la tiene pendiente no recibe otra.'}
          </p>
          <div className="space-y-4">
            <Field htmlFor="q-people" label="Personas" hint={peopleError ?? undefined}>
              <MultiSelect
                id="q-people"
                placeholder="Nadie en particular"
                options={people.map((person) => ({
                  id: person.id,
                  label: person.fullName,
                  // La cedula a la vista: con mil personas hay nombres repetidos, y es lo que se
                  // tiene en la mano cuando la lista llega de RR. HH.
                  hint: [person.documentNumber, person.jobTitle?.name].filter(Boolean).join(' · '),
                  keywords: person.documentNumber,
                }))}
                value={manual.userIds}
                onChange={(userIds) => setManual({ ...manual, userIds })}
              />
            </Field>
            <Field htmlFor="q-due" label="Fecha límite" hint="Vacio: sin fecha, no vence.">
              <Input
                id="q-due"
                type="date"
                value={manual.dueAt}
                onChange={(event) => setManual({ ...manual, dueAt: event.target.value })}
              />
            </Field>
            <Button
              variant="outline"
              className="w-full"
              onClick={() => void asignarPersonas()}
              loading={busy}
              disabled={manual.userIds.length === 0}
            >
              <UserPlus size={16} />
              Asignar a estas personas
            </Button>
          </div>
        </section>
        )}
        </>
        )}
      </div>

      <div className="space-y-6">
        <section>
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="font-display text-lg font-semibold text-ink-900">Lo que se exige hoy</h2>
            {requirements && requirements.length > 0 ? (
              <span className="text-sm text-ink-500">
                {requirements.length} regla{requirements.length === 1 ? '' : 's'}
                {sueltas > 0 ? ` + ${sueltas} suelta${sueltas === 1 ? '' : 's'}` : ''}
              </span>
            ) : null}
          </div>
          {!requirements ? (
            <Skeleton className="h-24 w-full" />
          ) : requirements.length === 0 && sueltas === 0 ? (
            <div className="card px-5 py-4 text-sm text-ink-500">
              {/*
                El vacio no puede decir lo mismo en los dos casos. En una induccion general lo que
                falta no es que alguien la exija: es publicar el contenido. Decir "todavia no hay
                ninguna regla" ahi hace pensar que hay que hacer algo aqui, y no lo hay.
              */}
              {decide === 'TODOS' && !hayContenidoPublicado
                ? 'Todavía no se le exige a nadie: el contenido no está publicado.'
                : 'Todavía no hay ninguna regla. Lo que salga abajo son obligaciones sueltas, que no alcanzan a quien entre después.'}
            </div>
          ) : (
            <div className="card divide-y divide-line">
              {requirements.map((requirement) => (
                <div key={requirement.id} className="flex items-start justify-between gap-4 px-5 py-3">
                  <div>
                    <p className="text-sm font-medium text-ink-900">{requirement.audienceName}</p>
                    <p className="mt-0.5 text-sm text-ink-500">
                      {describirRequisito(requirement)}
                      {/*
                        LA CIFRA, dicha segun a quien obliga de VERDAD. Un requisito de "solo a
                        quien entre desde ahora" alcanza a 471 personas en la audiencia y obliga a
                        CERO hoy: enseñar el 471 a secas hace pensar que el sistema esta roto
                        cuando esta haciendo justo lo que se le pidio.
                      */}
                      {requirement.soloNuevos
                        ? requirement.trigger === 'ON_HIRE' && requirement.corte
                          ? ` · solo a quien ingresó a la empresa desde el ${formatDate(requirement.corte)}, según su fecha de ingreso (${requirement.assignmentCount} hasta hoy)`
                          : ` · solo a quien entre desde ${requirement.corte ? `el ${formatDate(requirement.corte)}` : 'ahora'} (${requirement.assignmentCount} hasta hoy)`
                        : requirement.recurrenceAnchor !== 'COMPLETED'
                          ? ` · alcanza a ${requirement.reach} personas, a cada una cuando cumple los meses (${requirement.assignmentCount} hasta hoy)`
                          : requirement.trigger === 'ON_HIRE'
                            ? ` · a todos, también a los antiguos (${requirement.reach} personas; a los antiguos, con 30 días)`
                            : ` · a todos: alcanza a ${requirement.reach} personas`}
                    {requirement.soloNuevos && requirement.trigger === 'ON_HIRE' && requirement.corte ? (
                        <Ayuda sobre="el corte de ingreso" className="ml-1 align-middle">
                          <p>
                            <strong>El corte es el {formatDate(requirement.corte)}</strong>: el día en que se decidió exigirla solo a
                            los nuevos. Para cada persona se mira su <strong>fecha de ingreso a la empresa</strong>, no el día en que
                            se cargó a la plataforma.
                          </p>
                          <p className="mt-2">Ejemplos:</p>
                          <ul className="mt-1 list-disc space-y-1 pl-4">
                            <li>Ingresó en 2019 y la cargan hoy: es antigua, no se le exige.</li>
                            <li>Ingresó después del corte, aunque la carguen tarde: es un ingreso nuevo y se le exige.</li>
                          </ul>
                          <p className="mt-2">
                            Si una persona nueva ya hizo la inducción por fuera de la plataforma, se le exime desde su ficha,
                            con el motivo escrito (por ejemplo, el acta de la inducción presencial).
                          </p>
                        </Ayuda>
                      ) : null}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    {/*
                      AJUSTAR sin retirar. Cambiar el plazo o la recurrencia de algo que ya se
                      exige no es una novedad: es una correccion. Obligar a retirar y volver a
                      exigir para cambiar "30 dias" por "15" retiraria de paso las obligaciones
                      vivas de todo el mundo, que es un precio absurdo por editar un numero.
                    */}
                    <Button variant="ghost" size="sm" onClick={() => abrirAjuste(requirement)} disabled={busy}>
                      <SlidersHorizontal size={15} />
                      Ajustar
                    </Button>
                    {/*
                      RETIRAR lleva el escudo TACHADO, hermano del que exige. Una equis o una
                      papelera dirian "cerrar" o "borrar", y esto no borra nada: deja de exigirse,
                      y lo cumplido se queda. El par escudo-con-visto / escudo-tachado cuenta que
                      son la misma decision en los dos sentidos.
                    */}
                    <Button variant="ghost" size="sm" onClick={() => void retirar(requirement)} disabled={busy}>
                      <ShieldX size={15} />
                      Retirar
                    </Button>
                  </div>
                </div>
              ))}

              {/*
                LAS SUELTAS TIENEN SU RENGLON (2026-09-04).

                Sin el, la cuenta de abajo no cuadraba con nada de aqui arriba y las obligaciones
                puestas a mano eran invisibles hasta buscarlas persona por persona en la tabla. No
                lleva "Ajustar" ni "Retirar" porque no hay regla que ajustar: cada una se quita
                eximiendola en su fila, que es donde queda escrito el motivo.
              */}
              {sueltas > 0 ? (
                <div className="flex items-start justify-between gap-4 px-5 py-3">
                  <div>
                    <p className="text-sm font-medium text-ink-900">A personas concretas</p>
                    <p className="mt-0.5 text-sm text-ink-500">
                      puestas a mano · {sueltas} persona{sueltas === 1 ? '' : 's'} · no alcanza a quien entre despues
                    </p>
                  </div>
                  <span className="shrink-0 self-center rounded-full bg-paper px-2 py-1 text-[11px] font-semibold text-ink-500">
                    sin regla
                  </span>
                </div>
              ) : null}
            </div>
          )}

          {/*
            POR QUE LOS NUMEROS NO SUMAN, dicho antes de que alguien los sume (2026-09-04).

            Cada regla dice a cuanta gente alcanza ELLA, y una persona puede estar en dos: quien es
            Conductor Y de Antioquia cuenta en las dos reglas y una sola vez abajo. Sumar los
            alcances y compararlos con el total de abajo da distinto casi siempre, y sin esta linea
            parece que el sistema pierde gente.
          */}
          {/* Solo si alguna regla cuenta desde el ingreso, o si es lo que se esta por guardar. */}
          {(requirements ?? []).some((requirement) => requirement.recurrenceAnchor === 'HIRE') ||
          plazo.modoRepite === 'INGRESO' ? (
            <div className="mt-3">
              <SinFechaDeIngreso />
            </div>
          ) : null}
          {requirements && requirements.length > 1 ? (
            <p className="mt-2 text-xs text-ink-500">
              Los alcances no se suman: quien cumple dos reglas cuenta en las dos y una sola vez abajo.
            </p>
          ) : null}
        </section>

        <section>
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="font-display text-lg font-semibold text-ink-900">Quiénes la tienen que hacer</h2>
            {rows ? <span className="text-sm text-ink-500">{total} en total</span> : null}
          </div>

          {!rows ? (
            <Skeleton className="h-64 w-full" />
          ) : rows.length === 0 ? (
            <div className="card">
              <EmptyState
                icon={Users}
                title={soloParaNuevos ? "Todavia nadie: se exige a quien entre desde ahora" : "Nadie tiene que hacerla todavia"}
                description={
                  soloParaNuevos
                    ? "A quien ya lleva tiempo no se le exige, porque no esta ingresando: su induccion se hizo cuando entro. La lista se ira llenando con cada alta, cada una con su fecha de ingreso."
                    : `"${activityName}" existe, pero no se le exige a nadie. Dilo a la izquierda: quien entre despues la tendra sola.`
                }
              />
            </div>
          ) : (
            <div className="card overflow-hidden">
              <Table>
                <THead>
                  <Tr>
                    <Th>Nombre</Th>
                    <Th>Cargo</Th>
                    {/*
                      AREA EN LUGAR DE ORIGEN (2026-09-03).

                      "Origen" decia "Requisito" en practicamente todas las filas, y una columna que
                      contesta lo mismo 200 veces no informa — es lo mismo que la pastilla naranja de
                      "Pendiente" en las 206 evaluaciones. Lo que si informa es la EXCEPCION, y esa
                      se dice donde se mira: una marca junto al nombre cuando la obligacion NO viene
                      de la regla.

                      El sitio que deja libre se lo lleva el AREA, que es lo que hace falta para lo
                      unico que se hace con esta lista: perseguir a quien falta. El cargo dice que
                      hace la persona; el area, a quien se le escribe.
                    */}
                    <Th>Area</Th>
                    <Th>Vence</Th>
                    <Th>Estado</Th>
                    <Th className="text-right">Acciones</Th>
                  </Tr>
                </THead>
                <TBody>
                  {obligadosVisibles.map((row) => (
                    <Tr key={row.id}>
                      <Td className="font-medium text-ink-900">
                        <span className="flex items-center gap-2">
                          {row.user.fullName}
                          {row.source !== 'RULE' ? (
                            <span
                              className="rounded-full bg-paper px-1.5 py-0.5 text-[11px] font-normal text-ink-500"
                              title={`Origen: ${sourceLabel(row.source)}`}
                            >
                              {row.source === 'MANUAL' ? 'a mano' : sourceLabel(row.source)}
                            </span>
                          ) : null}
                        </span>
                      </Td>
                      <Td className="text-ink-500">{row.user.jobTitle.name}</Td>
                      <Td className="text-ink-500">{row.user.area?.name ?? '—'}</Td>
                      <Td className="text-ink-500">{formatDate(row.dueAt)}</Td>
                      <Td>
                        <StatusPill kind={statusKind(row.status)} label={statusLabel(row.status)} />
                      </Td>
                      <Td className="text-right">
                        {/* Solo lo que sigue vivo: eximir algo cumplido o ya eximido no significa nada. */}
                        {row.status === 'PENDING' || row.status === 'OVERDUE' || row.status === 'IN_PROGRESS' ? (
                          <Button variant="ghost" size="sm" onClick={() => setEximiendo(row)} disabled={busy}>
                            {/*
                              El icono lleva el color de la empresa: en una fila de texto gris es lo
                              unico que dice "aqui hay algo que se puede hacer". El peso de que sea
                              una decision seria lo lleva la ventana, no el boton de la fila.
                            */}
                            <ShieldOff size={15} style={{ color: 'var(--brand-primary)' }} />
                            Eximir
                          </Button>
                        ) : null}
                      </Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
              {paginadorObligados}
            </div>
          )}
        </section>
      </div>

      <EximirObligacion
        open={eximiendo !== null}
        onOpenChange={(abierto) => {
          if (!abierto) setEximiendo(null);
        }}
        personName={eximiendo?.user.fullName ?? ''}
        activityName={activityName}
        onConfirm={eximir}
      />
    </div>
  );
}

/** Cuantas facetas tiene marcadas el alcance (tambien sirve para avisar de que se cruzan). */
function contarFacetas(scope: AudienceRule): number {
  return [scope.jobTitleIds, scope.areaIds, scope.regionalIds, scope.serviceIds].filter((lista) => lista.length > 0)
    .length;
}

/**
 * Un alcance sin nada marcado es "toda la empresa", que es lo CONTRARIO de lo que quiso decir
 * quien esta marcando cargos. Se bloquea para que esa trampa no este a un clic.
 */
function sinMarcar(scope: AudienceRule): boolean {
  return contarFacetas(scope) === 0;
}

/** El requisito dicho en una linea: cuando vence y si vuelve. */
function describirRequisito(
  requirement: Pick<ActivityRequirement, 'dueDaysAfterTrigger' | 'everyMonths' | 'fixedDate' | 'recurrenceAnchor'> & {
    trigger: ActivityRequirement['trigger'] | 'ON_HIRE' | 'ON_JOIN';
  },
): string {
  /**
   * La del plan no vence por su cuenta ni vuelve: la fecha la pone el mes del renglon y las
   * obligaciones nacen al aprobar el plan (Decision #76). Decir "vence a los 0 dias" seria falso.
   */
  if (requirement.trigger === 'PLAN') {
    return 'el vencimiento lo pone el mes en el plan';
  }
  if (requirement.everyMonths && requirement.recurrenceAnchor === 'INDUCTION') {
    return `vuelve cada ${requirement.everyMonths} meses desde que terminó su inducción`;
  }
  if (requirement.everyMonths && requirement.recurrenceAnchor === 'HIRE') {
    return requirement.everyMonths === 12
      ? 'vence en cada aniversario de ingreso'
      : `vence cada ${requirement.everyMonths} meses desde el ingreso`;
  }
  const dias = requirement.dueDaysAfterTrigger;
  const cuando =
    requirement.trigger === 'ON_HIRE'
      ? dias === 0
        ? 'vence el día del ingreso'
        : dias < 0
          ? `vence ${Math.abs(dias)} días antes del ingreso`
          : `vence a los ${dias} días del ingreso`
      : dias === 0
        ? 'vence el mismo día'
        : `vence a los ${dias} dias`;
  const repite = requirement.fixedDate
    ? ` · cada año antes del ${requirement.fixedDate.replace("-", "/")}`
    : requirement.everyMonths
      ? requirement.everyMonths === 12
        ? " · se repite cada año desde que la hizo"
        : ` · se repite cada ${requirement.everyMonths} meses desde que la hizo`
      : "";
  return `${cuando}${repite}`;
}

function statusKind(status: string): 'ok' | 'warn' | 'danger' | 'neutral' {
  if (status === 'COMPLETED') return 'ok';
  if (status === 'OVERDUE') return 'danger';
  if (status === 'PENDING' || status === 'IN_PROGRESS') return 'warn';
  return 'neutral';
}

function statusLabel(status: string): string {
  const map: Record<string, string> = {
    PENDING: 'PENDIENTE',
    IN_PROGRESS: 'EN CURSO',
    COMPLETED: 'CUMPLIDA',
    OVERDUE: 'VENCIDA',
    WITHDRAWN_LEFT_AUDIENCE: 'RETIRADA',
    WITHDRAWN_PLAN_ITEM_CANCELLED: 'RENGLON CANCELADO',
    WAIVED: 'EXIMIDA',
    EXPIRED_NOT_DONE: 'NO REALIZADA',
  };
  return map[status] ?? status;
}

function sourceLabel(source: string): string {
  const map: Record<string, string> = {
    MANUAL: 'Asignación directa',
    RULE: 'Requisito',
    PLAN: 'Plan anual',
    STATIC_SNAPSHOT: 'Instantanea',
  };
  return map[source] ?? source;
}

/** "03-31" -> "31 de marzo". La fecha de la campaña se lee, no se descifra. */
function diaYMes(fixedDate: string): string {
  const MESES = [
    'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
    'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
  ];
  const [mes, dia] = fixedDate.split('-').map(Number);
  const nombre = MESES[(mes ?? 1) - 1];
  return nombre ? `${dia} de ${nombre}` : fixedDate;
}
