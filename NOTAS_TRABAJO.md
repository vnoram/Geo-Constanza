# NOTAS_TRABAJO (coordinación Claude / ChatGPT) — NO commitear a main

Fuente de verdad código: repo. Fuente de verdad promesa: informe v2 + PPT.
Rama de trabajo actual: feat/estandar-diseno (cambios sin commitear: reportes.service estadoGuardias + tests).

## Línea base (2026-11-22, copia en /tmp, sin tocar el repo)
- Backend lint: sin errores.
- Backend jest: 490 pasan, 148 omitidos (5 suites omitidas), 1 falla solo por correr fuera del repo (libroRondas lee frontend/).
- Omitidos = suites *.db.test.js / novedades / passwordReset / twoFactor, que hacen describe.skip salvo RUN_LOCAL_DB_TESTS=1 (necesitan Postgres local). Intencional, no confirmado en CI.

## Tareas tomadas

### Tarea 5 — Fuera de geocerca → autorización del supervisor (Claude, decisión de Víctor: adaptar código al informe)
- Rama: feat/fuera-geocerca-autorizacion (SIN commitear; Víctor debe aprobar el commit).
- Archivos: backend/src/services/asistencia.service.js (si DEVICE_POLICY=on, 'fuera' => verificacion_gps='por_revisar' y aviso al supervisor; sin política sigue 400),
  backend/src/services/__tests__/asistencia.fueraGeocerca.test.js (nuevo, 3 tests), frontend/src/screens/ggss-en-pauta/PautaTurno.jsx (solo texto).
- Sin cambios de esquema Prisma ni migraciones. Reutiliza el flujo existente de revisionMarcajes (aprobar/rechazar/reenviar).
- Resultado: backend jest 493 pasan / 148 omitidos / 1 falla de copia (libroRondas); lint backend limpio; frontend build OK, lint 5 errores+2 warnings (igual que la base).
- Pendiente: ver si DEVICE_POLICY está 'on' en producción (hoy no figura entre las variables de ca-geo-api); revisar texto en SupDashboard; el rango de la geocerca no distingue 'fuera' de 'impreciso' en la UI del supervisor.
- ChatGPT/Codex: no tocar estos 3 archivos ni asistencia/revisionMarcajes.

### Tarea 6 — Tests omitidos (Claude, solo lectura)
- 148 tests / 5 suites omitidos en la corrida local: dispositivos.db, multiempresa.db, novedades, passwordReset, twoFactor.
- Causa: `describe.skip` condicional (RUN_LOCAL_DB_TESTS=1 u otra bandera) porque necesitan Postgres local; en CI no hay base, por eso se omiten. Es intencional, no son tests borrados ni rotos.
- Riesgo para la defensa: esos tests cubren multiempresa/2FA/reset, justo lo que el informe afirma. Para poder decir "probado" hay que correrlos una vez con Postgres local y anotar el resultado. No se ejecutaron en esta sesión (sin base).

### Pendiente de limpieza (esperando a que Codex termine, para no pisar AdminTurnos)
- Lint frontend: 5 errores react-refresh/only-export-components (CalendarioRango.jsx: sumarDias/rangoDias; SemanaTurnos.jsx: lunesDe; AuthContext.jsx: AuthCtx/useAuth) y 2 warnings exhaustive-deps (AdminTurnos, SupGuardias). Solución: mover helpers a utils/ y actualizar imports (incluye AdminTurnos.jsx, de Codex).

### Grupo 8 (Codex) + limpieza de lint (Claude) — 2026-11-22, SIN commitear
- Codex: 0 <select> nativos restantes (AdminAuditoria, AdminDocumentos, AdminTurnos, AdminUsuarios, PautaNovedades), estilos en screens/Grupo8Visual.css. Verificado por Claude: lint/build iguales a la base.
- Claude: lint frontend 5 errores -> 0 (quedan 2 warnings exhaustive-deps en AdminTurnos y SupGuardias, no tocados a propósito).
  - utils/fechaChile.js: + rangoDias, lunesDe (sumarDias ya existía; se eliminó el duplicado en CalendarioRango).
  - context/authCtx.js (nuevo): AuthCtx + useAuth; AuthContext.jsx solo exporta AuthProvider; 8 imports actualizados.
- Propuesta de commits (cuando Víctor apruebe): (1) fix(reportes) estadoGuardias + tests; (2) fix(asistencia) fuera de geocerca pendiente del supervisor; (3) refactor(frontend) helpers y useAuth fuera de archivos de componentes; (4) style Grupo 8 (selects y pulido). NOTAS_TRABAJO.md no se commitea.
- Grupo 9 enviado a Codex (CentralPanel, AdminPanel, instalaciones/mapa/libro de rondas, SupReportes, SupGuardias, login/2FA/reset). Archivos de Codex ahora: esos; Claude no los toca.

### Pasada de accesibilidad (Claude, mientras Codex sin cupo hasta 10:28) — SIN commitear
- aria-label agregado a: buscador de AdminInstalaciones, hora inicio/fin de SupGuardias, dirección en DireccionAutocomplete (convertido a LF para igualar el índice). El resto de inputs ya iba dentro de <label>/Field. No hay <img> sin alt ni botones-ícono sin nombre.
- Lint 0 errores/2 warnings, build OK.
- Nota: muchos archivos del repo están en CRLF en disco y LF en el índice; antes de commitear conviene `git diff --stat` para no subir diffs de fin de línea.

### Grupo 9 (Codex) — terminado y verificado por Claude, SIN commitear
- Archivos: SupReportes, SupGuardias, LoginScreen, Enroll2FAScreen, ResetPasswordScreen (+ CentralPanel/AdminPanel/AdminInstalaciones/mapa/Libro de rondas revisados) y components/ui/Grupo9Visual.css (nuevo).
- Verificación Claude: lint 0 errores/2 warnings, build OK, git diff --check limpio, backend sin cambios de Codex.
- Pendiente (Codex): pruebas con servicios reales, GPS físico y AppShell; errores de mapas/dashboard que solo salen en consola no se tocaron.
- Pendiente Víctor: aprobar commits (4 propuestos + Grupo 9 como 5º), revisar UI en el navegador real, `docker compose up -d --build api` y `--force-recreate web`.
