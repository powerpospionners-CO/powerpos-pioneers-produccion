import { prepararPrima, seCruzanPeriodos } from './prima-servicios';
import { CONCEPTOS_NOMINA, validarCatalogoNomina, aplicarCatalogoNomina } from './conceptos-nomina';
import { prepararAportes } from './nomina-aportes';
import { logoComprobante } from './logo-comprobante';
import { comprobanteNomina, AVISO_CLAVE_NOMINA } from './comprobante-nomina.pdf';
import { crearCuentasNomina, abonarNetoNomina, reemplazarCuentasNomina } from './nomina-financiera';
import {
  ConflictException,
  BadRequestException,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import * as nodemailer from 'nodemailer';
import * as bcrypt from 'bcrypt';
import {
  cuentaNomina,
  cuentaResumida,
  empleadoDocumental,
  revisionCuenta,
} from './nomina-bancaria';
import { claveCargo } from './perfiles-cargo';
import { enlacePolitica, pdfPolitica } from './documentos-empresa.service';
import { PersonalStore, ActorPersonal } from './personal.store';
import {
  centavos,
  fecha,
  hash,
  hoy,
  texto,
  indiceEmpleado,
} from './personal.reglas';
import { FinancieroService } from '../financiero/financiero.service';
import { validarPeriodo } from './personal.reglas';
const PDFDocument = require('pdfkit');
const JSZip = require('jszip');
const ACEPTACION =
  'He leído el documento completo y apruebo exclusivamente su contenido e importe, si corresponde. Esta confirmación no constituye renuncia a derechos laborales ni a reclamar diferencias.';
@Injectable()
export class PersonalService {
  constructor(
    readonly store: PersonalStore,
    private financiero: FinancieroService,
  ) {}
  async inicio(a: ActorPersonal) {
    await this.store.preparar();
    const entregas = await this.store.listar(a, 'ENTREGA');
    const avisosPago = await this.store.listar(a, 'PAGO_AVISO');
    const empleados = await this.store.listar(a, 'EMPLEADO');
    const perfiles = await this.store.listar(a, 'CONTRATO_BASE');
    const cargosPropios = [
      ...empleados.map((e: any) => e.datos.cargo),
      ...perfiles.map((p: any) => p.datos.perfilCargo),
    ].filter(Boolean) as string[];
    const cargosEmpresa = [
      ...new Map(cargosPropios.map((c) => [claveCargo(c), c])).values(),
    ].sort((a, b) => a.localeCompare(b, 'es'));
    const conEntrega = (docs: any[]) =>
      docs.map((doc) => {
        const ultima = entregas.find((e: any) => e.referenciaId === doc.id);
        return {
          ...doc,
          comprobanteCorreo:
            avisosPago.find((r: any) => r.referenciaId === doc.id)?.estado ||
            'SIN_ENVIO_AUTOMATICO',
          copia: ultima
            ? ultima.datos.pendiente
              ? 'PENDIENTE'
              : 'ENVIADA'
            : 'SIN_ENVIO_REGISTRADO',
        };
      });
    return {
      cargosEmpresa,
      catalogoNomina: await this.catalogoNomina(a),
      empleados: empleados.map((e: any) => ({
        ...e,
        cuentaRevision: revisionCuenta(e.datos.cuentaNomina),
      })),
      pagosHistoricos: await this.store.listar(a, 'PAGO_HISTORICO'),
      periodos: await this.store.listar(a, 'PERIODO'),
      pagos: conEntrega(await this.store.listar(a, 'PAGO')),
      plantillas: await this.store.listar(a, 'PLANTILLA'),
      contratos: conEntrega(await this.store.listar(a, 'CONTRATO')),
      politicas: (await this.store.listar(a, 'DOC_EMPRESA'))
        .filter(
          (r: any) => r.datos.tipo === 'POLITICA' && r.estado === 'ADOPTADA',
        )
        .map((r: any) => ({
          id: r.id,
          empresaId: r.empresaId,
          sucursalId: r.sucursalId,
          datos: {
            nombre: r.datos.nombre,
            versionEtiqueta: r.datos.versionEtiqueta,
            publicada: r.datos.publicada,
          },
        })),
      config: await this.config(a),
      afiliacionesEmpresa: await this.afiliacionesEmpresa(a),
      correoConfigurado: !!(process.env.SMTP_USER && process.env.SMTP_PASS),
      nominaDian: {
        estado: 'NO_CONECTADA',
        mensaje:
          'El comprobante interno no es el documento soporte de nómina electrónica validado por la DIAN.',
      },
    };
  }
  async catalogoNomina(a: ActorPersonal, tx?: any) {
    const r = (await this.store.listar(a, 'CONFIG_CONCEPTOS', undefined, tx))[0];
    return { version: r?.version || 0, conceptos: r?.datos.conceptos || CONCEPTOS_NOMINA };
  }
  async guardarCatalogoNomina(a: ActorPersonal, d: any) {
    await this.store.preparar();
    const conceptos = validarCatalogoNomina(d.conceptos);
    try {
      return await this.store.prisma.$transaction(async tx => {
        const r = (await this.store.listar(a, 'CONFIG_CONCEPTOS', undefined, tx))[0];
        if ((r?.version || 0) !== d.version) throw new ConflictException('El catálogo cambió; actualiza antes de guardar');
        const nuevo = r ? await this.store.actualizar(a, r, { conceptos }, r.estado, tx)
          : await this.store.crear(a, 'CONFIG_CONCEPTOS', { conceptos }, { llave: 'catalogo' }, tx);
        await this.store.evento(a, nuevo.id, 'CONFIGURAR_CONCEPTOS_NOMINA', {}, tx);
        return { version: nuevo.version, conceptos };
      });
    } catch (e) {
      if (e?.code === 'P2002') throw new ConflictException('El catálogo cambió; actualiza antes de guardar');
      throw e;
    }
  }
  async prepararAportesNomina(a: ActorPersonal, d: any) {
    const catalogo = (await this.catalogoNomina(a)).conceptos;
    return { conceptos: prepararAportes(d).map(c => {
      const item = catalogo.find(x => x.codigoLegal === c.codigoLegal && x.activo);
      if (!item) throw new BadRequestException('Activa salud y pensión en el catálogo de conceptos');
      return { ...c, codigo: item.codigo, nombre: item.nombre, unidad: item.unidad };
    }) };
  }
  async afiliacionesEmpresa(a: ActorPersonal, tx?: any) {
    return (
      (await this.store.listar(a, 'CONFIG_AFILIACIONES', undefined, tx))[0]
        ?.datos || {}
    );
  }
  async guardarAfiliacionesEmpresa(a: ActorPersonal, d: any) {
    await this.store.preparar();
    const datos = {
      cajaCompensacion: d.cajaCompensacion
        ? texto(d.cajaCompensacion, 'caja de compensación del empleador', 200)
        : '',
      arl: d.arl ? texto(d.arl, 'ARL del empleador', 200) : '',
    };
    return this.store.prisma.$transaction(async (tx) => {
      const anterior = (
        await this.store.listar(a, 'CONFIG_AFILIACIONES', undefined, tx)
      )[0];
      if (anterior) await this.store.bloquear(a, anterior.id, tx);
      const r = anterior
        ? await this.store.actualizar(a, anterior, datos, 'ACTIVA', tx)
        : await this.store.crear(
            a,
            'CONFIG_AFILIACIONES',
            datos,
            { llave: 'actual', estado: 'ACTIVA' },
            tx,
          );
      await this.store.evento(
        a,
        r.id,
        'CONFIGURAR_AFILIACIONES_EMPRESA',
        {},
        tx,
      );
      return r;
    });
  }
  async config(a: ActorPersonal) {
    return (await this.store.listar(a, 'CONFIG'))[0]?.datos || null;
  }
  async configurar(a: ActorPersonal, d: any) {
    await this.store.preparar();
    const datos = {
      responsable: texto(d.responsable, 'responsable del tratamiento'),
      correo: texto(d.correo, 'correo de atención'),
      politica: texto(d.politica, 'aviso de privacidad y conservación', 12000),
      enlacePolitica: enlacePolitica(d.enlacePolitica),
      politicaId: d.politicaId
        ? texto(d.politicaId, 'política completa', 36)
        : null,
      version: new Date().toISOString(),
      aceptadoPor: a.id,
    };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(datos.correo) || d.acepta !== true)
      throw new BadRequestException(
        'Completa la política y confirma su revisión',
      );
    if (datos.politicaId) {
      const p = await this.store.obtener(a, datos.politicaId, 'DOC_EMPRESA');
      if (p.estado !== 'ADOPTADA' || p.datos.tipo !== 'POLITICA')
        throw new BadRequestException('Selecciona una política adoptada');
      if (datos.enlacePolitica)
        throw new BadRequestException(
          'Selecciona una política del sistema o un enlace externo, no ambos',
        );
    }
    if (!datos.politicaId && !datos.enlacePolitica)
      throw new BadRequestException(
        'Vincula una política completa adoptada o su enlace HTTPS',
      );
    if (/\[[^\]]+\]|\{\{/.test(datos.politica))
      throw new BadRequestException(
        'Completa los campos pendientes del aviso antes de guardar',
      );
    return this.store.prisma.$transaction(async (tx) => {
      const r = await this.store.crear(a, 'CONFIG', datos, {}, tx);
      await this.store.evento(
        a,
        r.id,
        'CONFIGURAR_PRIVACIDAD',
        { politicaId: datos.politicaId },
        tx,
      );
      return r;
    });
  }
  async empleado(a: ActorPersonal, d: any, id?: string) {
    await this.store.preparar();
    const anteriorEmpleado = id
      ? await this.store.obtener(a, id, 'EMPLEADO')
      : null;
    if (!(await this.config(a)))
      throw new BadRequestException(
        'Configura primero el aviso de privacidad de la empresa',
      );
    const datos = {
      nombre: texto(d.nombre, 'nombre'),
      identificacion: texto(d.identificacion, 'identificación', 40),
      cargo: texto(d.cargo, 'cargo'),
      email: texto(d.email, 'correo del empleado', 254).toLowerCase(),
      ingreso: fecha(d.ingreso),
      salarioCentavos: centavos(d.salario),
      frecuencia: texto(d.frecuencia, 'frecuencia', 20),
      activo: d.activo !== false,
      cuentaNomina: cuentaNomina(d, anteriorEmpleado?.datos.cuentaNomina),
      ...Object.fromEntries(
        [
          'domicilio',
          'funciones',
          'lugarServicio',
          'eps',
          'fondoPensiones',
        ].map((campo) => {
          const v =
            d[campo] === undefined ? anteriorEmpleado?.datos[campo] : d[campo];
          return [
            campo,
            v ? texto(v, campo, campo === 'funciones' ? 3000 : 500) : '',
          ];
        }),
      ),
    };
    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(datos.email) ||
      !['QUINCENAL', 'MENSUAL', 'SEMANAL'].includes(datos.frecuencia)
    )
      throw new BadRequestException('Correo o frecuencia inválidos');
    if (datos.salarioCentavos <= 0)
      throw new BadRequestException('El salario debe ser positivo');
    if (datos.ingreso > hoy())
      throw new BadRequestException(
        'La fecha real de ingreso no puede ser futura',
      );
    return this.store.prisma.$transaction(async (tx) => {
      if (id) {
        await this.store.bloquear(a, id, tx);
        const previo = await this.store.obtener(a, id, 'EMPLEADO', tx);
        if (previo.datos.identificacion !== datos.identificacion)
          throw new BadRequestException(
            'La identificación vincula el expediente histórico y no puede reemplazarse; solicita una corrección documentada al responsable',
          );
        const cambiado = await this.store.actualizar(
          a,
          previo,
          datos,
          datos.activo ? 'ACTIVO' : 'RETIRADO',
          tx,
        );
        await this.store.evento(
          a,
          id,
          'ACTUALIZAR_EMPLEADO',
          { anterior: previo.datos, nuevo: datos },
          tx,
        );
        return cambiado;
      }
      const duplicados = await this.store.listar(a, 'EMPLEADO', undefined, tx);
      if (
        duplicados.some(
          (e: any) => e.datos.identificacion === datos.identificacion,
        )
      )
        throw new BadRequestException(
          'Ya existe un empleado con esa identificación',
        );
      const creado = await this.store.crear(
        a,
        'EMPLEADO',
        datos,
        { llave: indiceEmpleado(datos.identificacion) },
        tx,
      );
      await this.store.evento(a, creado.id, 'CREAR_EMPLEADO', {}, tx);
      return creado;
    });
  }
  async archivo(a: ActorPersonal, file: any) {
    await this.store.preparar();
    if (
      !file ||
      file.size > 5 * 1024 * 1024 ||
      !file.buffer?.subarray(0, 5).equals(Buffer.from('%PDF-'))
    )
      throw new BadRequestException('Sube un PDF de hasta 5 MB');
    return this.store.crear(a, 'ARCHIVO', {
      nombre: texto(file.originalname, 'nombre del archivo', 180),
      contenido: file.buffer.toString('base64'),
      sha256: hash(file.buffer),
      mime: 'application/pdf',
    });
  }
  async prima(a: ActorPersonal, d: any) {
    await this.store.preparar();
    const e = await this.store.obtener(a, texto(d.empleadoId, 'empleado', 36), 'EMPLEADO');
    return this.periodo(a, { ...prepararPrima(d, e.datos), empleadoId: e.id }, true);
  }
  async editarPrima(a: ActorPersonal, id: string, d: any) {
    await this.store.preparar();
    const original = await this.store.obtener(a, id, 'PERIODO');
    return this.store.prisma.$transaction(async (tx) => {
      await this.store.bloquear(a, original.datos.empleadoId, tx);
      await this.store.bloquear(a, id, tx);
      const p = await this.store.obtener(a, id, 'PERIODO', tx);
      if (p.datos.tipoPeriodo !== 'PRIMA' || p.datos.pagadoCentavos !== 0 || (await this.store.listar(a, 'PAGO', p.id, tx)).length)
        throw new BadRequestException('Solo se puede editar una prima sin pagos registrados');
      const e = await this.store.obtener(a, p.datos.empleadoId, 'EMPLEADO', tx);
      const raw = prepararPrima(d, e.datos);
      const catalogo = (await this.catalogoNomina(a, tx)).conceptos;
      const concepto = catalogo.find((c: any) => c.activo && c.tipo === 'DEVENGADO' && c.codigo === 'PRI001');
      if (concepto) (raw.conceptos[0] as any).codigo = concepto.codigo;
      const datos = validarPeriodo({ ...raw, conceptos: aplicarCatalogoNomina(raw.conceptos, catalogo) });
      await this.store.bloquear(a, e.id, tx);
      if ((await this.store.listar(a, 'PERIODO', e.id, tx)).some((otro: any) => otro.id !== id && seCruzanPeriodos(otro.datos, datos)))
        throw new BadRequestException('Ya existe un periodo que se cruza con estas fechas');
      const cuenta = await tx.cuentaAdministrativa.findFirst({ where: { id: p.datos.cuentaNetoId, empresaId: a.empresaId, sucursalId: a.sucursalId, documento: `personal-neto:${id}`, tipo: 'PAGAR' }, include: { abonos: true } });
      if (!cuenta || cuenta.anulada || cuenta.abonos.length || Math.round(Number(cuenta.saldo) * 100) !== p.datos.totalCentavos || Math.round(Number(cuenta.monto) * 100) !== p.datos.totalCentavos)
        throw new ConflictException('La cuenta de prima requiere conciliación antes de editarla');
      await tx.cuentaAdministrativa.update({ where: { id: cuenta.id }, data: { monto: datos.totalCentavos / 100, saldo: datos.totalCentavos / 100, vencimiento: new Date(`${datos.fechaProgramada}T23:59:59.999-05:00`), descripcion: `Obligación laboral ${datos.desde} a ${datos.hasta}; referencia privada ${id}` } });
      const actualizado = await this.store.actualizar(a, p, { ...p.datos, ...datos, revisionPor: a.id }, p.estado, tx);
      await this.store.evento(a, id, 'EDITAR_PRIMA', { anteriorCentavos: p.datos.totalCentavos, nuevoCentavos: datos.totalCentavos, desde: datos.desde, hasta: datos.hasta }, tx);
      return actualizado;
    });
  }
  // Corrige fechas, fecha programada y conceptos de un periodo, aunque ya tenga pagos: lo pagado se conserva
  // y el saldo por pagar se recalcula. El empleado no cambia y los comprobantes ya emitidos quedan como estaban.
  async editarPeriodo(a: ActorPersonal, id: string, d: any) {
    await this.store.preparar();
    const original = await this.store.obtener(a, texto(id, 'periodo', 36), 'PERIODO');
    if (original.datos.tipoPeriodo === 'PRIMA') throw new BadRequestException('Edita la prima desde su propio formulario');
    const catalogo = (await this.catalogoNomina(a)).conceptos;
    const datos = validarPeriodo({ ...d, conceptos: aplicarCatalogoNomina(d.conceptos, catalogo) });
    for (const c of datos.conceptos)
      if (c.soporteId) await this.store.obtener(a, c.soporteId, 'ARCHIVO');
    try {
      return await this.store.prisma.$transaction(async (tx) => {
        await this.store.bloquear(a, original.datos.empleadoId, tx);
        await this.store.bloquear(a, original.id, tx);
        const p = await this.store.obtener(a, original.id, 'PERIODO', tx);
        if (!['PENDIENTE', 'PARCIAL', 'PAGO_REGISTRADO'].includes(p.estado)) throw new BadRequestException('Este periodo no se puede editar');
        const pagado = p.datos.pagadoCentavos || 0;
        if ((await this.store.listar(a, 'PERIODO', p.datos.empleadoId, tx)).some((otro: any) => otro.id !== p.id && seCruzanPeriodos(otro.datos, datos)))
          throw new BadRequestException('Ya existe un periodo que se cruza con estas fechas');
        const nuevo = { ...p, datos: { ...p.datos, ...datos, revisionPor: a.id } };
        const cuentas = await reemplazarCuentasNomina(tx, a, p, nuevo);
        const llave = p.llave ? `${p.datos.empleadoId}:${datos.desde}:${datos.hasta}` : undefined;
        const estado = pagado === 0 ? 'PENDIENTE' : pagado === datos.totalCentavos ? 'PAGO_REGISTRADO' : 'PARCIAL';
        const actualizado = await this.store.actualizar(a, p, { ...nuevo.datos, ...cuentas }, estado, tx, llave);
        await this.store.evento(a, p.id, 'EDITAR_PERIODO', { anteriorCentavos: p.datos.totalCentavos, nuevoCentavos: datos.totalCentavos, pagadoCentavos: pagado, desde: datos.desde, hasta: datos.hasta, conceptosAnteriores: p.datos.conceptos }, tx);
        return actualizado;
      });
    } catch (e: any) {
      if (e?.code === 'P2002') throw new BadRequestException('Ya existe un periodo con esas fechas');
      throw e;
    }
  }
  async periodo(a: ActorPersonal, d: any, esPrima = false) {
    if (!esPrima && (d.tipoPeriodo || d.prima)) throw new BadRequestException('Usa la preparación de prima para este periodo');
    await this.store.preparar();
    const e = await this.store.obtener(
      a,
      texto(d.empleadoId, 'empleado', 36),
      'EMPLEADO',
    );
    const catalogo = (await this.catalogoNomina(a)).conceptos;
    if (esPrima) {
      const concepto = catalogo.find((c: any) => c.activo && c.tipo === 'DEVENGADO' && c.codigo === 'PRI001');
      if (concepto) d.conceptos[0].codigo = concepto.codigo;
    }
    const datos = validarPeriodo({ ...d, conceptos: aplicarCatalogoNomina(d.conceptos, catalogo) });
    for (const c of datos.conceptos)
      if (c.soporteId) await this.store.obtener(a, c.soporteId, 'ARCHIVO');
    return this.store.prisma.$transaction(async (tx) => {
      await this.store.bloquear(a, e.id, tx);
      const existentes = await this.store.listar(a, 'PERIODO', e.id, tx);
      if (
        existentes.some(
          (p: any) =>
            seCruzanPeriodos(p.datos, datos),
        )
      )
        throw new BadRequestException(
          'Ya existe un periodo que se cruza con estas fechas',
        );
      const p = await this.store.crear(
        a,
        'PERIODO',
        {
          ...datos,
          empleado: empleadoDocumental(e.datos),
          empleadoId: e.id,
          pagadoCentavos: 0,
          revisionPor: a.id,
        },
        {
          referenciaId: e.id,
          llave: esPrima ? undefined : `${e.id}:${datos.desde}:${datos.hasta}`,
          estado: 'PENDIENTE',
        },
        tx,
      );
      const cuentas = await crearCuentasNomina(tx, a, p);
      const vinculado = await this.store.actualizar(a, p, { ...p.datos, ...cuentas }, p.estado, tx);
      await this.store.evento(
        a,
        p.id,
        'CREAR_PERIODO',
        { revisionPor: a.id },
        tx,
      );
      return vinculado;
    });
  }
  async pagoHistorico(a: ActorPersonal, d: any) {
    await this.store.preparar();
    if (d.confirmado !== true) throw new BadRequestException('Confirma que fue pagado con recursos personales del dueño y no debe afectar las finanzas actuales');
    const empleadoId = texto(d.empleadoId, 'empleado', 36);
    const desde = fecha(d.desde), hasta = fecha(d.hasta), fechaPago = fecha(d.fechaPago);
    const montoCentavos = centavos(d.monto);
    const dueno = texto(d.dueno, 'dueño que realizó el pago', 160);
    const medio = texto(d.medio, 'medio de pago', 20);
    if (desde > hasta || hasta > hoy() || fechaPago > hoy() || montoCentavos <= 0 || !['EFECTIVO','TRANSFERENCIA'].includes(medio)) throw new BadRequestException('Revisa el periodo, la fecha real, el importe y el medio de pago');
    const soporteId = d.soporteId ? texto(d.soporteId, 'soporte', 36) : null;
    if (soporteId) await this.store.obtener(a, soporteId, 'ARCHIVO');
    const observacion = d.observacion ? texto(d.observacion, 'observaciones', 1000) : '';
    // Una única carga por empleado y periodo evita repetir el mismo pago con otra clave.
    const llave = hash(JSON.stringify([empleadoId, desde, hasta]));
    const datos = { empleadoId, desde, hasta, fechaPago, montoCentavos, dueno, medio, soporteId, observacion, origen: 'RECURSOS_PERSONALES_DUENO', efectoFinanciero: 'SOLO_HISTORIAL', movimientoId: null };
    return this.store.prisma.$transaction(async tx => {
      await this.store.bloquear(a, empleadoId, tx);
      const empleado = await this.store.obtener(a, empleadoId, 'EMPLEADO', tx);
      const previos = await this.store.listar(a, 'PAGO_HISTORICO', empleadoId, tx);
      const previo = previos.find(p => p.llave === llave || (p.datos.desde === desde && p.datos.hasta === hasta));
      if (previo) {
        if (Object.entries(datos).every(([k,v]) => previo.datos[k] === v)) return previo;
        throw new ConflictException('Ya existe un pago histórico para este empleado y periodo. Revisa el historial antes de registrarlo de nuevo.');
      }
      const registro = await this.store.crear(a, 'PAGO_HISTORICO', {...datos, empleado: empleado.datos.nombre, registradoEn: new Date().toISOString(), registradoPor: a.id, confirmadoPorEmpleado: false}, {referenciaId:empleadoId,llave,estado:'HISTORICO_DECLARADO'}, tx);
      await this.store.evento(a, registro.id, 'REGISTRAR_PAGO_HISTORICO', {efectoFinanciero:'NINGUNO',dueno}, tx);
      return registro;
    });
  }

  async pago(a: ActorPersonal, d: any) {
    await this.store.preparar();
    const periodoId = texto(d.periodoId, 'periodo', 36),
      idempotencia = texto(d.idempotencia, 'clave de operación', 64);
    if (!/^[a-zA-Z0-9-]{16,64}$/.test(idempotencia))
      throw new BadRequestException('Clave de operación inválida');
    const monto = centavos(d.monto),
      fechaPago = fecha(d.fechaPago);
    if (monto <= 0 || fechaPago > hoy())
      throw new BadRequestException(
        'El pago debe ser positivo y la fecha real no puede ser futura',
      );
    if (!['EFECTIVO', 'TRANSFERENCIA'].includes(d.medio))
      throw new BadRequestException('Medio de pago inválido');
    if (d.medio === 'TRANSFERENCIA' && !d.soporteId)
      throw new BadRequestException('Adjunta el soporte de transferencia');
    const referenciaTransferencia =
      d.medio === 'TRANSFERENCIA' && d.referenciaTransferencia
        ? texto(d.referenciaTransferencia, 'referencia bancaria', 120)
        : null;
    if (d.soporteId)
      await this.store.obtener(a, texto(d.soporteId, 'soporte', 36), 'ARCHIVO');
    return this.store.prisma.$transaction(async (tx) => {
      await this.store.bloquear(a, periodoId, tx);
      const previo = await (tx as any).personalRegistro.findFirst({
        where: { ...this.store.scope(a), tipo: 'PAGO', llave: idempotencia },
      });
      if (previo) {
        const pago = this.store.abrir(previo);
        if (
          pago.datos.periodoId !== periodoId ||
          pago.datos.montoCentavos !== monto ||
          pago.datos.fechaPago !== fechaPago ||
          pago.datos.medio !== d.medio ||
          pago.datos.soporteId !== (d.soporteId || null) ||
          (pago.datos.referenciaTransferencia || null) !==
            referenciaTransferencia ||
          (d.cuentaRevision && pago.datos.cuentaRevision !== d.cuentaRevision)
        )
          throw new BadRequestException('La clave ya corresponde a otro pago');
        return pago;
      }
      const p = await this.store.obtener(a, periodoId, 'PERIODO', tx);
      if (p.datos.pagadoCentavos + monto > p.datos.totalCentavos)
        throw new BadRequestException('El pago supera el saldo pendiente');
      let cuentaDestino: any = null,
        cuentaVersion: string | null = null;
      if (d.medio === 'TRANSFERENCIA') {
        await this.store.bloquear(a, p.datos.empleadoId, tx);
        const e = await this.store.obtener(
          a,
          p.datos.empleadoId,
          'EMPLEADO',
          tx,
        );
        if (
          d.exigirCuenta === true &&
          (!e.datos.cuentaNomina ||
            !d.cuentaRevision ||
            !referenciaTransferencia)
        )
          throw new BadRequestException(
            'Completa la cuenta del empleado, confirma el destino e indica la referencia bancaria',
          );
        cuentaVersion = revisionCuenta(e.datos.cuentaNomina);
        if (d.cuentaRevision && d.cuentaRevision !== cuentaVersion)
          throw new ConflictException(
            'La cuenta del empleado cambió; actualiza y verifica el destino antes de registrar',
          );
        cuentaDestino = cuentaResumida(e.datos.cuentaNomina);
      }
      const empresaRegistrada = await tx.empresa.findUnique({
        where: { id: a.empresaId },
        select: { nombre: true, nit: true, direccion: true, logo: true },
      });
      const privacidad = (
        await this.store.listar(a, 'CONFIG', undefined, tx)
      )[0]?.datos;
      const politicaEmpresa = privacidad?.politicaId
        ? await this.store.obtener(a, privacidad.politicaId, 'DOC_EMPRESA', tx)
        : null;
      const empresa = {
        ...empresaRegistrada,
        nombreLegal:
          politicaEmpresa?.datos.responsable ||
          privacidad?.responsable ||
          empresaRegistrada?.nombre,
      };
      const movimiento = await this.financiero.registrarMovimiento(
        {
          tipo: 'EGRESO',
          categoria: 'NOMINA',
          descripcion: `Pago laboral ${p.datos.desde} a ${p.datos.hasta}; referencia privada ${p.id}`,
          monto: monto / 100,
          comprobante: 'personal-pago:' + idempotencia,
          fecha: fechaPago + 'T12:00:00Z',
        },
        a.id,
        a.empresaId,
        a.sucursalId,
        tx,
      );
      await abonarNetoNomina(tx, a, p, movimiento.id, monto, idempotencia);
      const snapshot = {
        empresa,
        empleado: p.datos.empleado,
        empleadoId: p.datos.empleadoId,
        periodoId: p.id,
        desde: p.datos.desde,
        hasta: p.datos.hasta,
        conceptos: p.datos.conceptos,
        ...(p.datos.tipoPeriodo === 'PRIMA' ? { tipoPeriodo: 'PRIMA', prima: p.datos.prima } : {}),
        netoPeriodoCentavos: p.datos.totalCentavos,
        pagadoAnteriorCentavos: p.datos.pagadoCentavos,
        saldoTrasAbonoCentavos:
          p.datos.totalCentavos - p.datos.pagadoCentavos - monto,
        montoCentavos: monto,
        fechaPago,
        medio: d.medio,
        cuentaDestino,
        cuentaRevision: cuentaVersion,
        referenciaTransferencia,
        soporteId: d.soporteId || null,
        movimientoId: movimiento.id,
        aviso: ACEPTACION,
        registradoEn: new Date().toISOString(),
        dian: 'NO_TRANSMITIDO',
      };
      const creado = await this.store.crear(
        a,
        'PAGO',
        { ...snapshot, documentoHash: hash(JSON.stringify(snapshot)) },
        {
          referenciaId: p.id,
          llave: idempotencia,
          estado: 'REGISTRADO_SIN_CONFIRMAR',
        },
        tx,
      );
      await this.store.actualizar(
        a,
        p,
        { ...p.datos, pagadoCentavos: p.datos.pagadoCentavos + monto },
        p.datos.pagadoCentavos + monto === p.datos.totalCentavos
          ? 'PAGO_REGISTRADO'
          : 'PARCIAL',
        tx,
      );
      await this.store.evento(
        a,
        creado.id,
        'REGISTRAR_PAGO',
        { movimientoId: movimiento.id },
        tx,
      );
      return creado;
    });
  }
  async pagoYEnviar(a: ActorPersonal, d: any) {
    if (d.confirmado !== true)
      throw new BadRequestException(
        'Confirma que el pago ya se realizó y que revisaste importe y destino',
      );
    const pago = await this.pago(a, { ...d, exigirCuenta: true });
    const aviso = await this.store.prisma.$transaction(async (tx) => {
      await this.store.bloquear(a, pago.id, tx);
      const existente = (
        await this.store.listar(a, 'PAGO_AVISO', pago.id, tx)
      )[0];
      if (existente) return { registro: existente, nuevo: false };
      const registro = await this.store.crear(
        a,
        'PAGO_AVISO',
        { pagoId: pago.id, creadoEn: new Date().toISOString() },
        { referenciaId: pago.id, llave: pago.id, estado: 'PENDIENTE' },
        tx,
      );
      return { registro, nuevo: true };
    });
    let estado = aviso.registro.estado;
    if (aviso.nuevo) {
      try {
        await this.invitarConEstado(a, pago.id);
        estado = 'ENVIADO';
      } catch {
        estado = 'FALLIDO';
      }
    }
    return {
      ...pago,
      comprobanteCorreo: estado,
      mensaje:
        estado === 'ENVIADO'
          ? 'Pago registrado y comprobante con deducciones enviado al correo del empleado.'
          : `El pago quedó registrado. Envío del comprobante: ${estado}. Usa Enviar al empleado para reintentar; no registres otro pago.`,
    };
  }
  private async estadoAvisoPago(a: ActorPersonal, id: string, estado: string) {
    return this.store.prisma.$transaction(async (tx) => {
      await this.store.bloquear(a, id, tx);
      const previo = (await this.store.listar(a, 'PAGO_AVISO', id, tx))[0];
      const datos = {
        ...(previo?.datos || {}),
        pagoId: id,
        terminadoEn: new Date().toISOString(),
      };
      const r = previo
        ? await this.store.actualizar(a, previo, datos, estado, tx)
        : await this.store.crear(
            a,
            'PAGO_AVISO',
            datos,
            { referenciaId: id, llave: id, estado },
            tx,
          );
      await this.store.evento(a, id, 'COMPROBANTE_CORREO', { estado }, tx);
      return r;
    });
  }
  async invitarConEstado(a: ActorPersonal, id: string) {
    const doc = await this.store.obtener(a, id);
    try {
      const r = await this.invitar(a, id);
      if (doc.tipo === 'PAGO') await this.estadoAvisoPago(a, id, 'ENVIADO');
      return r;
    } catch (error) {
      if (doc.tipo === 'PAGO') await this.estadoAvisoPago(a, id, 'FALLIDO');
      throw error;
    }
  }
  async plantilla(a: ActorPersonal, d: any) {
    await this.store.preparar();
    const archivo = await this.store.obtener(
      a,
      texto(d.archivoId, 'PDF de plantilla', 36),
      'ARCHIVO',
    );
    if (fecha(d.revisadaEn) > hoy())
      throw new BadRequestException('La revisión no puede tener fecha futura');
    if (d.revisada !== true)
      throw new BadRequestException('La plantilla requiere revisión jurídica');
    const r = await this.store.crear(
      a,
      'PLANTILLA',
      {
        nombre: texto(d.nombre, 'nombre de plantilla'),
        archivoId: archivo.id,
        sha256: archivo.datos.sha256,
        revisadaPor: texto(
          d.revisadaPor,
          'responsable de la revisión jurídica',
        ),
        revisadaEn: fecha(d.revisadaEn),
        alcance: texto(d.alcance, 'alcance de la revisión', 2000),
      },
      { estado: 'REVISADA' },
    );
    await this.store.evento(a, r.id, 'REVISAR_PLANTILLA', {
      responsable: r.datos.revisadaPor,
    });
    return r;
  }
  async contrato(a: ActorPersonal, d: any, tx?: any) {
    if (!tx) await this.store.preparar();
    const e = await this.store.obtener(
        a,
        texto(d.empleadoId, 'empleado', 36),
        'EMPLEADO',
        tx,
      ),
      p = await this.store.obtener(
        a,
        texto(d.plantillaId, 'plantilla', 36),
        'PLANTILLA',
        tx,
      ),
      archivo = await this.store.obtener(
        a,
        texto(d.archivoId, 'contrato completo en PDF', 36),
        'ARCHIVO',
        tx,
      );
    await this.validarPdfIndividual(a, p, archivo.datos.sha256, tx);
    if (p.estado !== 'REVISADA' || d.revisado !== true)
      throw new BadRequestException(
        'Requiere revisión jurídica del contrato completo',
      );
    if (!['INDEFINIDO', 'FIJO', 'OBRA_LABOR'].includes(d.tipo))
      throw new BadRequestException('Selecciona un tipo de contrato laboral');
    const inicio = fecha(d.inicio),
      fin = d.tipo === 'FIJO' ? fecha(d.fin) : null;
    const anteriores = await this.store.listar(a, 'CONTRATO', e.id, tx);
    const primero = anteriores
      .filter((r: any) => r.datos.tipo === 'FIJO')
      .reduce(
        (min: string, r: any) => (r.datos.inicio < min ? r.datos.inicio : min),
        inicio,
      );
    const limite = new Date(primero < '2025-06-25' ? '2025-06-25' : primero);
    limite.setUTCFullYear(limite.getUTCFullYear() + 4);
    if (fin && (fin < inicio || Date.parse(fin) > limite.getTime()))
      throw new BadRequestException(
        'El término fijo acumulado supera cuatro años o las fechas son inválidas; requiere revisión jurídica',
      );
    const empresa = await this.store.db(tx).empresa.findUnique({
      where: { id: a.empresaId },
      select: { nombre: true, nit: true, direccion: true },
    });
    if (!empresa?.nit || !empresa.direccion)
      throw new BadRequestException(
        'Completa identificación y domicilio del empleador',
      );
    if (centavos(d.salario) <= 0)
      throw new BadRequestException('El salario debe ser positivo');
    const datos = {
      empresa: {
        ...empresa,
        nombreLegal: d.razonSocial
          ? texto(d.razonSocial, 'nombre legal del empleador', 300)
          : empresa.nombre,
      },
      empleado: empleadoDocumental(e.datos),
      empleadoId: e.id,
      plantillaId: p.id,
      archivoId: archivo.id,
      tipo: d.tipo,
      inicio,
      fin,
      obra:
        d.tipo === 'OBRA_LABOR'
          ? texto(d.obra, 'obra o labor específica', 3000)
          : null,
      funciones: texto(d.funciones, 'funciones', 3000),
      lugar: texto(d.lugar, 'lugar de trabajo'),
      salarioCentavos: centavos(d.salario),
      revisadaPor: texto(d.revisadaPor, 'responsable de revisión del contrato'),
      regularizacion: inicio < hoy(),
      elaboradoEn: new Date().toISOString(),
      documentoHash: archivo.datos.sha256,
      aviso: ACEPTACION,
    };
    const r = await this.store.crear(
      a,
      'CONTRATO',
      datos,
      {
        referenciaId: e.id,
        estado: 'PENDIENTE_EMPLEADOR',
      },
      tx,
    );
    await this.store.evento(
      a,
      r.id,
      'CREAR_CONTRATO',
      {
        revisadaPor: datos.revisadaPor,
      },
      tx,
    );
    return r;
  }
  private async validarPdfIndividual(
    a: ActorPersonal,
    plantilla: any,
    documentoHash: string,
    tx?: any,
  ) {
    // El editor crea una referencia interna a su borrador revisado y ya individualizado.
    if (plantilla.referenciaId) return;
    const original = await this.store.obtener(
      a,
      plantilla.datos.archivoId,
      'ARCHIVO',
      tx,
    );
    if (original.datos.sha256 === documentoHash)
      throw new BadRequestException(
        'Este PDF es la misma plantilla sin individualizar. Genera el contrato con el empleado desde el editor o carga un PDF completo con sus datos; seleccionar al empleado no rellena un PDF externo.',
      );
  }
  async firmarEmpleador(a: ActorPersonal, id: string, d: any) {
    const usuario = await this.store.prisma.usuario.findFirst({
      where: { id: a.id, empresaId: a.empresaId },
    });
    if (
      typeof d.password !== 'string' ||
      d.password.length > 200 ||
      !usuario ||
      !(await bcrypt.compare(d.password, usuario.password))
    )
      throw new ForbiddenException('Confirma tu contraseña actual');
    if (d.acepta !== true)
      throw new BadRequestException('Debes leer y aceptar el documento');
    const nombre = texto(d.nombre, 'nombre del representante'),
      identificacion = texto(
        d.identificacion,
        'identificación del representante',
        40,
      ),
      facultad = texto(
        d.facultad,
        'facultad para representar al empleador',
        500,
      );
    return this.store.prisma.$transaction(async (tx) => {
      await this.store.bloquear(a, id, tx);
      const doc = await this.store.obtener(a, id, 'CONTRATO', tx);
      if (doc.estado !== 'PENDIENTE_EMPLEADOR')
        throw new BadRequestException(
          'El contrato ya fue firmado por el empleador',
        );
      const plantilla = await this.store.obtener(
        a,
        doc.datos.plantillaId,
        'PLANTILLA',
        tx,
      );
      await this.validarPdfIndividual(
        a,
        plantilla,
        doc.datos.documentoHash,
        tx,
      );
      const firma = {
        documentoHash: doc.datos.documentoHash,
        nombre,
        identificacion,
        facultad,
        calidad: 'EMPLEADOR',
        metodo: 'CONTRASENA_ADMINISTRADOR',
        actorId: a.id,
        fecha: new Date().toISOString(),
        aceptacion: ACEPTACION,
      };
      await this.store.crear(
        a,
        'FIRMA',
        firma,
        { referenciaId: id, estado: 'EMPLEADOR' },
        tx,
      );
      await this.store.evento(
        a,
        id,
        'FIRMAR_EMPLEADOR',
        { documentoHash: firma.documentoHash },
        tx,
      );
      return this.store.actualizar(a, doc, doc.datos, 'PENDIENTE_EMPLEADO', tx);
    });
  }
  async firmarYEnviar(a: ActorPersonal, id: string, d: any) {
    const contrato = await this.firmarEmpleador(a, id, d);
    try {
      await this.invitar(a, id);
      return {
        ...contrato,
        invitacionEnviada: true,
        mensaje:
          'Firma del empleador registrada y enlace enviado al correo del empleado.',
      };
    } catch {
      return {
        ...contrato,
        invitacionEnviada: false,
        mensaje:
          'La firma del empleador quedó registrada, pero no se pudo enviar el correo. Usa Enviar al empleado para reintentar; no firmes de nuevo.',
      };
    }
  }
  private async enviar(
    destino: string,
    asunto: string,
    cuerpo: string,
    attachments?: any[],
  ) {
    if (!process.env.SMTP_USER || !process.env.SMTP_PASS)
      throw new ServiceUnavailableException(
        'Configura el correo institucional antes de enviar documentos o códigos',
      );
    const smtp = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port: Number(process.env.SMTP_PORT) || 587,
      secure: Number(process.env.SMTP_PORT) === 465,
      requireTLS: Number(process.env.SMTP_PORT) !== 465,
      tls: { minVersion: 'TLSv1.2' },
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      connectionTimeout: 10000,
      socketTimeout: 20000,
    });
    try {
      await smtp.sendMail({
        from: process.env.SMTP_FROM || process.env.SMTP_USER,
        to: destino,
        subject: asunto,
        text: cuerpo,
        attachments,
      });
    } catch {
      throw new ServiceUnavailableException(
        'No se pudo entregar el correo; revisa la configuración y reintenta',
      );
    } finally {
      smtp.close();
    }
  }
  async invitar(a: ActorPersonal, id: string) {
    const doc = await this.store.obtener(a, id);
    if (
      !['PAGO', 'CONTRATO'].includes(doc.tipo) ||
      !['REGISTRADO_SIN_CONFIRMAR', 'PENDIENTE_EMPLEADO'].includes(doc.estado)
    )
      throw new BadRequestException(
        'Este documento no admite una nueva solicitud de firma',
      );
    const empleado = await this.store.obtener(
      a,
      doc.datos.empleadoId,
      'EMPLEADO',
    );
    const config = await this.config(a);
    if (!config)
      throw new BadRequestException('Configura el aviso de privacidad');
    const politicaCompleta = config.politicaId
      ? await this.store.obtener(a, config.politicaId, 'DOC_EMPRESA')
      : null;
    if (
      politicaCompleta &&
      (politicaCompleta.estado !== 'ADOPTADA' ||
        politicaCompleta.datos.tipo !== 'POLITICA')
    )
      throw new BadRequestException('La política vinculada no está adoptada');
    const token = randomBytes(32).toString('hex');
    const r = await this.store.crear(
      a,
      'INVITACION',
      {
        documentoId: id,
        empleadoId: empleado.id,
        email: empleado.datos.email,
        vence: Date.now() + 7 * 86400000,
        intentos: 0,
        solicitadoEn: 0,
        politica: {
          ...config,
          completa: politicaCompleta
            ? {
                nombre: politicaCompleta.datos.nombre,
                versionEtiqueta: politicaCompleta.datos.versionEtiqueta,
                sha256: politicaCompleta.datos.sha256,
              }
            : null,
        },
      },
      { referenciaId: id, llave: hash(token), estado: 'PENDIENTE' },
    );
    const base = (
      process.env.PERSONAL_WEB_URL || 'https://app.powerpospioneers.com'
    ).replace(/\/$/, '');
    if (!/^https:\/\/[a-z0-9.-]+\.powerpospioneers\.com$/.test(base))
      throw new ServiceUnavailableException(
        'Configura una dirección HTTPS válida para Personal',
      );
    const adjuntos: { filename: string; content: Buffer }[] = [];
    if (doc.tipo === 'PAGO')
      adjuntos.push({
        filename: 'comprobante-pago.pdf',
        content: await this.original(a, id),
      });
    if (politicaCompleta) {
      const contenido = politicaCompleta.datos.archivoId
        ? Buffer.from(
            (
              await this.store.obtener(
                a,
                politicaCompleta.datos.archivoId,
                'ARCHIVO',
              )
            ).datos.contenido,
            'base64',
          )
        : await pdfPolitica(politicaCompleta.datos, politicaCompleta.estado);
      adjuntos.push({
        filename: 'politica-tratamiento-datos.pdf',
        content: contenido,
      });
    }
    const avisoPolitica = politicaCompleta
      ? `También recibirás adjunta la política de tratamiento de datos de tu empleador: ${politicaCompleta.datos.nombre}, versión ${politicaCompleta.datos.versionEtiqueta}. Puedes consultarla nuevamente dentro del enlace y confirmar que la has leído.`
      : `Dentro del enlace encontrarás el aviso de privacidad y el acceso a la política completa de tu empleador: ${config.enlacePolitica}. Podrás confirmar su lectura.`;
    try {
      await this.enviar(
        empleado.datos.email,
        doc.tipo === 'PAGO'
          ? 'Comprobante de pago de nómina para revisar'
          : 'Contrato y política de privacidad para revisar',
        `Tienes un documento de tu empleador para revisar. ${avisoPolitica} ${doc.tipo === 'PAGO' ? AVISO_CLAVE_NOMINA : ''} Nadie debe firmar por ti. Abre ${base}/personal/firma#empresa=${a.empresaId}&sede=${a.sucursalId}&token=${token}\nEl enlace vence en 7 días. No compartas los códigos. Puedes pedir una copia en papel sin firmar electrónicamente.`,
        adjuntos.length ? adjuntos : undefined,
      );
    } catch (error) {
      await this.store.actualizar(
        a,
        r,
        { ...r.datos, falloEntrega: true },
        'ENTREGA_FALLIDA',
      );
      throw error;
    }
    await this.store.evento(a, id, 'ENVIAR_INVITACION', {
      destinoVerificado: false,
    });
    return { enviado: true };
  }
  async acceso(a: ActorPersonal, token: string) {
    if (!/^[a-f0-9]{64}$/.test(token))
      throw new ForbiddenException('Enlace no válido');
    const r = await this.store
      .db()
      .personalRegistro.findFirst({
        where: {
          ...this.store.scope(a),
          tipo: 'INVITACION',
          llave: hash(token),
        },
      })
      .catch((error: any) => {
        // Sin primer acceso administrativo no puede existir ninguna invitación.
        // No crear tablas a partir de peticiones públicas ni filtrar errores internos.
        if (error?.code === 'P2021') return null;
        throw error;
      });
    if (!r) throw new ForbiddenException('Enlace no válido');
    const i = this.store.abrir(r);
    if (i.datos.vence < Date.now() || i.estado === 'ENTREGA_FALLIDA')
      throw new ForbiddenException(
        'El enlace venció o fue revocado; solicita uno nuevo',
      );
    return i;
  }
  async solicitarCodigo(a: ActorPersonal, token: string) {
    const i = await this.acceso(a, token);
    if (i.estado === 'FINALIZADA')
      throw new BadRequestException('El documento ya fue confirmado');
    const codigo = String(randomInt(0, 100000000)).padStart(8, '0'),
      nonce = randomBytes(16).toString('hex');
    await this.store.prisma.$transaction(async (tx) => {
      await this.store.bloquear(a, i.id, tx);
      const actual = await this.store.obtener(a, i.id, 'INVITACION', tx);
      if (Date.now() - actual.datos.solicitadoEn < 60000)
        throw new BadRequestException(
          'Espera un minuto antes de solicitar otro código',
        );
      if ((actual.datos.envios || 0) >= 10)
        throw new BadRequestException(
          'Alcanzaste el máximo de envíos para este enlace',
        );
      await this.store.actualizar(
        a,
        actual,
        {
          ...actual.datos,
          nonce,
          codigoHash: hash(nonce + codigo),
          venceCodigo: Date.now() + 10 * 60000,
          intentos: 0,
          solicitadoEn: Date.now(),
          envios: (actual.datos.envios || 0) + 1,
        },
        actual.estado,
        tx,
      );
    });
    await this.enviar(
      i.datos.email,
      'Código privado de confirmación laboral',
      `Tu código es ${codigo}. Vence en 10 minutos. Úsalo únicamente después de revisar el documento. No lo entregues a tu administrador.`,
    );
    return { enviado: true };
  }
  async verificarCodigo(a: ActorPersonal, token: string, codigo: string) {
    const i = await this.acceso(a, token);
    let error = false;
    const resultado = await this.store.prisma.$transaction(async (tx) => {
      await this.store.bloquear(a, i.id, tx);
      const actual = await this.store.obtener(a, i.id, 'INVITACION', tx),
        d = actual.datos;
      if (
        actual.estado === 'FINALIZADA' ||
        !d.codigoHash ||
        d.venceCodigo < Date.now() ||
        d.intentos >= 5
      )
        throw new ForbiddenException('Código vencido, usado o bloqueado');
      const esperado = Buffer.from(d.codigoHash, 'hex'),
        recibido = Buffer.from(hash(String(d.nonce) + String(codigo)), 'hex');
      if (!timingSafeEqual(esperado, recibido)) {
        await this.store.actualizar(
          a,
          actual,
          { ...d, intentos: d.intentos + 1 },
          actual.estado,
          tx,
        );
        error = true;
        return null;
      }
      const session = randomBytes(32).toString('hex');
      await this.store.actualizar(
        a,
        actual,
        {
          ...d,
          codigoHash: null,
          sessionHash: hash(session),
          sesionVence: Date.now() + 30 * 60000,
          verificadoEn: new Date().toISOString(),
        },
        'VERIFICADA',
        tx,
      );
      return { sesion: session };
    });
    if (error) throw new ForbiddenException('Código incorrecto');
    return resultado;
  }
  async sesion(a: ActorPersonal, token: string, sesion: string) {
    const i = await this.acceso(a, token);
    if (
      typeof sesion !== 'string' ||
      !/^[a-f0-9]{64}$/.test(sesion) ||
      !i.datos.sessionHash ||
      i.datos.sesionVence < Date.now() ||
      hash(sesion) !== i.datos.sessionHash
    )
      throw new ForbiddenException('Verifica tu correo para continuar');
    return i;
  }
  async vista(a: ActorPersonal, token: string, sesion: string) {
    const i = await this.sesion(a, token, sesion),
      doc = await this.store.obtener(a, i.datos.documentoId);
    const firmas = await this.store.listar(a, 'FIRMA', doc.id);
    await this.store.crear(
      a,
      'ACCESO',
      {
        documentoHash: doc.datos.documentoHash,
        fecha: new Date().toISOString(),
      },
      { referenciaId: i.id },
    );
    return {
      documento: { ...doc, datos: { ...doc.datos, soporteId: undefined } },
      firmas: firmas.map((f: any) => f.datos),
      politica: i.datos.politica,
      aceptacion: ACEPTACION,
    };
  }
  async resolver(
    a: ActorPersonal,
    token: string,
    sesion: string,
    d: any,
    ip: string,
  ) {
    const i = await this.sesion(a, token, sesion);
    if (d.acepta !== true || d.politica !== true || d.copiaCorreo !== true)
      throw new BadRequestException(
        'Confirma lectura, aviso de privacidad y entrega de copia por correo; puedes elegir el proceso en papel',
      );
    const resultado = await this.store.prisma.$transaction(async (tx) => {
      await this.store.bloquear(a, i.datos.documentoId, tx);
      await this.store.bloquear(a, i.id, tx);
      const actual = await this.store.obtener(a, i.id, 'INVITACION', tx),
        doc = await this.store.obtener(a, i.datos.documentoId, undefined, tx);
      if (
        actual.datos.sesionVence < Date.now() ||
        actual.datos.vence < Date.now() ||
        actual.datos.sessionHash !== hash(sesion)
      )
        throw new ForbiddenException(
          'La verificación venció; solicita un nuevo acceso',
        );
      if (
        actual.estado !== 'VERIFICADA' ||
        !['REGISTRADO_SIN_CONFIRMAR', 'PENDIENTE_EMPLEADO'].includes(doc.estado)
      )
        throw new BadRequestException('El documento ya fue atendido');
      const evento = {
        documentoHash: doc.datos.documentoHash,
        nombre: doc.datos.empleado.nombre,
        identificacion: doc.datos.empleado.identificacion,
        email: i.datos.email,
        fecha: new Date().toISOString(),
        metodo: 'CODIGO_CORREO',
        verificadoEn: i.datos.verificadoEn,
        ipHash: hash(ip),
        aceptacion: d.reclamo
          ? 'He leído el documento y presento una diferencia; no confirmo recepción del importe ni acepto el contrato.'
          : doc.tipo === 'PAGO'
            ? 'He revisado los conceptos y confirmo que recibí únicamente el importe de este abono. No renuncio a reclamar diferencias.'
            : ACEPTACION,
        politica: i.datos.politica,
        lecturaPolitica: {
          confirmada: true,
          fecha: new Date().toISOString(),
          declaracion:
            'Confirmo que he leído el aviso y la política de privacidad de mi empleador y conozco el canal para ejercer mis derechos.',
        },
        copiaCorreo: true,
        ...(d.reclamo
          ? { reclamo: texto(d.reclamo, 'diferencia o reclamación', 3000) }
          : {}),
      };
      await this.store.crear(
        a,
        d.reclamo ? 'RECLAMO' : 'FIRMA',
        evento,
        {
          referenciaId: doc.id,
          estado: d.reclamo ? 'EN_REVISION' : 'EMPLEADO',
        },
        tx,
      );
      await this.store.actualizar(
        a,
        doc,
        doc.datos,
        d.reclamo
          ? 'EN_REVISION'
          : doc.tipo === 'CONTRATO'
            ? 'FIRMADO'
            : 'RECIBIDO_FIRMADO',
        tx,
      );
      await this.store.actualizar(
        a,
        actual,
        { ...actual.datos, finalizadoEn: evento.fecha },
        'FINALIZADA',
        tx,
      );
      await this.store.evento(
        a,
        doc.id,
        d.reclamo ? 'RECLAMAR' : 'CONFIRMAR_RECEPCION',
        { documentoHash: evento.documentoHash },
        tx,
      );
      return { id: doc.id, confirmado: !d.reclamo };
    });
    try {
      await this.entregarCopia(a, resultado.id);
      return { ...resultado, copiaEntregada: true };
    } catch {
      await this.store.crear(
        a,
        'ENTREGA',
        { fecha: new Date().toISOString(), pendiente: true },
        { referenciaId: resultado.id, estado: 'PENDIENTE' },
      );
      return { ...resultado, copiaEntregada: false };
    }
  }
  async documento(a: ActorPersonal, id: string) {
    const doc = await this.store.obtener(a, id);
    if (!['PAGO', 'CONTRATO'].includes(doc.tipo))
      throw new BadRequestException('Selecciona un pago o contrato');
    const firmas = (await this.store.listar(a, 'FIRMA', id)).map(
        (f: any) => f.datos,
      ),
      reclamos = (await this.store.listar(a, 'RECLAMO', id)).map(
        (f: any) => f.datos,
      );
    if (doc.tipo === 'PAGO') {
      // Los pagos nuevos conservan la URL del logo en su fotografía. Para los
      // anteriores, solo se toma el logo actual de la empresa autenticada;
      // los datos financieros y el documentoHash del pago no se modifican.
      let urlLogo = doc.datos.empresa?.logo;
      if (!urlLogo && this.store.prisma?.empresa) {
        urlLogo = (await this.store.prisma.empresa.findUnique({ where: { id: a.empresaId }, select: { logo: true } }))?.logo;
      }
      return { doc, pdf: await comprobanteNomina(doc, firmas, reclamos, await logoComprobante(urlLogo)), firmas, reclamos };
    }
    const pdf = await new Promise<Buffer>((resolve, reject) => {
      const p = new PDFDocument({
        size: 'A4',
        margins: { top: 48, bottom: 65, left: 48, right: 48 },
        bufferPages: true,
      });
      const parts: Buffer[] = [];
      p.on('data', (b: Buffer) => parts.push(b));
      p.on('end', () => resolve(Buffer.concat(parts)));
      p.on('error', reject);
      p.fontSize(18).text(
        doc.tipo === 'PAGO'
          ? 'Comprobante de pago laboral'
          : 'Constancia de firma del contrato',
      );
      p.moveDown()
        .fontSize(10)
        .text(
          `Estado: ${doc.estado}\nReferencia: ${doc.id}\nEmpresa: ${doc.datos.empresa?.nombreLegal || doc.datos.empresa?.nombre}\nNIT: ${doc.datos.empresa?.nit}\nEmpleado: ${doc.datos.empleado?.nombre}\nIdentificacion: ${doc.datos.empleado?.identificacion}`,
        );
      p.moveDown().text(`SHA-256 del documento: ${doc.datos.documentoHash}`);
      for (const f of firmas)
        p.moveDown().text(
          `Firmante: ${f.nombre}\nCalidad: ${f.calidad || 'TRABAJADOR'}\nMetodo: ${f.metodo}\nFecha real de firma: ${f.fecha}\n${f.aceptacion}`,
        );
      for (const r of reclamos)
        p.moveDown().text(`RECLAMACION: ${r.reclamo}\nFecha: ${r.fecha}`);
      p.moveDown().text(
        'Este documento solo tiene confirmacion del trabajador cuando existen evidencias de su firma. Conservar un comprobante no implica renuncia a derechos laborales ni impide presentar diferencias.',
      );
      const paginas = p.bufferedPageRange();
      for (let i = 0; i < paginas.count; i++) {
        p.switchToPage(i);
        p.page.margins.bottom = 25;
        p.font('Helvetica')
          .fontSize(8)
          .text(
            `Referencia ${doc.id} · página ${i + 1}/${paginas.count}`,
            48,
            805,
            { width: 499, lineBreak: false },
          );
      }
      p.end();
    });
    return { doc, pdf, firmas, reclamos };
  }
  async original(a: ActorPersonal, id: string) {
    const doc = await this.store.obtener(a, id);
    if (doc.tipo === 'CONTRATO') {
      const archivo = await this.store.obtener(
          a,
          doc.datos.archivoId,
          'ARCHIVO',
        ),
        bytes = Buffer.from(archivo.datos.contenido, 'base64');
      if (hash(bytes) !== doc.datos.documentoHash)
        throw new ServiceUnavailableException(
          'El contrato no supera la comprobación de integridad',
        );
      return bytes;
    }
    if (doc.tipo === 'PLANTILLA') {
      const archivo = await this.store.obtener(
        a,
        doc.datos.archivoId,
        'ARCHIVO',
      );
      return Buffer.from(archivo.datos.contenido, 'base64');
    }
    return (await this.documento(a, id)).pdf;
  }
  async paquete(a: ActorPersonal, id: string) {
    const { doc, pdf, firmas, reclamos } = await this.documento(a, id);
    const zip = new JSZip();
    zip.file('comprobante-y-evidencias.pdf', pdf);
    if (doc.tipo === 'CONTRATO') {
      const archivo = await this.store.obtener(
        a,
        doc.datos.archivoId,
        'ARCHIVO',
      );
      const bytes = Buffer.from(archivo.datos.contenido, 'base64');
      if (hash(bytes) !== doc.datos.documentoHash)
        throw new ServiceUnavailableException(
          'La integridad del contrato no coincide',
        );
      zip.file('contrato-original.pdf', bytes);
    }
    if (doc.tipo === 'PAGO') {
      const soportes = [
        ...(doc.datos.soporteId ? [doc.datos.soporteId] : []),
        ...(doc.datos.conceptos || [])
          .filter((c: any) => c.soporteId)
          .map((c: any) => c.soporteId),
      ];
      for (const [i, archivoId] of [...new Set(soportes)].entries()) {
        const archivo = await this.store.obtener(
            a,
            String(archivoId),
            'ARCHIVO',
          ),
          bytes = Buffer.from(archivo.datos.contenido, 'base64');
        if (hash(bytes) !== archivo.datos.sha256)
          throw new ServiceUnavailableException(
            'No se pudo verificar un soporte del pago',
          );
        zip.file(`soporte-${i + 1}.pdf`, bytes);
      }
    }
    zip.file(
      'evidencias.json',
      JSON.stringify({ documento: doc, firmas, reclamos }, null, 2),
    );
    return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  }
  async entregarCopia(a: ActorPersonal, id: string) {
    const doc = await this.store.obtener(a, id);
    if (!['FIRMADO', 'RECIBIDO_FIRMADO', 'EN_REVISION'].includes(doc.estado))
      throw new BadRequestException('Todavía no se ha confirmado el documento');
    const firmas = await this.store.listar(
      a,
      doc.estado === 'EN_REVISION' ? 'RECLAMO' : 'FIRMA',
      id,
    );
    const confirmacion = firmas.find((f: any) => f.datos.copiaCorreo);
    if (!confirmacion)
      throw new BadRequestException('No existe autorización para este envío');
    await this.enviar(
      confirmacion.datos.email,
      'Copia de tu documento laboral',
      doc.tipo === 'PAGO' ? `Adjuntamos tu comprobante y las constancias de confirmación incluidas en el PDF. ${AVISO_CLAVE_NOMINA} Conserva esta copia. Puedes presentar diferencias al responsable de tu empresa.` : 'Adjuntamos el documento y sus evidencias. Conserva esta copia. Puedes presentar diferencias al responsable de tu empresa.',
      [
        {
          filename: doc.tipo === 'PAGO' ? 'comprobante-pago.pdf' : 'documento-laboral.zip',
          content: doc.tipo === 'PAGO' ? await this.original(a, id) : await this.paquete(a, id),
        },
      ],
    );
    await this.store.crear(
      a,
      'ENTREGA',
      {
        fecha: new Date().toISOString(),
        documentoHash: doc.datos.documentoHash,
      },
      { referenciaId: id },
    );
    return { entregado: true };
  }
  async historial(a: ActorPersonal, id: string) {
    await this.store.obtener(a, id);
    return {
      eventos: await this.store.listar(a, 'EVENTO', id),
      firmas: await this.store.listar(a, 'FIRMA', id),
      reclamos: await this.store.listar(a, 'RECLAMO', id),
      entregas: await this.store.listar(a, 'ENTREGA', id),
      avisosComprobante: await this.store.listar(a, 'PAGO_AVISO', id),
    };
  }
}
