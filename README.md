# Abide – Design System Linter

Plugin de Figma que audita un archivo contra un sistema de diseño publicado como library y reporta dónde no se usan bien sus variables, estilos y componentes. Es genérico: no trae nada de ningún sistema concreto; todo se descubre (modo registro) o se configura.

Publicado en Figma Community: [Abide – Design System Linter](https://www.figma.com/community/plugin/1689180682622566089/abide-design-system-linter). Versión temprana: todas las reglas de auditoría, aplicación de sugerencias, filtros, ignorados, perfiles de reglas, logos y exportación del reporte (PDF, texto y JSON).

## Requisitos

- Node.js ≥ 22.12 (recomendado 22.19+ o 24; con 22.18 aparece un aviso `EBADENGINE` de `undici` que no afecta).
- pnpm 10 (`corepack enable` o `npm i -g pnpm`).
- Figma **desktop** para cargar plugins en desarrollo.

## Instalar y compilar

```sh
pnpm install
pnpm build
```

`pnpm build` deja en `dist/` los tres archivos que Figma necesita:

| Archivo | Qué es |
| --- | --- |
| `manifest.json` | Generado desde `scripts/config.mjs` |
| `code.js` | Lógica del plugin (sandbox de Figma), compilada con esbuild |
| `ui.html` | Interfaz con todo el JS y CSS incrustados |

Al final del build se verifica que `ui.html` no referencie ningún archivo externo ni rutas absolutas (`scripts/verify-ui.mjs`); si encuentra algo, el build falla.

## Cargar el plugin en Figma

1. Abre Figma desktop y un archivo de diseño.
2. Menú **Plugins → Development → Import plugin from manifest…**
3. Elige `dist/manifest.json` de este repositorio.
4. Ejecuta **Plugins → Development → Abide – Design System Linter**.

En Dev Mode aparece en el panel **Plugins** del inspector (solo lectura).

Para volver a ejecutar tras un cambio: **Plugins → Development → Abide…** o `⌥⌘P` (*Run last plugin*). Si tu versión de Figma tiene la opción **Hot reload plugin** en ese menú, actívala y se recarga sola al cambiar `dist/`.

**ID del plugin.** Mientras no se publique, el manifest usa `abide-design-system-linter` (el build lo avisa). El ID definitivo va en `package.json` → `figma.pluginId` (o `FIGMA_PLUGIN_ID=<id> pnpm build`). Ojo: Figma guarda los datos de cada plugin según su ID (`clientStorage` y `pluginData`), así que lo guardado con el ID de desarrollo (catálogo, sistema activo, ignorados, configuración de reglas) no se ve con el definitivo. Exporta los inventarios como JSON antes de cambiarlo.

## Publicar en Figma Community

Antes: verificación en dos pasos activada en tu cuenta de Figma (no hace falta si entras con SSO), y permiso de quien corresponda si el plugin es trabajo de tu empresa. La revisión de Figma tarda de 5 a 10 días hábiles.

1. `pnpm build` y prueba el plugin en Figma (Diseño y Dev Mode).
2. En Figma de escritorio: **Explorar Community → Publicar → Plugins**, elige *Abide – Design System Linter* y **Siguiente**.
3. Si aparece *Invalid ID in manifest.json*: **Generate ID**, copia el ID a `package.json` → `figma.pluginId`, `pnpm build` y vuelve al paso 2.
4. Completa la ficha con lo que hay en [`docs/community-listing.md`](docs/community-listing.md): nombre, tagline, descripción, etiquetas y contacto de soporte. Icono: `assets/brand/abide-icon-128.png`; portada: `assets/community/cover-es.png` o `cover-en.png` (1920×1080).
5. Elige con qué perfil publicar (el tuyo o el de la organización), gratis, y envía a revisión.

**Nuevas versiones:** sube `version` en `package.json`, `pnpm build`, y en **Plugins → Desarrollo → Administrar plugins en desarrollo** usa **Publicar nueva versión** en Abide. El ID no cambia.

## Desarrollo

```sh
pnpm dev       # recompila code.js y ui.html al guardar, para recargar el plugin en Figma
pnpm dev:ui    # servidor de Vite con datos simulados, sin Figma
pnpm test      # vitest
pnpm typecheck # TypeScript del sandbox, la UI y los scripts/tests
pnpm verify:ui # vuelve a verificar dist/ui.html
```

**`pnpm dev`** corre en paralelo `esbuild --watch` (sandbox) y `vite build --watch` (UI, con `vite-plugin-singlefile`), y verifica `ui.html` en cada vuelta. No hay servidor: Figma lee los archivos de `dist/`.

**`pnpm dev:ui`** abre `http://localhost:5173/ui.html`. Fuera de Figma la UI usa un mock del sandbox (`src/ui/bridge/mock-bridge.ts`) con un sistema ficticio. Parámetros de la URL:

| Parámetro | Efecto |
| --- | --- |
| `?dev` | Simula Dev Mode (solo lectura) |
| `?empty` | Sin sistemas en el catálogo |
| `?theme=dark` | Tema oscuro de Figma |
| `?findings=2000` | Cantidad de hallazgos simulados |

El mock no se incluye en el build de producción.

## Cómo funciona

### Dos modos

- **Registro** (en el archivo del sistema de diseño): lee variables (con modos, scopes, alias y valores resueltos), estilos y componentes/variantes, detecta las capas de tokens (primitivos/semánticos) y genera un inventario. Solo lee el archivo: funciona en Dev Mode y **sin permiso de edición**. No dupliques la library para registrarla: el duplicado tiene keys nuevas.
- **Auditoría** (en archivos de trabajo): valida contra el inventario elegido, por key.

Si no se puede registrar el archivo del sistema, en **Sistemas** se puede crear un inventario *solo de variables* desde una library activada (la API permite listar sus variables; no sus estilos ni componentes). No está disponible en Dev Mode porque importar variables modifica el archivo.

### Reglas

| Regla | Detecta | Severidad | Sin inventario |
| --- | --- | --- | --- |
| `color/raw` | Rellenos y bordes (incl. paradas de gradiente) sin variable ni estilo | error | sí, sin sugerencias |
| `spacing/raw` | Padding y gaps de auto layout sin variable (0 exento) | error | sí |
| `radius/raw` | Radios sin variable (0 exento; píldoras → token de radio máximo) | error | sí |
| `stroke/raw` | Grosor de borde sin variable, solo con borde visible | error | sí |
| `typography/raw` | Texto sin estilo ni variables; aviso si las variables están incompletas | error / aviso | sí |
| `effects/raw` | Sombras y desenfoques sin estilo de efecto | error | sí |
| `origin/foreign-variable` | Variables locales, de otra library o fuera del inventario | error / aviso | no |
| `origin/foreign-style` | Estilos locales o de otra library | error / aviso | no |
| `component/foreign-instance` | Instancias de componentes que no son del sistema | error / aviso | no |
| `component/detached` | Instancias desvinculadas (`detachedInfo`) | error / aviso | sí |
| `component/override` | Cambios locales a propiedades visuales de componentes del sistema (radio, relleno, borde, espaciado, tipografía, efectos, opacidad) | aviso | sí |
| `brand/logo` | Logos que no son instancias del library: copias (identificadas por su dibujo), capas con nombre de logo y componentes de logo ajenos | error / aviso | no |
| `tokens/primitive-direct` | Primitivos usados donde existe un token semántico (si hay ambas capas) | aviso | no |
| `tokens/scope-mismatch` | Variables aplicadas a una propiedad que sus scopes no habilitan (las variables sin scopes se omiten: están ocultas de los selectores a propósito) | aviso | sí |

Dentro de una instancia solo se audita lo que el archivo cambió (overrides); el resto pertenece al componente principal. Las variables que llegan a una capa a través de un estilo aplicado (de texto, color o efecto) no se evalúan con las reglas de variables: la capa usa el estilo, y el estilo se valida como tal. Cambiar contenido, tamaño o visibilidad de capas es uso normal y no se reporta.

### Aplicar sugerencias

En la lista de hallazgos, **Aplicar** liga la variable (o el estilo de texto) sugerida a la propiedad exacta: el relleno o borde (incluida la parada de gradiente o el rango de texto), el padding, gap, radio o grosor. Si varias variables coinciden por igual, un selector permite elegir. En cada grupo, **Aplicar exactas** aplica de una vez solo las coincidencias exactas sin ambigüedad; las más cercanas se aplican una por una. Cada aplicación es un paso de deshacer (⌘Z). Los efectos aún no se aplican automáticamente y en Dev Mode no hay botones (solo lectura). El puntaje se recalcula al aplicar, sin volver a auditar.

Entre variables igual de buenas (mismo valor, misma capa), se sugiere primero la que por su **nombre** corresponde a la propiedad: para un padding `Padding/xs` antes que `Gap/2xs`; para un texto `Texto/…` o "En …", para un fondo `Superficie/…` o "Contenedor…", para un borde `Borde/…`. Los nombres que mencionan otro uso bajan ("En contenedor" es contenido, no el contenedor). Solo desempata: un valor más cercano siempre gana. Las palabras están en `src/core/naming.ts` (español e inglés).

### Filtrar la lista

Encima de la lista, **Todos / Errores / Avisos** (con conteos) filtra por severidad, y las etiquetas de categoría del resumen (Color, Espaciado, Marca…) filtran por categoría; al pulsar de nuevo se quita. Cada grupo de regla se contrae con su encabezado, y **Contraer todo / Expandir todo** los pliega a la vez. Los filtros se mantienen entre auditorías; si dejan la lista vacía aparece **Quitar filtros**.

### Ignorar avisos

Los **avisos** se pueden ignorar por capa y regla. Se guardan en el archivo auditado (`pluginData` del documento), así el equipo ve las mismas excepciones; no cuentan en el puntaje y se pueden ver y restaurar desde el resumen. Los errores no se ignoran (si una regla pasa a dar error en esa capa, el error se muestra igual), con una excepción deliberada: las **instancias desvinculadas**, porque a veces desvincular es necesario (`IGNORABLE_ERRORS` en `src/shared/rules.ts`).

### Componentes modificados: restablecer

Un cambio local sobre un componente del sistema solo se reporta si su valor **realmente difiere** del componente principal (Figma puede dejar marcada una propiedad como modificada aunque vuelva a tener el valor original). Cada aviso ofrece **Restablecer**: copia, solo para los grupos modificados (radio, relleno, borde, espaciado, tipografía, efectos, opacidad), el valor y la variable o estilo de la capa equivalente del componente principal. No usa `removeOverrides()` de Figma porque también revertiría los textos y cualquier otro cambio de la instancia. Un ⌘Z lo deshace. También se puede **Ignorar**, como cualquier aviso.

### Instancias desvinculadas

Cada hallazgo de instancia desvinculada ofrece tres salidas:

- **Reemplazar por instancia**: inserta la variante exacta de la que venía la capa (Figma la guarda en `detachedInfo`) en el mismo lugar y orden, con el mismo tamaño y comportamiento de auto layout; copia los textos de las capas con el mismo nombre, borra la capa desvinculada y selecciona la nueva. Un ⌘Z lo deshace.
- **Solicitar instancia**: deja la capa desvinculada a propósito mientras el equipo del sistema crea lo que falta. La nota queda como **anotación** en la capa (categoría "Abide", visible en Dev Mode) y en `pluginData`; el hallazgo pasa de error a aviso "a la espera de una instancia del sistema" y se puede editar o quitar. Los plugins no pueden crear comentarios nativos de Figma, por eso se usa una anotación.
- **Ignorar**: cuando la desvinculación es intencional y no hace falta pedir nada (ver "Ignorar avisos").

### Logos

Los logos deben ser instancias de los componentes de logo del sistema. Al registrar, se consideran logos los componentes cuyo nombre contiene *logo*, *logotipo*, *isotipo*, *imagotipo* o *isologo* (palabra completa: "logout" no cuenta; en variantes cuenta el nombre del set, así una variante `Tipo=Logo` de una alerta no es un logo); en **Registro → Logos de marca** se desmarcan los que no lo son. De cada logo se guarda la proporción, una **huella** de cada trazo vectorial (normalizada a su propio tamaño, así que sobrevive a escalar y mover) y el hash de sus imágenes.

En la auditoría, fuera de instancias:

- **Copia del logo** (error): grupos de vectores o imágenes con la misma huella que un logo del sistema, aunque se hayan renombrado o escalado. Se identifica cuál logo es (la variante que comparte más trazos; ante empate, la de proporción más parecida).
- **Parece un logo** (aviso): capas de dibujo (vectores, imágenes, grupos) con nombre de logo, por ejemplo un `logo-aliado.png` pegado. Puede ser legítimo (logo de un aliado), por eso es aviso y se puede ignorar.
- **Logo ajeno** (error si es un componente local, aviso si es de otra library): instancias de componentes con nombre de logo que no son del sistema. Este caso lo reporta la regla de logos, no la de componentes ajenos, para no duplicarlo.

Un marco llamado "Logo" que contiene la instancia correcta no se reporta. **Reemplazar por logo** pone la instancia elegida (el logo identificado o el más parecido por nombre y proporción, con un selector para cambiarlo) en el mismo lugar y orden, escalada para caber en la misma caja y centrada, y borra la copia. Un ⌘Z lo deshace. No detecta logos rotados, aplanados (*flatten*) ni escritos como texto. Los inventarios registrados antes de esta versión detectan logos solo por nombre: conviene volver a registrar el sistema.

### Configurar reglas (perfiles)

La pestaña **Reglas** activa o desactiva cada regla, cambia su severidad (error o aviso) y ajusta las tolerancias de "más cercana". La configuración tiene tres capas, cada una solo con lo que cambia:

1. **Por defecto** del plugin.
2. **Perfil del sistema**: se define en **Registro → Reglas del sistema** y se guarda en el inventario, así que viaja con el JSON exportado y llega a todos los archivos que usen el sistema.
3. **Archivo**: lo que se cambia en la pestaña Reglas se guarda en el archivo auditado (`pluginData`, clave `config:profile:v1`), para todo el equipo. Cada regla ajustada muestra "Ajustada" y ↺ para volver al valor heredado; las que vienen del sistema muestran "Sistema".

Si una regla de error se baja a **aviso**, todos sus hallazgos son avisos (y se pueden ignorar). Si se sube a **error**, sus excepciones siguen siendo avisos (por ejemplo, una instancia solicitada o un componente de otra library). Las reglas desactivadas no se ejecutan y se listan en el resumen. Tras cambiar la configuración, la auditoría anterior se marca como desactualizada. En Dev Mode solo se puede ver.

### Reporte

En el resumen, **Reporte: PDF · Texto · JSON · Copiar** exporta la última auditoría completa (sin importar los filtros de la lista). El **PDF** (A4) tiene encabezado, tarjetas de puntaje, hallazgos agrupados por regla con su severidad, muestra de color y sugerencia, y número de página; lo genera el propio plugin (`src/ui/lib/pdf.ts`, sin librerías ni red) con Helvetica, así que muestra alfabetos latinos (los emoji de los nombres de capa se omiten y otros alfabetos salen como "?"). Para no hacerse inmanejable incluye hasta 1.500 hallazgos; el JSON siempre los tiene todos. El texto está en el idioma de la interfaz y sirve para Slack, correo o un ticket: encabezado, puntaje, avisos, hallazgos por regla con su sugerencia, instancias solicitadas al equipo del sistema con su nota, e ignorados aparte. El JSON (`format: "abide-report"`) incluye cada hallazgo con su mensaje ya traducido (`text`), para procesarlo con otras herramientas.

### Qué revisó cada regla

Debajo del resumen, **Reglas ejecutadas** muestra para cada regla cuántas propiedades revisó y cuántos hallazgos dio, y qué reglas no se ejecutaron (por falta de datos en el inventario). Sirve para distinguir "no hay problemas" de "no había nada que revisar".

### Modos y sistemas multimarca

Los valores de los tokens se resuelven en el modo que usa cada capa: alias por alias, colección por colección. En un sistema donde la marca es un modo de la colección de primitivos y la capa semántica tiene un único modo, un color suelto se compara con la marca que la capa tiene aplicada. Si la capa no define modo, se usa el **modo de referencia** elegido en Sistemas (por ejemplo, la marca del equipo) o, si no hay, el modo por defecto. Los modos de referencia se guardan en el archivo auditado.

### Dónde se guardan los inventarios

| Dónde | Para qué |
| --- | --- |
| `clientStorage` | Catálogo personal (solo en este equipo, 5 MB por plugin) |
| JSON exportado | Compartir con el equipo (Slack, Drive, repositorio del sistema) |
| `pluginData` del archivo auditado | Copia del sistema elegido: quien abra el archivo con el plugin lo tiene sin importar nada |

Los inventarios se guardan comprimidos (zlib + base64) y troceados en el `pluginData` (límite de 100 kB por entrada).

### Formato del inventario

`src/shared/inventory/schema.ts`. Lleva `format: "abide-inventory"` y `schemaVersion`. Si cambia la forma, se sube la versión y se agrega una migración en `src/shared/inventory/migrate.ts`; los JSON exportados antes siguen cargando.

### Mensajes UI ⇄ sandbox

`src/shared/messages.ts` define cada petición (con su respuesta) y cada evento; lo usan ambos lados. La UI envía peticiones con id y el sandbox responde una vez por petición; el progreso, los hallazgos y la selección llegan como eventos.

### Rendimiento

- `figma.skipInvisibleInstanceChildren = true`.
- El recorrido cede el control a Figma cada ~12 ms (`src/sandbox/scheduler.ts`), envía progreso y hallazgos por lotes y se puede cancelar.
- En documento completo carga las páginas una por una (`page.loadAsync()`).
- Dentro de instancias solo se auditan los campos sobrescritos (`instance.overrides`); el resto viene del componente principal.
- Las sugerencias se cachean por color, propiedad y modo durante la auditoría.
- La lista de hallazgos está virtualizada (`@tanstack/react-virtual`).

## Estructura

```
scripts/            build, watch, manifest y verificación de ui.html
src/shared/         tipos compartidos: mensajes, inventario (esquema, migración, códec), hallazgos, reglas
src/core/           funciones puras con tests: color (OKLab), coincidencias, scopes, capas, puntaje
src/sandbox/        lógica del plugin → dist/code.js
  audit/            motor por lotes, resolver con caché y reglas (una por archivo)
  registry/         modo registro
  storage/          clientStorage y pluginData
src/ui/             interfaz React + Tailwind → dist/ui.html
  bridge/           transporte a Figma y mock para dev:ui
  i18n/             traducciones (locales/*.json)
test/               vitest (incluye una prueba de integración del sandbox con un Figma simulado)
```

### Agregar una regla

1. Crea `src/sandbox/audit/rules/<regla>.ts` exportando un `Rule` (`meta` + `check(node, ctx)` que devuelve `{ findings, checked }`).
2. Regístrala en `src/sandbox/audit/rules/index.ts`.
3. Agrega sus textos (`rule.<id>`, `finding.<id>.*`) en todos los `locales/*.json`.

### Agregar un idioma

La interfaz arranca en el idioma de Figma (el que reporta la ventana del plugin: el de la app o el navegador): español si es español, inglés en cualquier otro caso (`detectLocale` en `src/ui/i18n/index.ts`). Si alguien elige ES o EN en el encabezado, se recuerda para esa persona.

Crea `src/ui/i18n/locales/<código>.json` con las mismas claves, regístralo en `src/ui/i18n/index.ts` y agrega el código al tipo `Locale` de `src/shared/messages.ts`. Un test comprueba que todos los idiomas tengan las mismas claves.

## Decisiones técnicas

- **Vite en vez de Astro para la UI.** Una isla `client:only="react"` de Astro genera `<astro-island component-url="/_astro/…js">` con `import()` dinámico y varias entradas de Rollup; `vite-plugin-singlefile` no puede incrustarlas (`multiple inputs are not supported`) y no hay integración mantenida que lo resuelva. Se acordó Vite + React + Tailwind.
- **Tailwind 4** con `@tailwindcss/vite`. Paleta propia ("panel sobrio", `src/ui/styles.css`): grafito en oscuro y su equivalente claro, según la clase `figma-dark`/`figma-light` que Figma pone con `themeColors: true`, así la UI sigue el tema de Figma. El color se reserva para lo que informa: sugerencias (verde = mismo valor, azul = más cercana), severidad (punto = error, aro = aviso), muestras de color y la gráfica de cumplimiento (amarillo tostado). `pnpm dev:ui` acepta `?theme=dark`.
- **Fuentes IBM Plex Sans y Mono incluidas** (`@fontsource`, solo el subconjunto latino en woff2): el plugin no tiene acceso a red, así que no puede cargar Google Fonts. Suman unos 100 kB a `ui.html`.
- **Icono:** fuente en `assets/brand/abide-icon.svg` (de ahí sale el PNG de 128 px para Community). En la UI se dibuja en código (`AppIcon`, 32 px en el encabezado) y se invierte con el tema.
- **TypeScript 7**: el sandbox usa solo `types: ["@figma/plugin-typings"]` (con TS 7 la configuración con `typeRoots` de la plantilla oficial falla).
- **Sin red**: `networkAccess.allowedDomains: ["none"]`; no hay servicios externos.
- **Solo APIs async** (`documentAccess: "dynamic-page"`).

## Licencia

[MIT](LICENSE) © 2026 Mauro Hernández
