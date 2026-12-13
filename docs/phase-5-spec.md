# Fase 5 — Especificació d'Arquitectura i Roadmap (Post-Release Major)

> Aquest document defineix l'abast i els blocs funcionals de la **Fase 5**, planificada per després de publicar la release de Fase 4.
> Les decisions arquitecturals marcades com **TBD** es tancaran en començar Fase 5.

---

## 5.1 Decisió Arquitectural Pendent (TBD Post-Fase 4): Captura de Trànsit Runtime

Les funcionalitats de **Server Actions (5.2)** i **RSC Navigations / Fetches (5.3)** requereixen capturar peticions i respostes en temps real després de la càrrega inicial, cosa que el model actual de snapshot (`scripting.executeScript` al fer clic) no cobreix.

| Opció | Com funciona | Pros | Contres |
| :--- | :--- | :--- | :--- |
| **A. Panell DevTools (`devtools_page`)** | Afegeix una pestanya **Next.js Explorer** dins Chrome/Firefox DevTools usant `devtools.network.onRequestFinished` + `getContent()`. | Captura 100% real de xarxa, tots els headers (`x-nextjs-cache`, `x-vercel-cache`, `Next-Action`, `x-action-redirect`), zero monkey-patching a la pàgina, zero permisos extra invasius. Reutilitza `FlatTree`, `Search`, `Theme` i `flightView`. | Només grava mentre DevTools està obert. |
| **B. Gravació On-Demand (Main-World `fetch` Interceptor)** | Botó *"Record Live Traffic"* dins la pestanya actual de Next.js Explorer que injecta un interceptor temporal de `window.fetch` a la pestanya origen. | Experiència 100% integrada a l'Explorer tab sense obrir DevTools. | No captura headers restringits per CORS ni peticions anteriors a activar la gravació; requereix neteja estricta del monkey-patch. |
| **C. Model Híbrid** | Explorer tab segueix sent el visor ràpid de snapshots + un panell DevTools dedicat per a trànsit en viu (Server Actions, RSC streams, Fetches). | El millor dels dos mons sense degradar la simplicitat d'un clic. | Més superfície a mantenir (2 punts d'entrada que comparteixen llibreria de components). |

**Estat:** `TBD — Revisar i decidir en arrencar Fase 5`.

---

## 5.2 Explorador de Server Actions

**Objectiu:** Fer inspeccionables i llegibles les mutacions de Next.js App Router (`'use server'`).

- **Detecció:** Filtrar peticions `POST` amb capçalera `Next-Action`.
- **Llista cronològica (Timeline):** Timestamp, Action ID, ruta URL, HTTP status, durada (`ms`), mida request/response i badge d'estat (`OK`, `Error`, `Redirect`, `Revalidated`).
- **Vista de detall (reutilitzant `FlatTree`):**
  - **Request / Arguments:** decodificar `application/json` i `multipart/form-data` (`FormData`) en un arbre net.
  - **Response / Return Value:** separar el valor retornat per la Server Action del **nou payload RSC Flight** retornat per re-renderitzar la ruta (reutilitzant `parseFlightPushData` + toggle `Raw Flight / Resolved`).
  - **Headers clau:** `Next-Action`, `Next-Router-State-Tree`, `x-action-redirect`, `x-action-revalidated`.
- **Utilitats:** cerca dins accions, filtre per estat/ruta, copiar com a `curl` o resum Markdown per IA.

---

## 5.3 Explorador de Navegacions RSC i Fetches / Cache

**Objectiu:** Entendre què carrega Next.js en navegacions client-side i com responen les capes de cache.

1. **RSC Navigations & Prefetches:**
   - Capturar peticions amb `RSC: 1` o resposta `Content-Type: text/x-component`.
   - Etiquetar `Prefetch` (`Next-Router-Prefetch: 1`), `Segment Prefetch` (`Next-Router-Segment-Prefetch`) i `Soft Navigation`.
   - Inspeccionar cada resposta dins `FlatTree` (`Raw Flight` / `Resolved`) amb comptador de chunks i mida transferida vs decodificada.
   - *(Stretch goal)* Payload Diff entre navegacions o després d'un `Refresh`.
2. **Fetches & Cache Inspector:**
   - Llistar peticions `fetch` / Route Handlers (`/api/*`) amb badges de cache (`x-nextjs-cache`, `x-vercel-cache`, `cf-cache-status`, `cache-control`, `age`) i mètriques (TTFB, durada, transfer size).

---

## 5.4 Pont MCP Local (`nextjs-explorer-mcp`)

**Proposta de valor diferencial:**
El servidor oficial `next-devtools-mcp` de Vercel només funciona contra un servidor `next dev` local (Next.js 16+).
**`nextjs-explorer-mcp`** permet que qualsevol agent IA (Cursor, Claude Code, Antigravity, Windsurf) inspeccioni **qualsevol pestanya Next.js oberta al navegador** — localhost, previews de Vercel, staging o producció, tant App Router com Pages Router (Next.js 12–16+).

```mermaid
flowchart LR
  Agent["AI Agent\n(Cursor / Claude / Antigravity)"] <-->|MCP stdio| MCP["npx nextjs-explorer-mcp\n(Local CLI Server)"]
  MCP <-->|Localhost WS + Token\no Native Messaging| Ext["Next.js Explorer Extension\n(Toggle Opt-In)"]
  Ext <-->|Active Tabs| Browser["Pestanyes Next.js\n(Dev / Preview / Prod)"]
```

- **Paquet CLI/MCP (`packages/mcp-server`):** executable via `npx nextjs-explorer-mcp`, transport MCP `stdio`, bridge local segur (`127.0.0.1` amb token efímer o Native Messaging).
- **Control 100% opt-in a l'extensió:** desactivat per defecte, indicador clar (*MCP Disconnected / Connected*), només exposa pestanyes inspeccionades explícitament.
- **Eines MCP:** `list_nextjs_tabs`, `get_page_summary(tabId)`, `get_payload_hotspots(tabId, limit)`, `query_page_data(tabId, jsonPath)`, `search_page_data(tabId, query, scope)` i (amb `5.2`/`5.3`) `list_server_actions(tabId)` / `list_rsc_navigations(tabId)`.

---

## 5.5 Auditoria Automàtica de Payload (Heurístiques + IA Opcional)

1. **Auditoria Heurística Local (determinista, zero API keys):** regles locals a l'Inspector per detectar payloads > 128 KB, strings HTML/SVG/base64 gegants (> 10 KB), dades duplicades entre chunks RSC i excés de client modules inicials.
2. ***(Opcional / Baixa prioritat)* Explicació amb IA local / BYOK:** integració opcional amb Chrome Built-in AI (`Prompt API`) o clau API pròpia de l'usuari sobre `aiSummary.js`.

---

## 5.6 Feedback d'Usuari 100% Anònim (Útil / No útil)

**Objectiu:** Saber si Next.js Explorer aporta valor real als usuaris amb **privacitat absoluta (zero tracking, zero cookies, zero PII, zero SDKs d'analítica, zero telemetria en segon pla)** i compliment estricte de les polítiques de Chrome Web Store i Firefox AMO.

### Regles d'experiència (no intrusiu)
- Comptador local d'usos a `browser.storage.local` (p. ex. `openCount`); el micro-prompt només es mostra **1 vegada** després de ~5–10 usos reals, mai el primer dia.
- Un sol botó de `Dismiss` permanent (`feedbackDismissed: true`) perquè no torni a molestar mai més.
- Mai s'envia res automàticament: només passa una acció si l'usuari clica explícitament.

### Opcions d'implementació a decidir a Fase 5

| Opció | Com funciona | Pros | Contres |
| :--- | :--- | :--- | :--- |
| **A. Zero-Infra (Stores + GitHub)** | Micro-banner discret al Footer/Inspector: *"Is Next.js Explorer useful?"* → **👍 Yes** (enllaç directe a valorar a Chrome Web Store / Firefox AMO) · **👎 Could be better** (obre plantilla de GitHub Discussions/Issues pre-omplerta sense dades personals). | 0 servidors, 0 costos, 0 dades transmeses, 0 canvis a la política de privacitat. | Només mesures els usuaris que fan el pas extra a la botiga o GitHub. |
| **B. Micro-Endpoint Anònim (Cloudflare Worker + KV/D1)** | En clicar 👍 o 👎 fa un únic `POST` explícit amb payload mínim: `{ vote: "up" \| "down", version, browser }` (+ text lliure opcional). Sense guardar IP, sense User-Agent, sense ID d'usuari ni URL inspeccionada. | Taxa de resposta molt més alta (1 clic dins l'app) i mètrica agregada real (`up` vs `down` per versió). | Cal desplegar i mantenir un petit Worker gratuït (Cloudflare/Vercel) i documentar-ho a la Privacy Policy. |
| **C. Híbrid (Recomanada)** | Vot anònim d'1 clic (Opció B) + si vota **👍**, suggerir opcionalment deixar review a la botiga; si vota **👎**, oferir camp curt opcional o enllaç a GitHub Issues. | Màxim senyal quantitatiu + feedback qualitatiu accionable mantenint anonimat total. | Requereix el micro-endpoint gratuït de l'Opció B. |

**Estat:** `TBD — Decidir entre Opció A (zero-infra) i Opció C (híbrid amb Cloudflare Worker) a l'inici de Fase 5`.

