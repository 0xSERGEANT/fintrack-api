import { Inject, Injectable } from '@nestjs/common';
import {
    IdempotencyStore,
    type Page,
    type PageQuery,
    pageRequestOf,
    replayOrRun,
    type Reply,
    requestHash,
    TransactionRunner,
} from '../../common/index.js';
import { AccountsService } from '../accounts/index.js';
import { CategoriesService } from '../categories/index.js';
import {
    newTransaction,
    type RecordTransactionInput,
    toTransactionView,
    type TransactionView,
} from './domain/transaction.js';
import {
    TRANSACTION_REPOSITORY,
    type TransactionFilter,
    type TransactionRepository,
} from './ports/transaction.repository.js';

/**
 * Records income and expenses (S6): an account must be active and a category gives the kind. It
 * knows nothing about transfers (rule B4).
 */
@Injectable()
export class TransactionsService {
    constructor(
        private readonly accounts: AccountsService,
        private readonly categories: CategoriesService,
        @Inject(TRANSACTION_REPOSITORY) private readonly transactions: TransactionRepository,
        private readonly idempotency: IdempotencyStore,
        private readonly runner: TransactionRunner,
    ) {}

    /** S6: the user's transactions, newest first, a page at a time. */
    async list(
        userId: string,
        query: PageQuery & TransactionFilter,
    ): Promise<Page<TransactionView>> {
        const page = await this.transactions.list(
            userId,
            { accountId: query.accountId },
            pageRequestOf(query, ['timestamp', 'id']),
        );
        return { items: page.items.map(toTransactionView), nextCursor: page.nextCursor };
    }

    /**
     * S6: checks and insert are one unit, together with the idempotency key when there is one
     * (ADR 0010). The account is checked before the category.
     */
    record(
        userId: string,
        input: RecordTransactionInput,
        idempotencyKey: string | undefined,
    ): Promise<Reply<TransactionView>> {
        const hash = requestHash('POST /transactions', input);
        return this.runner.run(() =>
            replayOrRun(this.idempotency, idempotencyKey, hash, async () => {
                const account = await this.accounts.requireActive(userId, input.accountId);
                const category = await this.categories.require(userId, input.categoryId);
                const transaction = newTransaction(account, input);
                const change = transaction.amount.amountMinor;
                await this.accounts.requireRoom(
                    account,
                    category.kind === 'income' ? change : -change,
                );
                await this.transactions.add(transaction);
                return toTransactionView(transaction);
            }),
        );
    }
}
