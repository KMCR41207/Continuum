# F04: migration 022 rollout — owner review required

Phase 2 preparation only. No hosted SQL or frontend deployment has occurred.

The separate F06 erasure control also adds migration 023. Review it independently on disposable staging before exposing that control; it grants only authenticated owner-confirmed erasure of an unshared workspace, not an agent deletion tool. Apply required reviewed database changes before the frontend. This document does not authorize either hosted execution.

Order is **database migration first, frontend second**. New frontend requires `schema_version:20`, `sync_schema_version:21`, `compatible:true`. Schema 20 remains the older RPC contract version; the separate sync capability marker prevents old databases from being accepted silently.

SQL: `supabase/migrations/202610310022_sync_storage_compatibility.sql`.
It replaces only the compatibility function. Existing content, tables, RLS policies and role grants are preserved. Never replay all migrations against an existing database.

## Disposable Supabase acceptance plan (NOT executed hosted)

1. Use a new disposable free Supabase project and separate test accounts. Keep credentials outside Git and test output. Export the existing compatibility function definition/grants for recovery before altering an existing staging schema.
2. Fresh path: apply reviewed migrations 001–021 in order, then 022. Existing schema-20 path: inspect whether 021 objects already exist; if absent, apply the reviewed missing 021 upgrade before 022. If objects partly exist, reconcile individually rather than reapplying 021. A version-20 marker alone is insufficient evidence.
3. Sign in as the disposable database user through its ordinary authenticated client and call `personal_storage_status`. Expect compatible=true, sync_schema_version=21, empty missing_rpcs/missing_columns/unsafe_tables. SQL Editor without an auth user must receive Authentication required; anon must lack execute.
4. On a separate disposable pre-021 snapshot, the old status RPC lacks the sync marker, so the new frontend must refuse connection even if its old compatible flag is true. With the new 022 function but missing 021 objects it must report compatible=false. Do not remove objects in a shared or real database to test this.
5. On disposable copies, independently remove the sync RPC, either table or the bigint/non-null revision column, and disable either table's RLS. Each status check must reject. Restore the copy between cases.
6. Verify member/outsider denial, scoped sync RPC access, start/publish/read/end and idempotency. Confirm the original content count and authorization behavior are unchanged. Use independent connections for native PostgreSQL concurrency; PGlite is not evidence of that test.
7. Only after authenticated API checks pass, deploy the frontend separately with owner approval. Older frontend still accepts compatible schema 20; the additive sync field permits the migration-first window. Existing users must upgrade their own database before using the new frontend.

## Recovery

022 is transactional. A SQL failure before commit rolls back. After commit, restore the previously exported function definition and grants only after review; do not remove user content or 021 tables. Prefer rolling back the frontend to the prior build while investigating. A later database upgrade must never require dropping user data.

## Executed local evidence

`tests/unit/sync-compatibility.test.ts` failed before the fix (missing sync RPC still accepted) and passes after 022. It checks the complete schema, each missing sync prerequisite/RLS enforcement and a pre-021 shape in disposable PGlite. `tests/unit/personal-schema.test.ts` also passes, retaining authentication and anon-denial assertions. Browser fixtures intentionally advertise the new sync marker. The disposable Supabase plan above remains unverified pending owner-authorized staging execution.
