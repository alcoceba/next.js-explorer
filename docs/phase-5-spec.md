# Fase 5 — Especificació Tècnica Executable (Payload Audit, Feedback Anònim i Pont MCP Local)

> **Prerequisit:** `main` amb la **v2.0.0** publicada (Fase 4 + Fase 4.5 integrades, `npm test` verd, `npm audit` = 0).
> **Objectiu:** Convertir Next.js Explorer en un assistent de diagnòstic proactiu i connectat a agents IA, mantenint privacitat absoluta i zero permisos invasius nous.
> **Nota:** La captura de trànsit en temps real (*Server Actions*, *RSC Navigations* i *Fetches/Cache*) s'ajorna a la **Fase 6** (veure [phase-6-spec.md](phase-6-spec.md)).

---

## Mapa d'execució i paral·lelització (DAG)

```mermaid
flowchart TD
  M["main (v2.0.0)"] --> T1["5.1 p5-payload-audit\nAuditoria heurística local + click-to-jump + guia"]
  M --> T2A["5.2a p5-feedback-worker\nCloudflare Worker 100% anònim (4 estats)"]
  M --> T2B["5.2b p5-feedback-ui\nPrompt als 5 usos + icona Footer + enllaç review"]
  M --> T3A["5.3a p5-mcp-server\nPaquet CLI packages/mcp-server (npx nextjs-explorer-mcp)"]

  T1 --> T3B["5.3b p5-mcp-extension-bridge\nPont WS local opt-in a l'extensió + UI connexió"]
  T3A --> T3B

  T2A --> REL["5.4 p5-release-packaging\nQA global + Store privacy update + build & zips"]
  T2B --> REL
  T3B --> REL
```

- **Wave 1 (4 worktrees en paral·lel, zero solapament de fitxers):** `5.1`, `5.2a`, `5.2b`, `5.3a`.
- **Wave 2 (un cop integrat Wave 1 a `main`):** `5.3b` (reutilitza el motor d'auditoria de `5.1` i el protocol definit a `5.3a`).
- **Wave 3:** `5.4` (QA integral, E2E, actualització de `STORE_LISTING.md` / `README.md` i empaquetat final).

---

## Tasca 5.1 — Auditoria Heurística Local de Payload

**Worktree / branca:** `p5-payload-audit`
**Restricció:** 100% determinista i local, zero API keys, zero dependències externes, funciona tant a **App Router (RSC Flight)** com a **Pages Router (`__NEXT_DATA__`)**.

### Fitxers dins l'abast
- `src/app/utils/payloadAudit.js` (nou) + `src/app/utils/payloadAudit.test.js` (nou)
- `src/app/components/PageInfo.js`, `PageInfo.module.css`, `PageInfo.test.js`
- `src/app/components/FlightHelp.js`, `FlightHelp.module.css`, `FlightHelp.test.js` (documentació de regles a la pestanya `Guide`)

### Motor d'auditoria (`src/app/utils/payloadAudit.js`)
Exportar `auditPayload({ router, pageData, totalSize, flightSummary })` que retorna:
```js
{
  score: 'good' | 'warn' | 'critical',
  counts: { critical: number, warn: number, info: number },
  findings: [
    {
      id: string,           // p. ex. 'oversized-payload', 'giant-blob', 'duplicate-data', ...
      severity: 'critical' | 'warn' | 'info',
      title: string,
      detail: string,
      bytes?: number,
      hotspot?: {           // Compatible amb onSelectHotspot existent per saltar al node!
        key: string,
        path?: string,
        index?: number,
        type?: string,
      },
    }
  ]
}
```

### Regles heurístiques (6 regles deterministes)
1. **`oversized-payload`** (ambdós routers):
   - `warn` si `totalSize > 128_000` bytes (llindar oficial de Next.js).
   - `critical` si `totalSize > 256_000` bytes.
2. **`giant-inline-string`** (ambdós routers):
   - Escaneja valors `string` dins l'arbre (amb topall segur de nodes visitats p. ex. 20.000 per no bloquejar mai el fil principal).
   - Detecta strings individuals `> 10_000` bytes i classifica el tipus:
     - `data:image/...;base64,` → *"Inline Base64 image"* (`warn` / `critical` si `> 32 KB`)
     - `<svg ...>` → *"Large inline SVG"* (`warn`)
     - HTML / text llarg (`<div`, `<p`, `<article` o text pla `> 15 KB`) → *"Large inline string / HTML"* (`warn`)
   - Mostra fins a les 3 més grans amb `hotspot` clicable per saltar directament al node.
3. **`duplicate-payload`** (ambdós routers, especialment valuós a App Router):
   - Detecta strings llargs (`≥ 2_000` bytes) o sub-objectes serialitzats idèntics (`≥ 2_000` bytes) repetits **2 o més vegades** en branques o chunks diferents.
   - Calcula els bytes duplicats aproximats (`(count - 1) * bytes`) i mostra el primer node implicat com a `hotspot`.
4. **`dominant-hotspot`** (ambdós routers):
   - Si `totalSize > 32_000` i un únic prop arrel (Pages) o un únic chunk (App) concentra `> 55%` del payload total → `info` / `warn` indicant quina clau domina el pes.
5. **`high-client-modules`** (només App Router):
   - Si `flightSummary.clientModules.length > 25` → `warn` (i `> 50` → `critical`), recomanant empènyer `'use client'` cap a components fulla.
6. **`deep-nesting`** (ambdós routers, `info`):
   - Si la profunditat màxima d'anidament supera `14` nivells → `info` amb el camí més profund.

### Integració a la UI (`PageInfo.js` + `FlightHelp.js`)
- Nova secció **`Payload Audit`** dins l'Inspector (just sota `Build & Features` i sobre `Largest Chunks` / `Largest properties`):
  - Capçalera amb comptadors compactes (p. ex. badge verd `All clear` si 0 avisos, o badges `1 critical · 2 warnings`) + botó `?` que obre la secció `guide-audit` de la pestanya `Guide`.
  - Llista compacta de troballes ordenades per severitat (`critical` → `warn` → `info`).
  - Les troballes amb `hotspot` són clicables (`<button>`) i reutilitzen `onSelectHotspot` per fer scroll i ressaltar el node exacte dins `FlatTree`.
- Nova secció `id="guide-audit"` a `FlightHelp.js` explicant les 6 regles i com corregir-les.

### Criteris d'acceptació (`5.1`)
- Temps d'execució `< 25 ms` en payloads de 500 KB (amb límit de recorregut segur per no congelar mai la UI).
- Click a una troballa amb `hotspot` salta al node/chunk exacte a `FlatTree`.
- Cobertura de tests unitaris completa a `payloadAudit.test.js` (totes les 6 regles + edge cases cíclics/buits) i tests de render/click a `PageInfo.test.js`.

---

## Tasca 5.2 — Feedback d'Usuari 100% Anònim (Híbrid: 4 estats + Review a la botiga)

> **Principi estricte de privacitat:** Zero text lliure (zero risc de PII accidental), zero cookies, zero IDs d'usuari, zero IPs guardades, zero URLs inspeccionades, zero enviaments automàtics. Només s'envia un comptador anònim si l'usuari clica explícitament un dels 4 botons.

### Tasca 5.2a — Micro-Endpoint Anònim (`packages/feedback-worker`)

**Worktree / branca:** `p5-feedback-worker`
**Fitxers dins l'abast:**
- `packages/feedback-worker/src/index.js` (nou)
- `packages/feedback-worker/src/index.test.js` (nou)
- `packages/feedback-worker/wrangler.toml` (nou)
- `packages/feedback-worker/package.json` (nou)
- `packages/feedback-worker/README.md` (nou, amb instruccions pas a pas de desplegament a Cloudflare Workers gratuït)

#### Contracte API
- **`POST /vote`**
  - Request JSON estricte (rebutja qualsevol camp desconegut o mida `> 256 bytes`):
    ```json
    {
      "rating": "great" | "good" | "okay" | "bad",
      "version": "2.1.0",
      "browser": "chrome" | "firefox"
    }
    ```
  - Validació estricta:
    - `rating` ∈ `['great', 'good', 'okay', 'bad']`
    - `browser` ∈ `['chrome', 'firefox']`
    - `version` encaixa `/^\d+\.\d+\.\d+$/`
  - Emmagatzematge: incrementa només comptadors agregats a Cloudflare KV (o D1):
    - Clau: `v1:<version>:<browser>:<rating>` (valor enter incrementat).
    - Clau mensual opcional: `v1:month:<YYYY-MM>:<rating>` per veure tendències sense cap dada individual.
    - **Mai** es llegeix ni es guarda `CF-Connecting-IP`, `User-Agent`, `Referer`, ni timestamps per vot.
  - Resposta: `200 OK` `{ "ok": true }` (o `400` si payload invàlid, `405` per altres mètodes).
  - Capçaleres CORS permeses només per peticions `POST` / `OPTIONS` amb `Content-Type: application/json`.
- **`GET /stats`** (protegit amb `Authorization: Bearer <ADMIN_TOKEN>` via secret de Wrangler): retorna el resum JSON agregat de comptadors per consultar les mètriques.
- **`GET /health`**: retorna `200 OK` `{ "ok": true }`.

### Tasca 5.2b — UI de Feedback i Trigger als 5 Usos a l'Extensió

**Worktree / branca:** `p5-feedback-ui`
**Fitxers dins l'abast:**
- `src/helpers/constants.js` (URL configurable `FEEDBACK_ENDPOINT` + URLs de review Chrome Web Store i Firefox AMO)
- `src/app/utils/config.js` + `config.test.js` (persistència local: `openCount`, `feedbackSubmitted`, `feedbackDismissed`, `feedbackRating`)
- `src/app/utils/feedback.js` (nou) + `feedback.test.js` (nou — detecció de navegador Chrome/Firefox, enviament `POST /vote` best-effort amb timeout curt de 4s, zero errors visibles si offline/no configurat)
- `src/app/icons/FeedbackIcon.js` + `FeedbackIcon.stories.js` + `Icons.stories.js` + `Icons.test.js`
- `src/app/components/FeedbackWidget.js` + `FeedbackWidget.module.css` + `FeedbackWidget.test.js` (nou)
- `src/app/components/Footer.js`, `Footer.module.css`, `Footer.test.js`
- `src/app/components/App.js`, `App.test.js` (incrementar `openCount` 1 cop per obertura d'Explorer)

#### Experiència d'usuari exacta
1. **Trigger automàtic discret (només un cop):**
   - Cada vegada que s'obre una pestanya de Next.js Explorer s'incrementa `openCount` a `browser.storage.local`.
   - Quan `openCount >= 5` i `!feedbackSubmitted && !feedbackDismissed`, s'obre automàticament un micro-popover discret ancorat a la icona de feedback del **Footer**:
     - Títol breu: *"Enjoying Next.js Explorer?"*
     - **4 botons de valoració (sense caixa de text ni suggeriments):**
       - 😄 **Great** (`great`)
       - 🙂 **Good** (`good`)
       - 😐 **Okay** (`okay`)
       - 😕 **Poor** (`bad`)
     - Nota de privacitat en 1 línia muted: *"100% anonymous · no personal data or URLs sent"*
     - Botó `×` (`Dismiss`): guarda `feedbackDismissed = true` i no torna a obrir-se mai automàticament.
2. **Icona permanent al Footer:**
   - Icona discreta (`FeedbackIcon`, 14–15px) al costat del botó `Contribute` a `Footer.js` amb `aria-label="Send anonymous feedback"`.
   - Clicar la icona obre/tanca el popover manualment en qualsevol moment (fins i tot després d'haver fet Dismiss o votat).
3. **Estat post-vot:**
   - En clicar una de les 4 opcions:
     - Guarda `feedbackSubmitted = true` i `feedbackRating = rating` a `browser.storage.local`.
     - Envia el `POST` anònim `{ rating, version, browser }` (si `FEEDBACK_ENDPOINT` està definit; silenci total si falla la xarxa).
     - Mostra confirmació neta: *"Thanks for your feedback!"*
     - Si el vot és **`great`** o **`good`**: mostra un botó opcional net **"Rate on Chrome Web Store ↗"** (o **"Rate on Firefox Add-ons ↗"** segons el navegador detectat). Sense cap camp de text ni formulari addicional.
     - Si el vot és **`okay`** o **`bad`**: mostra només *"Thanks for your feedback!"* i un enllaç discret opcional a la botiga o res més intrusiu (mantenint zero formularis de text).

### Criteris d'acceptació (`5.2a` + `5.2b`)
- El prompt automàtic **mai** apareix amb `openCount < 5`, ni un cop fet `Dismiss`, ni un cop votat.
- La icona del Footer permet obrir el widget manualment en qualsevol moment.
- El payload enviat conté **exclusivament** `{ rating, version, browser }` (verificat amb tests unitaris).
- Tots els tests del worker i de l'extensió passen 100%, i funciona en tots els 7 temes.

---

## Tasca 5.3 — Pont MCP Local (`npx nextjs-explorer-mcp`)

> **Proposta de valor:** A diferència de `next-devtools-mcp` (només `next dev` local en Next.js 16+), `nextjs-explorer-mcp` permet que **Cursor, Claude Code, Antigravity o Windsurf** inspeccionin qualsevol pestanya Next.js oberta al navegador (localhost, previews de Vercel, staging o producció; App Router i Pages Router; Next.js 12–16+) de manera **100% opt-in i read-only**.

```mermaid
flowchart LR
  Agent["AI Agent\n(Cursor / Claude / Antigravity)"] <-->|"MCP stdio"| Server["packages/mcp-server\nnpx nextjs-explorer-mcp"]
  Server <-->|"ws://127.0.0.1:19372\n+ Bearer Token"| Ext["Next.js Explorer Extension\n(Opt-In Toggle OFF by default)"]
  Ext <-->|"Read-Only Inspection"| Tabs["Shared Next.js Tabs\n(Dev / Preview / Prod)"]
```

### Protocol compartit (JSON-RPC sobre WebSocket local `127.0.0.1`)
- **Autenticació obligatòria:** en connectar, l'extensió envia `{ type: "auth", token, extensionVersion, browser }`. El servidor rebutja qualsevol socket sense token vàlid (`4401 Unauthorized`) i només escolta a `127.0.0.1` (mai `0.0.0.0`).
- **Sol·licituds del servidor → extensió:** `{ id, method, params }`
- **Respostes de l'extensió → servidor:** `{ id, ok: true, result }` o `{ id, ok: false, error: { code, message } }`
- **Timeout per petició:** `10_000 ms`.
- **Mètodes suportats (estrictament read-only):**
  1. `list_nextjs_tabs`
  2. `get_page_summary` (`{ tabId }`)
  3. `get_payload_hotspots` (`{ tabId, limit? }`)
  4. `query_page_data` (`{ tabId, path, viewMode?, maxDepth?, maxBytes? }`)
  5. `search_page_data` (`{ tabId, query, scope?, useRegex?, viewMode?, limit? }`)

### Tasca 5.3a — Servidor CLI/MCP (`packages/mcp-server`)

**Worktree / branca:** `p5-mcp-server`
**Fitxers dins l'abast:**
- `packages/mcp-server/package.json` (`bin: { "nextjs-explorer-mcp": "./src/cli.js" }`, depèn de `@modelcontextprotocol/sdk` i `ws`, independent del bundle de l'extensió!)
- `packages/mcp-server/src/cli.js` (punt d'entrada executable `#!/usr/bin/env node`)
- `packages/mcp-server/src/bridgeServer.js` (servidor WS `127.0.0.1`, generació de token efímer de 32 bytes hex, validació d'origen/token, gestió de `id` i timeouts)
- `packages/mcp-server/src/mcpServer.js` (registre de les 5 eines MCP amb esquemes estrictes i format de sortida net i compacte per a LLMs)
- `packages/mcp-server/src/sessionFile.js` (escriu/neteja `~/.nextjs-explorer/mcp-session.json` amb permisos `0600` contenint `{ port, token, pid, startedAt }` i imprimeix instruccions breus a `stderr` sense contaminar `stdout` stdio)
- `packages/mcp-server/src/*.test.js` (tests unitaris i d'integració end-to-end amb client WS simulat)
- `packages/mcp-server/README.md` (configuració per Cursor, Claude Code, Antigravity i Windsurf)

#### Detall de les 5 eines MCP
1. **`list_nextjs_tabs`**: retorna array de pestanyes Next.js compartides amb `{ tabId, title, url, router, nextVersion, reactVersion, payloadSizeBytes }`.
2. **`get_page_summary(tabId)`**: retorna resum estructurat (router, versions, URL, `Build & Features`, `Server Timing`, mida total, recompte de chunks/claus, llista de `clientModules` i troballes de `Payload Audit`).
3. **`get_payload_hotspots(tabId, limit = 10)`**: top props (Pages) o top chunks (App) amb bytes i percentatge.
4. **`query_page_data(tabId, path, viewMode = 'resolved', maxDepth = 4, maxBytes = 16384)`**: retorna un tall acotat de l'arbre JSON per camí (p. ex. `pageProps.product` o `0.product`), podant automàticament si excedeix `maxDepth` o `maxBytes` per protegir el context de l'agent.
5. **`search_page_data(tabId, query, scope = 'both', useRegex = false, viewMode = 'resolved', limit = 25)`**: retorna llista de coincidències `{ path, key, preview }` acotada a `limit`.

### Tasca 5.3b — Pont Opt-In dins l'Extensió (Wave 2)

**Worktree / branca:** `p5-mcp-extension-bridge`
**Prerequisit:** `5.1` i `5.3a` integrats a `main`.
**Fitxers dins l'abast:**
- `src/helpers/constants.js` (nous `MESSAGE_TYPE`: `MCP_GET_STATUS`, `MCP_CONNECT`, `MCP_DISCONNECT`, `MCP_STATUS_CHANGED`)
- `src/app/utils/config.js` + `config.test.js` (persistència `mcpConfig`: `{ enabled: false, port: 19372, token: '' }` — `enabled` sempre `false` per defecte)
- `src/background/utils/mcpClient.js` (nou) + `mcpClient.test.js` (nou):
  - Client WebSocket cap a `ws://127.0.0.1:<port>` (valida estrictament que el host sigui `127.0.0.1` o `localhost` — rebutja qualsevol host remot!).
  - Autenticació amb token, backoff exponencial de reconnexió (màx 30s), neteja immediata en desactivar.
  - Executa les 5 peticions read-only reutilitzant `inspectTab`, `resolveFlightData`, `summarizeFlightData`, `getLargestFlightChunks`, `getLargestProps`, `auditPayload` (`5.1`) i `searchJson`.
  - **Privacitat per pestanya:** per defecte només exposa pestanyes que tinguin un context obert a Next.js Explorer (o pestanyes Next.js actives quan l'usuari ho autoritza explícitament). Mai exposa pestanyes no-Next.js ni pestanyes d'incògnit.
- `src/background/index.js` + `src/background/utils/handlers.js` + `handlers.test.js`
- `src/app/components/McpPopover.js` + `McpPopover.module.css` + `McpPopover.test.js` (nou):
  - Botó discret a `Header.js` (o dins `Tools` amb indicador d'estat `MCP` + punt verd/gris).
  - Popover amb: Toggle `Enable Local MCP Bridge`, camp `Port` (`19372`), camp `Token` (password/paste), estat en viu (`Disconnected` / `Connecting` / `Connected`), i bloc copiables de configuració ràpida (`npx nextjs-explorer-mcp`).
- `src/app/components/Header.js`, `Header.module.css`, `Header.test.js`

### Criteris d'acceptació (`5.3a` + `5.3b`)
- Amb MCP desactivat (defecte): **zero** connexions WebSocket ni timers en segon pla.
- Amb MCP activat i token vàlid: un client MCP pot cridar les 5 eines i obtenir dades reals d'una pestanya Next.js oberta.
- Token invàlid o host no-loopback és rebutjat immediatament.
- `npm test` (extensió + `packages/mcp-server`), `npm run lint`, `npm run format:check` i `npm run build` passen 100%.

---

## Tasca 5.4 — QA Final, Actualització de Privacitat i Empaquetat (Wave 3)

**Worktree / branca:** `p5-release-packaging`
- Actualitzar `store-assets/STORE_LISTING.md` (documentar el vot anònim opt-in explícit de 4 estats a *Privacy Practices*, les novetats de Payload Audit i el pont MCP local).
- Actualitzar `README.md` (secció MCP Server amb exemple de configuració per Cursor / Claude Code / Antigravity + secció Payload Audit).
- Bump de versió (`2.1.0` o `3.0.0`, a confirmar amb l'usuari) a `manifest.chrome.json`, `manifest.firefox.json`, `package.json`, `package-lock.json`.
- Executar QA complet: `npm audit`, `npm run lint`, `npm run format:check`, `npm test`, `npm run build`, `npm run build-storybook` i `npm run test:e2e`.
- Generar els 3 `.zip` finals (Chrome, Firefox extensió i Firefox source).
