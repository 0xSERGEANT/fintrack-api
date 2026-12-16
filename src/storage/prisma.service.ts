import { AsyncLocalStorage } from 'node:async_hooks';
import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { APP_CONFIG, type AppConfig } from '../common/index.js';
import { logged, operationName, TRANSACTION } from './database-log.js';
import { Prisma, PrismaClient } from './generated/client.js';
import { SqlCounter } from './sql-counter.js';

/** How long after the server's statement timeout the client stops waiting for a silent server. */
const CLIENT_GRACE_MS = 500;

/** What a postgres adapter queries with: the transaction of the running use case, or the pool. */
export type Db = PrismaClient | Prisma.TransactionClient;

/**
 * The one Prisma client of the application (ADR 0009) and the transaction that is open around the
 * running use case (ADR 0010). Adapters take no transaction argument: they ask for `db`, which is
 * the transaction kept in an AsyncLocalStorage while the runner is inside one. The connection is
 * opened on the first query and the pool reconnects when the database comes back, so a restored
 * database needs no restart of the application.
 */
@Injectable()
export class PrismaService implements OnModuleDestroy {
    private readonly client: PrismaClient;
    private readonly open = new AsyncLocalStorage<Prisma.TransactionClient>();

    constructor(@Inject(APP_CONFIG) config: AppConfig, counter: SqlCounter) {
        const database = config.database;
        if (database === null) {
            throw new Error('PrismaService needs STORAGE=postgres and a DATABASE_URL');
        }
        const client = new PrismaClient({
            adapter: new PrismaPg({
                connectionString: database.url,
                connectionTimeoutMillis: database.connectTimeoutMs,
                statement_timeout: database.statementTimeoutMs,
                // The server cancels a slow statement, but a silent server cannot: the client
                // gives up half a second later, so a read is 503 within the statement timeout + 1 s.
                query_timeout: database.statementTimeoutMs + CLIENT_GRACE_MS,
                max: database.poolMax,
                // A Seq Scan of a small table locks all of it in a SERIALIZABLE transaction, so writes
                // on different accounts would conflict and be refused; an index scan does not
                // (T5-PERF-3). It stays possible where no index fits.
                options: '-c enable_seqscan=off',
            }),
            log: [{ emit: 'event', level: 'query' }],
        });
        if (config.nodeEnv !== 'production') {
            client.$on('query', (event) => {
                counter.record(event.query, event.params);
            });
        }
        // An extension of queries changes what an operation does, not its type.
        this.client = client.$extends({
            query: {
                $allOperations: ({ model, operation, args, query }) =>
                    logged(operationName(model, operation, args), () => query(args)),
            },
        }) as unknown as PrismaClient;
    }

    get db(): Db {
        return this.open.getStore() ?? this.client;
    }

    get inTransaction(): boolean {
        return this.open.getStore() !== undefined;
    }

    /** Whether the database answers now; the pool reconnects by itself, so this also tells it is back. */
    async ping(): Promise<void> {
        await this.client.$queryRaw`SELECT 1`;
    }

    /** One SERIALIZABLE transaction around `work`: it commits when `work` returns, else rolls back. */
    transaction<T>(work: () => Promise<T>): Promise<T> {
        return logged(
            'transaction',
            () =>
                this.client.$transaction((transaction) => this.open.run(transaction, work), {
                    isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
                }),
            TRANSACTION,
        );
    }

    async onModuleDestroy(): Promise<void> {
        await this.client.$disconnect();
    }
}
