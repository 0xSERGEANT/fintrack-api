import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { cleanupOpenApiDoc } from 'nestjs-zod';

/** OpenAPI document generated from the controllers and Zod DTOs: UI at /docs, JSON at /docs-json. */
export function setupDocs(app: NestFastifyApplication): void {
    const document = SwaggerModule.createDocument(
        app,
        new DocumentBuilder()
            .setTitle('fintrack-api')
            .setDescription('Single-user personal finance REST API')
            // The version of the API contract, not of the build.
            .setVersion('1')
            .addBearerAuth()
            .build(),
    );
    SwaggerModule.setup('docs', app, cleanupOpenApiDoc(document));
}
