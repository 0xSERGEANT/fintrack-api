import { Injectable } from '@nestjs/common';

/** A user as the in-memory database stores it. */
export interface UserRow {
    readonly id: string;
    readonly email: string;
    readonly passwordHash: string;
}

/**
 * The one shared in-memory database of the memory adapters (docs/#2/spec.md, "Adapters and
 * boundaries"). Every module's adapter reads and writes its tables here, so a reader adapter, such
 * as the balances of accounts, sees movements without importing the module that owns them (B3).
 * A new application gets a new, empty database; the user is seeded by the users module.
 */
@Injectable()
export class MemoryDatabase {
    readonly users = new Map<string, UserRow>();
}
