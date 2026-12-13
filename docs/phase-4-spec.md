# Fase 4 — Especificació Tècnica Executable (Pre-Release)

> **Prerequisit:** `main` actualitzat amb Fase 3 i dependències sanejades (`npm audit` = 0 vulnerabilitats).
> **Restricció global:** Zero permisos nous a `manifest.chrome.json` / `manifest.firefox.json`, zero dependències runtime externes noves (mantenim `react`, `react-dom`, `prop-types`, `webextension-polyfill`).

---

## Mapa d'execució i paral·lelització (DAG)

```mermaid
flowchart TD
  M["main (post-Fase 3 + deps)"] --> T1["4.1 p4-icons-brand\nIcones UI + Coet flat + Icones extensió (verd/vermell)"]
  M --> T2["4.2 p4-theme-selector\nSelector de temes (+ System i Gruvbox)"]
  M --> T4["4.4 p4-quick-insights\nDetector metadata + App Hotspots + Inspector obert/persistit"]
  M --> T6["4.6 p4-search-regex\nMode Regex (.*) al cercador + preferència persistida"]

  T1 --> T3["4.3 p4-minor-polish\nFooter Contribute + Badge docs + Guia Flight + Tools sense pins export"]
  T1 --> T5["4.5 p4-copy-for-ai\nResum Markdown per LLMs"]
  T4 --> T5
  T3 --> T7["4.7 p4-resizable-inspector\nInspector sempre obert (sense botó) + resize horitzontal persistit"]
  T5 --> T7
  T5 --> T8["4.8 p4-refresh-stale-indicator\nAvís visual i mini tooltip al Refresh quan hi ha dades noves"]
  T5 --> T9["4.9 p4-ai-copy-budgets\nCopy for AI amb presets de tokens, esquema/arbre podat i filtre de context"]

  T2 --> REL["4.10 release-packaging\nBump versions + QA + Chrome/Firefox zips"]
  T6 --> REL
  T7 --> REL
  T8 --> REL
  T9 --> REL
```

- **Wave 1 (en paral·lel, worktrees separats):** `4.1`, `4.2`, `4.4`, `4.6`.
- **Wave 2 (en paral·lel un cop integrat Wave 1):** `4.3` i `4.5`.
- **Wave 3:** `4.7` (QA global, E2E i empaquetat Chrome + Firefox).

---

## Tasca 4.1 — Icones UI Unificades + Emblema Coet Flat + Icones Extensió (Verd/Vermell)

**Worktree / branca:** `p4-icons-brand`

### 1. Redisseny d'icones UI (`src/app/icons/`)
- Unificar totes les 17 icones existents a un sistema visual coherent i minimalista (zero dependències externes):
  - `viewBox="0 0 18 18"`, `width="18"`, `height="18"`, `fill="none"`, `aria-hidden="true"`.
  - Traç uniforme: `stroke="currentColor"`, `strokeWidth="1.5"`, `strokeLinecap="round"`, `strokeLinejoin="round"` (excepció: `GitHubIcon` manté silueta `fill="currentColor"` polida i `PinIcon` suporta `filled` prop).
  - Normalitzar totes les existents (`ExpandIcon`, `CollapseIcon`, `CopyIcon`, `DownloadIcon`, `SearchIcon`, `RefreshIcon`, `SortIcon`, `SunIcon`, `MoonIcon`, `InfoIcon`, `SizesIcon`, `ToolsIcon`, `PanelRightIcon`, `FilterIcon`, `ChevronDownIcon`, `PinIcon`, `GitHubIcon`).
- Afegir les noves icones necessàries per Fase 4 (amb el seu `.stories.js` i registrades a `src/app/icons/Icons.stories.js`):
  - `BrandLogo.js`: emblema oficial del **coet flat/geomètric** (angle 45°, silueta neta, cos `currentColor`, aletes `--color-info`, finestra `--color-primary`, flama `--color-accent`, llegible a 16–20px).
  - `BookOpenIcon.js`: llibret obert per indicar enllaç a documentació.
  - `PaletteIcon.js`: paleta / selector de temes.
  - `HelpCircleIcon.js`: botó d'ajuda contextual (`?`) per a la guia Flight.
  - `SparklesIcon.js`: acció *Copy AI Summary*.
  - `CheckIcon.js`: indicador de selecció activa.
  - `ExternalLinkIcon.js`: micro-fletxa externa consistent.
  - `RegexIcon.js`: icona `.*` per al mode Regex del cercador.

### 2. Emblema al Header
- Substituir l'emoji 🚀 a `src/app/components/Header.js`:
  - Abans: `<h1 className={styles.title}>Next.js 🚀 Explorer</h1>`
  - Després: `<h1 className={styles.title}><BrandLogo width="19" height="19" /><span>Next.js Explorer</span></h1>`.

### 3. Mini-update d'icones de l'extensió (només Verd / Vermell + Idle — sense blau!)
- **Eliminació de la variant blava `icon-app-*`:** tant **Pages Router** com **App Router** fan servir sempre **verd (`ok`)** si el payload és `<= 128 KB` i **vermell (`ko`)** si supera `128 KB`.
- Substituir el cercle+«N» actual per un **coet flat geomètric blanc** sobre badge arrodonit net en `16`, `32`, `48`, `128px` + `public/icons/favicon.ico`:
  - `public/images/icon-{16,32,48,128}.png`: inactiu / no Next.js (gris fosc `#27272a` + coet blanc).
  - `public/images/icon-ok-{16,32,48,128}.png`: Next.js (Pages o App Router) ≤ 128 KB (verd `#15803d` + coet blanc).
  - `public/images/icon-ko-{16,32,48,128}.png`: Next.js (Pages o App Router) > 128 KB (vermell `#dc2626` + coet blanc).
  - **Eliminar** `public/images/icon-app-{16,32,48,128}.png`.
- Actualitzar `getIcon(size)` a `src/background/index.js`:
  ```js
  const getIcon = (size) => (size > DEFAULT_SIZE ? 'ko' : 'ok');
  ```
- Actualitzar tests unitaris i `e2e/extension.e2e.test.js` (les comprovacions d'App Router ara esperen `'ok'` per payloads ≤ 128 KB i `'ko'` per > 128 KB).

### Criteris d'acceptació (4.1)
- [ ] Totes les icones de `src/app/icons/` comparteixen `viewBox="0 0 18 18"` i traç consistent; `Icons.stories.js` les mostra totes.
- [ ] Cap emoji 🚀 hardcoded a `Header.js`.
- [ ] Els 3 conjunts d'icones PNG (`icon`, `icon-ok`, `icon-ko`, 12 fitxers) i `favicon.ico` estan generats amb el nou coet flat i `icon-app-*.png` eliminats.
- [ ] `src/background/index.js` selecciona `'ok'` o `'ko'` per a tots dos routers segons `DEFAULT_SIZE`.

---

## Tasca 4.2 — Selector de Temes (+ System i Gruvbox)

**Worktree / branca:** `p4-theme-selector`

### 1. Constants i catàleg de temes
- Ampliar `THEME` a `src/helpers/constants.js`:
  ```js
  export const THEME = {
    System: 'system',
    Dark: 'dark',
    Light: 'light',
    Midnight: 'midnight',
    Dracula: 'dracula',
    Gruvbox: 'gruvbox',
    WarmLight: 'warm-light',
  };
  ```
- Exportar `THEME_OPTIONS` ordenat (`id`, `label`, `group: 'auto' | 'dark' | 'light'`, `swatches: [bg, primary, accent]`).

### 2. Tokens CSS a `src/app/index.css`
Mantenir intactes `[data-theme='dark']` i `[data-theme='light']` (incloent `--color-match-bg`, `--color-active-row-bg`, `--color-active-mark-text`) i afegir els 4 nous temes amb tots els tokens definits:

| Token | `midnight` (Tokyo Night) | `dracula` | `gruvbox` (Dark) | `warm-light` (Paper) |
| :--- | :--- | :--- | :--- | :--- |
| `--color-bg-primary` | `#16161e` | `#21222c` | `#1d2021` | `#f7f3eb` |
| `--color-bg-editor` | `#1a1b26` | `#282a36` | `#282828` | `#fdfbf7` |
| `--color-bg-secondary` | `#1f2335` | `#2c2e3b` | `#32302f` | `#f2ece1` |
| `--color-bg-tertiary` | `#292e42` | `#383a59` | `#3c3836` | `#e8e0d2` |
| `--color-border` | `#2f3549` | `#44475a` | `#504945` | `#ddd3c2` |
| `--color-border-strong` | `#414868` | `#6272a4` | `#665c54` | `#c8bba6` |
| `--color-text` | `#c0caf5` | `#f8f8f2` | `#ebdbb2` | `#2c241b` |
| `--color-text-muted` | `#828bb8` | `#a4b0d6` | `#bdae93` | `#6b5d4d` |
| `--color-primary` | `#73daca` | `#50fa7b` | `#b8bb26` | `#2f6f4e` |
| `--color-info` | `#7aa2f7` | `#8be9fd` | `#83a598` | `#2563eb` |
| `--color-accent` | `#e0af68` | `#bd93f9` | `#fabd2f` | `#b45309` |
| `--color-match-bg` | `rgb(224 175 104 / 28%)` | `rgb(189 147 249 / 30%)` | `rgb(250 189 47 / 28%)` | `#fde68a` |
| `--color-active-row-bg` | `rgb(224 175 104 / 12%)` | `rgb(189 147 249 / 14%)` | `rgb(250 189 47 / 12%)` | `rgb(180 83 9 / 9%)` |
| `--color-active-mark-text` | `#16161e` | `#21222c` | `#1d2021` | `#ffffff` |
| `--color-pre-key` | `#c0caf5` | `#f8f8f2` | `#ebdbb2` | `#2c241b` |
| `--color-pre-key-leaf` | `#7dcfff` | `#8be9fd` | `#83a598` | `#1e5f74` |
| `--color-pre-str` | `#9ece6a` | `#f1fa8c` | `#b8bb26` | `#2f6f4e` |
| `--color-pre-num` | `#ff9e64` | `#bd93f9` | `#d3869b` | `#9a3412` |
| `--color-pre-null` | `#bb9af7` | `#ff79c6` | `#fb4934` | `#7c3aed` |
| `--color-pre-bool` | `#f7768e` | `#ffb86c` | `#fe8019` | `#b45309` |

### 3. Gestió de `system` i UI del selector
- Actualitzar `src/app/hooks/useTheme.js`:
  - Validar el valor recuperat de `getTheme()` contra `Object.values(THEME)` (retrocompatible amb `'dark'`/`'light'`; fallback a `THEME.System`).
  - Quan `theme === THEME.System`, aplicar `document.body.dataset.theme = prefersDark ? 'dark' : 'light'` i subscriure's a `matchMedia('(prefers-color-scheme: dark)').addEventListener('change', ...)` amb cleanup.
- Actualitzar `src/app/components/Header.js`:
  - Substituir el botó Sun/Moon per un `Popover` (`role="menu"`, `align="right"`, `ariaLabel="Select theme"`) amb trigger mostrant icona paleta, swatch mini i etiqueta del tema actual.
  - Cada ítem: `role="menuitemradio"`, `aria-checked={isActive}`, mini-paleta de 3 punts de color, nom del tema i indicador de check.
- Actualitzar `.storybook/preview.js` amb selector global de temes a la toolbar.

### Criteris d'acceptació (4.2)
- [ ] Els 7 valors (`system`, `dark`, `light`, `midnight`, `dracula`, `gruvbox`, `warm-light`) funcionen i persisteixen entre recàrregues.
- [ ] `system` reacciona en temps real al canvi de `prefers-color-scheme`.
- [ ] Navegació completa per teclat i tests actualitzats (`useTheme.test.js`, `Header.test.js`, `e2e`).

---

## Tasca 4.3 — Millores UI Menors (Footer, Router Docs Badge, Guia Flight i Tools sense Pins Export)

**Worktree / branca:** `p4-minor-polish` *(depèn de 4.1 per les icones noves)*

### 1. Footer: Link de Contribuir / GitHub + Versió Dinàmica
- A `src/app/components/Footer.js` i `Footer.module.css`:
  - Substituir el text hardcoded `v1.10.0 / 1.4.0` per lectura segura de `browser.runtime?.getManifest?.()?.version` (mostrant `v${version}`, amb fallback net per tests/Storybook).
  - Redissenyar l'enllaç a `https://github.com/alcoceba/next.js-explorer` com un **micro-chip / pill subtil** (`border: 1px solid var(--color-border-strong)`, `border-radius: 9999px`, `height: 20px`, `padding: 0 0.55rem`) amb `<GitHubIcon width="12" height="12" />` + text `Contribute` (`title="Contribute or report issues on GitHub"`).

### 2. Header: Badge App Router / Pages Router amb icona de documentació (llibret)
- A `src/app/components/Header.js`:
  - Afegir `<BookOpenIcon width="12" height="12" />` dins el `Badge` de Router (`APP Router` / `Pages Router`) + `title` clar (`Open Next.js App Router documentation` / `Open Next.js Pages Router documentation`).
  - Afegir `title` descriptiu als badges clicables de `Next.js vX` i `React vY`.

### 3. Explicació integrada: Raw Flight vs Resolved
- Crear component `src/app/components/FlightHelp.js` (+ `FlightHelp.module.css` + `FlightHelp.test.js`):
  - Comparativa breu **Raw Flight** vs **Resolved**.
  - Llegenda compacta dels tokens Flight (`$L`, `$`, `$@`, `I`, `T`, `HL`).
  - Enllaç extern a la documentació oficial de React Server Components de Next.js.
- Dos punts d'accés (només en App Router):
  1. Botó `?` (`HelpCircleIcon`) al costat del `RadioGroup` (`Raw Flight | Resolved`) a `src/app/components/Viewer.js` que obre un `Popover` (`role="dialog"`, `align="left"`).
  2. Secció col·lapsable (`<details>` o toggle) *"About Raw Flight vs Resolved"* al final de `PageInfo.js` (RSC Inspector).

### 4. Menú `Tools`: treure l'opció de pin al grup `export`
- Només les eines interactives d'arbre (`group: 'tree'`: `Refresh data`, `Sort keys`, `Show byte sizes`, `Expand all`, `Collapse all`) mantenen botó `<PinIcon />`.
- Les accions del grup `export` (`Copy full JSON`, `Export raw (.json)`, `Export formatted (.json)` — i `Copy AI summary (.md)` de `4.5`) **no mostren botó de pin**.
- A `src/app/utils/config.js`: restringir `TOOL_IDS` (o `PINNABLE_TOOL_IDS`) a `['refresh', 'sort', 'sizes', 'expand', 'collapse']` perquè `sanitizePinnedTools` descarti qualsevol pin antic d'exportació guardat a `browser.storage.local`.

### Criteris d'acceptació (4.3)
- [ ] Footer amb versió dinàmica i chip `Contribute` estilitzat.
- [ ] Badge de Router amb `BookOpenIcon` i tooltips clars.
- [ ] Guia `Raw Flight vs Resolved` accessible des del botó `?` i des de l'RSC Inspector (absent a Pages Router).
- [ ] Menú `Tools` sense pins a `Copy full JSON` i `Export raw/formatted`, i `sanitizePinnedTools` neteja pins antics d'exportació.

---

## Tasca 4.4 — Quick Insights + Hotspots App Router + Inspector Obert per Defecte (Persistit)

**Worktree / branca:** `p4-quick-insights`

### 1. Extracció passiva ampliada a `src/background/index.js` + helper pur `src/background/utils/pageInsights.js`
Dins `handleScript()` (zero permisos extra, 100% try/catch segur), recollir `insights`:
- **`env`:** `'development' | 'production'` (heurístiques: `<nextjs-portal>`, `script[src*="/_next/static/chunks/webpack.js"]`, `window.__NEXT_DATA__?.buildId === 'development'`, `script[src*="_devMiddlewareManifest"]`).
- **`buildId`:** `__NEXT_DATA__.buildId` (Pages Router) o extret d'URLs `/_next/static/([^/]+)/_(?:build|ssg)Manifest\.js` (App Router).
- **Pages Router metadata** (conservada a `App.js` des de `rawAppData.next.data`): `buildId`, `gssp` (SSR), `gsp` (SSG), `isFallback` (ISR/Fallback), `locale`, `defaultLocale`, `locales`, `customServer`.
- **`features` (comptadors del DOM):**
  - `images`: `img[data-nimg], img[src*="/_next/image"]`
  - `fonts`: `link[rel="preload"][as="font"][href*="_next/static/media"], style[data-next-font]` (o detecció de classes `__className_` / `__variable_`)
  - `scripts`: `script[data-nscript]`
- **`serverTiming`:** lectura opcional de `performance.getEntriesByType('navigation')?.[0]?.serverTiming` (màx. 5 entrades).

### 2. Paritat de Hotspots a App Router
- Afegir `getLargestFlightChunks(chunks, limit = 5)` a `src/app/utils/flightView.js`: calcula pes en bytes (`getValueByteSize`), `%`, `key`, `type` i etiqueta llegible (`Chunk #<key> (<type>)`), ordenat descendentment.
- A `src/app/components/PageInfo.js`:
  - **App Router (RSC Inspector):** afegir secció **"Largest Chunks"** (Top 5) amb barres de llindar i clic per enfocar/cercar el chunk al tree.
  - **Ambdós routers:** afegir secció **"Build & Features"** (`Production`/`Development`, `Build ID` copiable, estratègia `SSR`/`SSG`/`ISR`/`CSR` + `Locale` en Pages Router, i xips de `next/image`, `next/font`, `next/script`).

### 3. Inspector Drawer obert per defecte amb preferència persistida
- A `src/app/utils/config.js`: afegir `getShowInspector()` i `setShowInspector(open)` sobre `browser.storage.local` (clau `'showInspector'`, valor booleà).
- Comportament per defecte:
  - Si no hi ha cap preferència guardada (`undefined`), l'Inspector Drawer comença **obert (`true`)** (per defecte visible en obrir l'Explorer).
  - Un cop l'usuari l'obre o l'amaga (botó `Inspector`, botó `✕` del Drawer o tecla `Escape`), es persisteix el nou estat booleà amb `setShowInspector(next)` i es respecta a totes les pestanyes/sessions futures (exactament igual que `showSizes`).
- Actualitzar `src/app/context/context.js` (valor inicial coherent amb càrrega asíncrona sense flaixos bruscos), `src/app/components/Viewer.js` i tests (`Viewer.test.js`, `App.test.js`, `config.test.js`, `e2e/extension.e2e.test.js`).

### Criteris d'acceptació (4.4)
- [ ] Extracció passiva segura amb tests unitaris de les heurístiques i `getLargestFlightChunks`.
- [ ] `PageInfo` mostra `Build & Features` en ambdós routers i `Largest Chunks` en App Router.
- [ ] L'Inspector Drawer s'obre per defecte quan no hi ha preferència guardada, i guarda/restaura l'estat quan l'usuari el tanca o l'obre.

---

## Tasca 4.5 — "Copy for AI" (Resum Markdown Token-Efficient)

**Worktree / branca:** `p4-copy-for-ai` *(depèn de 4.1 i 4.4)*

### 1. Generador pur `src/app/utils/aiSummary.js`
Funció `buildAiSummary({ appData, json, flightViewMode })` que genera un resum Markdown compacte (< 2 KB) llest per enganxar a qualsevol LLM/agent:
- URL, Router (`App` / `Pages` + mode `Raw Flight` / `Resolved`), versions Next.js i React, entorn (`Production`/`Development`), `Build ID`, estratègia de render, features detectades.
- Mida total del payload i estat respecte al llindar de 128 KB.
- Top 5 hotspots (path o chunk + bytes + `%`).
- Resum d'estructura (`countsByType` + màx. 20 `clientModules` en App Router; `page`/`query`/`locale` + màx. 25 root keys en Pages Router).

### 2. Integració UI
- Afegir **"Copy AI summary (.md)"** amb `SparklesIcon` al grup `export` del menú `Tools` a `ControlBar.js` (**sense botó de pin**).
- Afegir botó **"Copy AI summary (.md)"** dins `PageInfo.js` (Inspector Drawer).
- Mostrar toast `AI summary copied to clipboard!` en copiar.

### Criteris d'acceptació (4.5)
- [ ] `aiSummary.js` 100% cobert amb tests unitaris (Pages Router, App Router Raw/Resolved, dades parcials/buides, truncament).
- [ ] Accessible tant des del menú `Tools` (sense pin) com des de l'Inspector Drawer.

---

## Tasca 4.6 — Opció Regex (`.*`) al Cercador (amb Preferència Persistida)

**Worktree / branca:** `p4-search-regex`

### 1. Preservació de caixa i preferència persistida
- A `src/app/components/Viewer.js`:
  - Eliminar el `.toLowerCase()` de `handleSearchChange` per no corrompre classes regex (`\D`, `\W`, `\S`, `\B`).
  - Afegir `getSearchRegex()` i `setSearchRegex(enabled)` a `src/app/utils/config.js` (`browser.storage.local`, clau `'searchRegex'`, per defecte `false`), carregat en muntar i persistit cada cop que l'usuari activa/desactiva el botó `.*` (igual que `showSizes` i `showInspector`).
  - En clicar un hotspot a `PageInfo`, desactivar `useRegex` temporalment (o escapar el patró) perquè claus amb `$`/`.`/`[` facin match literal.

### 2. Motor de cerca segur a `src/app/components/core/flat-tree/utils.js`
- Helper pur `compileSearchRegex(pattern, { global = false } = {})` que retorna `{ regex, error }` (sense llançar excepcions en `SyntaxError`).
- Estendre `searchJson(data, search, searchType = 'both', { useRegex = false } = {})` retornant `{ matchingPaths, ancestorPaths, totalResults, error }` (en mode regex usa `global: false` per evitar bugs de `lastIndex`).

### 3. Ressaltat segur a `src/app/components/core/highlighted-text/HighlightedText.js`
- Prop opcional `useRegex = false` (propagada `Viewer` → `FlatTree` → `FlatRow` → `HighlightedText`).
- Protecció estricta contra bucles infinits en matches de longitud zero (`^`, `$`, `.*`, `a*`): si `match[0].length === 0`, avançar `regex.lastIndex++` sense emetre `<mark>` buits.

### 4. UI a `src/app/components/core/search/Search.js`
- Props opcionals: `useRegex = false`, `onUseRegexChange`, `searchError = null`.
- Botó toggle `.*` (`aria-label="Use regular expression"`, `aria-pressed={Boolean(useRegex)}`, `variant={useRegex ? Variant.ACCENT : Variant.DEFAULT}`).
- Feedback d'error per regex invàlida: vora `--color-critical`, etiqueta `Invalid regex` en lloc de `0 / 0`, i avís accessible (`role="alert"`).
- Actualitzar `Search.stories.js`.

### Criteris d'acceptació (4.6)
- [ ] Mode Regex funcional en `All`, `Keys` i `Values`, combinat amb `Filter matches only` i navegació `Enter`/`Shift+Enter`.
- [ ] Preferència `useRegex` persistida a `browser.storage.local` entre sessions.
- [ ] Regex invàlides i matches de longitud zero gestionats sense errors ni bucles infinits.
- [ ] Tests unitaris complets a `flat-tree/utils.test.js`, `HighlightedText.test.js`, `Search.test.js`, `Viewer.test.js` i `config.test.js`.

---

## Tasca 4.7 — Inspector Sempre Obert (Sense Botó) + Resize Horitzontal (Drag & Drop)

**Worktree / branca:** `p4-resizable-inspector` *(reemplaça el toggle obrir/tancar de 4.4)*

### 1. Inspector sempre obert i eliminació del botó `Inspector`
- A `src/app/components/ControlBar.js`: eliminar el botó `Inspector` de la toolbar (netejant `onShowInfo` i `showPageInfo` de la barra).
- A `src/app/components/core/drawer/Drawer.js` i `Drawer.module.css`:
  - Fer `onClose` opcional: quan no es passa `onClose`, el panell és permanentment obert (sense botó `✕`, sense tancar amb `Escape`, sense backdrop bloquejant).
  - En pantalles estretes (`< 768px`) en mode permanent, apilar el panell netament sota l'arbre en lloc de tapar-lo amb un overlay.
- A `src/app/components/Viewer.js`: renderitzar `<Drawer open title={inspectorTitle} resizable ...>` sempre visible quan hi ha dades, i fer que `Escape` netegi directament el camp de cerca.

### 2. Redimensionament horitzontal (Drag & Drop + Teclat + Persistència)
- Afegir un tirador vertical (*resize handle*) al marge esquerre del `Drawer` (`cursor: col-resize`, ressaltat subtil al hover/drag amb `--color-accent`, doble clic per restaurar l'amplada per defecte de `340px`).
- Suport suau de drag amb pointer events (`pointerdown` + `pointermove` / `pointerup` globals, prevenint selecció de text durant el drag), acotat a `[240px, min(640px, 60vw)]`.
- Accessibilitat de teclat al tirador: `role="separator"`, `aria-orientation="vertical"`, `aria-label="Resize inspector panel"`, `aria-valuenow`/`valuemin`/`valuemax`, `ArrowLeft`/`ArrowRight` (±16px) i `Home` per restaurar `340px`.
- Persistir l'amplada triada a `browser.storage.local` via `getInspectorWidth()` / `setInspectorWidth(width)` a `src/app/utils/config.js` (substituint `getShowInspector`/`setShowInspector`).

### Criteris d'acceptació (4.7)
- [ ] El botó `Inspector` desapareix de la toolbar; el panell Inspector sempre és visible quan hi ha dades i no té botó `✕`.
- [ ] Arrossegar el marge esquerre del panell redimensiona horitzontalment l'Inspector de manera fluida dins els límits `[240px, 640px]` i doble clic restaura `340px`.
- [ ] L'amplada personalitzada es persisteix i restaura des de `browser.storage.local`.
- [ ] `Escape` continua netejant el camp de cerca sense intentar tancar l'Inspector.
- [ ] Tests unitaris (`Drawer.test.js`, `ControlBar.test.js`, `Viewer.test.js`, `App.test.js`, `config.test.js`), Storybook (`Drawer.stories.js`) i `e2e/extension.e2e.test.js` actualitzats.

---

## Tasca 4.8 — Refresh Stale-Data Indicator (Canvi de Color + Mini Tooltip)

**Worktree / branca:** `p4-refresh-stale-indicator`

### 1. Detecció lleugera de dades noves a la pestanya origen (zero polling, zero permisos nous)
- Afegir nous tipus de missatge a `src/helpers/constants.js`:
  - `MESSAGE_TYPE.SOURCE_TAB_UPDATED = 'source-tab-updated'`
  - `MESSAGE_TYPE.CHECK_TAB_UPDATES = 'check-tab-updates'`
- Crear helper pur `computeDataFingerprint(rawAppData)` (a `src/helpers/fingerprint.js` o `src/background/utils/handlers.js` / `src/app/utils/context.js`) que calculi una signatura ràpida i estable de les dades (`router`, `page.url`, `next.v`, mida/longitud i serialització o hash FNV-1a ràpid de `next.data`).
- A `src/background/index.js` i `src/background/utils/handlers.js`:
  - Quan `onTabUpdated` inspecciona `tabId` i obté dades Next.js, notificar de forma *best-effort* (`browser.runtime.sendMessage({ type: MESSAGE_TYPE.SOURCE_TAB_UPDATED, tabId, fingerprint }).catch(() => {})`) perquè qualsevol pestanya d'Explorer vinculada a `tabId` ho sàpiga a l'instant.
  - Afegir handler `checkTabUpdates(tabId, currentFingerprint)` per a `MESSAGE_TYPE.CHECK_TAB_UPDATES`: re-inspecciona `tabId` i retorna `{ ok: true, hasChanges: latestFingerprint !== currentFingerprint }` (per capturar també navegacions SPA client-side sense recàrrega completa).
- A `src/app/utils/context.js` i `src/app/components/App.js`:
  - Guardar el `fingerprint` de les dades actualment renderitzades (`currentFingerprintRef`).
  - Subscriure's a `browser.runtime.onMessage` per rebre `SOURCE_TAB_UPDATED` del mateix `sourceTabId` (`?id=`): si `fingerprint !== currentFingerprintRef.current`, activar `hasNewData = true`.
  - En recuperar el focus / visibilitat de la pestanya (`visibilitychange` quan `document.visibilityState === 'visible'` o `window.focus`, amb throttle lleuger de p. ex. 1.5s), consultar `checkTabUpdates(sourceTabId, currentFingerprintRef.current)` i activar `hasNewData = true` si han canviat les dades.
  - En prémer **Refresh** i carregar les dades noves, actualitzar `currentFingerprintRef` i netejar `hasNewData = false`.

### 2. Feedback visual al botó Refresh i mini tooltip (`ControlBar.js` & `ControlBar.module.css`)
- Propagar `hasNewData = false` de `App.js` → `Viewer.js` → `ControlBar.js`.
- Quan `hasNewData === true`:
  - El botó **Refresh** (si està pinejat a la toolbar) canvia de color a estat destacat **verd/primari** (`--color-primary` / `--color-primary-soft` / `--color-primary-border`, diferenciat del groc/amber dels toggles) amb un petit punt indicador animat.
  - El tooltip del botó passa a `"New data available — click to refresh"`.
  - Es mostra un **mini tooltip/callout flotant discret** (`"New data available"`) ancorat sota el botó Refresh (o sota el botó `Tools` si l'usuari ha despinejat Refresh), clicable per fer refresh directament (amb `role="status"` i tancable/neteja automàticament en refrescar).
  - Dins el menú `Tools`, la fila `Refresh data` mostra el badge `New` destacat.

### Criteris d'acceptació (4.8)
- [ ] Si la pestanya origen recarrega o navega a noves dades, el botó Refresh canvia de color i mostra el mini tooltip `"New data available"`.
- [ ] En clicar Refresh (o el mini tooltip), les dades s'actualitzen i tant el color destacat com el mini tooltip desapareixen.
- [ ] Si les dades no han canviat (mateix fingerprint), no es dispara cap fals positiu.
- [ ] Tests unitaris complets (`handlers.test.js`, `context.test.js`, `App.test.js`, `ControlBar.test.js`).

---

## Tasca 4.9 — Millora de "Copy for AI": Pressupost de Tokens, Arbre Podat i Context Actiu

**Worktree / branca:** `p4-ai-copy-budgets` *(amplia 4.5)*

### 1. Motor de poda i estimació de tokens (`src/app/utils/aiSummary.js`)
- Exportar constants `AI_COPY_BUDGETS` (`compact`, `balanced`, `detailed`) i `estimateTokens(text)` (`Math.ceil(text.length / 4)`):
  - **`compact` (~500 tokens / ~2.000 chars):** Metadades + Top 5 hotspots + **esquema compacte tipat de l'arbre** (`buildSchemaSummary`: claus, tipus, llargades d'arrays i pes de strings llargs, p. ex. `products: Array(48) [{ id: string, title: string, html: string(4.2 Kb) }]`).
  - **`balanced` (~2k tokens / ~8.000 chars, per defecte):** Metadades + hotspots + **extracte real de l'arbre JSON intel·ligentment podat** (`pruneJsonForBudget`: 2–3 primers elements per array amb `"... (+N more items)"`, strings > 120 chars truncats amb el pes real, tallat netament dins el pressupost).
  - **`detailed` (~8k tokens / ~32.000 chars):** Extracte profund de l'arbre amb més elements, previews de strings més llargs i llista completa de mòduls/hotspots.
- Suport d'opció **`focusContext`** (`boolean`, per defecte `false`):
  - Si hi ha una cerca activa (`matchingPaths` + `ancestorPaths`), inclou només les branques coincidents.
  - Si no hi ha cerca activa, respecta només els nodes expandits (`expandedPaths`), resumint les branques col·lapsades amb el seu tipus/mida.
- Retornar `{ markdown, estimatedTokens, truncated }` (o mantenir `buildAiSummary(...)` retornant string + `buildAiSummaryResult(...)` retornant l'objecte complet per retrocompatibilitat).

### 2. Persistència i UI Split-Button (`config.js`, `PageInfo.js`, `App.js`, `Viewer.js`)
- Persistir el preset triat (`compact` | `balanced` | `detailed`) a `browser.storage.local` via `getAiCopyBudget()` / `setAiCopyBudget(budget)` a `src/app/utils/config.js`.
- A `PageInfo.js`: evolucionar el botó `Copy AI summary (.md)` en un **split-button** net:
  - Part principal (1 clic): `✨ Copy AI context (~1.8k tok)` (mostra estimació en directe del preset actual).
  - Fletxeta `▾`: obre un `Popover` (`role="dialog"` o `menu`) per triar el preset (`Compact ~500`, `Balanced ~2k`, `Detailed ~8k`) + checkbox `"Only expanded / search matches"`.
- Toast en copiar amb els tokens reals: `AI context copied (~1.8k tokens)!`.

### Criteris d'acceptació (4.9)
- [ ] Els 3 presets (`compact`, `balanced`, `detailed`) generen sortida útil d'esquema/arbre dins els respectius límits de caràcters/tokens.
- [ ] El filtre de context (`focusContext`) retalla a matches de cerca o nodes expandits sense errors.
- [ ] El preset es persisteix a `browser.storage.local` i el toast mostra els tokens estimats.
- [ ] Tests unitaris complets a `aiSummary.test.js`, `config.test.js`, `PageInfo.test.js`, `Viewer.test.js`, `App.test.js`.

---

## Tasca 4.10 — Empaquetat i Checklist de Release (Final Fase 4)

- [ ] Unificar/actualitzar versions a `manifest.chrome.json`, `manifest.firefox.json` i `package.json`.
- [ ] Executar `npm audit`, `npm run lint`, `npm run format:check`, `npm test -- --ci --coverage`, `npm run test:e2e`, `npm run build`, `npm run build-storybook`.
- [ ] Revisió manual Chrome i Firefox sobre Pages Router, App Router i pàgina no-Next.js.
- [ ] Actualitzar `README.md` i empaquetar zips de `dist/chrome` i `dist/firefox`.
