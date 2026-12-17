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
import {
    assertDistinctAccounts,
    type CreateTransferInput,
    newTransfer,
    toTransferView,
    type TransferView,
} from './domain/transfer.js';
import { TRANSFER_REPOSITORY, type TransferRepository } from './ports/transfer.repository.js';

/**
 * Moves money between two own accounts (S7). The only module that changes two accounts at once;
 * no other domain module imports it (rule B4).
 */
@Injectable()
export class TransfersService {
    constructor(
        private readonly accounts: AccountsService,
        @Inject(TRANSFER_REPOSITORY) private readonly transfers: TransferRepository,
        private readonly idempotency: IdempotencyStore,
        private readonly runner: TransactionRunner,
    ) {}

    /** S7: the user's transfers, newest first, a page at a time. */
    async list(userId: string, query: PageQuery): Promise<Page<TransferView>> {
        const page = await this.transfers.list(userId, pageRequestOf(query, ['timestamp', 'id']));
        return { items: page.items.map(toTransferView), nextCursor: page.nextCursor };
    }

    /**
     * S7: both accounts are checked and one transfer inserted as one unit, together with the
     * idempotency key when there is one (ADR 0010). One insert moves both balances (ADR 0016).
     */
    create(
        userId: string,
        input: CreateTransferInput,
        idempotencyKey: string | undefined,
    ): Promise<Reply<TransferView>> {
        assertDistinctAccounts(input);
        const request = {
            key: idempotencyKey,
            hash: requestHash('POST /transfers', input),
            accounts: [input.fromAccountId, input.toAccountId],
        };
        return replayOrRun(this.idempotency, this.runner, request, async () => {
            const from = await this.accounts.requireActive(userId, input.fromAccountId);
            const to = await this.accounts.requireActive(userId, input.toAccountId);
            const transfer = newTransfer(from, to, input);
            await this.accounts.requireRoom(from, -transfer.amount.amountMinor);
            await this.accounts.requireRoom(to, transfer.amount.amountMinor);
            await this.transfers.add(transfer);
            return toTransferView(transfer);
        });
    }
}
