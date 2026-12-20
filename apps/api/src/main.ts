import './env';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { validateSecurityEnv } from './config/security-env';
import { csrfProtectionMiddleware } from './modules/auth/cookie.util';

async function bootstrap(): Promise<void> {
  // P1-6: Fail-fast jika JWT_SECRET atau SERVICE_TOKEN_* hilang / < 32 karakter
  validateSecurityEnv();

  const app = await NestFactory.create(AppModule);

  app.setGlobalPrefix('api/v1');
  app.use(csrfProtectionMiddleware);
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.enableCors({
    origin: process.env.WEB_ORIGIN || 'http://localhost:3000',
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'X-Subsystem-Client'],
  });

  // P2-28: Nonaktifkan Swagger di production kecuali diaktifkan eksplisit
  if (process.env.NODE_ENV !== 'production' || process.env.ENABLE_SWAGGER === 'true') {
    const config = new DocumentBuilder()
      .setTitle('Sub-Sistem Informasi Keluarga PT. ABC')
      .setDescription(
        'REST API Server (Modular Monolith) untuk ESS, Verifikasi HRD, Penyedia Data Keluarga & Integrasi Lintas Subsistem',
      )
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api/docs', app, document);
  }

  const port = Number(process.env.API_PORT || 3001);
  await app.listen(port);
}

void bootstrap();
