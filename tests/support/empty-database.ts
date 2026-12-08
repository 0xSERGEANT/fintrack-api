import { beforeAll } from 'vitest';
import { resetDatabase } from './database.js';

// A setup file of `make test-int`: every test file starts from empty tables, so no file depends
// on what an earlier one left, in whatever order they run.
beforeAll(resetDatabase);
