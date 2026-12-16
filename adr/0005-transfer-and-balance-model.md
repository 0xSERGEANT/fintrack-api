---
status: superseded by 0016
date: 2026-10-18
---

# 0005 Transfer and balance model

## Context and Problem Statement

A transfer moves money between two own accounts, and every account has a balance
([spec, Data updates by scenario](../docs/%231/spec.md)). Two questions are decided together, because
each answer constrains the other: how a transfer is recorded, and whether a balance is stored or
derived from movements.

## Decision Drivers

- Rule B4: only `transfers` changes two accounts, and `transactions` does not know about it.
- A transfer is not an expense, so monthly budgets must not count it.
- Recording a transfer must be atomic: both accounts change, or neither does.
- A statement must add up exactly: opening balance plus movements equals closing balance.
- As little model as a single-user API needs.

## Considered Options

1. Transfer entity, derived balance - a transfer is one row with source, target and amount;
   balances are sums of movements.
2. Two transactions - a transfer is a linked expense on one account and income on the other.
3. Double-entry ledger - every movement is a set of postings whose debits and credits balance.
4. Stored balance - a balance column per account, updated with every movement.

## Decision Outcome

Chosen option: "Transfer entity, derived balance", because one insert records a whole transfer
atomically, budgets and `transactions` never see transfers, and a balance derived from movements
cannot disagree with them.

## Consequences

- Good, because a transfer is a single insert: there is no second write to forget or to fail.
- Good, because budgets sum expense transactions only, and transfers are not transactions.
- Good, because a statement's closing balance and the account balance come from the same
  movements, so they cannot drift apart.
- Bad, because a balance is a sum over the whole history, so reading it gets slower as history
  grows; task #5 may need snapshots or an index.
- Bad, because movements live in two tables, so every reader (accounts, statements) combines
  transactions and transfers.
- Bad, because there is no general ledger: a transfer with a fee, or a split across accounts, needs
  extra transactions.

Pros and cons of the rejected options:

- Two transactions: good, because all movements are in one table; bad, because budgets must filter
  transfers out, `transactions` must know about them (against B4), and two inserts need their own
  transaction.
- Double-entry ledger: good, because it always balances and models any operation; bad, because it
  is far more model than a single-user API needs.
- Stored balance: good, because reading a balance is one lookup; bad, because every movement writes
  twice, and the stored value can drift from the movements.

## Confirmation

Rule B4 in dependency-cruiser fails `make verify` if any domain module imports `transfers`. The
statement invariant is a test of `statements` once it has behaviour in task #2.
