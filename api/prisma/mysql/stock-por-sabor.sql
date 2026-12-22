ALTER TABLE `producto_codigos_barras`
ADD COLUMN `stockActual` INTEGER NOT NULL DEFAULT 0,
ADD COLUMN `stockMinimo` INTEGER NOT NULL DEFAULT 0;

ALTER TABLE `detalles_compra`
ADD COLUMN `codigoVarianteId` INTEGER NULL,
ADD COLUMN `varianteSabor` LONGTEXT NULL;

ALTER TABLE `movimientos_inventario`
ADD COLUMN `codigoVarianteId` INTEGER NULL,
ADD COLUMN `varianteSabor` LONGTEXT NULL;

CREATE INDEX `detalles_compra_codigoVarianteId_idx`
ON `detalles_compra`(`codigoVarianteId`);
