---
name: clean-arch-endpoint
description: >-
  Scaffolds and validates new backend API endpoints, services, DTOs, and
  frontend Zustand/Axios integrations strictly adhering to ApexTrade's 5-layer
  Clean Architecture. Use this skill when adding new features, controllers,
  domain entities, or verifying architectural layer boundaries.
---

# Clean Architecture Feature & Endpoint Skill (`clean-arch-endpoint`)

Follow this strict layer-by-layer sequence whenever adding or extending features in `ApexTrade`.

## Step 1: Respect the Dependency Direction

1. **`Exchange.Domain`** — Add or extend domain entities/enums. Must remain 100% pure C# (no EF Core, no ASP.NET, no JSON attributes).
2. **`Exchange.Application`** — Declare request/response `record` DTOs under `DTOs/` and add methods returning `Task<Result<T>>` to the relevant service interface in `Interfaces/`.
3. **`Exchange.Infrastructure`** —
   * If adding columns/tables, update `database/init_db.sql` (`snake_case`, `NUMERIC(28,10)`) and configure explicit `ToTable` / `HasColumnName` mappings in `EntityConfigurations.cs`.
   * Implement business logic inside `Services/`, returning `Result<T>.Failure("Понятное сообщение на русском", statusCode)` instead of throwing exceptions for business rule violations.
   * Register any new service in `Program.cs` (use `AddScoped` for EF-backed services; `AddSingleton` ONLY for services consumed directly by `BackgroundService` singletons without creating a scope).
4. **`Exchange.API`** — Add thin controller actions in `Controllers/` using `[Authorize]` (where user-specific) and map `Result<T>` via `StatusCode(result.StatusCode, ...)`. Never inject `AppDbContext` directly into a Controller.
5. **`frontend/`** — Add TypeScript interfaces in `src/types/index.ts`, typed Axios methods in `src/api/client.ts` (`endpoints`), and state actions in `src/store/`.

Read [layer_contracts.md](./references/layer_contracts.md) for exact code templates.

## Step 2: Run Clean Architecture & Full-Stack Build Verification

After implementing changes, run the architecture verifier from the `Exchange/` root:

* Script: [verify_architecture.ps1](./scripts/verify_architecture.ps1)
* Command:
  ```powershell
  powershell -ExecutionPolicy Bypass -File .\.agents\skills\clean-arch-endpoint\scripts\verify_architecture.ps1
  ```

This validates `.csproj` layer references, ensures zero `AppDbContext` leaks in `Exchange.API/Controllers`, compiles `.NET 8` (`0 warnings / 0 errors`), and type-checks the React/TypeScript frontend (`tsc --noEmit`).
