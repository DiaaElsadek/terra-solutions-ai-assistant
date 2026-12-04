# Multi-Clinic Context Selection & Dedicated AI Knowledge Search

## Overview

Terra Solutions AI Assistant supports five clinic contexts across the authenticated workspace (`/chat` and `/search`), with strict per-clinic data isolation and a zero-hallucination semantic FAQ search experience.

## Registered Clinics (`constants/clinics.ts`)

| Clinic ID | Display Name | Arabic Name | Dedicated FAQ KB |
| --- | --- | --- | --- |
| `one_touch_al_motared` | One Touch (Al Mo'tared) | وان تاتش (المعترض) | Pending (`enabled: false`) |
| `one_touch_al_markhaneya` | One Touch (Al Markhaneya) | وان تاتش (المرخانية) | Pending (`enabled: false`) |
| `dermadent` | Dermadent | ديرمادنت | Pending (`enabled: false`) |
| `well_touch` | Well Touch | ويل تاتش | Active (`data/Search/Well_Touch/Well_Touch_Clinic_Answers_and_Questions.json`) |
| `new_age` | New Age | نيو إيدج | Pending (`enabled: false`) |

> The two One Touch branches (`one_touch_al_motared` and `one_touch_al_markhaneya`) are modeled as completely distinct clinic contexts and never share FAQ data.

## Adding a New Clinic Knowledge Base

1. Place the validated clinic FAQ JSON file inside `data/Search/<Clinic_Folder>/<filename>.json`.
2. Update the clinic's entry in `constants/clinics.ts`:
   - Set `knowledgeBase` to `"data/Search/<Clinic_Folder>/<filename>.json"`.
   - Set `enabled: true`.
3. No changes to the search engine, API route, or UI components are required.

## Architecture & Data Isolation

- **Global Context (`lib/clinic/context.tsx`)**: Persists `selectedClinicId` in `localStorage` (`terra_v1_selected_clinic`), synchronizes across tabs, and exposes `clinicRevision` for stale-request guards.
- **Authenticated Navigation (`components/layout/AuthenticatedTopBar.tsx` + `components/clinic/ClinicSelector.tsx`)**: Shared across `/chat` and `/search` behind `AuthGuard`, providing `Chat | Search | Clinic Selector` navigation.
- **Server-Only Loader (`lib/clinic-search/kb-loader.ts`)**:
  - Validates `clinicId` strictly against `CLINIC_CONFIGS` (rejects client-supplied paths).
  - Enforces containment inside `data/Search/`.
  - Validates schema and dynamic array length (`knowledge_base.length`) rather than trusting hardcoded counts.
  - Caches loaded KBs in memory with `mtimeMs` invalidation.
- **Zero-Hallucination Search Engine (`lib/clinic-search/search-engine.ts`)**:
  - Normalizes MSA Arabic, Egyptian colloquial Arabic, English, Arabizi, typos, and transliterations (`lib/clinic-search/language-normalizer.ts`).
  - Shortlists up to 8 candidates strictly from the selected clinic's KB.
  - Optionally uses Gemini over the bounded candidate IDs/intents ONLY (never full KB, never free-form answers).
  - Validates selected entry IDs against the clinic's validated JSON map and returns `answer_ar` or `answer_en` verbatim.
  - Preserves pricing types (`starting_from`, `fixed`, `upgrade_difference`, `offer_price`), consultation flags, price-confirmation alerts, and entry-scoped alternatives, while stripping `internal_notes` and `ticket_references`.
