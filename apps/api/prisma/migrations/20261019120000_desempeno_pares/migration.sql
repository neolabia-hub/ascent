-- PARES AUTOMATICOS (360°) (2026-10-19). Cuantos compañeros califican a cada persona: mismo nivel de
-- cargo y misma sub-area (o area, si no tiene sub-area). 0 = apagado, que es como nacen todas las
-- campañas, las que existen y las nuevas. Solo estructura.
ALTER TABLE "performance_cycles" ADD COLUMN "peer_count" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "performance_cycles" ADD CONSTRAINT "performance_cycles_peer_count_rango" CHECK ("peer_count" BETWEEN 0 AND 5);
