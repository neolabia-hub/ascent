-- DESEMPEÑO POR COMPETENCIAS: niveles de cargo, grupos del modelo, 360 preparado y campañas de
-- prueba (2026-10-15). Ver `docs/modulos/desempeno.md` §10.
--
-- SOLO ESTRUCTURA. Ningun UPDATE, INSERT ni DELETE sobre la parametrizacion: todo lo nuevo nace
-- vacio o apagado, y lo que existe sigue funcionando igual —un formulario sin grupos es de los de
-- antes, un cargo sin nivel cae en el formulario de su cargo o en el general, una campaña sin pesos
-- tiene como nota final la del jefe—.

-- 360: perspectivas nuevas. Hoy se asignan a mano; el reparto automatico vendra sin migrar.
ALTER TYPE "PerformanceReviewerRole" ADD VALUE IF NOT EXISTS 'PEER';
ALTER TYPE "PerformanceReviewerRole" ADD VALUE IF NOT EXISTS 'DIRECT_REPORT';
ALTER TYPE "PerformanceReviewerRole" ADD VALUE IF NOT EXISTS 'CLIENT';

CREATE TYPE "PerformanceCommentMode" AS ENUM ('OFF', 'OPTIONAL', 'REQUIRED');

-- NIVEL DEL CARGO: catalogo propio del tenant.
CREATE TABLE "job_levels" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "display_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "job_levels_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "job_levels_tenant_id_code_key" ON "job_levels"("tenant_id", "code");

ALTER TABLE "job_titles" ADD COLUMN "job_level_id" UUID;
ALTER TABLE "job_titles" ADD CONSTRAINT "job_titles_job_level_id_fkey"
  FOREIGN KEY ("job_level_id") REFERENCES "job_levels"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- JEFE INMEDIATO, opcional. SET NULL: si se borra la persona jefe, sus colaboradores vuelven a tener
-- como jefe al responsable de su area, que es lo que tenian antes de existir este campo.
ALTER TABLE "users" ADD COLUMN "manager_user_id" UUID;
ALTER TABLE "users" ADD CONSTRAINT "users_manager_user_id_fkey"
  FOREIGN KEY ("manager_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "users" ADD CONSTRAINT "users_manager_no_es_si_mismo"
  CHECK ("manager_user_id" IS NULL OR "manager_user_id" <> "id");

-- EL MODELO: instrucciones, grupos y niveles.
ALTER TABLE "performance_forms" ADD COLUMN "instructions" TEXT;

CREATE TABLE "performance_form_groups" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "form_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "weight" INTEGER NOT NULL DEFAULT 1,
    "display_order" INTEGER NOT NULL DEFAULT 0,
    "grades" JSONB NOT NULL,
    "comment_mode" "PerformanceCommentMode" NOT NULL DEFAULT 'OPTIONAL',
    "perspectives" "PerformanceReviewerRole"[],
    CONSTRAINT "performance_form_groups_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "performance_form_groups_peso_no_negativo" CHECK ("weight" >= 0)
);
CREATE INDEX "performance_form_groups_tenant_id_idx" ON "performance_form_groups"("tenant_id");
CREATE INDEX "performance_form_groups_form_id_idx" ON "performance_form_groups"("form_id");
ALTER TABLE "performance_form_groups" ADD CONSTRAINT "performance_form_groups_form_id_fkey"
  FOREIGN KEY ("form_id") REFERENCES "performance_forms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "performance_form_items" ADD COLUMN "group_id" UUID;
ALTER TABLE "performance_form_items" ADD CONSTRAINT "performance_form_items_group_id_fkey"
  FOREIGN KEY ("group_id") REFERENCES "performance_form_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "performance_form_job_levels" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "form_id" UUID NOT NULL,
    "job_level_id" UUID NOT NULL,
    CONSTRAINT "performance_form_job_levels_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "performance_form_job_levels_form_id_job_level_id_key" ON "performance_form_job_levels"("form_id", "job_level_id");
CREATE INDEX "performance_form_job_levels_tenant_id_idx" ON "performance_form_job_levels"("tenant_id");
ALTER TABLE "performance_form_job_levels" ADD CONSTRAINT "performance_form_job_levels_form_id_fkey"
  FOREIGN KEY ("form_id") REFERENCES "performance_forms"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "performance_form_job_levels" ADD CONSTRAINT "performance_form_job_levels_job_level_id_fkey"
  FOREIGN KEY ("job_level_id") REFERENCES "job_levels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- LA CAMPAÑA: pesos por perspectiva y prueba.
ALTER TABLE "performance_cycles" ADD COLUMN "perspective_weights" JSONB;
ALTER TABLE "performance_cycles" ADD COLUMN "is_test" BOOLEAN NOT NULL DEFAULT false;

-- UNA EVALUACION POR EVALUADOR: con pares hay varias del mismo rol para la misma persona. La
-- unicidad vieja (ciclo + persona + rol) es un caso particular de la nueva, asi que ninguna fila
-- existente la incumple.
DROP INDEX "performance_reviews_cycle_id_subject_user_id_reviewer_role_key";
-- El nombre es el que Prisma deriva y recorta a 63 caracteres: con el largo, Postgres lo truncaria a
-- otro y la siguiente migracion generada intentaria renombrarlo.
CREATE UNIQUE INDEX "performance_reviews_cycle_id_subject_user_id_evaluator_user_key"
  ON "performance_reviews"("cycle_id", "subject_user_id", "evaluator_user_id", "reviewer_role");
ALTER TABLE "performance_reviews" ADD COLUMN "assigned_by" UUID;

ALTER TABLE "performance_answers" ADD COLUMN "score_pct" DECIMAL(5,2);
ALTER TABLE "performance_answers" ADD COLUMN "grade_label" TEXT;

-- AISLAMIENTO MULTI-TENANT de las tres tablas nuevas, igual que el resto.
ALTER TABLE "job_levels" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "job_levels" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "job_levels"
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "performance_form_groups" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "performance_form_groups" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "performance_form_groups"
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "performance_form_job_levels" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "performance_form_job_levels" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "performance_form_job_levels"
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'neopulse_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "job_levels", "performance_form_groups", "performance_form_job_levels" TO neopulse_app;
  END IF;
END $$;
