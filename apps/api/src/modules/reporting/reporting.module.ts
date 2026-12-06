import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { ReportingController } from './reporting.controller';
import { ReportingService } from './reporting.service';

@Module({
  imports: [AuditModule],
  controllers: [ReportingController],
  providers: [ReportingService],
})
export class ReportingModule {}
