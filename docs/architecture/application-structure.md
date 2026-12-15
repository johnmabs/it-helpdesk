# Application Structure

## 1. Purpose

This document defines the reference application architecture for IT Helpdesk.

The application follows a feature-based architecture combined with a layered server-side architecture.

Its purpose is to:

- Maintain clear separation of responsibilities.
- Limit coupling between application modules.
- Enforce server-side security boundaries.
- Improve testability and maintainability.
- Support progressive evolution without unnecessary complexity.

## 2. Reference Structure

```text
src/
├── app/
├── components/
│   ├── layout/
│   └── ui/
├── features/
│   └── <feature-name>/
├── lib/
│   ├── constants/
│   ├── db/
│   └── utils/
├── server/
│   ├── repositories/
│   ├── services/
│   ├── use-cases/
│   └── workers/
└── types/
```

The `e2e/`, `prisma/`, configuration files, and project documentation remain outside `src/`.

Directories and modules are created only when justified by concrete implementation needs.

## 3. Directory Responsibilities

### `app/`

Contains Next.js application entry points, including:

- Routes and pages.
- Route layouts.
- Route Handlers.
- Application screen composition.

Application entry points delegate business operations to application use cases.

They must not implement persistence operations or business workflows directly.

### `features/`

Contains functionality-specific presentation modules and supporting logic.

The main application features are:

- `auth`
- `tickets`
- `users`
- `categories`
- `dashboard`

A feature may contain the following directories when justified:

- `components/`: feature-specific UI components.
- `hooks/`: feature-specific React hooks.
- `schemas/`: feature-specific validation schemas.
- `types/`: feature-specific types.
- `utils/`: feature-specific utilities.
- `public.ts`: explicit public interface.

No fixed internal directory structure is imposed on every feature.

Server-side persistence and application workflows belong to their respective server-side layers.

Features must not directly import another feature's internal implementation.

### `components/ui/`

Contains generic and reusable UI primitives.

These components must remain independent of business features and server-side application services.

### `components/layout/`

Contains reusable application layout components, including navigation, headers, sidebars, and structural elements.

Layout components must remain independent of feature implementation details and server-side application services.

### `server/repositories/`

Contains application repositories responsible for data access and persistence.

Repositories:

- Encapsulate database queries and mutations.
- Use the shared database infrastructure.
- Expose explicit persistence contracts.
- Translate identifiable persistence errors.
- Support transaction-scoped database clients when required.
- Return only the data required by their consumers.

Repositories must not orchestrate business workflows or depend on services, use cases, or workers.

### `server/services/`

Contains server-side business logic and technical capabilities that operate independently of repositories.

Examples include:

- Password hashing.
- Session token generation and validation.
- Attachment validation.
- Archive inspection.
- File storage operations.

Services:

- Encapsulate focused and reusable responsibilities.
- Remain independent of repositories and database infrastructure.
- Must not depend on application use cases or workers.
- Must not depend on presentation modules.

Technical services may interact with external infrastructure when required by their responsibilities.

### `server/use-cases/`

Contains application workflows that implement business operations.

Use cases:

- Coordinate repositories and services.
- Enforce business rules applicable to the operation.
- Enforce server-side authorization.
- Coordinate transactional operations when required.
- Define application-level execution sequences.
- Return application results without exposing unnecessary persistence details.

Use cases must not implement database queries directly or depend on presentation modules.

### `server/workers/`

Contains background processing components and asynchronous application workflows.

Workers:

- Coordinate repositories and services.
- Execute background operations.
- Manage retries and processing failures when applicable.
- Remain independent of presentation modules and application use cases.

Workers must not access database infrastructure directly.

### `lib/`

Contains shared technical modules that are not owned by a specific business feature.

- `db/`: shared Prisma client and database infrastructure.
- `utils/`: generic utilities independent of business domains.
- `constants/`: constants genuinely shared across the application.

Additional shared modules may be introduced when their responsibilities are clearly established.

### `types/`

Contains globally shared types.

Types specific to a repository, service, use case, worker, or feature should remain close to their owning module unless sharing is justified.

## 4. Architectural Dependency Rules

### 4.1. Server-side Dependencies

```text
Application entry points
           |
           v
       Use cases
        /     \
       v       v
   Services  Repositories
                  |
                  v
          DB Infrastructure


        Workers
        /     \
       v       v
   Services  Repositories
```

The following table defines the allowed dependencies between the main server-side layers.

| Source            | Use cases | Services | Repositories | Workers | DB infrastructure |
| ----------------- | --------- | -------- | ------------ | ------- | ----------------- |
| App               | Allowed   | Denied   | Denied       | Denied  | Denied            |
| Use cases         | —         | Allowed  | Allowed      | Denied  | Denied            |
| Services          | Denied    | —        | Denied       | Denied  | Denied            |
| Repositories      | Denied    | Denied   | —            | Denied  | Allowed           |
| Workers           | Denied    | Allowed  | Allowed      | —       | Denied            |
| DB infrastructure | Denied    | Denied   | Denied       | Denied  | —                 |

Dependencies within the same layer and dependencies on shared modules are not represented in this table.

Transaction coordination must preserve repository ownership of database operations.

### 4.2. Presentation and Feature Dependencies

- Application entry points may consume feature public interfaces.
- Application entry points may delegate business operations to application use cases.
- Features must not directly import another feature's internal implementation.
- Cross-feature imports must use explicit public interfaces exposed through `public.ts`.
- Features may consume shared presentation and utility modules.
- Generic UI components must remain independent of business features.
- Shared layout components must remain independent of feature implementation details.
- Presentation modules must not access repositories or database infrastructure directly.

Feature-to-use-case integration boundaries will be defined when the corresponding server-side entry points are implemented.

### 4.3. Shared Dependencies

Shared modules must not depend on business features or server-side application layers.

Shared code must be extracted only when its shared responsibility is clear.

Avoid introducing generic abstractions before a concrete need exists.

### 4.4. Architectural Enforcement

Architectural boundaries are enforced where applicable by ESLint using `eslint-plugin-boundaries`.

Dependencies between declared architectural elements are denied by default unless explicitly allowed.

Changes to dependency rules must be intentional, justified, and reflected in this document.

## 5. Server and Client Boundaries

- Server Components are the default.
- Client Components are used only when browser-side interactivity requires them.
- Database access, server-side services, application use cases, and workers must remain on the server.
- Server-only modules should import `server-only` where appropriate.
- Prisma must never be imported into client-side code.
- Server Actions and Route Handlers are application entry points, not substitutes for application use cases.
- Inputs received from clients or external systems must be validated on the server.
- Sensitive data and internal persistence details must not be exposed to the client.
- Authorization must be enforced on the server for every protected operation.

## 6. Testing Organization

- Unit and component tests remain adjacent to the code under test.
- Test files use `*.test.ts` or `*.test.tsx`.
- Repository integration tests use an isolated PostgreSQL test database.
- End-to-end tests remain in the root `e2e/` directory.
- Tests follow the ownership of the module or feature they validate.
- Tests prioritize observable behavior, business requirements, and security boundaries.

## 7. TypeScript Imports

The `@/*` alias maps to `src/*`.

Imports should use this alias when it improves clarity and avoids unnecessary relative traversal.

Generated Prisma types may be used by server-side modules where required.

Database operations remain encapsulated within repositories.

## 8. Architectural Principles

The following principles guide architectural decisions:

1. **Persistence isolation:** repositories encapsulate database operations.
2. **Service independence:** services remain independent of repositories.
3. **Use case orchestration:** use cases coordinate business operations.
4. **Worker isolation:** workers coordinate background operations.
5. **Server-side authorization:** protected operations enforce authorization on the server.
6. **Feature encapsulation:** features expose explicit public interfaces when required.
7. **Progressive architecture:** new abstractions and directories require concrete justification.
8. **Architectural enforcement:** dependency boundaries are enforced through automated tooling where applicable.

## 9. Evolution

This document is the architectural reference for IT Helpdesk.

Changes to the application structure, layer responsibilities, or dependency rules must be intentional and validated before implementation.

The implementation, ESLint configuration, and project engineering guidelines must remain consistent with this document.

Avoid architectural changes that introduce complexity without addressing a concrete requirement.
