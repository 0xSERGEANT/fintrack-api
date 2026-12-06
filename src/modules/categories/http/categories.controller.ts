import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUserId, type Page } from '../../../common/index.js';
import { CategoriesService } from '../categories.service.js';
import type { CategoryView } from '../domain/category.js';
import { CreateCategoryDto, ListCategoriesQueryDto } from './categories.dto.js';

@ApiTags('categories')
@ApiBearerAuth()
@Controller('categories')
export class CategoriesController {
    constructor(private readonly categories: CategoriesService) {}

    /** The user's categories, a page at a time. */
    @Get()
    list(
        @CurrentUserId() userId: string,
        @Query() query: ListCategoriesQueryDto,
    ): Promise<Page<CategoryView>> {
        return this.categories.list(userId, query);
    }

    @Post()
    create(
        @CurrentUserId() userId: string,
        @Body() body: CreateCategoryDto,
    ): Promise<CategoryView> {
        return this.categories.create(userId, body);
    }
}
