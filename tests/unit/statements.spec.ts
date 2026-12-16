import { describe, expect, it } from 'vitest';
import { Money, NotFoundError } from '../../src/common/domain/index.js';
import { assertPeriod } from '../../src/modules/statements/domain/statement.js';
import { StatementsService } from '../../src/modules/statements/statements.service.js';
import { RecordingRunner, USER } from '../support/fake-ports.js';

const QUERY = { accountId: 'card', from: '2026-10-01T00:00:00Z', to: '2026-11-01T00:00:00Z' };
const FROM = new Date(QUERY.from);
const TO = new Date(QUERY.to);

function statements() {
    const runner = new RecordingRunner();
    const service = new StatementsService(
        {
            findAccount: (userId, accountId) => {
                runner.record(`findAccount ${userId} ${accountId}`);
                return Promise.resolve(
                    accountId === 'card' ? { id: 'card', currency: 'UAH' } : null,
                );
            },
        },
        {
            balanceBefore: (accountId, at) => {
                runner.record(`balanceBefore ${accountId} ${at.toISOString()}`);
                return Promise.resolve(Money.of(100n, 'UAH'));
            },
            movementsBetween: (accountId, from, to) => {
                runner.record(`movements ${accountId} ${from.toISOString()} ${to.toISOString()}`);
                return Promise.resolve([
                    {
                        source: 'transaction' as const,
                        sourceId: 't1',
                        occurredAt: new Date('2026-10-05T00:00:00Z'),
                        amount: Money.of(-30n, 'UAH'),
                    },
                ]);
            },
        },
        runner,
    );
    return { service, runner };
}

describe('T3-AC-6 statements', () => {
    it('accepts an empty period and refuses one that ends before it starts', () => {
        expect(() => {
            assertPeriod(FROM, FROM);
        }).not.toThrow();
        expect(() => {
            assertPeriod(TO, FROM);
        }).toThrow(expect.objectContaining({ code: 'invalid_period' }) as Error);
    });

    it('reads the account, the opening and the movements of the period in one transaction', async () => {
        const { service, runner } = statements();

        const statement = await service.statement(USER, QUERY);

        expect(runner.calls).toEqual([
            'findAccount user-1 card in transaction',
            'balanceBefore card 2026-10-01T00:00:00.000Z in transaction',
            'movements card 2026-10-01T00:00:00.000Z 2026-11-01T00:00:00.000Z in transaction',
        ]);
        expect(statement.opening.amountMinor).toBe('100');
        expect(statement.closing.amountMinor).toBe('70');
    });

    it('refuses a period that ends before it starts, before it reads anything', () => {
        const { service, runner } = statements();

        expect(() => service.statement(USER, { ...QUERY, from: QUERY.to, to: QUERY.from })).toThrow(
            expect.objectContaining({ code: 'invalid_period' }) as Error,
        );
        expect(runner.calls).toEqual([]);
    });

    it('refuses an account that is not of the user', async () => {
        const { service } = statements();

        const failure = service.statement(USER, { ...QUERY, accountId: 'none' });

        await expect(failure).rejects.toThrow(NotFoundError);
        await expect(failure).rejects.toMatchObject({ code: 'account_not_found' });
    });
});
