-- Medio de pago para ventas pagadas con tarjeta de regalo.
-- La tabla tarjeta_regalo_registros es aditiva y la crea la API al vender la primera tarjeta.
ALTER TYPE "MetodoPago" ADD VALUE IF NOT EXISTS 'TARJETA_REGALO';
