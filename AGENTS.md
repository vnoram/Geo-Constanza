# Geo Constanza — guía para agentes (Claude Code, Codex)

App de gestión de guardias (GGSS). Tesis INACAP, defensa 3-dic-2026. Víctor habla español chileno informal y quiere respuestas cortas y directas. Foco: escritorio.

## Stack
- `frontend/`: React 19 + Vite. Vercel despliega solo cada push a `main`.
- `backend/`: Node 22, Express, Prisma 7, Postgres. Azure Container App `ca-geo-api`; se despliega a mano (no lo hace el push).
- Roles: super_admin, admin, central, supervisor, ggss. Login por RUT.

## Reglas
1. **Se trabaja directo en `main`, sin ramas.** Víctor lo autorizó: antes de cada cambio `git pull --rebase origin main`; un commit por cambio y push apenas pasen las validaciones. Cada push despliega el frontend en Vercel, así que no subir nada que no compile.
2. El backend NO se despliega con el push (Azure es manual): avisar a Víctor cuando se toque `backend/`.
3. **Sin migraciones de base de datos** ni cambios al schema de Prisma hasta después del 3-dic.
4. **Desde el 1-dic: solo arreglo de errores**, nada de rediseños.
5. **Una sugerencia de Víctor es regla general.** Si pide un cambio de interfaz (un icono, un tipo de aviso, un patrón), se aplica en el componente compartido o en TODAS las pantallas parecidas, no solo en la que mostró.
6. Rollback: tag `antes-ui-28nov`.

## Estándares de interfaz (ya decididos)
- **Filtros de listas:** `BarraFiltros` = buscador + UN solo botón de icono (sliders) con menú. No usar chips de filtro sueltos.
- **Avisos:** notificaciones emergentes (`toast` de sonner), solo cuando ocurre algo; no carteles fijos.
- **Listas:** tablas `disp-tabla`; cabecera con `ResumenAnillo`.
- **Centro operativo:** exclusivo del operador central; no se le asignan guardias ni pautas. Las instalaciones inactivas tampoco se eligen.
- **Marcaje:** margen de error de ubicación > 300 m, o sin lectura, = marcaje no efectivo (solo la tablet fija marca sin ubicación).

## Antes de subir cualquier cambio
- Frontend (`cd frontend`): `npm run lint` y `npm run build`.
- Backend (`cd backend`): `npm run lint` y `npm test`. Tests con base real: `RUN_LOCAL_DB_TESTS=1` y nombre de BD con `geo_`.
- Cambios de backend: no se ven hasta desplegar en Azure; si el arreglo toca ambos, backend primero.

## Diseño de interfaz
- Tokens `--gc-*` (y `T` en `theme/theme`). No usar colores sueltos.
- Componentes compartidos: `ResumenAnillo` (cifras de cabecera), `BarraFiltros` + `SinCoincidencias` (buscador y filtros con contador), `components/ui/Ventana.jsx` (diálogos, Radix), `Icon`.
- Listas como tablas: clases `disp-tabla-marco`, `disp-tabla`, `disp-tabla__fila--{operativa,sinEquipo,suspendida,click}`.
- Guía completa: `claude/guia-diseno-ui-nov-2026.md` en el proyecto de claude.ai.

## Reglas de negocio que no se rompen
- Un turno no se cierra sin reporte (409).
- Entrada permitida hasta 15 min antes del inicio del turno; validar geocerca.
- Pauta 4×4: 184 días (23 ciclos de 8), 92 turnos; horarios 07-19, 08-20, 19-07, 20-08.
- Una pauta nueva reemplaza por completo la anterior del guardia (turnos con marcaje se conservan como historial).
- El admin genera **pautas**, no turnos sueltos.

## Cuentas de prueba
Producción y seed demo están en `claude/traspaso-claude-code-29-nov-2026.md` (proyecto claude.ai). No poner contraseñas en el repo.
