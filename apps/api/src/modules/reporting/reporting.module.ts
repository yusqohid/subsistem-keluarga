import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { ReportingController } from './reporting.controller';
import { ReportingService } from './reporting.service';

@Module({
  imports: [AuditModule, AuthModule],
  controllers: [ReportingController],
  providers: [ReportingService],
})
export class ReportingModule {}
