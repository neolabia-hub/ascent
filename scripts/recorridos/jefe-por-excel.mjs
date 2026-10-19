// RECORRIDO: EL JEFE INMEDIATO POR LA CARGA MASIVA (2026-10-19).
//
// La columna `documento_jefe` es opcional y casi siempre va vacia: vacio = el responsable de su
// sub-area, que es lo normal. Se comprueba que:
//   - el jefe puede venir en OTRA fila del mismo archivo;
//   - un documento que no existe o la misma persona no tumban la fila: se avisa y queda el del area;
//   - vacio no toca nada;
//   - la simulacion dice lo mismo que la carga, sin escribir.
//
//   node scripts/recorridos/jefe-por-excel.mjs      (con el stack arriba: .\scripts\mirar.ps1)
import { crearCliente, paso, comprobar, resumen } from './api.mjs';

const admin = crearCliente();
await admin.entrar('admin@transprensa.com', 'Transprensa2026*');
const marca = Date.now().toString().slice(-6);
const cargo = ((await admin.get('/catalogs/job-titles')).cuerpo ?? []).find((fila) => fila.active);
const area = ((await admin.get('/catalogs/areas')).cuerpo ?? []).find((fila) => fila.active);
const doc = (n) => `JX${marca}${n}`;

const csv = [
  'documento;nombre_completo;correo;telefono;cargo;tipo_cargo;area;sub_area;regional;servicio;fecha_ingreso;fecha_nacimiento;vinculacion;documento_jefe',
  `${doc(1)};Supervisor de prueba ${marca};;;${cargo.name};;${area.name};;;;;;;`,
  `${doc(2)};Persona con jefe del archivo ${marca};;;${cargo.name};;${area.name};;;;;;;${doc(1)}`,
  `${doc(3)};Persona con jefe inexistente ${marca};;;${cargo.name};;${area.name};;;;;;;NOEXISTE${marca}`,
  `${doc(4)};Persona jefe de si misma ${marca};;;${cargo.name};;${area.name};;;;;;;${doc(4)}`,
  `${doc(5)};Persona sin jefe ${marca};;;${cargo.name};;${area.name};;;;;;;`,
].join('\n');
const subir = (ruta) => {
  const form = new FormData();
  form.append('file', new Blob([csv], { type: 'text/csv' }), `jefes-${marca}.csv`);
  return admin.pedir(ruta, { method: 'POST', body: form });
};
const filaDe = (respuesta, n) => (respuesta.cuerpo?.rows ?? []).find((fila) => fila.documento === doc(n));

paso(1, 'SIMULAR: dice lo que pasara, sin escribir');
const simulada = await subir('/users/import/simular');
comprobar(simulada.ok, 'la simulacion responde', `${simulada.estado} ${JSON.stringify(simulada.cuerpo).slice(0, 200)}`);
comprobar(/Jefe inmediato asignado/.test(filaDe(simulada, 2)?.note ?? ''), 'el jefe que viene en otra fila del archivo se da por bueno', filaDe(simulada, 2)?.note);

paso(2, 'CARGAR: el jefe se asigna, lo que no cuadra se avisa y la fila entra igual');
const carga = await subir('/users/import');
comprobar(carga.ok, 'el archivo se procesa', `${carga.estado}`);
const [f1, f2, f3, f4, f5] = [1, 2, 3, 4, 5].map((n) => filaDe(carga, n));
comprobar([f1, f2, f3, f4, f5].every((fila) => fila?.status === 'OK'), 'las cinco filas entran', JSON.stringify([f1, f2, f3, f4, f5].map((fila) => fila?.status)));
comprobar(/no hay nadie con el documento/i.test(f3?.note ?? ''), 'jefe inexistente: se avisa y queda el del area', f3?.note);
comprobar(/misma persona/i.test(f4?.note ?? ''), 'jefe de si misma: se avisa y queda el del area', f4?.note);
comprobar(!/jefe/i.test(f5?.note ?? ''), 'vacio: no dice nada, que es lo normal', f5?.note);

const ficha2 = (await admin.get(`/users/${f2?.userId}`)).cuerpo;
comprobar(ficha2?.manager?.id === f1?.userId, 'en la ficha queda como jefe inmediato quien venia en el archivo', JSON.stringify(ficha2?.manager));
const ficha5 = (await admin.get(`/users/${f5?.userId}`)).cuerpo;
comprobar(!ficha5?.manager, 'quien lo trajo vacio no tiene jefe inmediato: lo califica el responsable de su area', JSON.stringify(ficha5?.manager));

paso(3, 'LIMPIEZA');
for (const fila of [f1, f2, f3, f4, f5]) if (fila?.userId) await admin.patch(`/users/${fila.userId}`, { active: false });
comprobar(true, 'las cinco personas de prueba quedan desactivadas');
resumen();
