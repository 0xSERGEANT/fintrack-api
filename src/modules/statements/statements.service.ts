import { Injectable } from '@nestjs/common';

/**
 * Builds account statements, implemented in task #2. It only reads: it imports no other domain
 * module, and accounts and movements come through its reader ports (rule B3).
 */
@Injectable()
export class StatementsService {}
