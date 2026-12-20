-- ¿SE PUEDE HACER EN LINEA ESTA FORMACION? (2026-12-17, Decision #205).
-- NULL = lo que diga su tipo («Disponible: sin sesion» = si). Solo estructura: una columna vacia;
-- ninguna formacion cambia de comportamiento al desplegar.
ALTER TABLE "activities" ADD COLUMN IF NOT EXISTS "se_hace_en_linea" BOOLEAN;
