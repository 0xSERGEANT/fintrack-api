/**
 * Runs a use case as one unit (ADR 0010): every write of a scenario, its checks included, goes
 * through `run`. The memory runner executes one function at a time; the postgres runner opens a
 * SERIALIZABLE transaction and retries it. A class, so it is also the injection token.
 */
export abstract class TransactionRunner {
    /**
     * `accounts` are the IDs of the accounts whose balance `work` changes. It is a hint: a runner
     * may use it to keep such work apart, and what it guarantees is the same without it.
     */
    abstract run<T>(work: () => Promise<T>, accounts?: readonly string[]): Promise<T>;
}
