# Fase 4.5 — Especificació Tècnica Executable (Polish UX, Icona Circular i Release v2.0.0)

> **Prerequisit:** `main` amb tota la Fase 4 integrada i verificada (`npm test` verd, `npm audit` = 0).
> **Objectiu:** Tancar la versió **v2.0.0** (Chrome + Firefox) amb ajuda unificada sense duplicacions, polish de `Build & Features` / `Server Timing`, icona de l'extensió circular amb el coet flat, i paquets + assets complets per a Chrome Web Store i Firefox AMO.
> **Restricció global:** Zero permisos nous als manifests, zero dependències runtime externes noves.

---

## Mapa d'execució i paral·lelització (DAG)

```mermaid
flowchart TD
  M["main (post-Fase 4)"] --> T1["4.5.1 p45-inspector-guide-and-features\nPestanyes Inspector | Guide + Build & Features + Server Timing"]
  M --> T2["4.5.2 p45-round-app-icon\nIcones circulars amb coet flat (16/32/48/128 + favicon)"]
  M --> T3["4.5.3 p45-v2-manifests-and-copy\nVersió 2.0.0 + STORE_LISTING.md + README"]

  T1 --> T4["4.5.4 p45-store-screenshots\nCaptures 1280x800 + Promo tiles + QA i zips v2.0.0"]
  T2 --> T4
  T3 --> T4
```

- **Wave 1 (en paral·lel, 3 worktrees separats sense solapament de fitxers):** `4.5.1`, `4.5.2`, `4.5.3`.
- **Wave 2 (un cop integrat Wave 1 a `main`):** `4.5.4` (captures reals sobre la build v2.0.0 final, promo tiles, QA global i empaquetat Chrome + Firefox).

---

## Tasca 4.5.1 — Pestanyes `Inspector | Guide` al Panell Dret + Polish `Build & Features` i `Server Timing`

**Worktree / branca:** `p45-inspector-guide-and-features`
**Fitxers dins l'abast:**
- `src/app/components/core/drawer/Drawer.js`, `Drawer.module.css`, `Drawer.test.js`, `Drawer.stories.js`
- `src/app/components/Viewer.js`, `Viewer.module.css`, `Viewer.test.js`
- `src/app/components/FlightHelp.js`, `FlightHelp.module.css`, `FlightHelp.test.js`
- `src/app/components/PageInfo.js`, `PageInfo.module.css`, `PageInfo.test.js`
- `src/app/components/App.test.js` (només si algun test comprova el popover `?` eliminat o text de la guia)

### 1. Unificar l'Ajuda com a pestanya `Guide` dins del panell dret (`Opció A`)
- **`Drawer.js`:**
  - Afegir una prop opcional `headerContent` (node) que permet substituir o complementar la capçalera del drawer (mantenint 100% retrocompatibilitat amb `title` i `onClose` per a usos/tests existents).
  - Assegurar accessibilitat de la capçalera quan mostra pestanyes (`aria-label={title}` es manté a `<aside>`).
- **`Viewer.js`:**
  - Eliminar el botó `?` (`HelpCircleIcon`) i el seu `Popover` duplicat al costat del `RadioGroup` (`Raw Flight | Resolved`), juntament amb l'estat `flightHelpOpen` i imports no usats.
  - Afegir estat `inspectorTab` (`'inspector' | 'guide'`, per defecte `'inspector'`) i `guideSection` opcional (`string | null`) per poder saltar a una secció específica de la guia.
  - Passar a la capçalera del `Drawer` un `role="tablist"` compacte amb dues pestanyes accessibles (`role="tab"`, `aria-selected`):
    1. **`Inspector`** (o `RSC Inspector` / `Page Inspector` al `aria-label` del drawer, etiqueta neta **`Inspector`**).
    2. **`Guide`** (amb `BookOpenIcon` o `HelpCircleIcon` 13px).
  - Quan `inspectorTab === 'inspector'` renderitza `<PageInfo ... onOpenGuide={handleOpenGuide} />`.
  - Quan `inspectorTab === 'guide'` renderitza `<FlightHelp compact isAppRouter={isAppRouter} activeSection={guideSection} />` dins d'un `role="tabpanel"`.
  - Permet llegir la guia **en paral·lel a l'arbre JSON** sense tapar-lo, tant a **App Router** com a **Pages Router**.

### 2. Guia completa i contextual (`FlightHelp.js`)
- Mantenir l'export per defecte `FlightHelp` i els exports `CHUNK_TYPES`, `CHUNK_TYPE_DESCRIPTIONS` (sense trencar imports).
- Acceptar `isAppRouter = true` (default `true` per retrocompatibilitat amb tests existents) i `activeSection = null` (scroll suau a la secció si coincideix `id`).
- Contingut estructurat per seccions netes i escanejables:
  1. **Quan `isAppRouter` és `true` (`id="guide-flight"`):**
     - **Raw Flight vs Resolved** (targetes explicatives).
     - **Flight Token Legend** (`$L`, `$`, `$@`, `I`, `T`, `HL`).
     - **Chunk Types** (`id="guide-chunks"`): tots els tipus del parser (`Data`, `Instance`, `Module`, `Symbol`, `Text`, `Hints`, `List`, `Object`, `Binary`, `Unknown`).
     - **Client Modules** (`id="guide-modules"`): què són les fronteres `'use client'`, diferència entre IDs en producció vs rutes en dev, impacte en hidratació.
  2. **Quan `isAppRouter` és `false` (`id="guide-pages"`):**
     - **`__NEXT_DATA__` Payload**: dades serialitzades pel servidor injectades a `<script id="__NEXT_DATA__">`.
     - **Rendering Strategies**: `SSR` (`getServerSideProps`), `SSG` (`getStaticProps`), `ISR / Fallback` (`isFallback`), `CSR` (sense dades server-side).
     - **128 KB Threshold**: per què Next.js avisa a partir de 128 KB i com usar *Largest properties* per detectar props pesades.
  3. **Build & Features + Server Timing (`id="guide-features"` — visible als dos routers):**
     - **`next/image`**: detecta imatges optimitzades de Next.js al DOM (`data-nimg` o `/_next/image`). `0` indica que no n'hi ha cap a la vista actual.
     - **`next/font`**: detecta estils/fonts gestionades per `next/font` (`__next_font` / preload de fonts Next). `0` indica que no s'ha detectat.
     - **`next/script`**: detecta scripts injectats amb `next/script` (`data-nscript`). `0` indica que no n'hi ha cap.
     - **`Server Timing`** (`id="guide-timing"`): llegeix les mètriques exposades per la capçalera HTTP `Server-Timing` (del servidor, CDN o middleware) via `PerformanceNavigationTiming`. Si no apareix cap mètrica (`No Server-Timing headers`), el servidor no envia aquesta capçalera.
  4. **Shortcuts & Tips (`id="guide-shortcuts"` — visible als dos routers):**
     - `Ctrl+K` / `⌘K`: enfocar cerca (`Esc` per netejar).
     - `.*` Regex i filtre de coincidències.
     - Click a qualsevol *Largest Chunk* o *Largest property* per saltar directament al node de l'arbre.
     - Arrossegar la vora esquerra del panell per redimensionar-lo (doble clic per reiniciar).
     - Fixar eines freqüents des del menú **Tools**.
  5. Enllaç extern contextual a la documentació oficial de Next.js (App Router Server Components o Pages Router Data Fetching).

### 3. Polish de `Build & Features` i `Server Timing` a `PageInfo.js`
- **Eliminar el `<details>` duplicat** del final de `PageInfo.js` (la guia ara viu a la pestanya `Guide`).
- **Fix del cursor `?`:**
  - Treure `cursor: help` de la classe genèrica `.chip` a `PageInfo.module.css`.
  - Crear `.chiphelp` amb `cursor: help` i aplicar-lo **només** als chips que realment tenen un `title` informatiu (tots els de `Chunk Breakdown` i tots els de `Build & Features`).
- **Mostrar sempre totes les features (`next/image`, `next/font`, `next/script`):**
  - Quan `insights` (o `features`) estigui disponible, renderitzar sempre els 3 chips:
    - `next/image · N`
    - `next/font · N`
    - `next/script · N`
  - Si `N > 0`: estil actiu normal + `title` descriptiu (p. ex. `"next/image: 3 Next.js optimized images detected on this page"`).
  - Si `N === 0`: estil clarament **desactivat/apagat** (`.chipinactive`: vora discontínua o suau, text muted, opacitat reduïda, `data-inactive="true"`) + `title` explicatiu (p. ex. `"next/image: Not detected on this page (0 elements)"`).
- **Estat clar de `Server Timing`:**
  - Quan `serverTiming.length > 0`: mostrar la llista actual de mètriques i durades.
  - Quan `insights` existeix i `serverTiming.length === 0`: mostrar una fila/estat compacte apagat (`Server Timing` · `None reported`) amb `title="Reads HTTP Server-Timing response headers exposed by the server or CDN"` perquè quedi clar que l'extensió ho comprova però la resposta no n'ha enviat.
- **Accés ràpid contextual a la guia:**
  - Afegir un botó subtil `?` (o icona 12px amb `aria-label="Learn about ..."`) a la dreta de les capçaleres `Build & Features`, `Chunk Breakdown` i `Client Modules` (i `Server Timing`) quan es passa `onOpenGuide`, que canvia a la pestanya `Guide` i fa scroll a la secció corresponent.

### Criteris d'acceptació (`4.5.1`)
- No existeix cap botó `?` a la barra de `Raw Flight | Resolved` ni cap `<details>` al final de `PageInfo`.
- La capçalera del panell dret mostra les pestanyes `Inspector` i `Guide` tant a App Router com a Pages Router.
- Fer hover sobre `next/image`, `next/font`, `next/script` mostra un tooltip útil (mai un `?` sense text), i les features amb `0` es veuen clarament desactivades.
- `Server Timing` mostra estat explícit quan no hi ha headers i està documentat a la guia.
- `npm run lint`, `npm run format:check`, `stylelint` als CSS modificats i `npm test` passen 100%.

---

## Tasca 4.5.2 — Icones Circulars de l'Extensió amb Coet Flat (`Opció 2`)

**Worktree / branca:** `p45-round-app-icon`
**Fitxers dins l'abast:**
- `public/images/icon-{16,32,48,128}.png`
- `public/images/icon-ok-{16,32,48,128}.png`
- `public/images/icon-ko-{16,32,48,128}.png`
- `public/icons/favicon.ico`

### Especificació visual
- **Forma:** Canviar el fons de quadrat arrodonit (squircle) a **cercle perfecte** (`<circle cx="64" cy="64" r="62" />` amb antialiasing suau dins el llenç 128×128, sense talls als bordes) per mantenir la silueta circular clàssica de Next.js Explorer.
- **Emblema:** Mantenir el **coet geomètric flat blanc** orientat a 45° centrat òpticament dins del cercle, amb proporció neta i llegible a **16px, 32px, 48px i 128px** (a 16px i 32px ajustar lleugerament l'escala/contrast si cal perquè el coet no quedi difuminat).
- **Colors exactes (només 3 estats, sense blau):**
  - Idle (`icon-*.png`): gris fosc `#22252A`
  - OK (`icon-ok-*.png`, ≤128 KB): verd `#167942`
  - KO (`icon-ko-*.png`, >128 KB): vermell `#D62828`
- **Favicon:** Regenerar `public/icons/favicon.ico` incrustant les mides 16×16, 32×32 i 48×48 de la nova icona circular idle (`icon-*.png`).
- **Verificació:** Comprovar visualment tots els PNG a 128px i 32px, verificar dimensions exactes (16, 32, 48, 128) i confirmar que `npm run build` copia les icones correctament a `dist/chrome` i `dist/firefox`. No deixar scripts temporals dins el repo.

---

## Tasca 4.5.3 — Versió `2.0.0` + Textos Chrome Web Store & Firefox AMO + README

**Worktree / branca:** `p45-v2-manifests-and-copy`
**Fitxers dins l'abast:**
- `manifest.chrome.json`
- `manifest.firefox.json`
- `package.json` (camp `"version"` a `"2.0.0"`)
- `package-lock.json` (camps de versió arrel a `"2.0.0"`, sense canviar dependències)
- `store-assets/STORE_LISTING.md` (nou)
- `README.md`

### Especificació
1. **Bump de versió a `2.0.0`:**
   - `manifest.chrome.json`: `"version": "2.0.0"`, descripció polida (≤132 caràcters):
     `"Inspect Next.js App Router (RSC Flight) & Pages Router (__NEXT_DATA__) payloads, sizes, client modules, and runtime insights."`
   - `manifest.firefox.json`: `"version": "2.0.0"`, mateixa descripció actualitzada.
   - `package.json` i `package-lock.json` (només versió arrel): `"version": "2.0.0"`.
2. **Crear `store-assets/STORE_LISTING.md`:**
   - Document llest per copiar i enganxar al panell de publicació de **Chrome Web Store** i **Firefox Add-ons (AMO)**:
     - **Chrome Web Store:**
       - Nom oficial (`Next.js Explorer - NextJS App & Pages Router`)
       - Descripció curta (≤132 chars)
       - Descripció completa estructurada (App Router RSC Flight Raw/Resolved, Pages Router `__NEXT_DATA__`, Inspector sempre obert i redimensionable + Guia integrada, Cerca Regex `.*` i filtre, 7 temes inclòs System/Gruvbox/Dracula, Detecció de Build & Features i Server Timing, Indicador de dades noves al Refresh, 100% privat/local).
       - Bloc *"What's New in v2.0.0"* (resum clar per al changelog).
       - Categoria recomanada (`Developer Tools`).
       - *Single Purpose Statement* i **Justificació de cada permís** (`activeTab`, `scripting`, `storage`, `host_permissions` `<all_urls>` / `*://*/*`) redactades segons les polítiques de revisió de Google.
       - Respostes per a la pestanya **Privacy Practices** (zero recollida de dades, zero telemetria, tot s'executa localment).
     - **Firefox Add-ons (AMO):**
       - Summary (≤250 chars), Description, Release Notes v2.0.0, i *Notes to Reviewer* amb instruccions exactes per reproduir el build des del codi font (`Node 24+`, `npm ci`, `npm run build:firefox`).
     - **Galeria de captures i Promo Tiles:**
       - Llista dels fitxers generats a `store-assets/screenshots/` i `store-assets/promo/` amb dimensions i textos/peus suggerits.
     - **Checklist final de pujada manual** per a Chrome Web Store i Firefox AMO.
3. **Actualitzar `README.md`:**
   - Actualitzar requisit de Node.js (`v24+` coherent amb `AGENTS.md`).
   - Afegir una secció **Features (v2.0)** destacant les capacitats actuals (App & Pages Router, Raw/Resolved Flight, RSC/Page Inspector + Guia integrada, Cerca Regex, 7 Temes, Build & Features / Server Timing, Export JSON).
   - Referenciar la carpeta `store-assets/` si escau sense trencar enllaços existents.

---

## Tasca 4.5.4 — Captures de Pantalla Reals (1280×800), Promo Tiles i Empaquetat Final v2.0.0 (Wave 2)

**Prerequisit:** `4.5.1`, `4.5.2` i `4.5.3` integrats a `main`.
**Worktree / branca:** `p45-store-screenshots` (o directament executat després de l'integració Wave 1)

### 1. Captures de pantalla reals de l'extensió `v2.0.0` (`store-assets/screenshots/`)
Generades amb Puppeteer sobre la build real de `dist/chrome` en viewport exacte **1280×800** (PNG 24-bit sense canal alfa, requisit oficial de Chrome Web Store):
1. `01-app-router-rsc-inspector.png` — **App Router (Dark theme):** Vista `Resolved` / `Raw Flight`, arbre JSON expandit i net, `RSC Inspector` amb Payload Size verd, Build & Features (`Production`, `next/image · 6`, `next/font · 2`, `next/script · 0` inactiu, `Server Timing`), Largest Chunks, Chunk Breakdown i Client Modules, footer amb `v2.0.0`.
2. `02-pages-router-hotspots.png` — **Pages Router (Light theme):** `__NEXT_DATA__` amb mides de bytes activades (`Sizes`), `Page Inspector` amb `Production` + `SSR`, Build ID, Largest properties hotspots i Page Metadata.
3. `03-regex-search-and-filter.png` — **Regex Search & Breadcrumb (Dracula theme):** Cerca amb mode Regex (`.*`) actiu, comptador de coincidències (`3 / 7`), resultat ressaltat a l'arbre i barra breadcrumb amb `Copy path`.
4. `04-guide-and-themes.png` — **Built-in Guide & 7 Themes (Gruvbox theme):** Pestanya `Guide` oberta al costat de l'arbre JSON + popover del selector de temes obert mostrant els 7 temes.

### 2. Promo Tiles per a Chrome Web Store (`store-assets/promo/`)
1. `small-promo-440x280.png` — **440×280 PNG** (obligatori a CWS): fons fosc modern, icona circular nova del coet, títol `Next.js Explorer`, badge `v2.0` i subtítol *"App Router (RSC) & Pages Router Inspector"*.
2. `marquee-1400x560.png` — **1400×560 PNG** (opcional destacat): composició panoràmica amb la marca, 3 chips de funcionalitats clau i vista previa neta de la UI.

### 3. QA Final i Empaquetat `v2.0.0`
- Executar `npm audit`, `npm run lint`, `npm run format:check`, `npm test`, `npm run build`, `npm run build-storybook`.
- Revisar visualment totes les captures i promo tiles generades (dimensions exactes, zero text tallat, contrast òptim).
- Generar els paquets `.zip` llestos per pujar a `dist/`:
  - `dist/nextjs-explorer-v2.0.0-chrome.zip` (contingut de `dist/chrome/`)
  - `dist/nextjs-explorer-v2.0.0-firefox.zip` (contingut de `dist/firefox/`)
