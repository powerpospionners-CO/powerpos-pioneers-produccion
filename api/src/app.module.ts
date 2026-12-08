import { Module } from '@nestjs/common';
import { AdministracionModule } from './administracion/administracion.module';
import { TiendaModule } from './tienda/tienda.module';
import { ScheduleModule } from '@nestjs/schedule';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { CategoriasModule } from './categorias/categorias.module';
import { ProductosModule } from './productos/productos.module';
import { AdicionalesModule } from './adicionales/adicionales.module';
import { PedidosModule } from './pedidos/pedidos.module';
import { SucursalesModule } from './sucursales/sucursales.module';
import { UsuariosModule } from './usuarios/usuarios.module';
import { CajaModule } from './caja/caja.module';
import { NotificacionesModule } from './notificaciones/notificaciones.module';
import { EmpresaModule } from './empresa/empresa.module';
import { FinancieroModule } from './financiero/financiero.module';
import { InventarioModule } from './inventario/inventario.module';
import { PreparacionesModule } from './preparaciones/preparaciones.module';
import { ClientesModule } from './clientes/clientes.module';
import { TareasModule } from './tareas/tareas.module';
import { ReportesModule } from './reportes/reportes.module';
import { ImpresionModule } from './impresion/impresion.module';
import { SuperadminModule } from './superadmin/superadmin.module';
import { AuditoriaModule } from './auditoria/auditoria.module';
import { ConsumoEmpleadosModule } from './consumo-empleados/consumo-empleados.module';
import { CatalogoModule } from './catalogo/catalogo.module';
import { DistribuidoresModule } from './distribuidores/distribuidores.module';
import { SuscripcionesModule } from './suscripciones/suscripciones.module';
import { ComprasModule } from './compras/compras.module';
import { PlanAccessInterceptor } from './suscripciones/plan-access.interceptor';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { MiniaturasController } from './storage/miniaturas';
import { CatalogoCambiosInterceptor } from './tienda/catalogo-cambios.interceptor';
import { SedeInterceptor } from './prisma/sede.interceptor';
import { EventosModule } from './eventos/eventos.module';
import { HealthController } from './health/health.controller';
import { ActividadInterceptor } from './auditoria/actividad.interceptor';
import { AccesoBarrasModule } from './acceso-barras/acceso-barras.module';
import { AccesoGastosModule } from './acceso-gastos/acceso-gastos.module';
import { PersonalModule } from './personal/personal.module';
import { PropinasModule } from './propinas/propinas.module';
import { TarjetasRegaloModule } from './tarjetas-regalo/tarjetas-regalo.module';
import { AsistenciaModule } from './asistencia/asistencia.module';
import { RecetasModule } from './recetas/recetas.module';
import { MesasModule } from './mesas/mesas.module';
import { CostosModule } from './costos/costos.module';
import { DuenoModule } from './dueno/dueno.module';
import { AsistenteModule } from './asistente/asistente.module';
import { AjustesModule } from './ajustes/ajustes.service';
import { ContabilidadModule } from './contabilidad/contabilidad.controller';
import { IvaModule } from './iva/iva.controller';
import { ContactoSoporteModule } from './ayuda/contacto-soporte';

@Module({
  imports: [
    PersonalModule,
    PropinasModule,
    TarjetasRegaloModule,
    AsistenciaModule,
    RecetasModule,
    MesasModule,
    CostosModule,
    DuenoModule,
    AsistenteModule,
    AjustesModule,
    ContabilidadModule,
    IvaModule,
    ContactoSoporteModule,
    AccesoBarrasModule,
    AccesoGastosModule,
    EventosModule,
    AdministracionModule,
    TiendaModule,
    // La copia de migración no debe enviar alertas ni ejecutar cierres en paralelo.
    ScheduleModule.forRoot({ cronJobs: process.env.BACKGROUND_JOBS_ENABLED !== 'false' }),
    PrismaModule,
    AuthModule,
    NotificacionesModule,
    CategoriasModule,
    ProductosModule,
    AdicionalesModule,
    PedidosModule,
    SucursalesModule,
    UsuariosModule,
    CajaModule,
    EmpresaModule,
    FinancieroModule,
    InventarioModule,
    PreparacionesModule,
    ClientesModule,
    TareasModule,
    ReportesModule,
    ImpresionModule,
    SuperadminModule,
    AuditoriaModule,
    ConsumoEmpleadosModule,
    CatalogoModule,
    DistribuidoresModule,
    SuscripcionesModule,
    ComprasModule,
  ],
  controllers: [AppController, HealthController, MiniaturasController],
  providers: [AppService, { provide: APP_INTERCEPTOR, useClass: SedeInterceptor }, { provide: APP_INTERCEPTOR, useClass: ActividadInterceptor }, { provide: APP_INTERCEPTOR, useClass: PlanAccessInterceptor }, { provide: APP_INTERCEPTOR, useClass: CatalogoCambiosInterceptor }],
})
export class AppModule {}
