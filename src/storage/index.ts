/** Public API of storage; the module adapters import only from here (rule B1). */
export { MemoryDatabase } from './memory-database.js';
export { pageById, pageByNewest } from './memory-paging.js';
export { Prisma } from './generated/client.js';
export { PrismaService } from './prisma.service.js';
export { StorageModule } from './storage.module.js';
