import fc from 'fast-check';

/**
 * One seed for every property, so two runs execute the same cases and report the same coverage and
 * mutation score (T3-AC-7). `FC_SEED=<number> make test` explores other cases; a failure prints
 * the seed and path that reproduce it.
 */
fc.configureGlobal({ seed: Number(process.env.FC_SEED ?? 20261208) });
