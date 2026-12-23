---
title: Services - Plan
type: feat
date: 2026-12-23
topic: services
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Services - Plan

## Goal Capsule

- **Objective:** Residents can read a complete, current guide to a government service on the portal, and the team that runs the service keeps that guide up to date without a developer.
- **Means:** Services are written, reviewed and published in console workspaces, using the names and structure of CPSV-AP 3.2.0 (services) and CPOV 2.1.2 (organizations).
- **Product authority:** This Product Contract. Fetching or scraping external services, applications submitted through the portal, and a translation interface are not active scope.
- **Open blockers:** None.

---

## Product Contract

### Summary

Teams write services in their workspace, a workspace admin publishes them, and each published service gets a full guide page on the portal that anyone can read without signing in. Platform admins keep one shared list of organizations that services point to. The data follows CPSV-AP and CPOV, with B.C. lists in place of the EU ones and SDG's own additions for links, drafts and review.

### Problem Frame

The portal's services are a fixed list of 29 in the code. Adding one or correcting a description takes a code change and a release, so the teams that run the services can't keep them current. Each entry has only a name, a short description and one or two links, which leaves residents to find out elsewhere whether they qualify, what it costs and what to bring.

Workspaces were built so that services could be owned by the teams that run them, but a workspace holds only members today, and its editor role grants nothing beyond viewer.

No other system has asked for this data in a standard form. CPSV-AP and CPOV were chosen as a proven structure, so that SDG doesn't design its own and rework it later.

### Key Decisions

- **Borrow the specs' names, structure and API shapes, not formal conformance.** No consumer needs a public linked-data feed or conformance checks today. Governs R1, R2. (session-settled: user-directed — chosen over strict conformance with a public feed: the user wants a proven structure and nobody has asked for the data.)
- **B.C. lists replace the EU code lists.** The specs recommend lists for EU regions, sectors, channels and events. Governs R3. (session-settled: user-approved — chosen over adopting the EU lists: they don't describe B.C.)
- **Residents get a full service guide.** Governs R7, R27. (session-settled: user-directed — chosen over a shorter detail page and over keeping today's cards: most useful to residents, at the cost of a longer form.)
- **Workspace admins review and publish.** Governs R16, R17. (session-settled: user-directed — chosen over a platform queue, two-stage approval and peer approval: teams stay self-sufficient and no new role is needed.)
- **Admins may publish their own work, and it is recorded.** Governs R17, R22. (session-settled: user-directed — chosen over always requiring a second person and over an override with a reason: a workspace with one admin is never blocked.)
- **Cost, eligibility and documents need an explicit answer.** Governs R9. (session-settled: user-directed — chosen over core details only, every section answered, and the spec's minimum: residents can tell "none" from "not filled in".)
- **Eligibility and document types come from lists, and documents can also be custom.** Governs R10, R11. (session-settled: user-directed — chosen over free text written separately for each service: answers stay consistent between services.)
- **Entries that lead to many services stay in the catalogue, with a "depends" answer.** Governs R9. (session-settled: user-directed — chosen over a separate kind of listing and over leaving them out: one type of service, and every entry can be truthful.)
- **The platform team maintains guides for services whose teams can't use the console.** Governs R33. (session-settled: user-directed — chosen over holding them for external services and over not listing them: residents keep these links.)
- **Platform admins own the organization list.** Governs R4, R5. (session-settled: user-directed — chosen over team proposals, one organization per workspace, and a fixed list in the code: no duplicates, and a renamed ministry is corrected once.)
- **The starting organizations come from the BC Public Bodies Registry.** Governs R6. (session-settled: user-directed — chosen over a list drafted from public web pages: it is an existing B.C. government register with stable identifiers.)
- **Staff save drafts themselves, without overwriting each other or losing a long edit.** Governs R34, R35. (session-settled: user-approved — chosen over autosave and over letting the last save win: a guide is long to write, and lost work can't be recovered.)
- **Text can hold more than one language from the first release.** Governs R12. (session-settled: user-directed — chosen over storing English only: avoids a large migration when translations arrive.)
- **The 29 existing services arrive as drafts.** Governs R31. (session-settled: user-directed — chosen over importing them as published, starting empty, and running both lists: none has the detail a guide needs.)
- **Published services block archiving.** Governs R25. (session-settled: user-directed — chosen over unpublishing automatically and over leaving them published: nothing disappears or goes stale by accident.)
- **Only never-published services can be deleted.** Governs R23. (session-settled: user-directed — chosen over no deletion at all: abandoned drafts can be cleaned up, and what residents saw stays on record.)

### Actors

- A1. Editor: a member with the editor role on a workspace. Writes services and submits them for review.
- A2. Workspace admin: reviews, returns, publishes and unpublishes the workspace's services, and can do everything an editor can. Platform admins count as admins of every workspace.
- A3. Viewer: a member who can read the workspace's services and their history, drafts included.
- A4. Platform admin: also keeps the organization list and moves services between workspaces.
- A5. Resident: anyone using the portal, signed in or not.

### Requirements

**Data model and standards**

- R1. Services follow CPSV-AP 3.2.0 and organizations follow CPOV 2.1.2 for the names, meaning and structure of every field those specs define.
- R2. The APIs exchange services and organizations in the specs' shapes, with SDG's additions kept distinguishable from spec fields. The additions are web links on ways to access a service, the explicit answers in R9, eligibility details, the names of custom documents, the source type, and draft and review information.
- R3. Regions, audiences, access types, eligibility types, document types, result types, organization types and life or business events come from short B.C. lists that only a release changes.

**Organizations**

- R4. Platform admins can add and edit organizations in Platform mode. An organization has a name and the region it covers, and optionally other names, a type, a parent organization, a description, a home page and contact details.
- R5. An organization that a service uses can be retired but not deleted. A retired organization can't be chosen for a service, and services that already name it keep it.
- R6. The starting list holds the current organizations in the BC Public Bodies Registry, plus the organizations responsible for the 29 existing services that the registry lacks. It holds no First Nations governments until the right people have advised on how to represent them.

**Service content**

- R7. A service can hold every section in the table below. Sections marked "No" can be left empty.

| Section                                                           | CPSV-AP property        | Needed to publish                      |
| ----------------------------------------------------------------- | ----------------------- | -------------------------------------- |
| Name                                                              | name                    | Yes                                    |
| Description                                                       | description             | Yes                                    |
| Responsible organizations, one or more                            | has competent authority | Yes                                    |
| Who it's for                                                      | addressee               | Yes                                    |
| Ways to access it, one or more: type, details, web address, hours | has channel             | Yes                                    |
| Eligibility                                                       | holds requirement       | Yes, or "no requirements" or "depends" |
| Documents needed                                                  | has input type          | Yes, or "none needed" or "depends"     |
| Cost, in Canadian dollars                                         | has cost                | Yes, or "no cost" or "depends"         |
| Processing time                                                   | processing time         | No                                     |
| What you receive                                                  | produces                | No                                     |
| Contact                                                           | contact point           | No                                     |
| Where it's available                                              | spatial                 | No                                     |
| Legislation                                                       | has legal resource      | No                                     |
| Life or business events                                           | is grouped by           | No                                     |
| Related services                                                  | related service         | No                                     |

- R8. A service can't be published until everything the R7 table marks "Yes" is filled in, and the form names what is missing. Drafts can be saved incomplete.
- R9. "No requirements", "none needed" and "no cost" are answers staff choose, and an unanswered section is never shown to residents as "none". For each of the three, staff can also answer "depends on what you use it for", for entries that lead to many services.
- R10. Each eligibility requirement has a type from the eligibility list and can carry details specific to the service.
- R11. Each document needed is chosen from the document list or added as a custom document. A custom document belongs only to the service it was added to.
- R12. Every piece of text residents can read, including organization names, list labels and custom documents, can be stored in more than one language. English is required, and is the only language staff can enter and residents can see in this release.
- R13. Every service records whether it is manual or external. Only manual services can be created in this release.
- R14. Longer text supports paragraphs and lists, with no other formatting.
- R32. Every web address staff enter, on a service or an organization, must be a valid https address. Any other is refused when it is saved, and the form says which one is wrong.

**Writing, review and publishing**

- R15. Editors and admins of a workspace can create services in it, edit them, and submit them for review.
- R16. A workspace admin can publish a submitted service or return it with a comment that the workspace's members can read. The latest comment shows at the top of the service's form until it is submitted again.
- R17. A workspace admin can publish a complete draft directly, including their own work.
- R18. A submitted service can't be edited until it is returned or an editor or admin withdraws it.
- R19. Editing a published or unpublished service creates a new draft, one at a time, which goes through the same review. Residents keep seeing the published version until the new one is published, and an unpublished service stays off the portal until then.
- R20. A workspace admin can unpublish a service, which removes it from the portal and keeps it in the workspace, where it can be published again.
- R21. A workspace has a Services page that lists its services with their state. Admins can find the ones waiting for review there, and a draft that was returned is marked as returned.
- R22. Each service has a history that every member of its workspace can read: who created, submitted, returned, withdrew, published, unpublished or moved it, or discarded its draft, and when. It keeps the content of every published version. It is visible in the history when the author and the publisher are the same person.
- R23. Editors and admins can permanently delete a service that has never been published. A service that has been published can only be unpublished, though its new draft can be discarded, which leaves the service and its earlier version unchanged.
- R24. Viewers can read services and their history but can't change them.
- R34. When two people edit the same draft, the second to save is told that it changed since they opened it, and their save doesn't overwrite the first person's work.
- R35. Someone actively working in the service form stays signed in, and is warned before leaving the page with unsaved changes. Drafts are saved only when staff choose to save.

**Workspaces**

- R25. A workspace with a published service can't be archived, and the refusal lists those services.
- R26. A platform admin can move a service to another active workspace. Its published version stays on the portal, and its draft and history move with it.

**Portal**

- R27. Each published service has its own guide page, readable without signing in, showing the sections in R7 that have content. They appear in this order: name, responsible organizations, description, who it's for, eligibility, cost, documents needed, ways to access it with their links as the main action, then the optional sections. The answers in R9 are shown in words.
- R28. A service's card links to its guide page. The guide page links out to the external sites where residents use or apply for the service.
- R29. The Services page and Home page list published services from the console, and keep today's search, alphabetical order and paging.
- R30. The guide page of a service that isn't published answers "not found" and doesn't reveal that the service exists. Related services that aren't published are left out. The same holds for the data the portal's APIs return, including lists and search: only published content, never drafts, review state, return comments, history or staff names.

**Existing services**

- R31. The 29 services in the code are imported once as drafts, with their names, descriptions and links, into a workspace run by the platform team. The fixed list is then removed.
- R33. A service run by an organization whose staff can't sign in to the console, such as a federal or municipal one, stays in the platform team's workspace, and that team keeps its guide accurate until external services are supported.

### Service Lifecycle

```mermaid
stateDiagram-v2
  [*] --> Draft: create or import
  Draft --> InReview: submit
  InReview --> Draft: return with comment, or withdraw
  InReview --> Published: admin publishes
  Draft --> Published: admin publishes directly
  Published --> Unpublished: admin unpublishes
  Unpublished --> Published: admin publishes
  Draft --> [*]: delete, if never published
```

A published or unpublished service can also hold one new draft, which follows the same path and replaces the earlier version when published (R19), or is discarded (R23).

### Key Flows

- F1. Publish a new service
  - **Trigger:** An editor creates a service in their workspace.
  - **Actors:** A1, A2
  - **Steps:** The editor fills in the sections, saving as they go, and submits. An admin opens it from the Services page and either publishes it or returns it with a comment. If returned, the editor revises and submits again.
  - **Outcome:** The service is on the portal, and its history shows who wrote and published it.
  - **Covered by:** R8, R15, R16, R21, R22, R27.
- F2. Correct a published service
  - **Trigger:** A member finds an error in a published service.
  - **Actors:** A1 or A2
  - **Steps:** They edit it, which starts a draft. An editor submits the draft for review, and an admin can publish directly.
  - **Outcome:** Residents see the old version until the moment the new one is published.
  - **Covered by:** R17, R19.
- F3. Hand over the imported services
  - **Trigger:** The 29 services have been imported as drafts.
  - **Actors:** A4, A2
  - **Steps:** The platform team completes and publishes a service, or moves it to the workspace of the team that runs it, or deletes it. Services covered by R33 stay with the platform team.
  - **Outcome:** Each service is published by a team that can maintain it, or removed.
  - **Covered by:** R23, R26, R31, R33.
- F4. Archive a workspace that has published services
  - **Trigger:** A platform admin archives a workspace.
  - **Actors:** A4
  - **Steps:** The console refuses and lists the published services. The admin unpublishes or moves each one, then archives.
  - **Outcome:** No published service is left without a team that can edit it.
  - **Covered by:** R20, R25, R26.
- F5. Read a guide
  - **Trigger:** A resident opens a service from Home, Services or a shared link.
  - **Actors:** A5
  - **Steps:** They read who it's for, what it costs and what they need, then follow the link to the external site.
  - **Outcome:** They reach the right place already knowing whether they qualify and what to bring.
  - **Covered by:** R27, R28, R30.

### Acceptance Examples

- AE1. **Covers R8, R9.** Given a draft with everything filled in except cost, when an admin publishes it, publishing is refused and the form names cost. When they choose "no cost" and publish again, it is published and the guide says there is no cost.
- AE2. **Covers R17, R22.** Given a workspace with one admin who wrote a service, when they publish it, it goes live and its history shows the same person as author and publisher.
- AE3. **Covers R19.** Given a published service with a new draft that changes its name, when a resident searches for the new name before the draft is published, they don't find it. After publishing, they do.
- AE4. **Covers R18.** Given a submitted service, when its editor tries to change it, they are told to withdraw it first. After withdrawing, they can edit it.
- AE5. **Covers R23.** Given a service that was published and then unpublished, delete isn't offered. Given a draft that was never published, an editor can delete it.
- AE6. **Covers R25, R26.** Given a workspace with one published service and one draft, archiving is refused and names the published service. After that service is moved to another workspace, archiving succeeds and residents could read the service throughout.
- AE7. **Covers R11.** Given an editor adds a custom document to one service, when another service's editor opens the document list, the custom document isn't there.
- AE8. **Covers R5.** Given a ministry that is retired while a published service names it, the service stays published and still names it, and the ministry isn't offered for other services.
- AE9. **Covers R30.** Given a signed-out visitor with a link to a draft's guide page, they see the same "not found" page as for a service that never existed.
- AE10. **Covers R31.** Given the import has just run and nothing is published, the portal's Services page shows its existing "No services are published yet." message.
- AE11. **Covers R19, R22, R23.** Given a published service with an unwanted draft, when an editor discards the draft, the published version is unchanged, the history records the discard, and a new draft starts from the published version.
- AE12. **Covers R8, R9, R27.** Given a draft for CRA Account with cost, eligibility and documents answered "depends on what you use it for", when an admin publishes it, publishing succeeds and the guide shows those words in all three sections.

### Scope Boundaries

**Deferred for later**

- Fetching or scraping external services, including the fetch URL and the prompt that fills in fields. R13 leaves room for them.
- A translation interface, and showing the portal in other languages.
- Email or in-app notifications when a service is submitted, returned or published.
- A public CPSV-AP or CPOV feed, a service-account API for services, and formal conformance checks.
- Letting admins edit the B.C. lists in the console, or promote a custom document to the shared list.
- Rich text beyond paragraphs and lists, images, logos and file uploads.
- The specs' record of organization mergers and predecessors.
- A list of services across all workspaces, and service counts on the Dashboard.
- Bookmarks, filters on the Services page, and choosing which services Home features.
- CPSV-AP's service status, sector and keywords. The status there says whether the service itself operates, which is separate from whether SDG has published its guide.

**Not part of this product area**

- Applying for a service inside the portal. Submissions are a separate feature.
- CPSV-AP's concession contracts, rules and evidence records, which describe government administration and not what a resident needs to know.

### Dependencies / Assumptions

- This work builds on workspaces (SDG-809), merged to `main` in pull request 192.
- An empty portal catalogue until the first service is published is acceptable, on the assumption that production stays behind the maintenance page until launch.
- Entries that are portals to many services, such as CRA Account and Health Gateway, are allowed as services (R9). CPSV-AP would treat them more like channels.
- Editors can use the console only while the `self_service` flag is enabled for them.

### Outstanding Questions

**Before release, not blocking implementation**

- The team approves the B.C. lists drafted in the Appendix (R3) and the starting organizations (R6), including the ones added by hand.

### Where the Specs Don't Fit B.C.

- **EU code lists.** CPSV-AP points to EU lists for regions, sectors, channel types and events. R3 replaces those SDG uses. "Functions of government" uses COFOG, which isn't specific to the EU, but nothing here needs it.
- **First Nations governments.** CPOV defines a public organization as "part of the public sector by a legal framework". Placing First Nations in a provincial hierarchy would misrepresent them, and administrative regions don't describe their territories. R6 holds this open.
- **No web address on a channel.** CPSV-AP leaves it to implementers to add one, and SDG's links depend on it (R2).
- **No editorial workflow.** Neither spec covers drafts, review or publishing, so these are SDG's own (R15 to R23).
- **The specs disagree.** CPSV-AP requires an organization to have a name and a region, and CPOV makes both optional. R4 follows CPSV-AP.
- **Most fields repeat.** Channels, costs, requirements and organizations are records of their own that a service can have several of, so one column per field won't hold them. Fields with a single value can be columns.

### Sources / Research

- CPSV-AP 3.2.0: https://semiceu.github.io/CPSV-AP/releases/3.2.0/ (SEMIC Recommendation, 2024-05-06).
- BC Public Bodies Registry: https://public-bodies.dev.api.gov.bc.ca/v1/PublicBodies (read 2026-12-23), described by its `/swagger/v1/swagger.json`. It held 147 records: 115 current and 32 retired ministries.
- CPSV-AP JSON-LD context, the source of the API property names: https://semiceu.github.io/CPSV-AP/releases/3.2.0/context/cpsv-ap.jsonld.
- CPOV 2.1.2: https://semiceu.github.io/CPOV/releases/2.1.2 (SEMIC Recommendation, 2026-05-12). It links a JSON-LD context and SHACL shapes.
- `docs/plans/2026-12-22-1327-feat-console-workspaces-plan.md`: workspaces, the editor role held for services (R18 there), and services named as the next release.
- `docs/plans/2026-12-01-1712-feat-services-list-plan.md`: today's Services page, cards and results states.
- `apps/portal-web/src/api/services.ts` and `services.json`: the 29 services, 12 to a page, with Home showing the first six alphabetically. One has an `apply` link.
- `apps/core-api/authz/workspace.fga` and `apps/core-api/src/workspaces/workspace.guard.ts`: the relations are `can_view`, `can_manage` and `can_view_archived`, with none for editors yet.
- `apps/core-api/src/workspaces/workspaces.service.ts`: archiving has no check on what the workspace contains.
- `apps/core-api/src/workspaces/workspaces.console.controller.ts`: workspace Activity is limited to platform admins, so R22's history can't rely on it for members.
- `apps/core-api/src/auth/audience.guards.ts` (`OptionalSharedGuard`) and `apps/portal-api/src/bff/bff-options.ts` (`OPTIONAL_SESSION_PATHS`): how signed-out requests reach core-api today.
- No app has a Markdown or rich text dependency, a file upload mechanism, or email.

---

## Planning Contract

Product Contract preservation: changed: R6 (names the user's chosen source); R3 (also names organization types, which R4 needs); added R34 and R35 (approved with the plan's scope). All other requirements keep their meaning and IDs.

### Key Technical Decisions

**Data**

- KTD1. **A service is one record with many versions.** `core.services` holds identity, workspace, source type, and whether residents can see it. `core.service_versions` holds the content. A partial unique index allows one version in `draft` or `in_review` per service. Publishing freezes that version and points the service at it, so residents never see a half-edited guide (R19), and every published version stays readable (R22).
- KTD2. **Single-value spec fields are columns on the version, and repeating ones are child tables.** (session-settled: user-directed — chosen over one JSON document per version: the user asked for spec fields to have their own columns.) Child rows carry a `position` and are replaced as a set on save. This instantiates R1 and R7.
- KTD3. **Resident-readable text is a `jsonb` language map, `{ "en": "…" }`.** Each text field keeps its own column, and adding a language needs no schema change (R12). The map is also the shape JSON-LD uses for text with a language. A CHECK requires `en` whenever the column has a value. Search and sorting read `en`.
- KTD4. **B.C. lists are typed modules in core-api, and versions store their codes.** A code can be marked retired but never removed, so old versions still have a label (R3). core-api checks codes on write and returns them with labels, so neither web app copies a list.
- KTD5. **The registry is copied once into a migration, not called at run time.** The address available today is a development host, and its licence field reads "Apache 2.0(Maybe)". The copy keeps the registry's `publicBodyId` as the organization's `identifier`, so a later sync can match records. It leaves out the registry's user names. Governs how R6 is met.
- KTD6. **`core.service_events` is a history table in the existing style:** no foreign keys, an actor id with a name snapshot, and rows only ever inserted. It serves R22 through its own route, because workspace Activity is limited to platform admins.

**API**

- KTD7. **The APIs send plain JSON using CPSV-AP's and CPOV's published JSON-LD term names.** (session-settled: user-approved — chosen over full JSON-LD with a context: no consumer reads linked data, and it can be added without changing stored data.) Examples are `hasCompetentAuthority`, `hasChannel` and `holdsRequirement`. SDG's additions sit under an `sdg` key on the object they extend (R2). Drafts, published guides and organizations all use the same mapping.
- KTD8. **Every action on a draft names the version and revision it was read at.** Saving replaces the whole content. Saving, discarding, submitting, withdrawing, returning and publishing answer 409 `draft-changed` when either no longer matches (R34). The version id matters because a discarded draft can be replaced by one with the same revision number. Limits start at 5,000 characters for the description, 500 for other text and web addresses, and 15 rows per section, so the largest English draft fits body-parser's 100 KB default. A test asserts it.
- KTD9. **A new `can_edit` relation and `WorkspaceEditGuard` cover writing; the existing `WorkspaceManageGuard` covers review and publishing.** The new guard follows `requireManage` and also checks the caller's own active row, so an editor whose removal is still being pushed can't write. Every query also filters by the path's workspace, because guards check only the workspace.
- KTD10. **Every change to a service takes its workspace's existing advisory lock and re-reads the service and workspace status inside it.** Archiving uses the same lock, so a publish can't slip past R25's check. A move takes both workspaces' locks in id order.
- KTD11. **Refusals name what is wrong in the body.** Publishing an incomplete service answers 400 `service-incomplete` with `missing`, a list of property names. Archiving with published services answers 409 `workspace-has-published-services` with `services`, a list of ids and names. console-web's `ApiError` gains these two fields.
- KTD12. **Public guides never touch the session.** bff-core gains a `publicPaths` option: GET paths, with `:param` matching one segment, forwarded without a token whether or not the visitor is signed in. Using `optionalSessionPaths` would check a signed-in resident's role and refresh their token, so a sign-in or OpenFGA outage would hide public pages from them. core-api's routes use `OptionalSharedGuard`.

**Interface and import**

- KTD13. **Longer text is stored as plain text.** A blank line starts a paragraph and lines beginning with `- ` form a list. One design-system component, `FormattedText`, renders it as elements in both apps, never as HTML strings (R14).
- KTD14. **The service form is one long page with a section list, one Save button and an error summary that links to fields.** It uses `useState` and the BCDS fields, as existing forms do, with no form library. Leaving with unsaved changes uses TanStack Router's `useBlocker` and `beforeunload`. The form calls bff-core's existing `POST /api/auth/keep-alive` only while its tab is visible and the person has been active since the last renewal, as portal-web does (R35). If the session ends anyway while there are unsaved changes, the app-wide redirect to sign-in is held back. The text stays on screen with a link that opens sign-in in a new tab, and Save works after that.
- KTD15. **The 29 services are imported by a command that a person runs once per environment.** (session-settled: user-approved — chosen over a migration that runs on deploy: the target workspace must exist first, and a migration can't name it.) It keeps today's service ids and skips any id that already has history, so running it again never restores a deleted draft (R31).

### High-Level Technical Design

**Data model**

```mermaid
erDiagram
  workspaces ||--o{ services : owns
  services ||--|{ service_versions : "has content in"
  services ||--o{ service_events : "history (no foreign key)"
  service_versions ||--o{ service_version_channels : hasChannel
  service_versions ||--o{ service_version_requirements : holdsRequirement
  service_versions ||--o{ service_version_documents : hasInputType
  service_versions ||--o{ service_version_costs : hasCost
  service_versions ||--o{ service_version_outputs : produces
  service_versions ||--o{ service_version_contacts : contactPoint
  service_versions ||--o{ service_version_legal_resources : hasLegalResource
  service_versions ||--o{ service_version_concepts : "addressee, spatial, isGroupedBy"
  service_versions ||--o{ service_version_related : relatedService
  service_versions ||--o{ service_version_organizations : hasCompetentAuthority
  organizations ||--o{ service_version_organizations : "is named by"
  organizations |o--o{ organizations : "is parent of"
```

| Record             | Main columns beyond ids and times                                                                                                                                                                             |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `services`         | `workspace_id`, `source_type` (manual, external), `status` (unpublished, published), `published_version_id`, `first_published_at`                                                                             |
| `service_versions` | `state` (draft, in_review, published, superseded), `revision`, `name`, `description`, `processing_time`, `eligibility_answer`, `documents_answer`, `cost_answer`, `return_comment`, `created_by`, `edited_by` |
| `organizations`    | `identifier`, `name`, `alternative_names`, `type`, `spatial`, `parent_id`, `description`, `homepage`, `telephone`, `email`, `contact_page`, `retired_at`                                                      |

`published_version_id` is the latest published version and stays set after unpublishing, so the service can be published again. A service is deletable while `first_published_at` is empty. Each `*_answer` is empty, `listed`, `none` or `depends`; `listed` needs at least one child row to publish, and the other two need none.

**Routes**

| Route under `/api/v1`                                                                                                         | Guard           | Serves                       |
| ----------------------------------------------------------------------------------------------------------------------------- | --------------- | ---------------------------- |
| `GET console/code-lists`                                                                                                      | Console         | R3 lists with labels         |
| `GET console/organizations`, `GET …/:organizationId`                                                                          | Console         | Organization picker and page |
| `POST console/organizations`, `PATCH …/:organizationId`, `POST …/retire`, `POST …/restore`                                    | Platform        | R4, R5                       |
| `GET console/workspaces/:workspaceId/services`, `GET …/:serviceId`, `GET …/history`, `GET …/versions/:versionId`              | WorkspaceView   | R21, R22, R24                |
| `POST …/services`, `DELETE …/:serviceId`, `POST …/draft`, `PUT …/draft`, `DELETE …/draft`, `POST …/submit`, `POST …/withdraw` | WorkspaceEdit   | R15, R18, R19, R23           |
| `POST …/return`, `POST …/publish`, `POST …/republish`, `POST …/unpublish`                                                     | WorkspaceManage | R16, R17, R20                |
| `POST …/move`                                                                                                                 | Platform        | R26                          |
| `GET shared/services`, `GET shared/services/:serviceId`                                                                       | OptionalShared  | R27, R29, R30                |

**Publishing**

```mermaid
sequenceDiagram
  participant A as Admin in console-web
  participant C as core-api
  participant D as Postgres
  A->>C: POST publish with version id and revision
  C->>D: Begin, lock the workspace
  C->>D: Re-read workspace, service and draft
  alt Archived, draft changed or incomplete
    C-->>A: Refusal with reason and details
  else Ready
    C->>D: Old version superseded, draft published
    C->>D: Point the service at it, record the event
    C->>D: Commit
    C-->>A: Service, now published
  end
```

**A public read**

```mermaid
flowchart LR
  B[Browser] --> E[Edge] --> P[portal-api]
  P -->|publicPaths match: no token| C[core-api shared/services]
  C --> Q[(Published versions only)]
```

### Assumptions

- "Author" in the history means the person who last saved the draft, shown with the person who started it.
- An organization's current name shows on every guide that names it, so a rename needs no republishing. A past version therefore shows the organization's name today.
- Several contacts can be added to a service, although R7 lists "Contact" once, because CPSV-AP allows it.
- Processing time is one duration, as CPSV-AP defines it, entered as a number and a unit.
- Alphabetical order uses `lower(name)` like the other lists. It can differ slightly from today's browser sorting for names with punctuation.

### Sequencing

1. Data and permissions: U1, U2, U3.
2. core-api, the BFF and the import command: U4, U5, U6, U7, U14. U14 takes its copy of the fixed list before U12 removes it.
3. Console: U8, then U9 and U10, then U11.
4. Portal: U12, then U13.
5. Documentation: U15.

Each phase leaves `main` releasable. Phases 1 to 3 add nothing residents can see.

### Risks

| Risk                                                                                                         | Response                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Test and PR environments have an empty catalogue, and portal browser tests run against deployed environments | U12 gives those specs mocked service responses                                                                                                               |
| A draft, comment or staff name leaks through the public API                                                  | Public queries select from published versions through their own mapper with no draft fields; U7 tests the response keys against an allow-list                |
| The registry contains errors or changes                                                                      | The team reviews the copy before release, and platform admins can correct entries afterwards (R4)                                                            |
| The firewall refuses some search text, such as `--` at the end                                               | The portal tells this 403 apart from other failures and asks the resident to search for part of the text without punctuation, with no Retry; no rule changes |

---

## Implementation Units

| Unit | Title                                             | Main paths                                                           | Depends on  |
| ---- | ------------------------------------------------- | -------------------------------------------------------------------- | ----------- |
| U1   | Organizations table and starting list             | `packages/database`                                                  | none        |
| U2   | Service tables                                    | `packages/database`                                                  | U1          |
| U3   | Editor permission                                 | `apps/core-api/authz`, `src/workspaces`                              | none        |
| U4   | B.C. lists and organizations API                  | `apps/core-api/src/organizations`, `src/code-lists`                  | U1          |
| U5   | Service drafts API                                | `apps/core-api/src/services`                                         | U2, U3, U4  |
| U6   | Review, publishing, history, moving and archiving | `apps/core-api/src/services`, `src/workspaces`                       | U5          |
| U7   | Public services API                               | `apps/core-api/src/services`, `packages/bff-core`, `apps/portal-api` | U6          |
| U8   | Console and design-system groundwork              | `apps/console-web/src`, `packages/design-system`                     | none        |
| U9   | Organizations pages                               | `apps/console-web/src/components/organizations`                      | U4, U8      |
| U10  | Workspace Services pages                          | `apps/console-web/src/components/services`                           | U6, U8      |
| U11  | Service form                                      | `apps/console-web/src/components/service-form`                       | U10         |
| U12  | Portal lists from the API                         | `apps/portal-web/src`                                                | U7, U14     |
| U13  | Portal guide page                                 | `apps/portal-web/src`                                                | U7, U8, U12 |
| U14  | Import command                                    | `apps/core-api/src/commands`                                         | U5          |
| U15  | Documentation and runbook                         | `docs`, `AGENTS.md`                                                  | all         |

### U1. Organizations table and starting list

- **Goal:** Organizations exist in the database with the reviewed starting list.
- **Requirements:** R4, R5, R6, R12; KTD3, KTD5.
- **Dependencies:** none.
- **Files:** `packages/database/src/schema/organizations.ts`, `packages/database/src/schema/localized-text.ts`, `packages/database/src/schema/index.ts`, the next migration in `packages/database`, `packages/database/src/organizations-migrations.test.ts`, `packages/database/src/migrations.test.ts`, `packages/database/src/schema/schema.test.ts`.
- **Approach:**
  1. Add the table with a unique index on the lower-cased English name and a unique `identifier`, which is empty for organizations that aren't in the registry.
  2. Seed the 115 registry records that aren't retired. Map the registry's acronym to an alternative name and its six types to organization types.
  3. Set the region to British Columbia, except Canada Revenue Agency, which covers Canada.
  4. Add by hand the organizations behind the 29 services that the registry lacks. Service Canada, Island Health, the Provincial Health Services Authority, the District of Saanich, the Public Guardian and Trustee, and EducationPlannerBC are the likely ones to check. `services.json` doesn't name owners, so record each service's organization in the change for the team to confirm.
- **Patterns to follow:** the hand-added seed and its idempotency test for `self_service` (`0004_roles_and_workspaces.sql`, `workspaces-migrations.test.ts`); `PgTableOf` types in `column-types.ts`.
- **Test scenarios:**
  - After migrating, every current registry record is present once, and none of the 32 retired ministries is.
  - Running the seed statement again adds and changes nothing.
  - A second organization named "ministry of health" is refused by the index.
  - A name without an `en` value is refused by the CHECK.
  - Deleting an organization that is another's parent is refused.
- **Verification:** The migration tests pass, and the seeded list is readable in the diff for the team to review.

### U2. Service tables

- **Goal:** The database can hold services, their versions and their history.
- **Requirements:** R1, R7, R10, R11, R12, R13, R19, R22, R23; KTD1, KTD2, KTD3, KTD6.
- **Dependencies:** U1.
- **Files:** `packages/database/src/schema/services.ts`, `service-versions.ts`, `service-version-parts.ts` (split if over 300 lines) and `service-events.ts` in the same folder, the next migration, `packages/database/src/schema/services-schema.test.ts`, `packages/database/src/migrations.test.ts`, `packages/database/src/schema/schema.test.ts`.
- **Approach:** Children cascade from the version, and versions from the service. A service's workspace, a version's organizations and its related services don't cascade, so deleting any of them is refused. A document row holds either a list code or a custom name, enforced by a CHECK. Cost is a decimal amount in CAD. History accepts the actor kinds `principal` and `bootstrap` and an optional reason, and a version's `created_by` and `edited_by` are empty for imported drafts.
- **Patterns to follow:** `workspace-members.ts` for foreign keys, `role-assignment-events.ts` for history, its `bootstrap` actor and its reason.
- **Test scenarios:**
  - A second `draft` or `in_review` version for one service is refused; a draft beside a published version is accepted.
  - A document with both a code and a custom name is refused, and so is one with neither.
  - Deleting a service removes its versions and their rows and keeps its `service_events` rows.
  - Deleting an organization that a version names is refused.
  - A negative cost is refused.
- **Verification:** The schema drift test and constraint tests pass.

### U3. Editor permission

- **Goal:** core-api can tell an editor from a viewer.
- **Requirements:** R15, R24; KTD9.
- **Dependencies:** none.
- **Files:** `apps/core-api/authz/workspace.fga`, `apps/core-api/authz/model.fga.yaml`, `apps/core-api/src/authz/testing/fake-model.ts`, `apps/core-api/src/authz/testing/model-cases.ts`, `apps/core-api/src/workspaces/workspace.guard.ts`, `apps/core-api/src/workspaces/workspaces.module.ts`, `apps/core-api/src/workspaces/workspace.guard.test.ts`, `apps/core-api/test/e2e/route-matrix.ts`.
- **Approach:** `can_edit` is `editor but not archived`; `editor` already includes admins and platform admins. Give the route matrix separate expectations for viewers and editors, which it can't express today.
- **Test scenarios:**
  - An editor, a workspace admin and a platform admin pass; a viewer gets 403 `workspace-role-insufficient`.
  - Everyone, platform admins included, gets 403 `workspace-archived` on an archived workspace.
  - An editor whose row is revoked but not yet pushed to OpenFGA is refused.
  - The same model cases pass against the fake and a real OpenFGA.
- **Verification:** The model test, the guard tests and the real-OpenFGA suite pass.

### U4. B.C. lists and organizations API

- **Goal:** The console can read the lists and organizations, and platform admins can change organizations.
- **Requirements:** R1, R2, R3, R4, R5, R32; KTD4, KTD7.
- **Dependencies:** U1.
- **Files:** `apps/core-api/src/code-lists/` (one module per list and a controller), `apps/core-api/src/organizations/` (controller, service, schemas, spec mapper), `apps/core-api/src/common/localized-text.ts`, `apps/core-api/src/common/https-url.ts`, `apps/core-api/src/app.module.ts`, `apps/core-api/test/e2e/organizations.e2e.test.ts`, `apps/core-api/test/e2e/route-matrix.ts`, `docs/access-control.md`.
- **Approach:** Lists start from the Appendix. The organization list is a numbered list with search and a `retired` filter. A parent that is the organization itself or one below it is refused.
- **Patterns to follow:** `workspaces.service.ts` for name conflicts (409 `name-taken`), `workspace-views.ts` for the list, `urlWithProtocol` in `packages/server-core/src/env.ts`.
- **Test scenarios:**
  - A platform admin creates an organization with only a name and region, and reads it back with CPOV property names.
  - Console staff can list organizations and get 403 `platform-admin-required` when creating one.
  - A home page of `http://…` or `javascript:…` is refused with a message naming the field.
  - Setting a parent that sits below the organization is refused.
  - Retiring hides an organization from the default list, the `retired` filter shows it, and restoring brings it back.
  - A code that isn't in its list is refused.
- **Verification:** The new routes have matrix entries and matching access-control rows.

### U5. Service drafts API

- **Goal:** Editors can create, read, save, list and delete drafts in the spec shape.
- **Requirements:** R1, R2, R7 to R15, R19, R21, R23, R24, R32, R34; KTD7, KTD8, KTD9, KTD10.
- **Dependencies:** U2, U3, U4.
- **Files:** `apps/core-api/src/services/` (`services.console.controller.ts`, `service-drafts.service.ts`, `service-views.ts`, `services.schemas.ts`, `service-content.ts` for reading and writing versions, `public-service.mapper.ts`, `services.module.ts`), `apps/core-api/src/testing/services.ts`, `apps/core-api/src/testing/workspaces.ts`, `apps/core-api/test/e2e/services-drafts.e2e.test.ts`, `apps/core-api/test/e2e/object-access.e2e.test.ts`, `apps/core-api/test/e2e/route-matrix.ts`, `docs/access-control.md`.
- **Approach:**
  1. Creating a service needs only a name and starts a draft.
  2. `POST draft` on a published or unpublished service copies its latest published version into a new draft.
  3. A read returns the service's state, its open draft and its published version, each in the spec shape.
  4. A saved draft may name a retired organization only if its previous content did (R5).
  5. A related service must have been published at least once and can't be the service itself. Any other id is refused with one message, whether or not it exists. Reads give a related service's published name, never its draft's.
  6. The list shows the draft's name when there is one. Its state filter covers draft, returned, in review, published and unpublished, and it says when a published service also has a draft.
- **Execution note:** Start with a failing round-trip test that saves a draft using every section and reads the same content back.
- **Test scenarios:**
  - A draft using every R7 section reads back unchanged, with every property under its CPSV-AP name and additions under `sdg`.
  - A draft with only a name saves.
  - Covers AE5. A never-published draft is deleted; a service with `first_published_at` answers 409 on delete.
  - Covers AE7. A custom document on one service doesn't appear in `GET console/code-lists`.
  - Covers AE8. Saving a draft that already names a retired organization succeeds; adding a retired one is refused.
  - Covers AE11. Discarding the draft of a published service leaves the published version unchanged, and a new draft starts from it.
  - Two saves with the same revision: the first succeeds and the second gets 409 `draft-changed`.
  - A save read from a draft that was discarded and replaced gets 409, even when the revision numbers match.
  - Adding another workspace's never-published service as related gets the same refusal as a random id.
  - `hasChannel` with an http address is refused, and the message names the row.
  - A service id from another workspace answers 404 on every route.
  - Creating a service with `external` as its source type is refused.
  - The largest valid draft is under 100 KB.
- **Verification:** Every route in U5 passes the route matrix and the object-access tests.

### U6. Review, publishing, history, moving and archiving

- **Goal:** Services move through the lifecycle, and each step is recorded.
- **Requirements:** R8, R9, R16 to R20, R22, R25, R26; KTD1, KTD6, KTD10, KTD11.
- **Dependencies:** U5.
- **Files:** `apps/core-api/src/services/service-lifecycle.service.ts`, `service-completeness.ts`, `service-events.ts` and `service-history.query.ts` in the same folder, `apps/core-api/src/workspaces/workspaces.service.ts`, `apps/core-api/src/workspaces/workspaces.console.controller.ts`, `apps/core-api/test/e2e/services-lifecycle.e2e.test.ts`, `apps/core-api/test/e2e/services-archive.e2e.test.ts`, `apps/core-api/test/e2e/route-matrix.ts`, `docs/access-control.md`.
- **Approach:** One completeness function reads R7's table and serves both submitting and publishing, so an admin never receives an incomplete service to review. History is a cursor list. `republish` publishes the latest published version again and leaves any draft alone.
- **Patterns to follow:** `setStatus` in `workspaces.service.ts` for the lock; `registry-history.query.ts` for the cursor.
- **Test scenarios:**
  - Covers AE1. Publishing without a cost answer gets 400 `service-incomplete` with `hasCost` in `missing`; with `none` it publishes.
  - Covers AE12. A service with all three answers set to `depends` publishes.
  - An answer of `listed` with no rows counts as missing.
  - Covers AE2. An admin publishes their own draft, and the event names the same person as writer and publisher.
  - Covers AE4. Saving a submitted draft is refused with `service-in-review`, and works after withdrawing.
  - Returning without a comment is refused; the comment stays readable until the next submit.
  - An editor calling publish gets 403.
  - Publishing with a stale revision, or the id of a draft that was since replaced, gets 409, so an admin can't publish content they haven't seen.
  - Unpublish, then republish: the same version is live again and both events are recorded.
  - Covers AE6. Archiving with a published service gets 409 naming only that service. After it is moved, archiving succeeds.
  - Moving into an archived workspace is refused, and a moved service keeps its draft, versions and history.
  - Publish and archive started together: one of them is refused, and no archived workspace is left with a published service.
- **Verification:** Every transition in the lifecycle diagram, and every refused one, has a test.

### U7. Public services API

- **Goal:** Anyone can read published services, and nothing else, without signing in.
- **Requirements:** R19, R27, R29, R30; KTD7, KTD12.
- **Dependencies:** U6.
- **Files:** `apps/core-api/src/services/services.shared.controller.ts`, `apps/core-api/src/services/published-services.query.ts`, `packages/bff-core/src/nestjs/bff.options.ts`, `packages/bff-core/src/forward/bff-forward.controller.ts`, `packages/bff-core/src/forward/public-paths.ts`, `packages/bff-core/src/forward/bff-forward.controller.test.ts`, `apps/portal-api/src/bff/bff-options.ts`, `apps/portal-api/src/bff/bff-options.test.ts`, `apps/core-api/test/e2e/services-public.e2e.test.ts`, `apps/core-api/test/e2e/route-matrix.ts`, `docs/access-control.md`.
- **Approach:** The list is a numbered list searching name and description, sorted by name. The guide includes list labels and organization names, so the portal needs one request. Never-existing, draft and unpublished ids get the same 404 body. Leave `Cache-Control` to the edge's `no-store`, so unpublishing takes effect at once.
- **Execution note:** Write the test that compares response keys with an allow-list first.
- **Test scenarios:**
  - A signed-out request to portal-api for a published guide gets 200.
  - Covers AE9. A draft's id, an unpublished id and a random id give identical 404 responses.
  - Covers AE3. Searching for a draft's new name finds nothing until it is published.
  - Neither response contains a draft, comment, revision, event or person's name.
  - A related service that isn't published is left out.
  - A signed-in resident's request carries no token to core-api, and still succeeds while OpenFGA is unavailable.
  - `POST` to a public path, an extra segment and an encoded slash don't match `publicPaths`.
  - The console host's BFF still answers 401 without a session.
- **Verification:** The access-control page's statements about anonymous routes and object ids match the new routes.

### U8. Console and design-system groundwork

- **Goal:** The pieces that several pages need exist.
- **Requirements:** R14, R15, R25; KTD11, KTD13.
- **Dependencies:** none.
- **Files:** `packages/design-system/src/components/formatted-text/`, `packages/design-system/src/components/components.test.ts`, `packages/design-system/src/package-exports.test.ts`, `apps/portal-web/src/components/dev/dev-pages/index.ts`, `apps/portal-web/src/routes/dev/formatted-text.tsx`, `apps/portal-web/src/components/dev/formatted-text-page/`, `apps/console-web/src/api/http.ts`, `apps/console-web/src/api/http.test.ts`, `apps/console-web/src/router.ts`, `apps/console-web/src/components/workspace/use-workspace-access.ts`, `apps/console-web/src/components/app-shell/breadcrumb.tsx`.
- **Approach:** Add `canEdit` beside `canManage`. Let a page's `parents` point inside a workspace, so a crumb can read "Services" above a service's name.
- **Test scenarios:**
  - Two paragraphs and a three-item list render as `p`, `p` and `ul` with three items.
  - Text containing `<b>` or a script tag shows as typed.
  - An `ApiError` from a 409 exposes `services`; one with malformed `services` exposes none.
  - An editor has `canEdit` and not `canManage`; both are false on an archived workspace.
  - A service page's breadcrumb links to its own workspace's Services page.
- **Verification:** The `/dev` page shows every `FormattedText` state.

### U9. Organizations pages

- **Goal:** Platform admins can find, add, edit, retire and restore organizations.
- **Requirements:** R4, R5, R32.
- **Dependencies:** U4, U8.
- **Files:** `apps/console-web/src/routes/_app/organizations.tsx`, `apps/console-web/src/routes/_app/organizations.$organizationId.tsx`, `apps/console-web/src/api/organizations.ts`, `apps/console-web/src/components/organizations/`, `apps/console-web/src/components/app-shell/nav-items.ts`, `apps/console-web/src/components/app-shell/nav-items.test.ts`, `apps/console-web/src/test-support/fake-organizations.ts`.
- **Patterns to follow:** the Platform Workspaces list and detail pages, `create-workspace-dialog.tsx`, `edit-details-dialog.tsx`.
- **Test scenarios:**
  - Search and the retired filter are kept in the address and survive a reload.
  - Adding an organization with a taken name shows the message on the name field.
  - Retiring asks for confirmation and says that published guides keep naming it.
  - Console staff who open the address are sent to their workspace, and their menu has no Organizations item.
- **Verification:** A platform admin can complete each action by keyboard.

### U10. Workspace Services pages

- **Goal:** Members can see their workspace's services, and act on them according to their role.
- **Requirements:** R16, R17, R20 to R26; F1 to F4.
- **Dependencies:** U6, U8.
- **Files:** `apps/console-web/src/routes/_app/w.$workspaceId.services.tsx`, `apps/console-web/src/routes/_app/w.$workspaceId.services_.$serviceId.tsx`, `apps/console-web/src/routes/_app/w.$workspaceId.services_.$serviceId_.versions.$versionId.tsx`, `apps/console-web/src/api/services.ts`, `apps/console-web/src/components/services/`, `apps/console-web/src/components/workspace/overview-page.tsx`, `apps/console-web/src/components/platform/labels.ts`, `apps/console-web/src/components/platform/status-dialog.tsx`, `apps/console-web/src/test-support/fake-services.ts`, `apps/console-web/e2e/workspace-services.spec.ts`.
- **Approach:** The service page shows the guide read-only with its state and actions, and tabs for Guide and History. A service that is live and has a draft offers both versions to read. Overview replaces "Services are coming" with a link to Services and the number waiting for review. A missing service gets its own "not found" text, because the current one speaks of the workspace.
- **Test scenarios:**
  - A viewer sees services, drafts and history, with no buttons that change anything.
  - An editor sees Submit and no Publish; an admin sees Publish and Return on a submitted service.
  - A returned draft is marked in the list, and its comment shows on the service page.
  - Covers AE5. Delete isn't offered once a service has been published; Discard draft is.
  - Publishing an incomplete draft lists the missing sections with links into the form.
  - Covers AE6. Archiving shows the published services by name, each with a link.
  - History opens an earlier published version.
  - Only platform admins see Move, and it lists only active workspaces.
- **Verification:** The mocked browser test takes a service from draft to published and back to unpublished.

### U11. Service form

- **Goal:** Staff can write a complete guide in one form without losing work.
- **Requirements:** R7 to R14, R18, R32, R34, R35; KTD8, KTD14.
- **Dependencies:** U10.
- **Files:** `apps/console-web/src/routes/_app/w.$workspaceId.services_.$serviceId_.edit.tsx`, `apps/console-web/src/components/service-form/` (one component per section, `repeatable-rows.tsx`, `error-summary.tsx`, `use-service-draft.ts`, `use-unsaved-changes.ts`, `use-editing-keep-alive.ts`, and their tests), `apps/console-web/src/api/use-refusal-redirects.ts`, `apps/console-web/src/components/app-shell/app-shell.tsx` (it also redirects when the user is gone), `apps/console-web/e2e/service-form.spec.ts`.
- **Approach:**
  1. Sections follow R7's order with required ones marked. The cost, eligibility and document sections open with their explicit answer.
  2. Organizations use the BCDS `Select` in multiple mode, grouped by type.
  3. Related services use a search field with results to add, because the catalogue can outgrow one page of options. The search calls `GET shared/services`, which covers published services in every workspace.
  4. After `draft-changed`, the person's text stays in the form, and they can open the newer draft in another tab. There is no merge.
- **Patterns to follow:** `new-members.tsx` for rows, focus return and the live region; `create-flag-form.tsx` for mapping messages to fields; portal-web's `use-session-keep-alive.ts`.
- **Test scenarios:**
  - Choosing "no cost" hides the cost rows, and the saved draft has none.
  - Removing a row moves focus to the next row or the Add button, and announces it.
  - A refused web address is named in the summary, and its link moves focus to that field.
  - A `draft-changed` refusal keeps the typed text and explains what happened.
  - Leaving with changes asks first; leaving after a save doesn't.
  - A 401 from a save, a keep-alive or a background request leaves a changed form and its text on screen with the sign-in link, and Save works after signing in from another tab.
  - A 401 on an unchanged form goes to sign-in.
  - Typing keeps the session alive; a hidden tab or a form left untouched doesn't.
  - Covers AE4. Opening the form for a submitted service shows that it must be withdrawn first.
- **Verification:** A guide using every section can be written and saved by keyboard alone.

### U12. Portal lists from the API

- **Goal:** Home and Services show what the console has published.
- **Requirements:** R28, R29, R31; AE10.
- **Dependencies:** U7, U14.
- **Files:** `apps/portal-web/src/api/services.ts`, `apps/portal-web/src/api/services.json` (removed), `apps/portal-web/src/api/services.test.ts`, `apps/portal-web/src/api/http.ts`, `apps/portal-web/src/components/services-page/`, `apps/portal-web/src/components/home-page/index.tsx`, `apps/portal-web/src/components/service-card/`, `apps/portal-web/e2e/mock-services.ts`, and the specs under `apps/portal-web/e2e/` that import `SERVICES`.
- **Approach:** Keep the address parameters, 12 per page, and Home's first six by name. A card's title links to the guide inside the portal, and its Apply button goes, since the guide now holds that link.
- **Test scenarios:**
  - Covers AE10. An empty catalogue shows "No services are published yet."
  - Search and page changes send the right query, and an out-of-range page shows the last one.
  - A failed request shows the error with Retry on both pages, and Home's other sections still show.
  - A search answered with the edge's bare 403 shows the blocked-search message, and the search field still works.
  - Home shows its loading state, then six cards.
  - The existing accessibility and layout specs pass with mocked services.
- **Verification:** Nothing in the repository imports `services.json` or `SERVICES`.

### U13. Portal guide page

- **Goal:** Residents can read a service's full guide.
- **Requirements:** R14, R27, R28, R30; F5.
- **Dependencies:** U7, U8, U12.
- **Files:** `apps/portal-web/src/routes/services_.$serviceId.tsx`, `apps/portal-web/src/components/service-guide/`, `apps/portal-web/e2e/service-guide.spec.ts`, `apps/portal-web/e2e/accessibility/service-guide.spec.ts`.
- **Approach:** The trailing underscore keeps the page from nesting under `/services`, which has no outlet. Add a `not-found` error kind and turn off retries, so a missing guide shows the existing Not Found page at once. Optional sections without content don't appear.
- **Test scenarios:**
  - A full guide shows its sections in R27's order.
  - Covers AE1 and AE12. "No cost" and "Depends on what you use it for" appear as words.
  - A guide with only the required sections shows no empty headings.
  - Covers AE9. A 404 shows the portal's Not Found page after one request.
  - `/services/bookmarks` still opens Bookmarks.
  - Links to external sites open as the portal's other external links do, and only when they are https.
  - The accessibility check finds no violations on a full guide.
- **Verification:** A signed-out visitor can open a guide from Services and from a shared link.

### U14. Import command

- **Goal:** The platform team can bring the 29 services into its workspace as drafts.
- **Requirements:** R31; KTD15.
- **Dependencies:** U5.
- **Files:** `apps/core-api/src/import-services.ts`, `apps/core-api/src/commands/import-services.command.ts`, `apps/core-api/src/commands/import-services.data.ts`, `apps/core-api/src/import-services.test.ts`, `scripts/images-smoke.sh`.
- **Approach:** Arguments are the workspace id, the operator and a reason. Each entry becomes a draft with its name, description, and one online channel per link. All 29 go in one transaction, with `imported` events.
- **Patterns to follow:** `grant-admin.ts` and `grant-admin.command.ts` for arguments, exit codes and the `bootstrap` actor.
- **Test scenarios:**
  - The first run creates 29 drafts with their original ids, and "Change your address" has two channels.
  - A second run creates nothing and says so.
  - After one imported draft is deleted, a second run doesn't bring it back.
  - An unknown or archived workspace exits with an error and creates nothing.
- **Verification:** The built image runs the command's `--help`.

### U15. Documentation and runbook

- **Goal:** Staff can run the import, and the docs match what was built.
- **Requirements:** R31, R33.
- **Dependencies:** U1 to U14.
- **Files:** `docs/runbooks/services-import.md`, `docs/access-control.md`, `docs/architecture.md`, `docs/asset-register.md`, `AGENTS.md`.
- **Approach:** The runbook covers creating the workspace, running the command, F3's hand-over, and publishing at least one guide before launch. It also names the platform team as the keeper of R33's guides. AGENTS.md gets the version model, `publicPaths`, the list rules and the spec mapping, in one entry.
- **Test expectation:** none -- documentation only; the route-matrix test already compares `docs/access-control.md` with the routes.
- **Verification:** Someone who hasn't seen this plan can follow the runbook on the local stack.

---

## Verification Contract

| Gate                  | Command                                                                                                | Applies to    |
| --------------------- | ------------------------------------------------------------------------------------------------------ | ------------- |
| Schema and migrations | `pnpm --filter @repo/database test`                                                                    | U1, U2        |
| OpenFGA model         | `fga model test --tests apps/core-api/authz/model.fga.yaml`                                            | U3            |
| core-api              | `pnpm --filter core-api test`                                                                          | U3 to U7, U14 |
| Real OpenFGA          | `pnpm --filter core-api test:openfga`                                                                  | U3            |
| BFFs                  | `pnpm --filter @repo/bff-core test`, `pnpm --filter portal-api test`, `pnpm --filter console-api test` | U7            |
| Design system         | `pnpm --filter @repo/design-system test`                                                               | U8            |
| console-web           | `pnpm --filter console-web test`, `pnpm --filter console-web test:e2e`                                 | U8 to U11     |
| portal-web            | `pnpm --filter portal-web test`, `pnpm --filter portal-web test:e2e`                                   | U8, U12, U13  |
| Images                | `scripts/images-smoke.sh`                                                                              | U14           |
| Repo-wide             | `pnpm typecheck`, `pnpm lint`, `pnpm format:check`                                                     | all           |

On the local stack, import the 29 services, publish one by filling in the form, read it signed out, move it to another workspace, then archive the first workspace.

---

## Definition of Done

- Every unit's test scenarios exist and pass, and every gate above is green.
- Every new core-api route has a route-matrix entry and an access-control row in the same order.
- A signed-out visitor can read a published guide, and can't tell a draft from a service that doesn't exist.
- The portal has no fixed list of services in its code.
- The team has approved the B.C. lists and the starting organizations.
- No changed file is over 300 lines and no function over 50. Generated files are exempt.
- Code from approaches that were abandoned is gone from the diff.
- Nothing is deployed to TEST or PROD, and no import is run there, without the team's explicit go-ahead.

---

## Scope Boundaries (planning)

### Deferred to Follow-Up Work

- A page title in the browser tab for each page. Neither web app sets one today, and guides that people bookmark or share make it more useful.
- Keeping organizations in step with the BC Public Bodies Registry, once it has a production address.

### Considered and not built

- A history of organization changes. Platform admins are few, and a wrong name is visible and quick to correct. Revisit if guides change and nobody can say why.
- Service events in workspace Activity. Each service has its own history, which more people can read. Revisit if platform admins ask for one view.
- Caching public guides. Unpublishing has to take effect at once, and there is no load that needs it. Revisit if load tests show otherwise.
- Merging two people's changes to one draft. R34 prevents the loss, and the two people can sort it out.
- A searchable organization picker. The list is grouped by type and has about 120 entries. Revisit if editors struggle to find one.

---

## Appendix

### Draft B.C. lists, for approval

| List                     | Entries                                                                                                                                                                                                                              |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Regions                  | Canada; British Columbia; and Statistics Canada's eight economic regions of B.C.: Vancouver Island and Coast, Lower Mainland-Southwest, Thompson-Okanagan, Kootenay, Cariboo, North Coast, Nechako, Northeast                        |
| Audiences                | Everyone; Children and youth; Students; Parents and caregivers; Seniors; Workers and job seekers; Newcomers to B.C.; Indigenous Peoples; People with disabilities; Visitors; Businesses; Non-profit organizations                    |
| Access types             | Online; Mobile app; Phone; Email; In person; Mail                                                                                                                                                                                    |
| Eligibility types        | Age; Residency; Citizenship or immigration status; Income; Health or disability; Family or relationship; Employment; Education; Licence or registration; Proof of identity; Other                                                    |
| Document types           | BC Services Card; Driver's licence; Passport; Birth certificate; Permanent resident card; Proof of address; Proof of income; Notice of assessment; Social Insurance Number; Personal Health Number; Medical form; Proof of enrolment |
| Result types             | Licence; Permit; Certificate; Registration; Payment or benefit; Appointment; Decision; Record or document; Information                                                                                                               |
| Life and business events | Having a child; Going to school; Finding or losing a job; Moving; Getting sick or injured; Emergency or evacuation; Retiring; Death of a family member; Starting a business; Hiring people; Building or renovating                   |
| Organization types       | Ministry; Central agency; Crown corporation; Regulatory agency; Office of the Legislature; Health authority; Federal organization; Local government; Other public organization                                                       |

The "Indigenous Peoples" audience label and any region wording that touches First Nations territories need the same advice as R6.
