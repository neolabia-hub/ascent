-- Jornada VOLUNTARIA del plan (2026-12-20, #211): nadie la debe; se mide contra un estimado.
-- Solo una columna nueva, que nace en false: ninguna jornada existente cambia de sentido.
ALTER TABLE "offerings" ADD COLUMN IF NOT EXISTS "voluntaria" BOOLEAN NOT NULL DEFAULT false;
