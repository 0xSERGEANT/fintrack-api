import { Module } from '@nestjs/common';
import { provideAdapter } from '../../common/index.js';
import { MemoryCategoryRepository } from './adapters/memory/memory-category.repository.js';
import { PostgresCategoryRepository } from './adapters/postgres/postgres-category.repository.js';
import { CategoriesService } from './categories.service.js';
import { CategoriesController } from './http/categories.controller.js';
import { CATEGORY_REPOSITORY } from './ports/category.repository.js';

@Module({
    controllers: [CategoriesController],
    providers: [
        CategoriesService,
        provideAdapter(CATEGORY_REPOSITORY, {
            memory: MemoryCategoryRepository,
            postgres: PostgresCategoryRepository,
        }),
    ],
    exports: [CategoriesService],
})
export class CategoriesModule {}
