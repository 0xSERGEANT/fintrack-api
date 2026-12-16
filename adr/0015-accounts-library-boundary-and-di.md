---
status: accepted
date: 2026-12-16
---

# 0015 Accounts library boundary and DI

## Context and Problem Statement

The baseline makes `accounts` the most exposed module
([spec, Bottleneck and module](../docs/%235/spec.md)). #5 moves it into `packages/accounts`, which
may know nothing of NestJS, Prisma or `src/`. This decides what crosses that boundary and who builds
the dependencies.

## Decision Drivers

- The library knows no implementation of its ports.
- As little code as possible.
- Tests with fakes, without a database or a framework.
- A typed public contract.
- Easy to wire into NestJS.

## Considered Options

1. Framework-free core, ports passed in - a factory takes the ports; a thin Nest module in the
   application calls it.
2. Dynamic Nest module in the library - `AccountsModule.forRoot({ ... })` registers the providers.
3. DI container in the library - tsyringe or inversify resolves the ports.
4. Stay in `src/` - no package, stricter dependency-cruiser rules.

## Decision Outcome

Chosen option: "Framework-free core, ports passed in", because the library then depends on nothing
it is given, a test passes fakes as plain arguments, and the compiler checks the contract.

The boundary:

- In the package: the account domain, the use cases of accounts, the ports they need (account
  repository, balance reader, transaction runner) and the types of their contract (money, domain
  errors, page). One entry, `index.ts`, exports the ports, the result types and the factory.
- In the application: the Prisma and memory adapters, the controller and its schemas, the Nest
  tokens and the wiring. `src/common/domain` re-exports money, errors and page from the package, so
  other modules import them as before.

## Consequences

- Good, because a missing or wrong dependency is a type error, not a failure at start.
- Good, because the tests of the library need no container and no database.
- Bad, because the application keeps a hand-written factory provider that lists every dependency.
- Bad, because money and errors move too: every module now depends on the package for them, so it
  holds more than accounts.
- Bad, because the service loses its decorators; what Nest would attach to it is set up from
  outside.
- Bad, because a workspace package has to be built before the application is type-checked or run.

Pros and cons of the rejected options:

- Dynamic Nest module: good, because wiring is one import; bad, because the library depends on
  NestJS and its tests need the testing module.
- DI container: good, because it resolves long graphs by itself; bad, because it is a new
  dependency for three ports, and a missing one shows only at run time.
- Stay in `src/`: good, because there is no build and no workspace; bad, because nothing forces a
  public contract, and the task asks for a library.

## Confirmation

The criteria of the [spec](../docs/%235/spec.md): T5-AC-6, dependency-cruiser rules that forbid the
package to import `src/`, Prisma, a database driver or an app module, and the application to import
anything but its entry (`make deps`, each rule broken on purpose by `make deps-demo`); T5-AC-7, the
unit tests of the library with fake dependencies, run by `make verify`.
