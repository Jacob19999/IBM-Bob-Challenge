# BurnRoute (Triaggent) Security & Clinical Safety Posture

*Prepared for the IBM AI Builders Challenge – North America*

## Summary

BurnRoute (Triaggent) is a clinical decision support (CDS) and burn-care transfer copilot operating in an acute emergency workflow. Security and clinical safety prioritize:
1. **Confidentiality** of patient intake inputs (minimal demographic footprint; no names, MRNs, or SSNs collected at intake),
2. **Integrity and Verifiability** of every clinical recommendation (deterministic B01–B17 rules, AST-verified fluid math, verbatim source-span grounding, and fail-closed claim withholding), and
3. **Auditable Physician Accountability** (`POST /api/triage/signoff` and `audit_log` persistence).

## Data Classification

| Category | Examples | Storage | At-rest encryption |
|---|---|---|---|
| Patient clinical inputs | age, weight, TBSA, mechanism, depth, airway/trauma flags | Supabase `cases` | Postgres AES-256 (Supabase default) |
| Patient origin | lat/lng resolved from ZIP/city | Supabase `cases.patient_location` (PostGIS) | Postgres AES-256 |
| Clinician sign-off & audit trail | sign-off timestamp, verifier decisions, ranked candidates | Supabase `audit_log` | Postgres AES-256 |
| Hospital reference data | NIRD & regional trauma/burn center capabilities | Supabase `hospitals` | Public reference data |
| Clinical protocol corpus | Published ABA, DoD JTS, CHEMM, MDH, StatPearls texts | Local read-only bundle (`data/clinical-corpus/`) | Public published literature |

No names, phone numbers, dates of birth, MRNs, or SSNs are collected during triage intake.

## Network & Application Architecture

```text
  Browser ──HTTPS──▶ Vercel (Next.js App Router — burn-route.vercel.app)
                         │
                         ├──▶ /api/rank            (Rules B01–B17 + transport + capability rank)
                         ├──▶ /api/triage          (Hybrid RAG + GV100 Graph + AST math + 2-Stage Verifier)
                         ├──▶ /api/triage/signoff  (Clinician verification sign-off)
                         └──▶ /api/cases/*         (Transfer confirmation & handoff)
                                  │
                                  ├──▶ Supabase Postgres/PostGIS (server-side service_role key; RLS on tables)
                                  ├──▶ IBM Granite (IBM watsonx.ai / IBM Bob Inference API, server-only)
                                  └──▶ NOAA METAR / OSRM / AWS Location (optional external routing/weather)
```

All browser-to-Vercel traffic is HTTPS-only. Provider API keys (`SUPABASE_SERVICE_ROLE_KEY`, `WATSONX_API_KEY`, `IBM_BOB_API_KEY`, `AWS_LOCATION_API_KEY`) are strictly server-side environment variables and are never exposed to client bundles.

## Access Control & Secret Management

- **Supabase:** Row-Level Security policies are defined in `infra/supabase/migrations/0010_rls_baseline.sql`. Server-side Next.js API routes use the service-role client solely on the server; client bundles have access only to `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
- **Environment Secrets:** Local development uses gitignored `.env.local` files; production secrets are stored in Vercel Project Environment Variables. Neither `.env.local` nor any secret key is tracked in Git.
- **Optional Clerk Auth:** When `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` is configured, Next.js middleware enforces physician authentication and attaches `physicianId` to audit records.

## Webhook Integrity & Outbound Calling Safeguards

- Optional webhook endpoints (`/webhooks/retell` in `services/api`) verify the `Retell-Signature` HMAC-SHA256 header (`RETELL_WEBHOOK_SECRET`) before accepting capacity callbacks.
- Optional outbound facility capacity calls in `packages/voice-agents/src/capacity-cascade.ts` enforce a per-hospital cooldown throttle (`RETELL_THROTTLE_SECONDS`) and record call metadata to `call_log`.

## Graceful Degradation as a Safety Feature

BurnRoute uses multi-tier degradation so a clinician never faces a blank screen during an emergency if an upstream dependency is slow or unreachable:
1. If **IBM Granite (`watsonx.ai` / Bob Inference)** is unconfigured or rate-limited, `@triaggent/clinical-rag` falls back cleanly to deterministic exact-span extractive synthesis while still enforcing all AST math and safety checks.
2. If **Supabase** credentials are unavailable or unreachable, `@triaggent/capability-registry` falls back to the offline Minnesota burn & trauma center registry and returns ranked transfer candidates with clear offline telemetry badges.
3. If **OSRM** ground routing is unavailable, `@triaggent/transport` falls back to Haversine road-factor estimation and labels `routingSource: "Haversine"`.

## Clinical Safety & FDA §3060 Non-Device CDS Positioning

BurnRoute is positioned strictly as **Clinical Decision Support** rather than autonomous medical diagnosis or dispatch authority:
- **Fail-Closed Verification:** Any generated claim lacking a valid verbatim quote span in the indexed clinical corpus—or containing a dosing/contradiction/safety error—is withheld by the Verification Gate (`verifier.ts`) rather than displayed.
- **Weight-Missing Abstention:** If patient weight is omitted or `<= 0`, fluid resuscitation rate calculation abstains (`abstained_missing_weight`) instead of guessing a default adult weight.
- **Explicit Clinician Sign-Off:** Recommendations are presented with source spans, epistemic statement kinds, applicability conditions, and a mandatory sign-off confirmation (`POST /api/triage/signoff`).

## Production Hardening Roadmap (Beyond Prototype Scope)

- **BAA & HIPAA Environment:** Production clinical deployment requires executing a signed Business Associate Agreement (BAA) with cloud/database providers and enabling private VPC isolation + audit log retention policies.
- **Clinical Governance Review:** Formal institutional burn-director sign-off on local hospital order sets (`regional_surge_and_orders`) and scheduled corpus version validation.
- **Mandatory SSO / RBAC:** Enforce institution-level OIDC/SAML authentication for all clinician and admin routes.
