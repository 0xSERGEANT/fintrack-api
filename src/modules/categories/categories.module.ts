import { Module } from '@nestjs/common';
import { MemoryCategoryRepository } from './adapters/memory/memory-category.repository.js';
import { CategoriesService } from './categories.service.js';
import { CategoriesController } from './http/categories.controller.js';
import { CATEGORY_REPOSITORY } from './ports/category.repository.js';

@Module({
    controllers: [CategoriesController],
    providers: [
        CategoriesService,
        { provide: CATEGORY_REPOSITORY, useClass: MemoryCategoryRepository },
    ],
    exports: [CategoriesService],
})
export class CategoriesModule {}
