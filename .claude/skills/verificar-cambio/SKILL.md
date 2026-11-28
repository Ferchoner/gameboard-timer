---
name: verificar-cambio
description: Revisa un diff y ejecuta las comprobaciones pertinentes del repositorio.
disable-model-invocation: true
---

Alcance o criterio de aceptación: $ARGUMENTS

1. Delimita el diff. Para cambios locales, considera índice, árbol de trabajo y archivos nuevos pertinentes. Para un PR, declara la base revisada.
2. Lee las instrucciones del repositorio y el criterio de aceptación. Ejecuta las verificaciones aplicables de abajo. Usa la versión de Node y el entorno de CI del proyecto.
3. Solicita al agente `revisor-de-cambios` una revisión independiente. Pásale el diff o los fragmentos relevantes, los archivos nuevos pertinentes, la base, el criterio de aceptación y las referencias. Si el agente no está disponible, realiza la revisión directamente e indícalo.
4. Reporta hallazgos ordenados por impacto con archivo y línea, comandos y resultados observados, y lo que quedó pendiente con su motivo.

## Comprobaciones del repositorio

Contrasta el diff con la spec aprobada en `specs/` y con `docs/02_diseno/FUNCIONALIDAD_ACTUAL.md`. Ejecuta `npm run typecheck` y `npm run test:unit`. Para cambios de tiempo, revisa `tests/unit/TimerStore.spec.js`, `tests/unit/useCountdown.spec.js` y `tests/e2e/reloj.spec.js`. Comprueba pausa, reanudación y avance tras un salto de reloj según la spec. Para cambios en `firestore.rules` o en el esquema persistido, ejecuta `npm run test:rules` contra el emulador. Para flujos de navegador, ejecuta `npm run test:e2e` con Chromium según CI. Si cambia la salida de producción, ejecuta `npm run build` y después `npm run size`.
