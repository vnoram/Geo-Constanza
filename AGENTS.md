# Geo Constanza — guía para agentes (Claude Code, Codex)

App de gestión de guardias (GGSS). Tesis INACAP, defensa 3-dic-2026. Víctor habla español chileno informal y quiere respuestas cortas y directas. Foco: escritorio.

## Stack
- `frontend/`: React 19 + Vite. Vercel despliega solo cada push a `main`.
- `backend/`: Node 22, Express, Prisma 7, Postgres. Azure Container App `ca-geo-api`; se despliega a mano (no lo hace el push).
- Roles: super_admin, admin, central, supervisor, ggss. Login por RUT.

## Reglas
1. **No hacer `git push` a `main` sin que Víctor lo pida explícitamente.** Un push a `main` es un deploy a producción. Trabajar en una rama por tarea y avisar.
2. **No editar a la vez que otro agente.** Una rama por agente y por tarea; Víctor decide qué entra a `main`.
3. **Sin migraciones de base de datos** hasta después del 3-dic.
4. **Congelar UI desde el 1-2 dic:** después solo arreglo de errores, sin rediseños.
5. Un cambio por commit, con mensaje claro, para poder hacer `git revert`.
6. Rollback: tag `antes-ui-28nov`; sugerido `antes-demo-29nov` (22906f7).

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
