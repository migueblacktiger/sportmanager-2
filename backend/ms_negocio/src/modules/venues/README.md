# HU-GC-06 (soporte) - Escenarios

Catalogo de escenarios (sedes) donde se disputan los partidos. Capas de ms_cinema: DTO, entity,
mapper, repository, service, controller y module. Migracion `1795910400000-CreateVenues`.

## API protegida (`/negocio`)

- `POST /venues`: `{ "name", "address"?, "description"?, "parentVenueId"? }`. 201.
- `GET /venues`, `GET /venues/:id`
- `PATCH /venues/:id`: `name`, `address`, `description`, `active`, `parentVenueId`.
- Las respuestas incluyen `parentVenueId`, `parentVenue` y `childVenues` (resumen `{ id, name }`).
- Para quitar un padre, enviar `"parentVenueId": null`.
- `DELETE /venues/:id`: 409 si tiene partidos o subescenarios asociados (FK RESTRICT); se puede desactivar.

Nombre unico sin distinguir mayusculas ni espacios exteriores (409).
La jerarquia es opcional; no permite autorreferencias ni ciclos.
