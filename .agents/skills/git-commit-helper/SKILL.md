---
name: git-commit-helper
description: >
  Prepara y ejecuta commits atómicos siguiendo Conventional Commits tras validar que el árbol
  de trabajo esté limpio de archivos basura, rutas absolutas, claves privadas, secretos y que las pruebas pasen. Usar al cerrar una Subtask, User Story o actualización documental.
---

# Skill: Asistente de Commits Atómicos (`git-commit-helper`)

## Cuándo Usar
- Al finalizar una Subtask (`SUB-XX`), User Story (`US-XX`) o actualización de documentación que ya fue aprobada por el usuario o por `audit-agent`.

## Proceso Paso a Paso
1. **Inspección de Estado, Diff, Privacidad y Secretos:**
   - Ejecutá `git status` y `git diff --stat` para revisar exactamente qué archivos cambiaron.
   - **Control de higiene y compilación:** Verificá que NO se estén incluyendo carpetas de compilación (`dist/`, `.astro/`, `node_modules/`) ni archivos no relacionados.
   - **Control estricto anti-fuga de rutas locales:** Verificá que el diff no contenga esquemas `file:///`, letras de unidad local (`C:\`, `D:\`, `c:/`, `d:/`) ni rutas de usuarios (`/Users/`, `/home/`). Si se detecta alguna, ABORTAR y corregirla por enlaces relativos antes de commitear.
   - **Control estricto anti-fuga de credenciales y claves privadas:**
     - Verificá que NUNCA se incluyan archivos `.env`, `.pem`, `.key`, `.p12`, `.pfx` ni JSONs de credenciales.
     - Verificá que el diff no agregue API keys reales ni secretos de email/webhooks en texto plano.
2. **Agrupación Atómica por Tópicos:**
   - Separar los commits por tópicos lógicos coherentes (por ejemplo: documentación/copywriting, pruebas automatizadas, componentes de sección, endpoints de contacto, estilos globales), evitando commits monolíticos que mezclen áreas no relacionadas.
3. **Formato del Mensaje (Conventional Commits con Redacción Natural):**
   - Usar un estilo de redacción natural y descriptivo sobre lo que se realizó en el commit (preferir sustantivos de acción como *"implementación de..."*, *"incorporación de..."*, *"creación de..."*, *"actualización de..."*, *"definición de..."*, en lugar de infinitivos como *"implementar"* o *"crear"*):
     - `feat(<seccion-o-componente>): implementación de ...` o `incorporación de ...`
     - `fix(<seccion-o-componente>): corrección de ...`
     - `docs(<alcance>): actualización de ...` o `documentación de ...`
     - `test(<componente-o-flujo>): pruebas de integración / e2e para ...`
     - `refactor(<seccion-o-estilos>): reestructuración / limpieza de ...`
     - `chore(<alcance>): configuración de ...` o `ajuste de ...`
4. **Confirmación:**
   - Mostrá el comando `git commit -m "..."` propuesto y ejecutalo únicamente cuando las validaciones de `test-runner` estén en verde. Nunca ejecutes `git push --force`.
