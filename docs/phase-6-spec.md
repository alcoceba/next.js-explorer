# Fase 6 (`v2.2.0`) — Especificació Tècnica Executable (Snapshot Diff, Resource Timing Waterfall & MCP v2 dins l'Explorer Tab)

> **Prerequisit:** `main` actualitzat amb la **Fase 5** completada i `nextjs-explorer-mcp@0.1.0` publicat a npm.
> **Objectiu:** Afegir **Snapshot Diff & Historial** i **Network / Resource Timing Waterfall** 100% dins la pestanya actual de **Next.js Explorer**, exposant aquestes dades també al servidor MCP local.
> **Restricció global:** **Zero panell DevTools** (tot viu a l'Explorer Tab), **zero Copy for AI v2** (`FEATURE_FLAGS.AI_COPY` es manté `false`), **zero permisos nous** a `manifest.chrome.json` i `manifest.firefox.json`, **zero monkey-patching** de `window.fetch`/`XHR` i **zero dependències runtime externes noves**.

---

## Decisions tancades

1. **Superfície:** 100% dins l'**Explorer Tab** (sense `devtools_page` per ara).
2. **Copy for AI v2:** Descartat per ara (`FEATURE_FLAGS.AI_COPY = false`).
3. **Versió objectiu:** **`2.2.0`** (extensió Chrome + Firefox) i **`0.2.0`** (`packages/mcp-server`, quan s'hi afegeixin les noves tools).
4. **Fase 6 Avançada (`v2.3.0`, aparcat per després):** Botó opt-in **"Record"** (captura temporal de *Server Actions* i *RSC Navigations* dins la pestanya) i eventual redisseny profund basat en DevTools (`v3.0.0`).

---

## Arquitectura i Planificació per Waves (ZERO solapament)

```mermaid
flowchart TD
  M["main (post-Fase 5)"] --> T1["6.1 p6-snapshot-diff\nMotor snapshotDiff.js + DiffPanel UI"]
  M --> T2["6.2 p6-resource-timing\nCaptura PerformanceResourceTiming + ResourcesPanel Waterfall"]
  M --> T3["6.3 p6-mcp-v2-tools\nMCP get_resource_timings & get_snapshot_diff + Relay"]

  T1 --> T4["6.4 p6-explorer-integration\nIntegració App/Viewer + Guide + E2E + Docs + Release v2.2.0"]
  T2 --> T4
  T3 --> T4
```

### Matriu d'exclusivitat de fitxers (Wave 1 — 3 worktrees en paral·lel)

| Tasca (Wave 1) | Fitxers permesos (exclusius) | Solapament |
| :--- | :--- | :--- |
| **`6.1 p6-snapshot-diff`** | `src/app/utils/snapshotDiff.js`, `snapshotDiff.test.js`, `src/app/components/DiffPanel.{js,module.css,test.js,stories.js}` | Cap |
| **`6.2 p6-resource-timing`** | `src/background/utils/resourceTiming.js`, `resourceTiming.test.js`, `src/background/index.js`, `src/app/components/ResourcesPanel.{js,module.css,test.js,stories.js}` | Cap |
| **`6.3 p6-mcp-v2-tools`** | `packages/mcp-server/src/mcpServer.js`, `packages/mcp-server/src/mcpServer.test.js`, `packages/mcp-server/README.md`, `src/background/utils/mcpClient.js`, `mcpClient.test.js`, `src/background/utils/handlers.js`, `handlers.test.js` | Cap |

- **Wave 2 (`6.4 p6-explorer-integration`):** Només s'executa un cop `6.1`, `6.2` i `6.3` estiguin integrats a `main`. Connecta `App.js`, `Viewer.js`, `FlightHelp.js`, `e2e/extension.e2e.test.js`, `README.md`, `store-assets/STORE_LISTING.md` i fa el bump a **`v2.2.0`** + zips de release.

---

## Tasca 6.1 — Snapshot Diff & Historial (`p6-snapshot-diff`)

**Wave:** 1
**Worktree / branca:** `p6-snapshot-diff`
**Objectiu:** Permetre comparar l'snapshot actual amb l'anterior (desat automàticament en cada *Refresh*) o amb un *baseline* fixat manualment, mostrant delta de mida i canvis estructurals amb salt directe a l'arbre.

### Fitxers dins l'abast
- `src/app/utils/snapshotDiff.js` + `src/app/utils/snapshotDiff.test.js`
- `src/app/components/DiffPanel.js` + `DiffPanel.module.css` + `DiffPanel.test.js` + `DiffPanel.stories.js`

### Contracte del motor pur (`src/app/utils/snapshotDiff.js`)

```js
export const MAX_DIFF_ITEMS = 200;

/**
 * Compara dos snapshots (Pages Router o App Router).
 * @param {object} params
 * @param {string} params.router - ROUTER.App | ROUTER.Pages
 * @param {*} params.beforeData - Snapshot base (abans)
 * @param {*} params.afterData - Snapshot actual (després)
 * @param {number} [params.beforeSize]
 * @param {number} [params.afterSize]
 * @returns {{
 *   hasChanges: boolean,
 *   beforeSize: number,
 *   afterSize: number,
 *   sizeDelta: number,
 *   counts: { added: number, removed: number, changed: number },
 *   truncated: boolean,
 *   items: Array<{
 *     kind: 'added'|'removed'|'changed',
 *     path: string,
 *     label: string,
 *     beforePreview: string|null,
 *     afterPreview: string|null,
 *     bytesDelta: number,
 *     hotspot: { key: string, path?: string, index?: number }|null
 *   }>
 * }}
 */
export function diffSnapshots({ router, beforeData, afterData, beforeSize, afterSize })
```

#### Regles del diff
- **Pages Router:** Compara recursivament claus de `pageProps` (i metadades arrel com `page`, `query`, `buildId`) fins a profunditat acotada (`MAX_DEPTH = 10`, `MAX_VISITED = 15000`) i genera *hotspots* `{ key: topPropKey, path: 'pageProps.foo.bar' }` compatibles amb el salt de `Viewer.js`.
- **App Router (RSC Flight):** Indexa els chunks per `chunk.key` (o índex si no té clau) per detectar chunks afegits, eliminats o modificats sense soroll fals si canvia l'ordre d'streaming. Genera *hotspots* `{ key: chunk.key, index: afterIndex }` per als chunks presents a l'snapshot actual.
- **Ordenació:** `added` / `changed` / `removed` ordenats per `Math.abs(bytesDelta)` descendent; acotat a `MAX_DIFF_ITEMS = 200` (amb `truncated: true` si n'hi ha més).
- **Previews segurs:** Text truncat a `120` caràcters (`string`, resum d'array `Array(42)`, resum d'objecte `{ 8 keys }`), resistent a referències circulars.

### Contracte UI (`src/app/components/DiffPanel.js`)
- Props:
  - `diffResult` (sortida de `diffSnapshots()` o `null`)
  - `baselineMeta` (`{ label: string, timestamp: number, url?: string } | null`)
  - `currentMeta` (`{ timestamp: number, url?: string } | null`)
  - `isPinned` (`boolean`)
  - `onPinBaseline` (`() => void`)
  - `onClearBaseline` (`() => void`)
  - `onSelectHotspot` (`(hotspot) => void`)
- **Empty state** (quan encara no s'ha fet cap *Refresh* ni *Pin Baseline*): explicació breu + botó **"Pin current as baseline"** perquè l'usuari pugui fixar la captura actual abans de navegar o refrescar.
- **Vista amb diff:**
  - Targeta resum: delta de mida amb color semàntic (`+14.2 KB` en warn/critical, `-8.4 KB` en primary, `0 B` en muted), comptadors (`+3 added`, `~5 changed`, `-1 removed`), etiqueta de baseline (*"Previous refresh"* o *"Pinned baseline"*) i botons `Pin current` / `Clear`.
  - Filtres ràpids: `All | Added | Changed | Removed`.
  - Llista de canvis amb `path`, `bytesDelta`, preview `before → after` i clic directe a `onSelectHotspot` (desactivat per als ítems `removed` que ja no existeixen a l'arbre actual).

### Criteris d'acceptació (`6.1`)
- `diffSnapshots()` gestiona Pages Router, App Router, `null`/buits i referències circulars en `< 50 ms`.
- `DiffPanel` compleix CSS Modules, Stylelint, tema fosc/clar, accessibilitat de teclat i història Storybook.
- 100% tests verds a `snapshotDiff.test.js` i `DiffPanel.test.js`.

---

## Tasca 6.2 — Resource Timing & Network Waterfall natiu (`p6-resource-timing`)

**Wave:** 1
**Worktree / branca:** `p6-resource-timing`
**Objectiu:** Capturar passivament els recursos reals de la pàgina via `performance.getEntriesByType('resource')` (sense permisos nous ni monkey-patching) i mostrar un **Waterfall** net dels assets Next.js i peticions `fetch`/`xhr`.

### Fitxers dins l'abast
- `src/background/utils/resourceTiming.js` + `src/background/utils/resourceTiming.test.js`
- `src/background/index.js` (només afegir `rawResources` dins `getRawData()` i normalitzar-lo amb `normalizeResourceTimings()`)
- `src/app/components/ResourcesPanel.js` + `ResourcesPanel.module.css` + `ResourcesPanel.test.js` + `ResourcesPanel.stories.js`

### Contracte del normalitzador (`src/background/utils/resourceTiming.js`)

```js
export const MAX_RESOURCE_ENTRIES = 120;

export function classifyResourceCategory(name, initiatorType)
// Retorna: 'next-data' | 'next-chunk' | 'next-image' | 'fetch' | 'script' | 'style' | 'font' | 'other'

export function deriveCacheStatus(entry)
// transferSize === 0 && decodedBodySize > 0 -> 'cached'
// transferSize > 0 -> 'network'
// transferSize === 0 && decodedBodySize === 0 -> 'opaque' (cross-origin sense Timing-Allow-Origin)

export function normalizeResourceTimings(rawEntries, pageUrl = null)
// Retorna:
// {
//   totalCount: number,
//   totalTransferBytes: number,
//   totalDecodedBytes: number,
//   cachedCount: number,
//   slowCount: number, // duration >= 500 ms
//   maxEndTime: number,
//   entries: Array<{
//     id: string,
//     url: string,
//     pathname: string,
//     category: string,
//     initiatorType: string,
//     startTime: number,
//     duration: number,
//     ttfb: number,
//     transferSize: number,
//     decodedBodySize: number,
//     cacheStatus: 'cached'|'network'|'opaque',
//     protocol: string,
//     isSlow: boolean
//   }>
// }
```

#### Captura passiva a `src/background/index.js`
- Dins `getRawData()` (que ja s'executa a la pàgina inspeccionada amb `scripting.executeScript`), llegir `performance.getEntriesByType('resource')` dins un `try/catch` segur, mapant només els camps numèrics/string plans (sense objectes DOM) i acotant a `MAX_RESOURCE_ENTRIES = 120` (prioritzant `/_next/*`, `fetch`, `xmlhttprequest`, scripts i estils).
- Guardar el resultat normalitzat a `payload.resources` dins l'objecte que el background emmagatzema al context de la pestanya (retrocompatible: si no existeix, `resources = null`).

### Contracte UI (`src/app/components/ResourcesPanel.js`)
- Props: `resources` (sortida de `normalizeResourceTimings()` o `null`).
- **Resum superior:** total de recursos, pes transferit vs decodificat, percentatge de **Cache HIT** i comptador de recursos lents (`≥ 500 ms`).
- **Filtres:** `All | Next.js | Fetch/XHR | Cached | Slow` + cerca ràpida per URL/pathname.
- **Llista Waterfall:** cada fila mostra pathname curt (amb `title` de la URL completa), badge de categoria (`_next/static`, `_next/data`, `_next/image`, `fetch`), badge `CACHE` / `NET` / `CORS`, mida transferida, durada en `ms` i barra proporcional posicionada de `startTime` a `startTime + duration` respecte `maxEndTime` (amb ressaltat warn/critical si `duration >= 500 ms`).
- Nota informativa discreta quan hi ha entrades `opaque`: explica que els recursos cross-origin sense `Timing-Allow-Origin` no exposen mides al navegador.

### Criteris d'acceptació (`6.2`)
- Zero permisos nous i zero modificació de `window.fetch`.
- `normalizeResourceTimings()` és determinista, resistent a valors negatius/`NaN`/URLs malformades i acota el resultat a `120` entrades.
- `ResourcesPanel` passa Stylelint, ESLint, tests unitaris i té història Storybook.

---

## Tasca 6.3 — Eines MCP v2: `get_resource_timings` i `get_snapshot_diff` (`p6-mcp-v2-tools`)

**Wave:** 1
**Worktree / branca:** `p6-mcp-v2-tools`
**Objectiu:** Exposar les dades de *Resource Timing* (i, quan existeix un snapshot anterior en memòria de la sessió, el resum de *Snapshot Diff*) als agents IA via el servidor MCP local, 100% read-only.

### Fitxers dins l'abast
- `packages/mcp-server/src/mcpServer.js` + `packages/mcp-server/src/mcpServer.test.js`
- `packages/mcp-server/README.md`
- `src/background/utils/mcpClient.js` + `src/background/utils/mcpClient.test.js`
- `src/background/utils/handlers.js` + `src/background/utils/handlers.test.js`

### Noves eines MCP (`packages/mcp-server/src/mcpServer.js`)
1. **`get_resource_timings`**
   - Paràmetres: `{ tabId?: number, category?: 'all'|'next'|'fetch'|'slow'|'cached', limit?: number (default 30, max 100) }`.
   - Retorna el resum de transferència/cache + les entrades filtrades (ordenades per durada o ordre cronològic) del context de la pestanya compartida.
   - Si la pestanya encara no té dades de recursos, retorna resposta estructurada clara (`available: false`, `reason`) sense llançar error.
2. **`get_snapshot_diff`**
   - Paràmetres: `{ tabId?: number, limit?: number (default 50, max 100) }`.
   - El background manté un mapa en memòria (`previousSnapshotByTabId`) que es pobla automàticament quan arriba un `REFRESH_TAB_CONTEXT` per a una pestanya; `mcpClient.js` retorna el resum comparatiu (mida abans/després, delta i principals claus/chunks modificats).
   - Si no hi ha snapshot anterior per aquella pestanya, retorna `{ available: false, reason: 'No previous snapshot recorded yet. Refresh the page in Next.js Explorer to capture a diff.' }`.

### Criteris d'acceptació (`6.3`)
- Totes les 7 eines MCP (`5` existents + `2` noves) passen els tests de `packages/mcp-server` (`npm test`) i `src/background/utils/{mcpClient,handlers}.test.js`.
- Zero exposició de pestanyes incògnit ni secrets/cookies; límits estrictes de resposta.

---

## Tasca 6.4 — Integració Explorer Tab, Guide, E2E, Docs i Release `v2.2.0` (`p6-explorer-integration`)

**Wave:** 2 *(un cop integrades `6.1`, `6.2` i `6.3` a `main`)*
**Worktree / branca:** `p6-explorer-integration`

### Fitxers dins l'abast
- `src/app/components/App.js` + `App.test.js`
- `src/app/components/Viewer.js` + `Viewer.module.css` + `Viewer.test.js`
- `src/app/components/FlightHelp.js` + `FlightHelp.test.js`
- `src/app/components/McpPopover.js` + `McpPopover.test.js` (actualitzar llista de tools de `5` a `7` dins l'acordió *What can the AI read?*)
- `e2e/extension.e2e.test.js`
- `README.md`, `ARCHITECTURE.md`, `store-assets/STORE_LISTING.md`
- Bump de versió a **`2.2.0`**: `manifest.chrome.json`, `manifest.firefox.json`, `package.json`, `package-lock.json`, i **`0.2.0`** a `packages/mcp-server/package.json`

### Integració UI (`App.js` + `Viewer.js`)
- A **`App.js`**:
  - En carregar un snapshot nou via **Refresh** (`handleRefresh`), desa automàticament l'snapshot anterior a l'estat `baselineSnapshot` (tret que l'usuari tingui un *Pinned Baseline* actiu).
  - Exposa `pinCurrentAsBaseline()` i `clearBaseline()` cap a `Viewer.js`.
- A **`Viewer.js`**:
  - Afegeix les pestanyes **`Diff`** i **`Network`** al panell lateral (`Inspector | Audit | Diff | Network | Guide`) amb navegació completa per teclat (`ArrowLeft`/`ArrowRight`/`Home`/`End`).
  - **Badge a `Diff`:** mostra el delta o comptador de canvis quan `diffResult.hasChanges` és `true`.
  - **Badge a `Network`:** mostra el comptador de recursos lents si `slowCount > 0` (o el total discret).
  - Clicar un *hotspot* a `DiffPanel` salta directament a la branca/chunk corresponent a `FlatTree` (reutilitzant el mateix `handleSelectHotspot` d'Audit i Largest Chunks!).
- A **`FlightHelp.js`**: afegeix seccions breus `#guide-diff` i `#guide-network` explicant Snapshot Diff i `PerformanceResourceTiming` (`CACHE` vs `NET` vs `CORS`).

### Checklist de QA i Release (`v2.2.0`)
- [ ] `npm audit` = 0 vulnerabilitats (arrel, `packages/mcp-server` i `packages/feedback-worker`).
- [ ] `npm run lint`, `npm run format:check` i `npx stylelint` sobre tots els CSS nous 100% verds.
- [ ] `npm test` (extensió) + `npm test` dins `packages/mcp-server` i `packages/feedback-worker` 100% verds.
- [ ] `npm run build` (Chrome + Firefox) i `npm run build-storybook` sense errors.
- [ ] `npm run test:e2e` (Chrome + Firefox) 100% verd (incloent tests de les pestanyes `Diff` i `Network`).
- [ ] Generació dels 3 paquets `.zip` de release (`v2.2.0`: Chrome, Firefox extensió i Firefox source).

---

## Fase 6.5 Avançada (`v2.3.0` + `nextjs-explorer-mcp@0.2.0`)

Funcionalitats i enduriments reservats per a la següent iteració avançada un cop validada la `v2.2.0`:

1. **Botó opt-in "Record" dins l'Explorer Tab:**
   - Injecció temporal i reversible d'un observer sobre `window.fetch` per capturar *Server Actions* (`Next-Action`) i *RSC Navigations* (`RSC: 1`) en temps real sense sortir de la pestanya.
2. **MCP Security Hardening & "Configure Once, Use Anywhere" (`nextjs-explorer-mcp@0.2.0`):** *(auditat amb `mcp-security-audit` i `mcp-builder`; vegeu el model d'amenaces complet a [docs/MCP_SECURITY.md](MCP_SECURITY.md))*
   - **Zero secrets als JSON dels IDEs (`hardcoded-secret` CRITICAL):** emmagatzemar el token persistent per màquina exclusivament a `~/.nextjs-explorer/auth-token` (`0700` directori, `0600` fitxer) perquè Cursor, Claude Code, Antigravity i Windsurf no portin cap secret a `mcp_config.json` ni a l'historial de shell.
   - **Flags CLI `--print-token` i `--rotate-token`:** consulta i rotació local segura del token fora de banda.
   - **Eliminació del token de `buildDisconnectedError` (HIGH):** evitar que els missatges d'error de desconnexió filtrin el secret al context o logs de l'LLM.
   - **Handshake mutu HMAC-SHA256 challenge-response (MEDIUM):** servidor i extensió autentiquen mútuament el coneixement del secret amb nonces aleatoris; el token mai viatja en text pla per WebSocket (mitigant listeners locals maliciosos al port `19372`).
   - **Versió exacta fixada als snippets (`mutable-dependency` MEDIUM):** generar `npx -y nextjs-explorer-mcp@0.2.0` en lloc del nom nu sense versió.
   - **Higiene OWASP ASI-02 (Prompt Injection):** marcar clarament a les descripcions i respostes que el payload prové d'una web externa no confiable (només dades, mai instruccions).
3. **Qualitat i Protocol MCP (`mcp-builder`):**
   - **Sincronitzar `SERVER_VERSION` dinàmicament** des de `packages/mcp-server/package.json` (evitar deriva amb `0.1.0` hardcodejat).
   - **Structured Output (`outputSchema` + `structuredContent`):** afegir `structuredContent` (mantenint `content` text JSON per retrocompatibilitat).
   - **Paginació completa (`offset`, `hasMore`, `nextOffset`)** a `get_resource_timings`, `get_snapshot_diff` i `search_page_data`, i actualitzar la descripció de `search_page_data` per documentar la cerca multi-token per path (`"model price"`).
   - **Decisió oberta:** prefix consistent `nextjs_*` a totes les 7 eines (o àlies retrocompatibles) i migració opcional de `@modelcontextprotocol/sdk` v1 a `@modelcontextprotocol/server` v2.

> **Aparcat a llarg termini (`v3.0.0`):** eventual mode DevTools dedicat només si en el futur es decideix fer un redisseny profund fora de l'Explorer Tab.
