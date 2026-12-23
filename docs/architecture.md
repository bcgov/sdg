# Architecture

C4 diagrams of the Single Digital Gateway: system context, containers, the components of core-api and of the two BFFs, the OpenShift deployment, and how data in transit is protected. Update them when a service, route group, dependency or connection changes. The production asset and external-dependency register, reconciled against PROD, is [`asset-register.md`](./asset-register.md).

Colors: dark blue is a person, blue is part of SDG, light blue is a component inside a service, grey is an external system, and a dashed border means optional (off unless configured).

## Level 1: System context

Who uses SDG and which outside systems it depends on.

```mermaid
flowchart TB
  resident["<b>Resident</b><br/>Signs in with BC Services Card"]:::person
  console["<b>Console user</b><br/>Government staff, IDIR,<br/>holding console admin"]:::person
  partner["<b>Partner system</b><br/>Service account registered<br/>by an administrator"]:::ext

  sdg["<b>Single Digital Gateway</b><br/>Resident portal, console app and<br/>read-only service gateway"]:::internal

  sso["<b>BC Gov SSO</b><br/>Keycloak loginproxy, standard realm<br/>BC Services Card and IDIR"]:::ext
  vault["<b>Vault</b><br/>Session and client secrets,<br/>OpenFGA key"]:::ext
  objstore["<b>OCIO Object Storage</b><br/>Encrypted off-cluster backups"]:::ext
  obs["<b>Observability stack</b><br/>Grafana LGTM + Alloy"]:::optional

  resident -->|"Uses the portal"| sdg
  console -->|"Manages service accounts"| sdg
  partner -->|"Reads data: GET + Bearer token"| sdg
  partner -->|"Gets tokens: client credentials"| sso
  sdg -->|"Signs people in, verifies every token"| sso
  sdg -->|"Reads secrets at pod start"| vault
  sdg -->|"Backs up the database"| objstore
  sdg -.->|"Metrics, logs, traces"| obs

  classDef person fill:#08427b,stroke:#052e56,color:#ffffff
  classDef internal fill:#1168bd,stroke:#0b4884,color:#ffffff
  classDef ext fill:#6b7685,stroke:#4b5563,color:#ffffff
  classDef optional fill:#6b7685,stroke:#4b5563,color:#ffffff,stroke-dasharray:6 4
```

- Residents and console users are always different people: the portal client uses BC Services Card and the console client uses IDIR.
- SDG decides who holds its roles itself, in OpenFGA inside SDG (Level 2); BC Gov SSO only says who the person is.
- Partners never sign in. Their token is accepted only while their client is registered and enabled in SDG.

## Level 2: Containers

One lane per host, each with its own entry point. The edge is the only Route: every other container is cluster-internal and reached only through it. Hosts are `sdg-N`, `sdg-N-console` and `sdg-N-gateway` for pull request N, and `sdg-test…` and `sdg-prod…` for TEST and PROD.

```mermaid
flowchart TB
  resident["<b>Resident</b>"]:::person
  console["<b>Console user</b>"]:::person
  partner["<b>Partner system</b>"]:::ext

  subgraph SDG["Single Digital Gateway"]
    edge["<b>Edge</b><br/>Caddy + Coraza WAF<br/>The only Route; routes by host"]:::internal

    subgraph PORTAL["Portal host"]
      direction TB
      portalweb["<b>portal-web</b><br/>React SPA, runs in the browser<br/>Files served by Caddy"]:::internal
      portalapi["<b>portal-api</b><br/>NestJS BFF on bff-core<br/>Cookie portal.sid"]:::internal
      sharedui["<b>shared-ui</b><br/>Signed header and footer bundle<br/>Files served by Caddy"]:::internal
    end

    subgraph CONSOLE["Console host"]
      direction TB
      consoleweb["<b>console-web</b><br/>React SPA, runs in the browser<br/>Sidebar shell, service-account registry"]:::internal
      consoleapi["<b>console-api</b><br/>NestJS BFF on bff-core<br/>Cookie console.sid"]:::internal
    end

    subgraph GATEWAY["Gateway host"]
      gatewayapi["<b>gateway-api</b><br/>NestJS forwarder on server-core<br/>GET only, no session"]:::internal
    end

    coreapi["<b>core-api</b><br/>NestJS<br/>Principals, registry,<br/>all authorization"]:::internal
    openfga["<b>OpenFGA</b><br/>Role authority<br/>Preshared key, core-api only"]:::internal
    db[("<b>Postgres</b><br/>PGO cluster<br/>Database portal: schemas core, portal, console<br/>Database openfga")]:::internal
  end

  sso["<b>BC Gov SSO</b>"]:::ext
  vault["<b>Vault</b>"]:::ext

  resident -->|"portal host"| edge
  console -->|"console host"| edge
  partner -->|"gateway host, Bearer token"| edge

  edge -->|"/"| portalweb
  edge -->|"/api*"| portalapi
  edge -->|"/shared-ui/*"| sharedui
  portalweb -.->|"the SPA calls /api<br/>through the edge"| portalapi
  edge -->|"/"| consoleweb
  edge -->|"/api*"| consoleapi
  consoleweb -.->|"the SPA calls /api<br/>through the edge"| consoleapi
  edge -->|"/api* only"| gatewayapi

  portalapi -->|"portal + shared routes,<br/>user's access token"| coreapi
  consoleapi -->|"console + shared routes,<br/>user's access token"| coreapi
  gatewayapi -->|"gateway routes,<br/>caller's Bearer token"| coreapi

  portalapi -->|"login portal: sessions"| db
  consoleapi -->|"login console: sessions"| db
  coreapi -->|"login core: principals, registry,<br/>role history"| db
  coreapi -->|"Check, read and write roles"| openfga
  openfga -->|"login openfga: tuples, model"| db

  portalapi -->|"OIDC sign-in, refresh, sign-out"| sso
  consoleapi -->|"OIDC sign-in, refresh, sign-out"| sso
  coreapi -->|"Signing keys, userinfo"| sso
  vault -.->|"Vault Agent: session + client secret"| portalapi
  vault -.->|"Vault Agent: session + client secret"| consoleapi
  vault -.->|"Vault Agent: OpenFGA key"| coreapi
  vault -.->|"Vault Agent: OpenFGA key"| openfga

  classDef person fill:#08427b,stroke:#052e56,color:#ffffff
  classDef internal fill:#1168bd,stroke:#0b4884,color:#ffffff
  classDef ext fill:#6b7685,stroke:#4b5563,color:#ffffff
  style SDG fill:none,stroke:#1168bd,stroke-dasharray:6 4
  style PORTAL fill:none,stroke:#5d82a8
  style CONSOLE fill:none,stroke:#5d82a8
  style GATEWAY fill:none,stroke:#5d82a8
```

- Each lane has one entry point into core-api: a BFF for people (portal-api, console-api) and gateway-api for service accounts. The web apps only serve files; the SPA in the browser then calls its own host's `/api`, so it reaches its BFF through the edge like any other request.
- Routes have the shape `/api/v1/<audience>/…`. Each entry point passes on only its own audiences and answers 404 to the rest without calling core-api.
- gateway-api checks only the request's shape: 401 without a Bearer token, 405 for anything but GET, 404 outside `/api/v1/gateway/*`. On the gateway host the edge answers 404 to anything outside `/api*`.
- Each service has its own Postgres login and schema and can't read the others'. OpenFGA's login has its own `openfga` database. pg_cron prunes expired sessions. gateway-api has no database.
- OpenFGA holds the roles (console admin, portal user). Only core-api reaches it, with a preshared key both read from Vault; its NetworkPolicy admits nothing else.
- A host whose upstream isn't deployed answers 503.

## Level 3: core-api components

core-api trusts no forwarder. It verifies every token itself, then authorizes by audience.

```mermaid
flowchart TB
  bffs["<b>portal-api / console-api</b>"]:::internal
  gw["<b>gateway-api</b>"]:::internal
  sso["<b>BC Gov SSO</b>"]:::ext

  subgraph CORE["core-api"]
    guards["<b>Audience guards</b><br/>Shared, OptionalShared, Console, Internal<br/>403 for the wrong kind of caller,<br/>then the role check (RoleAccess)"]:::comp
    gguard["<b>GatewayGuard</b><br/>Client must be registered and enabled<br/>Read on every request, no cache"]:::comp
    resolver["<b>PrincipalResolver</b><br/>Verifies the JWT, classifies the caller:<br/>portal user, console user, service account<br/>401 invalid, 503 keys unreachable"]:::comp
    me["<b>MeController</b><br/>GET /api/v1/shared/me"]:::comp
    principals["<b>Principals</b><br/>POST /internal/principals/login<br/>Userinfo, upsert, then console admin check<br/>or portal user grant"]:::comp
    regconsole["<b>Registry console controller</b><br/>/api/v1/console/service-clients<br/>List, history, add, disable, enable, remove"]:::comp
    reggw["<b>Registry gateway controller</b><br/>GET /api/v1/gateway/me"]:::comp
    regsvc["<b>RegistryService</b><br/>Each change and its history event<br/>in one transaction"]:::comp
    flagshared["<b>Feature flags shared controller</b><br/>GET /api/v1/shared/flags<br/>GET /api/v1/shared/hello-world<br/>No token is anonymous"]:::comp
    flagconsole["<b>Feature flags console controllers</b><br/>/api/v1/console/feature-flags (CRUD),<br/>…/:key/overrides, /feature-flag-history"]:::comp
    people["<b>People console controller</b><br/>POST /api/v1/console/people/search<br/>GET /api/v1/console/people/:principalId"]:::comp
    admins["<b>Admins and role history console controllers</b><br/>/api/v1/console/admins (list, grant, revoke),<br/>/api/v1/console/role-history"]:::comp
    roles["<b>RoleAssignmentsService</b><br/>Lock, pending history row, OpenFGA write,<br/>applied or failed"]:::comp
    authz["<b>OpenFGA client</b><br/>Allowed, denied or unavailable"]:::comp
    flagsvc["<b>Feature flag services</b><br/>Evaluation (isEnabled), management,<br/>each change and its history event<br/>in one transaction"]:::comp
    svcconsole["<b>Services and organizations console controllers</b><br/>…/workspaces/:workspaceId/services (drafts, review,<br/>publishing, history), /organizations, /code-lists"]:::comp
    svcshared["<b>Services shared controller</b><br/>GET /api/v1/shared/services, …/:serviceId<br/>Published versions only"]:::comp
    userinfo["<b>UserinfoClient</b>"]:::comp
  end

  db[("<b>core schema</b><br/>principals, identities,<br/>service_clients, service_client_events,<br/>feature_flags, feature_flag_overrides,<br/>feature_flag_events,<br/>role_assignment_events, openfga_store,<br/>organizations, services, service_versions<br/>and their parts, service_events")]:::internal
  fga["<b>OpenFGA</b>"]:::internal

  bffs --> guards
  gw --> gguard
  guards --> resolver
  gguard --> resolver
  resolver -->|"Signing keys"| sso
  guards --> me
  guards --> principals
  guards --> regconsole
  guards --> flagshared
  guards --> flagconsole
  guards --> people
  guards --> admins
  guards --> svcconsole
  guards --> svcshared
  guards -->|"Check can_access"| authz
  principals --> roles
  admins --> roles
  people --> authz
  roles --> authz
  roles --> db
  admins --> db
  authz --> fga
  gguard --> reggw
  regconsole --> regsvc
  flagshared --> flagsvc
  flagconsole --> flagsvc
  reggw --> regsvc
  gguard -->|"Looks up azp"| regsvc
  principals --> userinfo
  userinfo --> sso
  me --> db
  principals --> db
  regsvc --> db
  flagsvc --> db
  people --> db
  svcconsole --> db
  svcshared --> db

  classDef internal fill:#1168bd,stroke:#0b4884,color:#ffffff
  classDef comp fill:#85bbf0,stroke:#5d82a8,color:#0b2340
  classDef ext fill:#6b7685,stroke:#4b5563,color:#ffffff
  style CORE fill:none,stroke:#1168bd,stroke-dasharray:6 4
```

- A person token is accepted only from the portal or console client. Service-account tokens are recognized by their `client_id` claim or `service-account-` username, and the registry is matched on `azp`.
- `/internal/*` is never forwarded. Only the BFFs call it, at sign-in. Sign-in upserts the principal first, so a refused console user is recorded, then grants console staff and applies the console gate, or grants portal user (both actor `system`). A refused console user gets 403 there, and console-api turns that into a sign-out; when OpenFGA can't answer it is 503, and no session is created.
- Roles: after the audience check, a guard looks up the caller's principal and asks OpenFGA (`can_access`, `can_enter`, or `can_view`/`can_edit`/`can_manage` on the workspace in the path). Console staff pass the console gate only while `self_service` is enabled for them (403 `console-closed` or `self-service-not-enabled`), and `PlatformGuard` admits console admins only (403 `platform-admin-required`). A console caller with no console role is 403 with reason `console-admin-required`; a portal caller without portal user is 401 until they have an applied grant in the history, then 503; OpenFGA unavailable is 503. Details: [access-control](./access-control.md#roles-in-sdg-and-openfga).
- Roles are held in `principal_roles` and `workspace_members` and pushed to OpenFGA ([ADR 0002, amendment](./adr/0002-openfga-authorization.md#amendment-sdg-809-sdgs-tables-are-the-source-of-truth)). Every grant and revoke goes through `RoleAssignmentsService`: the row and its history row are saved together, then the person's current roles on that object are pushed, and the history row is marked `applied`, or `failed` (saved, not yet in OpenFGA), so OpenFGA never changes without a saved row. The `authz-sync` CronJob (`authz-reconcile --repair`, every 5 minutes) pushes what is still pending and fixes drift. The `authz-setup` initContainer creates the store and model and keeps their ids in `openfga_store`; `grant-admin`, `authz-copy` and `authz-reconcile` are commands in the same image.
- The portal audience still has no routes of its own. Residents use only `shared` routes: `/me`, `/flags`, `/hello-world` and `/services`. The flag and services routes sit behind `OptionalSharedGuard`: no token is admitted as an anonymous portal visitor, a portal or console person token resolves as usual, an invalid token stays 401, a verifier outage 503 and a service-account token 403.
- The flag list is evaluated for the caller's app (portal for no token or a portal token, console for a console token) and names only the flags that are on, so unreleased flag names never leave core-api. Console admins manage flags, per-person overrides, history and people search under `console`; the flag list is a numbered page (search, audience and switch filters, any column sorted) and the history a two-way cursor page, both following the `list-query.ts` convention. `feature_flag_events` has no foreign keys, so history outlives a deleted flag. core-api keeps the flag table in memory (`FlagCache`): a console create, edit or delete clears the pod's copy at once, and a 30-second expiry bounds how long another replica, or a change made outside the console, can lag. Overrides are read per request.

### Services

Workspace members write services in the console, and the portal shows the published ones to everyone, signed in or not.

- A service belongs to one workspace and has versions: at most one open (a draft, or in review) and one published; earlier published ones are kept as `superseded`. Publishing freezes the open version, so later edits need a new draft and residents keep reading the published one meanwhile. Unpublishing keeps the version, so it can be put back.
- Requests and responses use the property names of CPSV-AP 3.2 (services) and CPOV 2.1 (organizations) as plain JSON, not JSON-LD, with SDG's additions under `sdg`. Single values are columns of `service_versions`; repeating ones are `service_version_*` tables.
- Text residents read is a language map (`{ "en": "…" }`). Only English is accepted for now, and a CHECK requires it.
- Every action on a draft names the version and revision it was read at (409 `draft-changed` otherwise), and every change takes the workspace's advisory lock, which archiving takes too. A workspace with published services can't be archived.
- Each step is a `service_events` row, saved in the same transaction. It has no foreign keys, so a deleted service's history remains.
- The public routes read only the current version of services that are published now, through a mapper that names each property it sends. An unpublished, draft or unknown id gets the same 404.
- The B.C. lists (audiences, regions, document types and so on) are typed modules in `apps/core-api/src/code-lists/`, changed by a release. Organizations are rows, kept by console admins; one that is in use can be retired but not deleted.
- The portal's former fixed list is imported as drafts by a command ([runbook](./runbooks/services-import.md)).

## Level 3: BFF components

portal-api and console-api are the same `@repo/bff-core` module with different settings (cookie, client, schema, audiences). Only console-api adds the refusal hook.

```mermaid
flowchart TB
  spa["<b>portal-web / console-web</b><br/>in the browser"]:::internal
  sso["<b>BC Gov SSO</b>"]:::ext
  core["<b>core-api</b>"]:::internal

  subgraph BFF["portal-api / console-api"]
    origin["<b>OriginGuard</b><br/>Non-GET requests need<br/>the app's own Origin"]:::comp
    auth["<b>AuthController</b><br/>/api/auth/login, callback, me, logout"]:::comp
    login["<b>core-api login hook</b><br/>Upserts the principal at sign-in"]:::comp
    refusal["<b>Refusal hook</b> (console-api)<br/>Ends the Keycloak session,<br/>redirects to /not-authorized"]:::comp
    sessguard["<b>SessionAuthGuard</b>"]:::comp
    refresh["<b>TokenRefreshService</b><br/>Refreshes near expiry,<br/>re-reads the session across pods"]:::comp
    forward["<b>BffForwardController</b><br/>Allow-listed audiences only, 404 otherwise;<br/>optional-session GETs may go with no token;<br/>core-api 401 ends the session"]:::comp
    store["<b>PostgresSessionStore</b><br/>Tokens encrypted with SessionCipher,<br/>sign-out leaves a tombstone"]:::comp
  end

  db[("<b>portal or console schema</b><br/>sessions")]:::internal

  spa --> origin
  origin --> auth
  origin --> sessguard
  auth -->|"Code flow, end session"| sso
  auth --> login
  login -->|"POST /internal/principals/login"| core
  login -.->|"403 from core-api"| refusal
  refusal --> sso
  sessguard --> refresh
  refresh -->|"Refresh token"| sso
  sessguard --> forward
  forward -->|"User's access token"| core
  auth --> store
  refresh --> store
  store --> db

  classDef internal fill:#1168bd,stroke:#0b4884,color:#ffffff
  classDef comp fill:#85bbf0,stroke:#5d82a8,color:#0b2340
  classDef ext fill:#6b7685,stroke:#4b5563,color:#ffffff
  style BFF fill:none,stroke:#1168bd,stroke-dasharray:6 4
```

- The browser never sees a token, only the session cookie. The BFF attaches the access token when it forwards.
- Optional-session allow-list: `optionalSessionPaths` names GET paths that are forwarded without a token when the request has no usable session. portal-api sets `/api/v1/shared/flags` and `/api/v1/shared/hello-world`, so a signed-out visitor, or one whose session just ended (the stale cookie is cleared), reaches core-api as an anonymous caller. console-api sets none, so those requests get 401. An unreachable IdP is still 503, and a core-api 401 on an anonymous request does not end any session.
- Public allow-list: `publicPaths` names GET paths that never use the session. They are forwarded with no token even when the caller is signed in, and the session is neither read nor extended, so published services stay readable while the IdP is down. The path must match exactly as received. portal-api sets `/api/v1/shared/services` and `/api/v1/shared/services/:id`; console-api sets none.
- A failed sign-in redirects to the app with `?authError=` (`unavailable`, `login_failed`, `access_denied`, `invalid_state`) and keeps any existing session.

## Deployment: OpenShift

GitHub Actions deploys the `charts/sdg` Helm umbrella as one release per environment, with images from GHCR.

```mermaid
flowchart LR
  gha["<b>GitHub Actions</b><br/>PR open, merge, release"]:::ext
  ghcr["<b>GHCR</b><br/>9 images"]:::ext
  artifactory["<b>Artifactory</b><br/>Crunchy Postgres, Vault Agent images"]:::ext
  dockerhub["<b>Docker Hub</b><br/>openfga image, pinned by digest"]:::ext

  subgraph NS["Namespace d62e77-dev (PRs), -test, -prod"]
    routes["<b>Routes</b><br/>portal, console, gateway hosts"]:::internal
    edgep["<b>edge</b> pods"]:::internal
    webs["<b>portal-web, console-web,<br/>shared-ui</b> pods"]:::internal
    bffp["<b>portal-api, console-api</b> pods<br/>+ Vault Agent, migrate initContainer"]:::internal
    gwp["<b>gateway-api</b> pods"]:::internal
    corep["<b>core-api</b> pods<br/>+ Vault Agent, migrate and<br/>authz-setup initContainers"]:::internal
    fgap["<b>openfga</b> pods<br/>+ Vault Agent, schema and<br/>migrate initContainers"]:::internal
    pg[("<b>PostgresCluster</b> (PGO)<br/>pgBackRest, encrypted")]:::internal
  end

  subgraph OBS["d62e77-tools (dev + test) / d62e77-prod"]
    alloy["<b>Observability release</b><br/>Alloy, Grafana LGTM, Prometheus"]:::optional
  end

  vault["<b>Vault</b><br/>role d62e77-nonprod / -prod"]:::ext
  objstore["<b>OCIO Object Storage</b><br/>pgBackRest repo2 (TEST, PROD)"]:::ext

  gha -->|"helm upgrade --install"| NS
  ghcr -->|"Pulls images"| NS
  routes --> edgep
  edgep --> webs
  edgep --> bffp
  edgep --> gwp
  bffp --> corep
  gwp --> corep
  bffp --> pg
  corep --> pg
  corep --> fgap
  fgap --> pg
  vault -.-> bffp
  vault -.-> corep
  vault -.-> fgap
  artifactory -->|"Pulls Postgres, Vault Agent images"| NS
  dockerhub -->|"Pulls openfga"| NS
  pg -->|"Encrypted backups, HTTPS"| objstore
  alloy -.->|"Scrapes, receives OTLP"| NS

  classDef internal fill:#1168bd,stroke:#0b4884,color:#ffffff
  classDef ext fill:#6b7685,stroke:#4b5563,color:#ffffff
  classDef optional fill:#6b7685,stroke:#4b5563,color:#ffffff,stroke-dasharray:6 4
  style NS fill:none,stroke:#1168bd,stroke-dasharray:6 4
  style OBS fill:none,stroke:#6b7685,stroke-dasharray:6 4
```

- Every PR gets the full stack, sized down, as release `sdg-N` in the dev namespace. TEST and PROD are `sdg-test` and `sdg-prod`.
- NetworkPolicies separate the tiers in both directions. Ingress: the edge accepts only the OpenShift router, the web apps, shared-ui and the forwarders accept only the edge, core-api accepts only the three forwarders, OpenFGA accepts only core-api, and Postgres accepts only core-api, the two BFFs and OpenFGA. Egress: each pod opens only the connections it needs (the table in `charts/README.md`, Network policies). Peers are matched by release, so releases sharing the dev namespace can't reach each other.
- The release rolls back as a whole: if one service fails to start, none of the new versions stay.
- PROD runs two OpenFGA pods with a PodDisruptionBudget, since every role check goes through it.
- Observability is wired only when `OBSERVABILITY=true`. Otherwise nothing is scraped or sent.

## Data in transit

How SDG protects data in transit (NIST CSF PR.DS-2, "Data-in-transit is protected", mainly NIST SP 800-53 SC-8; the ASRA's C24–C26). Every connection that crosses the internet or leaves the namespace uses TLS. Inside a release's namespace, service-to-service calls are plain HTTP, isolated by NetworkPolicies in both directions (justified below), except Postgres, which requires TLS.

Data at rest and the inventory of keys and certificates (PR.DS-1, the ASRA's C31–C32) are in [`data-at-rest.md`](./data-at-rest.md).

```mermaid
flowchart LR
  subgraph NET["Internet"]
    browser["<b>Browser</b><br/>Resident, console user"]:::person
    partner["<b>Partner system</b>"]:::ext
  end

  subgraph CLUSTER["OpenShift cluster"]
    router["<b>OpenShift router</b><br/>TLS ends here"]:::ext

    subgraph NS["SDG release namespace"]
      edge["<b>edge</b><br/>Caddy + WAF :3000"]:::internal
      webs["<b>portal-web, console-web,<br/>shared-ui</b> :8080"]:::internal
      bffs["<b>portal-api, console-api</b> :3000<br/>Vault Agent init container"]:::internal
      gw["<b>gateway-api</b> :3000"]:::internal
      core["<b>core-api</b> :3000<br/>Vault Agent init container"]:::internal
      fga["<b>OpenFGA</b> :8080<br/>Vault Agent init container"]:::internal
      pg[("<b>Postgres</b> (PGO) :5432<br/>TLS only")]:::internal
    end

    subgraph OBSNS["Observability namespace"]
      alloy["<b>Alloy</b>"]:::optional
    end
  end

  sso["<b>BC Gov SSO</b><br/>Keycloak loginproxy"]:::ext
  vault["<b>Vault</b>"]:::ext

  browser -->|"HTTPS 443"| router
  partner -->|"HTTPS 443, Bearer token"| router
  partner -->|"HTTPS 443, client credentials"| sso
  router -->|"HTTP 3000"| edge
  edge -->|"HTTP 8080"| webs
  edge -->|"HTTP 3000"| bffs
  edge -->|"HTTP 3000"| gw
  bffs -->|"HTTP 3000, access token"| core
  gw -->|"HTTP 3000, Bearer token"| core
  bffs -->|"TLS 5432, CA verified"| pg
  core -->|"TLS 5432, CA verified"| pg
  core -->|"HTTP 8080, preshared key"| fga
  fga -->|"TLS 5432, CA and name verified"| pg
  bffs -->|"HTTPS 443"| sso
  core -->|"HTTPS 443"| sso
  bffs -->|"HTTPS 443"| vault
  core -->|"HTTPS 443"| vault
  fga -->|"HTTPS 443"| vault
  bffs -.->|"HTTP 4318 OTLP"| alloy
  core -.->|"HTTP 4318 OTLP"| alloy
  edge -.->|"HTTP 12347 Faro"| alloy
  alloy -.->|"HTTP scrape /metrics"| NS

  classDef person fill:#08427b,stroke:#052e56,color:#ffffff
  classDef internal fill:#1168bd,stroke:#0b4884,color:#ffffff
  classDef ext fill:#6b7685,stroke:#4b5563,color:#ffffff
  classDef optional fill:#6b7685,stroke:#4b5563,color:#ffffff,stroke-dasharray:6 4
  style NET fill:none,stroke:#6b7685
  style CLUSTER fill:none,stroke:#6b7685
  style NS fill:none,stroke:#1168bd,stroke-dasharray:6 4
  style OBSNS fill:none,stroke:#6b7685,stroke-dasharray:6 4
```

| Connection                                                              | Protocol and port                                     | Protection                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------------------------------------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Browser or partner → router (portal, console, gateway hosts)            | HTTPS 443                                             | TLS, ending at the OpenShift router (edge-terminated Route). Plain HTTP is redirected to HTTPS, and the edge sends `Strict-Transport-Security: max-age=31536000`. The console host answers only callers from `CONSOLE_ALLOWED_RANGES` (the B.C. government network in PROD); the edge answers everyone else with a 403 (SDG-786). Certificates and cipher suites below. |
| Router → edge                                                           | HTTP 3000                                             | Cluster network only. The edge's NetworkPolicy admits only the router's namespace.                                                                                                                                                                                                                                                                                      |
| Edge → portal-web, console-web, shared-ui                               | HTTP 8080                                             | Namespace only. Each admits only the edge and has no egress at all.                                                                                                                                                                                                                                                                                                     |
| Edge → portal-api, console-api, gateway-api                             | HTTP 3000                                             | Namespace only. Each admits only the edge. Carries the session cookie or the partner's Bearer token.                                                                                                                                                                                                                                                                    |
| portal-api, console-api, gateway-api → core-api                         | HTTP 3000                                             | Namespace only. core-api admits only these three, and only from its own release. Carries the user's access token or the partner's Bearer token, which core-api verifies itself.                                                                                                                                                                                         |
| core-api → OpenFGA                                                      | HTTP 8080                                             | Namespace only. OpenFGA admits only core-api's pods from its own release, and every API call needs the preshared key from Vault. Carries principal UUIDs and role names, no personal information.                                                                                                                                                                       |
| portal-api, console-api, core-api → Postgres                            | PostgreSQL 5432 over TLS                              | PGO accepts only TLS. Each client sets `PGSSLMODE=require` and trusts PGO's cluster CA (`<release>-postgres-cluster-cert`, through `NODE_EXTRA_CA_CERTS`), so the server certificate is verified. Postgres admits only these three and OpenFGA.                                                                                                                         |
| OpenFGA → Postgres                                                      | PostgreSQL 5432 over TLS                              | The `openfga` login and database. OpenFGA connects with `sslmode=verify-full` against PGO's cluster CA, so the server's certificate and name are verified.                                                                                                                                                                                                              |
| portal-api, console-api, core-api → BC Gov SSO                          | HTTPS 443                                             | TLS to the loginproxy, with its platform-managed certificate verified against the system trust store: OIDC sign-in, token refresh, sign-out, signing keys and userinfo. Egress allows only TCP 443 outside the cluster.                                                                                                                                                 |
| Vault Agent (portal-api, console-api, core-api, OpenFGA) → Vault        | HTTPS 443                                             | TLS to the platform's Vault, at pod start only (init container). Secrets are written to an in-memory volume, never to the image or a ConfigMap.                                                                                                                                                                                                                         |
| Partner → BC Gov SSO                                                    | HTTPS 443                                             | The partner gets its token from the loginproxy directly; SDG never sees its client secret.                                                                                                                                                                                                                                                                              |
| Postgres (PGO pods) → OCIO Object Storage                               | HTTPS 443                                             | TEST and PROD only (pgBackRest repo2). TLS to the S3 endpoint, and the backups are already encrypted (`aes-256-cbc`) before they leave the pod ([data-at-rest](./data-at-rest.md)).                                                                                                                                                                                     |
| Postgres (PGO pods), Alloy → Kubernetes API                             | HTTPS 6443                                            | TLS to the cluster API with the pod's service-account token: Patroni's leader election and backup Jobs, and Alloy's pod discovery.                                                                                                                                                                                                                                      |
| Grafana → BC Gov SSO, Vault                                             | HTTPS 443                                             | Only where the observability release runs (`d62e77-tools`, not PROD): Grafana's Keycloak login, and its secrets from Vault at pod start.                                                                                                                                                                                                                                |
| Telemetry (optional): APIs → Alloy, edge → Alloy, Alloy → pods          | HTTP 4318 (OTLP), 12347 (Faro), scrapes of `/metrics` | Only when `OBSERVABILITY=true`. Stays on the cluster network but crosses to the observability namespace (`<plate>-tools` for dev and test, `<plate>-prod` for prod). Metrics, logs and traces, not user requests; browsers send Faro telemetry to the edge's `/collect` over HTTPS. NetworkPolicies allow only Alloy.                                                   |
| Deploys: GitHub Actions → OpenShift API, GHCR and Artifactory → cluster | HTTPS                                                 | TLS to the cluster API (6443) with a service-account token; images pulled over HTTPS from GHCR (SDG's) and Artifactory (Crunchy Postgres, Vault Agent).                                                                                                                                                                                                                 |

### Certificates and cipher suites

- **Release hosts** (`<release>.apps.<cluster>.devops.gov.bc.ca`, with `-console` and `-gateway`): the router's default wildcard certificate for the cluster's apps domain (`*.apps.gold.devops.gov.bc.ca`, `*.apps.silver.devops.gov.bc.ca`), an Entrust OV certificate issued to the Province of British Columbia, owned and renewed by BC Gov Platform Services. SDG holds no private key for these hosts.
- **PROD vanity host** (`ROUTE_HOST`, optional): a Let's Encrypt certificate obtained and renewed by the Cert Keeper workflow (`.github/workflows/cert-keeper.yml`, `bcgov/actions-openshift/cert-keeper`) and held on the vanity Route. The SDG team owns it.
- **Protocols and cipher suites** for every public host are the OpenShift router's TLS security profile, set cluster-wide by Platform Services; SDG doesn't configure TLS itself, since the edge (Caddy) receives plain HTTP from the router (`auto_https off`). Probed with `openssl s_client` against TEST and PROD (both on Gold) in December 2026 (PROD again on 2026-12-14), the router refuses TLS 1.0 and 1.1 and accept only forward-secret AEAD suites, consistent with OpenShift's Intermediate profile:
  - TLS 1.3: `TLS_AES_128_GCM_SHA256`, `TLS_AES_256_GCM_SHA384`, `TLS_CHACHA20_POLY1305_SHA256`
  - TLS 1.2: `ECDHE-RSA-AES128-GCM-SHA256`, `ECDHE-RSA-AES256-GCM-SHA384`, `ECDHE-RSA-CHACHA20-POLY1305`, `DHE-RSA-AES128-GCM-SHA256`, `DHE-RSA-AES256-GCM-SHA384`
- **Postgres**: PGO's own cluster CA and server certificate, generated per release in the namespace (`<release>-postgres-cluster-cert`).
- **BC Gov SSO and Vault**: certificates owned by their platform teams; SDG verifies them against the container's system trust store.

### Why plain HTTP inside the namespace

SC-8 asks for the confidentiality and integrity of transmitted information to be protected; encryption is one way, and logical isolation is another. Inside a release's namespace SDG relies on isolation:

- TLS from the internet ends at the OpenShift router, inside the cluster. From there, requests travel only on the cluster's software-defined network and never leave the cluster unencrypted.
- The edge is the only Route. No other SDG pod is reachable from outside the cluster, and in PROD the console host is reachable only from the government network (SDG-786).
- Every pod has a NetworkPolicy in both directions (SDG-777): ingress admits only that pod's callers, matched by release, so other workloads and other releases in the shared dev namespace can't connect; egress opens only the connections it needs. A pod that's compromised can reach only what it already calls.
- Connections that leave the namespace for systems SDG doesn't run (BC Gov SSO, Vault) use TLS, and so does Postgres, which holds the data at rest.
- Tokens are checked at every hop that matters: core-api verifies each token itself and trusts no forwarder, so a request sent straight to core-api still needs a valid token.

Adding TLS to these internal hops (for example, OpenShift service-serving certificates) would mean certificate handling in every service for little gain while the platform controls the network. Revisit if the assessment requires end-to-end encryption.

### Open items

- **Pod-to-pod encryption between nodes:** most likely off. Pods on Gold have a network MTU of 1400, the value OVN-Kubernetes uses without IPsec (IPsec lowers it by 46 bytes), so the internal hops above rest on the isolation argument alone. Platform Services can confirm for Gold and Silver; the cluster settings aren't readable from a project account.

## Shared packages

- `@repo/feature-flags` is the flag provider used by portal-web (around the whole app) and console-web (inside the signed-in shell). It fetches `GET /api/v1/shared/flags` once per page load and exposes a hook that reports loading as well as on/off. It never delays unflagged content, and a failed fetch leaves every flag off. A flag the list doesn't name is off.
- Flags have an audience of portal, console or both. The console's Feature Flags page (`/settings/feature-flags` in console-web, under Settings) is the admin UI for the `console` routes above.
