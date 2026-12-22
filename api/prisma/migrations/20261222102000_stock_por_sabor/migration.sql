ALTER TABLE "producto_codigos_barras"
ADD COLUMN "stockActual" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "stockMinimo" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "detalles_compra"
ADD COLUMN "codigoVarianteId" INTEGER,
ADD COLUMN "varianteSabor" TEXT;

ALTER TABLE "movimientos_inventario"
ADD COLUMN "codigoVarianteId" INTEGER,
ADD COLUMN "varianteSabor" TEXT;

CREATE INDEX "detalles_compra_codigoVarianteId_idx"
ON "detalles_compra"("codigoVarianteId");
