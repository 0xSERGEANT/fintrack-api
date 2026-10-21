import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { notImplemented, SpecifiedNotImplemented } from '../../../common/index.js';
import { CreateCategoryDto } from './categories.dto.js';

@ApiTags('categories')
@SpecifiedNotImplemented()
@Controller('categories')
export class CategoriesController {
    @Get()
    list(): never {
        notImplemented();
    }

    @Post()
    create(@Body() _body: CreateCategoryDto): never {
        notImplemented();
    }
}
