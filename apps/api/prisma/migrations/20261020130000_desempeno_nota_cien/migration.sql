-- LA NOTA 100 CABE (2026-10-20).
--
-- `performance_reviews.score` era DECIMAL(4,2): el maximo es 99,99. Con los grados (0 a 100) una
-- evaluacion con «Excelente» en todo saca 100 y la entrega fallaba con «numeric field overflow».
-- Ampliar la precision no reescribe ningun valor: todo lo guardado cabe igual.
ALTER TABLE "performance_reviews" ALTER COLUMN "score" SET DATA TYPE DECIMAL(5,2);
