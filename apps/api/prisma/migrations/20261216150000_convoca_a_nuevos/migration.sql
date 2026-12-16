-- CONVOCAR TAMBIEN A QUIEN LLEGUE A DEBERLA DESPUES (2026-12-16, Decision #202).
-- Una casilla de la jornada con citacion. Nace apagada en todas las que existen: nada cambia de
-- comportamiento al desplegar. Solo estructura.
ALTER TABLE "offerings" ADD COLUMN IF NOT EXISTS "convoca_a_nuevos" BOOLEAN NOT NULL DEFAULT false;
