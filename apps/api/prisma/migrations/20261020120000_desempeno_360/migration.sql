-- 360° COMPLETO (2026-10-20): colaboradores automaticos, clientes internos (a mano o por nominacion),
-- minimo de respuestas para el anonimato y la propuesta pendiente de aprobacion. Ver
-- `docs/modulos/desempeno.md` §11.
--
-- SOLO ESTRUCTURA, y todo nace APAGADO para las campañas que ya existen: sin colaboradores, sin
-- clientes y con minimo de anonimato 1 (es decir, sin cambio en lo que ve la persona evaluada). Las
-- campañas nuevas proponen 3 desde la pantalla.

-- Una evaluacion PROPUESTA por la persona evaluada, que su jefe aun no aprueba: no la ve el evaluador,
-- no se avisa y no cuenta en nada hasta que se aprueba.
ALTER TYPE "PerformanceReviewStatus" ADD VALUE IF NOT EXISTS 'PROPOSED';

-- Colaboradores (270°): 0 = ninguno, 1-10 = hasta ese numero, 100 = todos los que tiene a cargo.
ALTER TABLE "performance_cycles" ADD COLUMN IF NOT EXISTS "direct_report_count" INTEGER NOT NULL DEFAULT 0;
-- Clientes internos (360°): como se eligen, y cuantos por persona.
ALTER TABLE "performance_cycles" ADD COLUMN IF NOT EXISTS "client_mode" TEXT NOT NULL DEFAULT 'NONE';
ALTER TABLE "performance_cycles" ADD COLUMN IF NOT EXISTS "client_min" INTEGER NOT NULL DEFAULT 3;
ALTER TABLE "performance_cycles" ADD COLUMN IF NOT EXISTS "client_max" INTEGER NOT NULL DEFAULT 5;
-- Cuantas respuestas de pares, colaboradores o clientes hacen falta para que la persona las vea.
ALTER TABLE "performance_cycles" ADD COLUMN IF NOT EXISTS "anonymity_min" INTEGER NOT NULL DEFAULT 1;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'performance_cycles_360_rangos') THEN
    ALTER TABLE "performance_cycles" ADD CONSTRAINT "performance_cycles_360_rangos" CHECK (
      ("direct_report_count" BETWEEN 0 AND 10 OR "direct_report_count" = 100)
      AND "client_mode" IN ('NONE', 'MANUAL', 'NOMINATION')
      AND "client_min" BETWEEN 1 AND 10
      AND "client_max" BETWEEN "client_min" AND 10
      AND "anonymity_min" BETWEEN 1 AND 10
    );
  END IF;
END $$;
