# Migraciones de `ms_negocio`

Las migraciones de este servicio están escritas para TypeORM, usan timestamp y
exponen `up(QueryRunner)` y `down(QueryRunner)`. Hay 26 migraciones en esta
carpeta. TypeORM aplica las pendientes por orden cronológico y registra su
estado en la tabla de historial.

La aplicación y la CLI mantienen `synchronize: false` y `migrationsRun: false`:
arrancar el servicio no modifica el esquema. La ejecución debe ser explícita y
dirigirse a la base indicada por `DB_DATABASE`, independiente de la base de
`ms_security`.

Para ver el inventario, las dependencias funcionales, los comandos PowerShell y
las precauciones de despliegue, consulta la
[guía de migraciones de los módulos deportivos](../../../../GUIA_MIGRACIONES_MODULOS.md).
En resumen, desde `backend/ms_negocio`:

```powershell
npm run migration:show
npm run migration:run
npm run migration:show
```

Requiere MySQL 8.0.16 o superior por las restricciones `CHECK`. No ejecutes
`migration:revert` en producción como rollback rutinario: puede eliminar
objetos o datos.
