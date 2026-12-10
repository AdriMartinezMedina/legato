# Cómo trabajamos con Git (Git Flow)

Esta guía explica cómo se organizan las ramas de Legato, cómo se empieza y se termina una tarea y cómo se publica
una versión. Es el mismo flujo que en el resto de mis proyectos.

---

## 1. Las ramas

```
master   ●───────────────────────●──────────●──────▶   producción (v1.1.0, v1.2.0, v1.2.1…)
          \                     / \        /
develop    ●──●────●──────●────●───●──────●────────▶   integración
               \  /        \  /     \    /
feature/…       ●●          ●●       hotfix/… (sale de master)
```

| Rama                    | Qué contiene                                                                                   | Reglas                                                                      |
| ----------------------- | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| **`master`**            | Lo que está **publicado**. Cada fusión aquí es una versión y lleva una etiqueta `vX.Y.Z`       | Nunca se hacen commits directos. Solo recibe `release/*` y `hotfix/*`       |
| **`develop`**           | Lo **terminado y revisado** que saldrá en la próxima versión. Es la rama por defecto en GitHub | Nunca se hacen commits directos. Recibe `feature/*` mediante _pull request_ |
| **`feature/<nombre>`**  | **Una** funcionalidad, tarea o arreglo no urgente                                              | Sale de `develop` y vuelve a `develop`                                      |
| **`release/<versión>`** | Preparación de una versión: subir el número y últimos ajustes                                  | Sale de `develop`; vuelve a `master` (con etiqueta) y a `develop`           |
| **`hotfix/<versión>`**  | Arreglo **urgente** de algo que ya está en producción                                          | Sale de `master`; vuelve a `master` (con etiqueta) y a `develop`            |

### Protección de `master` y `develop`

En GitHub hay una regla (_Settings → Rules → Rulesets_, «master y develop solo por pull request») que en las dos ramas:

- obliga a entrar por **pull request** (sin aprobaciones obligatorias: trabajo solo, pero el cambio queda revisado y con la CI pasada);
- impide **borrarlas** y los **push forzados**.

Además:

- `develop` es la rama por defecto: las _pull requests_ apuntan ahí sin tener que elegirla.
- Las ramas se borran solas al fusionar su _pull request_.
- Se permiten **Squash and merge** (para `feature/*`) y **Create a merge commit** (para `release/*` y `hotfix/*`). _Rebase and merge_ está desactivado.

### Nombres de las ramas

En minúsculas, con guiones y sin acentos. Que se entienda qué es sin abrirla.

| Tipo de trabajo                                  | Prefijo    | Ejemplos                                                                              |
| ------------------------------------------------ | ---------- | ------------------------------------------------------------------------------------- |
| Funcionalidad, tarea o arreglo que puede esperar | `feature/` | `feature/filtro-por-fecha`, `feature/arreglo-zona-horaria`, `feature/docs-despliegue` |
| Versión                                          | `release/` | `release/1.2.0`                                                                       |
| Arreglo urgente en producción                    | `hotfix/`  | `hotfix/1.1.1`                                                                        |

---

## 2. Día a día: una funcionalidad

### Empezar

```bash
git switch develop
git pull
git switch -c feature/nombre-de-la-tarea
```

### Mientras trabajas

Commits pequeños y frecuentes:

```bash
git add -A
git commit -m "Añade el filtro por fecha"
git push -u origin feature/nombre-de-la-tarea   # la primera vez; luego basta con: git push
```

### Terminar

1. Comprueba en local `npm run lint`, `npm run typecheck`, `npm run build` y `npm test`. La CI repite lo mismo en la _pull request_.
2. Abre una _pull request_ hacia `develop`:
   ```bash
   gh pr create --base develop --fill
   ```
3. Revisa los cambios en GitHub y fusiónala con **Squash and merge** (deja un único commit limpio en `develop`).
4. Vuelve a `develop` y actualízala: `git switch develop && git pull`.

---

## 3. Publicar una versión

Las versiones siguen [SemVer](https://semver.org/lang/es/): `MAJOR.MINOR.PATCH`. Funcionalidades nuevas suben
MINOR; arreglos, PATCH.

1. Crea la rama de la versión desde `develop` y sube el número:
   ```bash
   git switch develop && git pull
   git switch -c release/X.Y.Z
   npm version X.Y.Z --no-git-tag-version   # package.json y package-lock.json
   git commit -am "Prepara la versión X.Y.Z"
   git push -u origin release/X.Y.Z
   ```
2. Abre la _pull request_ hacia `master` y fusiónala con **Create a merge commit**:
   ```bash
   gh pr create --base master --title "Versión X.Y.Z" --fill
   ```
3. Etiqueta la versión en `master`:
   ```bash
   git switch master && git pull
   git tag -a vX.Y.Z -m "Versión X.Y.Z"
   git push origin vX.Y.Z
   ```
4. Devuelve `master` a `develop` (trae el cambio de número de versión), también con **Create a merge commit**:
   ```bash
   gh pr create --base develop --head master --title "master → develop tras la versión X.Y.Z" --body "Sincroniza develop con la versión publicada."
   ```

---

## 4. Arreglo urgente (hotfix)

Para algo roto en producción que no puede esperar a la siguiente versión:

```bash
git switch master && git pull
git switch -c hotfix/X.Y.Z
# arreglo + subir la versión (PATCH) como en el paso 1 de la sección 3
git commit -am "Arregla …"
git push -u origin hotfix/X.Y.Z
gh pr create --base master --fill
```

Después, igual que en una versión: fusión con **Create a merge commit**, etiqueta `vX.Y.Z` y _pull request_
de `master` a `develop`.

---

## 5. Qué se despliega y dónde

| Rama                                | Resultado                                                                                                                                                                                                                                                                                                                                                          |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `master`                            | **Producción** en Vercel: [legato.adrianmartinezmedina.dev](https://legato.adrianmartinezmedina.dev) (proyecto `legato-prod`, BD en Turso)                                                                                                                                                                                                                         |
| `develop`, `feature/*`, `release/*` | **Nada.** Solo despliega `master`: el resto de ramas está desactivado en `vercel.json` (`git.deploymentEnabled`), porque el plan Hobby permite 100 despliegues al día para toda la cuenta y el 04/12/2026 las vistas previas lo agotaron (24 h sin poder desplegar). La CI de GitHub ya construye cada rama; para una vista previa puntual, `vercel` desde la CLI. |
