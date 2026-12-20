import { PrismaClient } from '@prisma/client';

/**
 * BORRA LOS PLANES QUE DEJAN LAS PRUEBAS (2026-12-20). Solo en DESARROLLO.
 *
 *   pnpm --filter @neo-pulse/api dev:limpiar-planes          ensena que haria, sin tocar nada
 *   pnpm --filter @neo-pulse/api dev:limpiar-planes -- --si   lo hace
 *
 * ─── POR QUE HACE FALTA ───
 *
 * Hay UN plan por año (Decision #71) y el año no puede pasar de 2100. Cada corrida de los recorridos
 * y de la suite crea su plan en un año libre, y los que tienen avance no se pueden borrar desde la
 * plataforma (#62). El 2026-12-20 ya iban por 2098: dos corridas mas y no quedaba año.
 *
 * ─── POR QUE ES SEGURO BORRARLOS ───
 *
 * Por como esta hecha la base, no por cuidado del script: borrar un plan se lleva sus renglones
 * (plan_items, en cascada) y a las obligaciones solo les quita el sello (assignments.plan_item_id
 * ON DELETE SET NULL). Obligaciones, inscripciones, avance y constancias quedan intactas: es lo mismo
 * que hace la plataforma al borrar un plan.
 *
 * ─── QUE BORRA ───
 *
 * Solo planes de 2029 en adelante con firma de prueba en el nombre (E2E o DEMO seguido de cifras,
 * o «prueba», «recorrido», «un solo paso», «voluntaria», «reprogramar»). Nunca el año en curso ni
 * los cercanos, ni uno sin esa firma.
 */
const FIRMA = /(E2E|DEMO)\d{5,}|prueba|recorrido|un solo paso|voluntaria|reprogramar/i;
const DESDE = 2029;

async function main() {
  const enSerio = process.argv.includes('--si');
  // Conexion directa (sin RLS): un script suelto no tiene empresa fijada.
  const prisma = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_DATABASE_URL } } });
  try {
    const planes = (await prisma.trainingPlan.findMany({ where: { year: { gte: DESDE } }, select: { id: true, year: true, name: true } }))
      .filter((p) => FIRMA.test(p.name));
    const renglones = await prisma.planItem.count({ where: { planId: { in: planes.map((p) => p.id) } } });
    const sellos = await prisma.assignment.count({ where: { planItem: { planId: { in: planes.map((p) => p.id) } } } });
    console.log(`Planes de prueba: ${planes.length}${planes.length ? ` (${Math.min(...planes.map((p) => p.year))} a ${Math.max(...planes.map((p) => p.year))})` : ''}`);
    console.log(`  · renglones que se van con ellos: ${renglones}`);
    console.log(`  · obligaciones que solo pierden el sello del plan: ${sellos}`);
    for (const p of planes.slice(0, 8)) console.log(`    ${p.year} — ${p.name}`);
    if (planes.length > 8) console.log(`    ... y ${planes.length - 8} mas`);
    if (!enSerio) {
      console.log('\nEsto ha sido un ENSAYO: no se ha tocado nada.');
      console.log('Para hacerlo: pnpm --filter @neo-pulse/api dev:limpiar-planes -- --si');
      return;
    }
    const borrados = await prisma.trainingPlan.deleteMany({ where: { id: { in: planes.map((p) => p.id) } } });
    console.log(`Borrados ${borrados.count} plan(es) de prueba.`);
  } finally {
    await prisma.$disconnect();
  }
}

void main();
