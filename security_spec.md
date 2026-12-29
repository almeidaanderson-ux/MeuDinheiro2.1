# Security Specification — Meu Dinheiro 2.1

## 1. Data Invariants
- Every read and write requires a signed-in user with `request.auth.token.email_verified == true`.
- Bootstrapped administrator identity (`almeidaandersoninfprof@gmail.com`) is trusted only when `email_verified == true`. Additional admins require an explicit `/admins/{userId}` document created by an existing admin.
- `/users/{userId}` contains PII (`email`, `displayName`) and is readable/writable strictly by `userId == request.auth.uid` or verified `isAdmin()`.
- `/budgets/{userId}` belongs strictly to `ownerId == request.auth.uid` (and readable by verified `isAdmin()`), with bounded arrays (`expenses.size() <= 10`) and immutable `ownerId`.
- `/access_permissions/{permissionId}` can only be created, updated, listed globally, or deleted by `isAdmin()`. Non-admin users can only `get` or `list` records whose `email` matches `request.auth.token.email`.
- `/app_settings/commercial` stores non-sensitive commercial config (Kiwify checkout links and license enforcement toggle). Only `settingId == 'commercial'` is readable publicly via `get`; `list` and `delete` are denied; `create`/`update` require verified `isAdmin()`, strict key checks, string bounds (`<= 300`), and `updatedAt == request.time`.
- Every create and update enforces strict `hasAll`/`hasOnly` keys, string `.size()` bounds, `isValidId()` regex validation (`^[a-zA-Z0-9_\\-]+$`), and server timestamp equality (`request.time`).

## 2. Dirty Dozen Payloads (Must All Be Denied)
1. Unauthenticated read on `/budgets/user1` -> `PERMISSION_DENIED`
2. Unverified email user (`email_verified: false`) pretending to be admin email `almeidaandersoninfprof@gmail.com` -> `PERMISSION_DENIED`
3. Non-admin user creating `/access_permissions/perm1` (self-assigning `role: "admin"`) -> `PERMISSION_DENIED`
4. Non-admin user listing `/access_permissions` without filtering to own `email` -> `PERMISSION_DENIED`
5. Non-admin user reading `/users/otherUserUid` (PII leak attempt) -> `PERMISSION_DENIED`
6. Non-admin user creating `/admins/myUid` (privilege escalation) -> `PERMISSION_DENIED`
7. Shadow field injection on `/users/{uid}` (`isAdmin: true` or `role: "admin"`) -> `PERMISSION_DENIED`
8. Identity spoofing on `/budgets/{uid}` (`ownerId: "victimUid"`) -> `PERMISSION_DENIED`
9. Client timestamp forgery (`createdAt` or `updatedAt` != `request.time`) -> `PERMISSION_DENIED`
10. Resource poisoning via oversized document ID (`permissionId` > 128 chars or invalid chars) -> `PERMISSION_DENIED`
11. Resource poisoning via oversized string (`notes` > 240 chars or `expenses` > 10 items) -> `PERMISSION_DENIED`
12. Value poisoning during update (`selectedYears: "invalid"` or mutating immutable `createdBy`/`createdAt`) -> `PERMISSION_DENIED`
13. Non-admin mutating `/app_settings/commercial` (hijacking Kiwify checkout links or disabling license check) -> `PERMISSION_DENIED`
