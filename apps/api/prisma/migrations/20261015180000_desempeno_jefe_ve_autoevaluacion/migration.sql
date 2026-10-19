-- EL JEFE VE LA AUTOEVALUACION ANTES DE CALIFICAR (2026-10-15). Opcion de la campaña, APAGADA por
-- defecto: ver lo que se puso la persona ayuda a preparar la conversacion, pero tambien arrastra la
-- nota del jefe hacia la de la persona. La decide quien abre la campaña. Solo estructura.
ALTER TABLE "performance_cycles" ADD COLUMN "manager_sees_self" BOOLEAN NOT NULL DEFAULT false;
