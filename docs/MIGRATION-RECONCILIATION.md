# Migration recovery — 3 December 2026

The repository previously ended at migration 010 even though the older deployed backend exposed later RPCs. Original SQL was recovered from the existing local `continuum mani` checkout, rather than recreating authorization rules from RPC names.

Existing migrations 001–010 are unchanged. In particular, the stronger current extraction/evidence authorization checks are retained. The recovered migrations are numbered after that existing history:

| Current migration | Recovered original |
| --- | --- |
| 011 owner handoffs | 010 owner handoffs |
| 012 extraction hardening | 011 extraction hardening |
| 013 activity | 012 activity |
| 014 chat links | 013 final code-based chat links |
| 015 file capture | 014 file capture |
| 016 history scope | 015 history scope |
| 017 devices | 016 devices |
| 018 chat capture upsert | 017 chat capture upsert |
| 019 extraction requeue | 018 extraction requeue |

The obsolete prototype chat-link migration was not recovered. Its destructive cleanup statements were also removed from the final chat-link migration because the current migration lineage never created that prototype. Migration 017 additionally binds device heartbeat updates to the authenticated connection, with a regression proving another connection cannot update that device.

New migration 020 adds the member-authorized dashboard `list_links` wrapper and a compatibility probe checking required RPC signatures, table RLS and policy presence. The browser setup requires version 20 and a successful compatibility result. A version number alone is no longer accepted as proof of compatibility. This probe checks presence, not the correctness of every deployed policy or function body; permission behavior is covered separately in the regression suite.

## Fresh personal projects

Download the complete personal schema from Storage Setup and apply it to a new, empty Supabase project. Keep RLS enabled. Create/sign into a Supabase Auth account in that personal project, then connect using its project URL and publishable/anon key. Never put a service-role key in browser setup. The complete migration chain installs and passes authentication, role, relay, capture and compatibility tests in local PostgreSQL-compatible PGlite.

## Existing projects

Do not replay the fresh-project SQL bundle over an existing database. Compare its migration ledger and deployed definitions against the recovered sources first: older deployments may already contain these objects under their original numbers. Back up the project and establish the matching baseline before applying only missing changes. Renumbering a recovered source file does not make its CREATE statements safe to repeat over existing tables.

No recovered migration has been applied to a hosted project in this verification pass. Access to the personal project's SQL definitions/ledger is still required to reconcile that project's baseline. Live lifecycle tests against the existing central backend do not establish personal-project migration compatibility.
