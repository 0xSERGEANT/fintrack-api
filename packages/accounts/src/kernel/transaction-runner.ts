/**
 * Runs a use case as one unit (ADR 0010): every write of a scenario, its checks included, goes
 * through `run`. The memory runner executes one function at a time; the postgres runner opens a
 * SERIALIZABLE transaction and retries it. A class, so it is also the injection token.
 */
export abstract class TransactionRunner {
    abstract run<T>(work: () => Promise<T>): Promise<T>;
}
