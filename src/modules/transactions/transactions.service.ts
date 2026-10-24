import { Injectable } from '@nestjs/common';
import { AccountsService } from '../accounts/index.js';
import { CategoriesService } from '../categories/index.js';

/**
 * Records income and expenses, implemented in task #2: an account must be active and a category
 * gives the kind. It knows nothing about transfers (rule B4).
 */
@Injectable()
export class TransactionsService {
    constructor(
        private readonly accounts: AccountsService,
        private readonly categories: CategoriesService,
    ) {}
}
