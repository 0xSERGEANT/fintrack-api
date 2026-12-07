import { AsyncLocalStorage } from 'node:async_hooks';
import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { APP_CONFIG, type AppConfig } from '../common/index.js';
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
    private readonly client: PrismaClient<'query'>;
    private readonly open = new AsyncLocalStorage<Prisma.TransactionClient>();

    constructor(@Inject(APP_CONFIG) config: AppConfig, counter: SqlCounter) {
        const database = config.database;
        if (database === null) {
            throw new Error('PrismaService needs STORAGE=postgres and a DATABASE_URL');
        }
        this.client = new PrismaClient({
            adapter: new PrismaPg({
                connectionString: database.url,
                connectionTimeoutMillis: database.connectTimeoutMs,
                statement_timeout: database.statementTimeoutMs,
                // The server cancels a slow statement, but a silent server cannot: the client
                // gives up half a second later, so a read is 503 within the statement timeout + 1 s.
                query_timeout: database.statementTimeoutMs + CLIENT_GRACE_MS,
                max: database.poolMax,
            }),
            log: [{ emit: 'event', level: 'query' }],
        });
        if (config.nodeEnv !== 'production') {
            this.client.$on('query', (event) => {
                counter.record(event.query, event.params);
            });
        }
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
        return this.client.$transaction((transaction) => this.open.run(transaction, work), {
            isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        });
    }

    async onModuleDestroy(): Promise<void> {
        await this.client.$disconnect();
    }
}
