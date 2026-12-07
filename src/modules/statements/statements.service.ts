import { Inject, Injectable } from '@nestjs/common';
import { NotFoundError, TransactionRunner } from '../../common/index.js';
import { assertPeriod, buildStatement, type StatementView } from './domain/statement.js';
import { STATEMENT_ACCOUNT_READER, type StatementAccountReader } from './ports/account.reader.js';
import { MOVEMENT_READER, type MovementReader } from './ports/movement.reader.js';

/**
 * Builds account statements (S9). It only reads: it imports no other domain module, and accounts
 * and movements come through its reader ports (rule B3).
 */
@Injectable()
export class StatementsService {
    constructor(
        @Inject(STATEMENT_ACCOUNT_READER) private readonly accounts: StatementAccountReader,
        @Inject(MOVEMENT_READER) private readonly movements: MovementReader,
        private readonly runner: TransactionRunner,
    ) {}

    /**
     * S9: opening balance, the movements of `[from, to)` and the closing balance. The three
     * reads are one consistent unit, so no movement lands between the opening and the list.
     */
    statement(
        userId: string,
        query: { accountId: string; from: string; to: string },
    ): Promise<StatementView> {
        const from = new Date(query.from);
        const to = new Date(query.to);
        assertPeriod(from, to);
        return this.runner.run(async () => {
            const account = await this.accounts.findAccount(userId, query.accountId);
            if (account === null) {
                throw new NotFoundError(
                    'account_not_found',
                    `Account ${query.accountId} does not exist`,
                );
            }
            const opening = await this.movements.balanceBefore(account.id, from);
            const inPeriod = await this.movements.movementsBetween(account.id, from, to);
            return buildStatement(account, from, to, opening, inPeriod);
        });
    }
}
