-- NOMBRE OPCIONAL DE LA CONVOCATORIA (2026-12-14, Decision #187).
-- Para distinguir varias jornadas de la misma formacion («Regional Antioquia, turno mañana»).
-- Solo estructura: una columna vacia. Sin ella, la convocatoria se sigue viendo por su codigo.
ALTER TABLE "offerings" ADD COLUMN IF NOT EXISTS "name" TEXT;
