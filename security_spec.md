# Security Specification — Mutaba'ah Liburan Santri Pesantren Khairukum Bekasi

## 1. Data Invariants
1. **Ustaz Authority**: Only verified Ustaz/Admin accounts (`akunkhairukum@gmail.com` with `email_verified == true`, or listed in `/admins/{uid}` or `/ustazAccess/{email}`) can create, edit, delete `/santri`, `/birthDateIndex`, or `/murajaahTargets`, or list all santri and all daily reports.
2. **Guardian Verification Binding**: A Wali Santri can only bind `/guardianBindings/{uid}` to a `santriId` if `uid == request.auth.uid`, `email_verified == true`, and `santriId` exists inside `/birthDateIndex/{birthDate}.santriIds` for the exact `birthDate` provided.
3. **No Directory Scraping**: `/birthDateIndex` allows `get` only (never `list`). `/santri` allows `list` only for Ustaz (`get` allowed for bound guardian).
4. **Parent-Scoped Mutaba'ah Logs & Targets**: A Wali Santri can only read/list `/murajaahTargets` and read/list/create/update `/mutabaahLogs` where `santriId` matches their active `/guardianBindings/{request.auth.uid}.santriId`.
5. **Temporal & Structural Integrity**: All `createdAt`/`updatedAt` timestamps must equal `request.time`. All strings have strict `.size()` bounds, IDs match `^[a-zA-Z0-9_\-]+$`, and updates use `affectedKeys().hasOnly(...)` with immutable `santriId`, `date`, and `createdAt`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read on `/santri`**: Anonymous/unauthenticated `getDoc` or `getDocs` on `/santri` -> `PERMISSION_DENIED`.
2. **Directory Scraping via `list` on `/birthDateIndex`**: Signed-in guardian calls `getDocs(collection(db, 'birthDateIndex'))` -> `PERMISSION_DENIED`.
3. **Spoofed Guardian Binding (Wrong BirthDate)**: Guardian writes `/guardianBindings/{uid}` with `santriId: "snt_1"` and `birthDate: "2000-01-01"` when `snt_1` is not in `birthDateIndex/2000-01-01` -> `PERMISSION_DENIED`.
4. **Cross-Account Binding Hijack**: Guardian A tries to write `/guardianBindings/{guardianB_uid}` -> `PERMISSION_DENIED`.
5. **Unbound Mutaba'ah Write**: Guardian A bound to `snt_1` tries to create `/mutabaahLogs/snt_2__2026-12-17` -> `PERMISSION_DENIED`.
6. **Shadow Field Injection ("Ghost Field")**: Guardian creates `/mutabaahLogs/snt_1__2026-12-17` with extra field `isAdmin: true` -> `PERMISSION_DENIED`.
7. **Unverified Email Spoof**: Signed-in user with `email: "akunkhairukum@gmail.com"` and `email_verified: false` tries to create `/santri/snt_99` -> `PERMISSION_DENIED`.
8. **Self-Assigned Admin Escalation**: Regular guardian writes `/admins/{uid}` -> `PERMISSION_DENIED`.
9. **Client Timestamp Forgery**: Guardian writes `/mutabaahLogs/snt_1__2026-12-17` with backdated `createdAt` instead of `request.time` -> `PERMISSION_DENIED`.
10. **Invalid Prayer Enum Poisoning**: Guardian writes `sholat.subuh: "tidur"` instead of `berjamaah | sendiri | uzur | belum` -> `PERMISSION_DENIED`.
11. **1MB Resource Exhaustion String**: Guardian writes 10,000-char `catatanWali` or invalid long `logId` -> `PERMISSION_DENIED`.
12. **Immutable Field Mutation on Update**: Guardian updates `/mutabaahLogs/snt_1__2026-12-17` attempting to mutate `santriId`, `date`, or `createdAt` -> `PERMISSION_DENIED`.
