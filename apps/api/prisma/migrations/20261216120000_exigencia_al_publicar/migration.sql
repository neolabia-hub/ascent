-- COMO SE EXIGIRA AL PUBLICAR, ajustado para ESTA formacion (2026-12-16, Decision #199).
-- En los tipos que se exigen solos, lo del tipo es el defecto; esto guarda el ajuste hecho antes
-- de publicar y se vacia al aplicarlo. Solo estructura: una columna vacia, sin tocar datos.
ALTER TABLE "activities" ADD COLUMN IF NOT EXISTS "exigencia_al_publicar" JSONB;
