'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { frasearUso, leerEnUso, type EnUso } from '@/lib/catalog-en-uso';
import {
  createCatalogRow,
  deleteCatalogRow,
  listCatalog,
  listPickableUsers,
  updateCatalogRow,
  type CatalogKey,
  type CatalogRow,
  type PickableUser,
} from '@/lib/admin-api';
import { Button } from '@/components/ui/button';
import { cn } from '@/components/ui/cn';
import { Drawer } from '@/components/ui/drawer';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { FilterPill, ListFilter } from '@/components/ui/list-filter';
import { Select } from '@/components/ui/select';
import { PersonPicker } from '@/components/ui/person-picker';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusPill } from '@/components/ui/status-pill';
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { usePaginacion } from '@/components/ui/use-paginacion';

/** Campo extra propio de un catalogo (ademas de code/name). */
export interface ExtraField {
  /** `parentId` es el de las SUB-ÁREAS: de qué área cuelga esta (2026-09-17). */
  key: 'jobTitleTypeId' | 'jobLevelId' | 'annualHoursRequired' | 'colorHex' | 'areaId' | 'responsibleUserId' | 'parentId';
  label: string;
  kind: 'select' | 'number' | 'color' | 'user';
  /** Para kind=select: catalogo del que salen las opciones. */
  optionsFrom?: CatalogKey;
  hint?: string;
  required?: boolean;
}

export interface CatalogManagerProps {
  catalogKey: CatalogKey;
  /** Nombre singular para los textos ("area", "cargo", "norma"...). */
  singular: string;
  /** Genero gramatical para los articulos de los textos. */
  feminine?: boolean;
  extraFields?: ExtraField[];
}

/**
 * Los campos extra se guardan POR CLAVE y no cada uno con su propiedad.
 *
 * Antes el unico `select` posible escribia siempre en `jobTitleTypeId`, asi que el segundo
 * catalogo que quiso uno —el area responsable de un proceso— guardaba en el campo del primero:
 * elegias un area y se iba al tipo de cargo. El mecanismo decia ser generico y no lo era.
 */
interface FormState {
  code: string;
  name: string;
  extra: Record<string, string>;
}

const EMPTY_FORM: FormState = { code: '', name: '', extra: {} };

const ERROR_MESSAGES: Record<string, string> = {
  DUPLICATE_CODE: 'Ya existe un registro con ese código.',
  CATALOG_IN_USE: 'No se puede eliminar: esta en uso. Desactivalo en su lugar.',
  SYSTEM_CATALOG: 'Los registros del sistema no se pueden eliminar.',
  VALIDATION_ERROR: 'Revisa los campos del formulario.',
};

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return ERROR_MESSAGES[error.code] ?? error.message;
  return 'Ocurrio un error. Intenta de nuevo.';
}

/**
 * Gestor generico de un catalogo del tenant: tabla + drawer de crear/editar + activar/desactivar
 * + eliminar (solo si no esta en uso). Los ocho catalogos comparten este componente; lo que varia
 * (campos extra) llega por configuracion — mismo principio que la API.
 */
export function CatalogManager({ catalogKey, singular, feminine = false, extraFields = [] }: CatalogManagerProps) {
  const { showToast } = useToast();
  const [rows, setRows] = useState<CatalogRow[] | null>(null);
  const [options, setOptions] = useState<Record<string, CatalogRow[]>>({});
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<CatalogRow | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [people, setPeople] = useState<PickableUser[]>([]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<CatalogRow | null>(null);
  /** Por que no se pudo borrar, cuando la API lo impidio. Mantiene el drawer abierto. */
  const [enUso, setEnUso] = useState<EnUso | null>(null);

  const articulo = feminine ? 'la' : 'el';
  const nuevoLabel = feminine ? `Nueva ${singular}` : `Nuevo ${singular}`;

  const load = useCallback(async () => {
    try {
      const data = await listCatalog(catalogKey);
      setRows(data);
    } catch {
      showToast({ kind: 'danger', title: `No se pudo cargar ${articulo} catalogo` });
      setRows([]);
    }
  }, [catalogKey, articulo, showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  // Opciones de los selects de campos extra (p. ej. tipos de cargo para el catalogo de cargos).
  useEffect(() => {
    for (const field of extraFields) {
      if (field.kind === 'user') {
        void listPickableUsers().then(setPeople).catch(() => undefined);
      }
      if (field.kind === 'select' && field.optionsFrom) {
        void listCatalog(field.optionsFrom).then((data) =>
          setOptions((prev) => ({ ...prev, [field.key]: data.filter((o) => o.active) })),
        );
      }
    }
    // extraFields es configuracion estatica por instancia.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalogKey]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setDrawerOpen(true);
  };

  const openEdit = (row: CatalogRow) => {
    setEditing(row);
    setForm({
      code: row.code,
      name: row.name,
      extra: {
        jobTitleTypeId: row.jobTitleTypeId ?? '',
        jobLevelId: row.jobLevelId ?? '',
        areaId: row.areaId ?? '',
        responsibleUserId: row.responsibleUserId ?? '',
        annualHoursRequired: row.annualHoursRequired ? String(row.annualHoursRequired) : '',
        colorHex: row.colorHex ?? '',
      },
    });
    setFormError(null);
    setDrawerOpen(true);
  };

  const buildBody = (): Record<string, unknown> => {
    const body: Record<string, unknown> = { name: form.name.trim() };
    if (!editing) body.code = form.code.trim().toUpperCase();
    for (const field of extraFields) {
      const valor = form.extra[field.key] ?? '';
      if (field.kind === 'number') {
        body[field.key] = valor ? Number(valor) : null;
      } else if (field.required) {
        if (valor) body[field.key] = valor;
      } else {
        // Vacio significa "ninguno", y hay que mandarlo: es como se QUITA un area responsable.
        body[field.key] = valor || null;
      }
    }
    return body;
  };

  const save = async () => {
    setSaving(true);
    setFormError(null);
    try {
      if (editing) {
        await updateCatalogRow(catalogKey, editing.id, buildBody());
        showToast({ kind: 'success', title: 'Cambios guardados' });
      } else {
        await createCatalogRow(catalogKey, buildBody());
        showToast({ kind: 'success', title: `${nuevoLabel} registrado` });
      }
      setDrawerOpen(false);
      await load();
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (row: CatalogRow) => {
    try {
      await updateCatalogRow(catalogKey, row.id, { active: !row.active });
      showToast({ kind: 'success', title: row.active ? `Se desactivo "${row.name}"` : `Se activo "${row.name}"` });
      await load();
    } catch (error) {
      showToast({ kind: 'danger', title: errorMessage(error) });
    }
  };

  const doDelete = async () => {
    if (!confirmDelete) return;
    try {
      await deleteCatalogRow(catalogKey, confirmDelete.id);
      showToast({ kind: 'success', title: `Se elimino "${confirmDelete.name}"` });
      setConfirmDelete(null);
      await load();
    } catch (error) {
      /*
        SI ESTA EN USO, EL DRAWER SE QUEDA ABIERTO con el motivo y con la salida.

        Cerrarlo y lanzar un toast rojo dejaba a quien administra donde empezo: sin saber que
        estorba y sin nada que pulsar. Aqui se dice cuantas formaciones lo usan y se ofrece
        desactivarlo, que es lo que de verdad queria hacer.
      */
      const motivo = leerEnUso(error);
      if (motivo) {
        setEnUso(motivo);
        return;
      }
      showToast({ kind: 'danger', title: errorMessage(error) });
      setConfirmDelete(null);
    }
  };

  /** Desactivar desde el drawer del borrado: es la salida que se ofrece cuando esta en uso. */
  const desactivarDesdeDrawer = async () => {
    if (!confirmDelete) return;
    const fila = confirmDelete;
    setConfirmDelete(null);
    setEnUso(null);
    await toggleActive(fila);
  };

  /*
    FILTROS (2026-09-24), en TODOS los catalogos de Configuracion. Los pidio el cliente cuando el
    arbol de areas paso de un puñado a decenas con sus sub-areas y los cargos a cientos: la lista
    paginada de quince en quince obligaba a pasar paginas buscando uno.

    Cada catalogo filtra por lo que TIENE, sin configuracion aparte: el buscador y el estado valen
    para todos; el selector de la columna de relacion sale solo donde la hay (tipo de cargo en
    Cargos, area responsable en Procesos) y el de responsable donde hay responsable (Áreas y
    Procesos). Áreas, que es el unico con arbol, suma la rama y el nivel.
  */
  const [busqueda, setBusqueda] = useState('');
  const [estado, setEstado] = useState<'TODOS' | 'ACTIVOS' | 'INACTIVOS'>('TODOS');
  const [filtroRelacion, setFiltroRelacion] = useState('');
  const [filtroResponsable, setFiltroResponsable] = useState('');
  const [nivel, setNivel] = useState<'TODAS' | 'AREAS' | 'SUB'>('TODAS');
  const esAreas = catalogKey === 'areas';
  /** La relacion que se puede filtrar: la rama en Áreas, y si no el desplegable propio del catalogo. */
  const relacion = useMemo(
    () =>
      esAreas ? undefined : extraFields.find((f) => f.kind === 'select' && (f.key === 'jobTitleTypeId' || f.key === 'areaId')),
    [extraFields, esAreas],
  );
  const tieneResponsable = extraFields.some((f) => f.key === 'responsibleUserId');

  const filasFiltradas = useMemo(() => {
    const todas = rows ?? [];
    const normal = (texto: string | null | undefined) =>
      (texto ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
    const q = normal(busqueda.trim());
    const padre = (row: CatalogRow) => (row.parentId ? todas.find((otra) => otra.id === row.parentId) : undefined);
    return todas.filter((row) => {
      if (q) {
        const texto = [row.code, row.name, padre(row)?.name, row.responsible?.fullName, row.area?.name, row.jobTitleType?.name]
          .map(normal)
          .join(' ');
        if (!texto.includes(q)) return false;
      }
      if (estado === 'ACTIVOS' && !row.active) return false;
      if (estado === 'INACTIVOS' && row.active) return false;
      if (filtroRelacion) {
        if (esAreas) {
          // Elegir un area trae el area y TODAS sus sub-areas: la rama entera, que es lo que se busca.
          if (row.id !== filtroRelacion && row.parentId !== filtroRelacion) return false;
        } else {
          const valor = relacion?.key === 'areaId' ? row.areaId : row.jobTitleTypeId;
          if (filtroRelacion === 'NINGUNO' ? Boolean(valor) : valor !== filtroRelacion) return false;
        }
      }
      if (filtroResponsable === 'NINGUNO' && row.responsible) return false;
      if (filtroResponsable && filtroResponsable !== 'NINGUNO' && row.responsible?.id !== filtroResponsable) return false;
      if (esAreas && nivel === 'AREAS' && row.parentId) return false;
      if (esAreas && nivel === 'SUB' && !row.parentId) return false;
      return true;
    });
  }, [rows, busqueda, estado, filtroRelacion, filtroResponsable, nivel, esAreas, relacion]);

  /** Opciones del selector de relacion: las areas de primer nivel en Áreas, el catalogo ligado en los demas. */
  const opcionesRelacion = useMemo(() => {
    const lista = esAreas ? (rows ?? []).filter((row) => !row.parentId) : relacion ? (options[relacion.key] ?? []) : [];
    return [...lista].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [rows, options, relacion, esAreas]);
  /** Solo quien ES responsable de algo: ofrecer a las 1.200 personas seria un selector inservible. */
  const responsables = useMemo(() => {
    const vistos = new Map<string, string>();
    for (const row of rows ?? []) if (row.responsible) vistos.set(row.responsible.id, row.responsible.fullName);
    return [...vistos].map(([id, nombre]) => ({ id, nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }, [rows]);

  const { visibles: filasVisibles, paginador } = usePaginacion(filasFiltradas);

  const extraColumn = useMemo(
    () => extraFields.find((f) => f.kind === 'select' || f.kind === 'number' || f.kind === 'user'),
    [extraFields],
  );
  /*
    EL NIVEL DEL CARGO, EN SU PROPIA COLUMNA (2026-10-15). Es lo que decide que modelo de desempeño
    responde quien ocupa el cargo, y con 200 cargos la unica forma de ver cuales faltan por clasificar
    es leerlo en la tabla, no abriendolos de uno en uno.
  */
  const conNivel = extraColumn?.key !== 'jobLevelId' && extraFields.some((f) => f.key === 'jobLevelId');

  if (rows === null) {
    return (
      <div className="space-y-2">
        <Skeleton className="h-9 w-40" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <p className="text-sm text-ink-500">
          {rows.length} registro{rows.length === 1 ? '' : 's'}
        </p>
        <Button onClick={openCreate}>
          <Plus size={16} />
          {nuevoLabel}
        </Button>
      </div>

      <ListFilter
        value={busqueda}
        onChange={setBusqueda}
        placeholder={esAreas ? 'Buscar área, sub-área o responsable' : 'Buscar por código o nombre'}
        shown={filasFiltradas.length}
        total={rows.length}
      >
        {esAreas || relacion ? (
          <Select
            aria-label={esAreas ? 'Filtrar por área' : `Filtrar por ${relacion?.label.toLowerCase()}`}
            className="w-full sm:w-56"
            value={filtroRelacion}
            onChange={(event) => setFiltroRelacion(event.target.value)}
          >
            <option value="">{esAreas ? 'Todas las áreas' : `${relacion?.label}: todos`}</option>
            {!esAreas && !relacion?.required ? <option value="NINGUNO">Sin {relacion?.label.toLowerCase()}</option> : null}
            {opcionesRelacion.map((opcion) => (
              <option key={opcion.id} value={opcion.id}>
                {opcion.name}
              </option>
            ))}
          </Select>
        ) : null}
        {tieneResponsable ? (
          <Select
            aria-label="Filtrar por responsable"
            className="w-full sm:w-56"
            value={filtroResponsable}
            onChange={(event) => setFiltroResponsable(event.target.value)}
          >
            <option value="">Cualquier responsable</option>
            <option value="NINGUNO">Sin responsable</option>
            {responsables.map((persona) => (
              <option key={persona.id} value={persona.id}>
                {persona.nombre}
              </option>
            ))}
          </Select>
        ) : null}
        {esAreas ? (
          <div className="flex gap-1">
            <FilterPill active={nivel === 'TODAS'} onClick={() => setNivel('TODAS')}>
              Todas
            </FilterPill>
            <FilterPill active={nivel === 'AREAS'} onClick={() => setNivel('AREAS')}>
              Áreas
            </FilterPill>
            <FilterPill active={nivel === 'SUB'} onClick={() => setNivel('SUB')}>
              Sub-áreas
            </FilterPill>
          </div>
        ) : null}
        <div className="flex gap-1">
          <FilterPill active={estado === 'TODOS'} onClick={() => setEstado('TODOS')}>
            Todos
          </FilterPill>
          <FilterPill active={estado === 'ACTIVOS'} onClick={() => setEstado('ACTIVOS')}>
            Activos
          </FilterPill>
          <FilterPill active={estado === 'INACTIVOS'} onClick={() => setEstado('INACTIVOS')}>
            Inactivos
          </FilterPill>
        </div>
      </ListFilter>

      <div className="card overflow-hidden">
        <Table>
          <THead>
            <Tr>
              <Th>Código</Th>
              <Th>Nombre</Th>
              {extraColumn ? <Th>{extraColumn.label}</Th> : null}
              {conNivel ? <Th>Nivel</Th> : null}
              <Th>Estado</Th>
              <Th className="w-32 text-right">Acciones</Th>
            </Tr>
          </THead>
          <TBody>
            {filasVisibles.map((row) => (
              <Tr key={row.id}>
                <Td className="font-mono text-xs text-ink-500">{row.code}</Td>
                {/*
                  UNA SUB-ÁREA TIENE QUE VERSE COMO TAL (2026-09-21).

                  Se abrió el árbol de áreas y la lista seguía pintándolas planas: «Nómina» salía
                  igual que «Gestión Humana» y no había forma de saber cuál colgaba de cuál. El
                  cliente lo dijo así: *«¿por qué sale como área general si es una sub-área?»*.

                  Se resuelve en el NOMBRE y no con una columna nueva, por dos razones: es el mismo
                  «Gestión Humana › Nómina» que ya usan los desplegables de Usuarios —una sola forma
                  de decirlo en todo el producto— y una columna más en una tabla de catálogo se
                  gasta en algo que la mayoría de catálogos no tiene.
                */}
                <Td className="font-medium">
                  {row.parentId ? (
                    <>
                      <span className="font-normal text-ink-500">
                        {rows.find((otra) => otra.id === row.parentId)?.name ?? '?'} ›{' '}
                      </span>
                      {row.name}
                    </>
                  ) : (
                    row.name
                  )}
                </Td>
                {extraColumn ? (
                  <Td className="text-ink-500">
                    {extraColumn.key === 'jobTitleTypeId'
                      ? (row.jobTitleType?.name ?? '—')
                      : extraColumn.key === 'areaId'
                        ? (row.area?.name ?? (
                            // Sin area, este proceso es invisible para toda jefatura de area. Es
                            // una tarea de un clic, no una advertencia decorativa: se ofrece
                            // hacerla, pero se DICE la consecuencia, que es lo que nadie sabia.
                            <button
                              type="button"
                              onClick={() => openEdit(row)}
                              title="Sin area, ninguna jefatura de area ve este proceso en su catálogo"
                              className="focus-ring rounded bg-warn-soft px-2 py-0.5 text-xs font-medium text-warn underline decoration-dotted underline-offset-4"
                            >
                              Sin area
                            </button>
                          ))
                        : extraColumn.key === 'responsibleUserId'
                          ? (row.responsible?.fullName ?? (
                              /*
                                Un hueco que se puede llenar de un clic no es una advertencia: es
                                una tarea. Se ofrece hacerla en vez de pintar el problema de ambar.

                                SALVO EN UNA SUB-ÁREA, QUE SÍ VA EN ÁMBAR (2026-09-21).

                                El evaluador sale del responsable del area DE LA PERSONA y **no se
                                hereda del padre** (`planificarEvaluaciones`). Quien acaba de crear
                                «Nómina» dentro de «Gestión Humana» da por hecho lo contrario —es
                                lo que significa colgar una cosa de otra en cualquier organigrama—
                                y no se entera hasta que abre el ciclo y su gente sale entera en
                                «sin evaluador».

                                No heredar es lo correcto: haria evaluar a un jefe gente que no
                                sabe que tiene. Lo que faltaba era decirlo aqui, que es donde se
                                toma la decision.
                              */
                              <button
                                type="button"
                                onClick={() => openEdit(row)}
                                title={
                                  row.parentId
                                    ? 'Una sub-área no hereda el responsable de su área padre: sin él, su gente sale sin evaluador al abrir un ciclo de desempeño'
                                    : undefined
                                }
                                className={cn(
                                  'focus-ring rounded underline decoration-dotted underline-offset-4',
                                  row.parentId
                                    ? 'bg-warn-soft px-2 py-0.5 text-xs font-medium text-warn'
                                    : 'text-ink-500 hover:text-ink-900',
                                )}
                              >
                                {row.parentId ? 'Sin responsable' : 'Asignar'}
                              </button>
                            ))
                          : (row.annualHoursRequired ?? '—')}
                  </Td>
                ) : null}
                {conNivel ? (
                  <Td className="text-ink-500">
                    {row.jobLevel?.name ?? (
                      // Sin nivel no es un error —cae en el modelo general—, pero es una tarea de un clic.
                      <button
                        type="button"
                        onClick={() => openEdit(row)}
                        title="Sin nivel, este cargo se evalúa con el modelo general de la campaña"
                        className="focus-ring rounded px-1 text-xs text-ink-500 underline decoration-dotted underline-offset-4 hover:text-ink-900"
                      >
                        Sin nivel
                      </button>
                    )}
                  </Td>
                ) : null}
                <Td>
                  <StatusPill kind={row.active ? 'ok' : 'neutral'} label={row.active ? 'ACTIVO' : 'INACTIVO'} />
                </Td>
                <Td>
                  <div className="flex items-center justify-end gap-1">
                    <Button variant="ghost" size="sm" onClick={() => openEdit(row)} aria-label={`Editar ${row.name}`}>
                      <Pencil size={14} />
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => toggleActive(row)}>
                      {row.active ? 'Desactivar' : 'Activar'}
                    </Button>
                    {!row.isSystem ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setEnUso(null);
                          setConfirmDelete(row);
                        }}
                        aria-label={`Eliminar ${row.name}`}
                        className="text-danger"
                      >
                        <Trash2 size={14} />
                      </Button>
                    ) : null}
                  </div>
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
        {paginador}
      </div>

      <Drawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        title={editing ? `Editar ${singular}` : nuevoLabel}
        description={editing ? `Codigo: ${editing.code}` : undefined}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDrawerOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={save} loading={saving} disabled={!form.name.trim() || (!editing && !form.code.trim())}>
              {editing ? 'Guardar cambios' : 'Crear'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {!editing ? (
            <Field
              htmlFor="cat-code"
              label="Código"
              hint="Mayusculas, numeros y guion bajo. No se puede cambiar después."
              required
            >
              <Input
                id="cat-code"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                placeholder="EJ_CODIGO"
                maxLength={40}
              />
            </Field>
          ) : null}

          <Field htmlFor="cat-name" label="Nombre" required>
            <Input
              id="cat-name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              maxLength={120}
            />
          </Field>

          {extraFields.map((field) => {
            if (field.kind === 'select') {
              return (
                <Field key={field.key} htmlFor={`cat-${field.key}`} label={field.label} hint={field.hint} required={field.required}>
                  <Select
                    id={`cat-${field.key}`}
                    value={form.extra[field.key] ?? ''}
                    onChange={(e) => setForm({ ...form, extra: { ...form.extra, [field.key]: e.target.value } })}
                  >
                    <option value="">Seleccionar...</option>
                    {(options[field.key] ?? []).map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              );
            }
            if (field.kind === 'user') {
              return (
                <Field key={field.key} htmlFor={`cat-${field.key}`} label={field.label} hint={field.hint}>
                  {/*
                    Se sugieren los del AREA que se acaba de elegir arriba en este mismo cajon, no
                    los del registro guardado: si estas moviendo el proceso a otra area, los
                    candidatos que quieres ver son los de la nueva.
                  */}
                  <PersonPicker
                    id={`cat-${field.key}`}
                    people={people}
                    suggestedAreaId={form.extra.areaId || null}
                    value={form.extra[field.key] || null}
                    onChange={(personId) =>
                      setForm({ ...form, extra: { ...form.extra, [field.key]: personId ?? '' } })
                    }
                  />
                </Field>
              );
            }
            if (field.kind === 'number') {
              return (
                <Field key={field.key} htmlFor={`cat-${field.key}`} label={field.label} hint={field.hint}>
                  <Input
                    id={`cat-${field.key}`}
                    type="number"
                    min={1}
                    max={200}
                    value={form.extra[field.key] ?? ''}
                    onChange={(e) => setForm({ ...form, extra: { ...form.extra, [field.key]: e.target.value } })}
                  />
                </Field>
              );
            }
            return (
              <Field key={field.key} htmlFor={`cat-${field.key}`} label={field.label} hint={field.hint}>
                <input
                  id={`cat-${field.key}`}
                  type="color"
                  value={form.extra[field.key] || '#1f3a5f'}
                  onChange={(e) => setForm({ ...form, extra: { ...form.extra, [field.key]: e.target.value } })}
                  className="h-10 w-16 cursor-pointer rounded-md border border-line bg-surface p-1"
                />
              </Field>
            );
          })}

          {formError ? (
            <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
              {formError}
            </p>
          ) : null}
        </div>
      </Drawer>

      <Drawer
        open={confirmDelete !== null}
        onOpenChange={(open) => {
          if (!open) {
            setConfirmDelete(null);
            setEnUso(null);
          }
        }}
        title={enUso ? 'No se puede eliminar' : `Eliminar ${singular}`}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              onClick={() => {
                setConfirmDelete(null);
                setEnUso(null);
              }}
            >
              {enUso ? 'Cerrar' : 'Cancelar'}
            </Button>
            {!enUso ? (
              <Button variant="danger" onClick={doDelete}>
                Eliminar {singular}
              </Button>
            ) : confirmDelete?.active ? (
              // Solo si sigue activo: ofrecer desactivar lo que ya esta desactivado es ruido.
              <Button onClick={desactivarDesdeDrawer}>Desactivar {singular}</Button>
            ) : null}
          </div>
        }
      >
        {enUso ? (
          <div className="space-y-3 text-sm text-ink-700">
            <p>
              <span className="font-semibold">{confirmDelete?.name}</span> lo usan{' '}
              <span className="font-semibold">{frasearUso(enUso.usedBy)}</span>. Borrarlo dejaria esos registros
              apuntando a algo que ya no existe, y por eso no se permite.
            </p>
            <p>
              {confirmDelete?.active
                ? `Al desactivarlo deja de ofrecerse de aqui en adelante y lo que ya lo usa se queda como esta. Es lo que se hace cuando ${articulo} ${singular} deja de utilizarse.`
                : `Ya esta desactivado: no se ofrece para elegir y lo que ya lo usa se queda como esta. Para borrarlo del todo habria que quitarlo antes de esos ${enUso.references} registros.`}
            </p>
          </div>
        ) : (
          <p className="text-sm text-ink-700">
            Se eliminara <span className="font-semibold">{confirmDelete?.name}</span> de forma permanente. Si esta en
            uso, el sistema lo impedira y debera desactivarse en su lugar.
          </p>
        )}
      </Drawer>
    </div>
  );
}
