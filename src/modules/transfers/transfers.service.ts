import { Injectable } from '@nestjs/common';
import { AccountsService } from '../accounts/index.js';

/**
 * Moves money between two own accounts, implemented in task #2. The only module that changes two
 * accounts at once; no other domain module imports it (rule B4).
 */
@Injectable()
export class TransfersService {
    constructor(private readonly accounts: AccountsService) {}
}
