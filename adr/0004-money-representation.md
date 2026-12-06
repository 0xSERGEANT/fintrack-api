---
status: accepted
date: 2026-10-18
---

# 0004 Money representation

## Context and Problem Statement

Every amount in fintrack-api is money: transactions, transfers, budget limits, balances and
statement totals ([spec, Data and relations](../docs/%231/spec.md)). Sums must be exact, a statement
must add up to the cent, and amounts of different currencies must never be added together.

## Decision Drivers

- Exact arithmetic: no rounding error in sums and comparisons.
- The type should make a fractional amount impossible, not just a runtime check.
- Range well beyond any personal balance.
- A straightforward mapping to PostgreSQL in task #2 and to JSON in the API.
- No currency mixing: adding two currencies is an error.

## Considered Options

1. bigint minor units - an integer number of minor units as `bigint`, with its currency.
2. number minor units - the same integer kept in a JavaScript `number`.
3. Decimal - a decimal library value (decimal.js or big.js) in major units.

## Decision Outcome

Chosen option: "bigint minor units", because integer arithmetic on `bigint` is exact by
construction, the type rejects fractions and mixing with `number`, and it maps directly to
PostgreSQL `BIGINT`.

## Consequences

- Good, because `0.1 + 0.2`-style errors cannot happen: there are no fractions to round.
- Good, because TypeScript refuses `bigint + number`, so a stray float cannot slip into a sum.
- Good, because `Money` keeps amount and currency together and refuses operations across
  currencies.
- Bad, because JSON has no `bigint`: amounts cross the HTTP boundary as strings of minor units, so
  every DTO parses and validates them, and clients get strings, not numbers.
- Bad, because `JSON.stringify` throws on a `bigint`, so serialization must go through `Money`.
- Bad, because the API speaks minor units; showing `12.34` needs the currency's exponent, which
  the domain does not hold in task #1.

Pros and cons of the rejected options:

- number minor units: good, because it is native to JSON and fast; bad, because nothing in the type
  stops a fraction, and results above `Number.MAX_SAFE_INTEGER` silently lose precision.
- Decimal: good, because it handles fractions and percentages exactly; bad, because it adds a
  dependency and invites fractional minor units, and it still serializes as a string.

## Confirmation

Unit tests of `Money` cover bounds, currency mismatch and serialization, and run in `make verify`;
`no-explicit-any` and strict TypeScript keep amounts typed.
