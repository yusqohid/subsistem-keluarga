import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './modules/auth/auth.module';
import { EmployeeSyncModule } from './modules/employee-sync/employee-sync.module';
import { FamilyModule } from './modules/family/family.module';
import { DocumentsModule } from './modules/documents/documents.module';
import { EligibilityModule } from './modules/eligibility/eligibility.module';
import { AuditModule } from './modules/audit/audit.module';
import { ReportingModule } from './modules/reporting/reporting.module';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    PrismaModule,
    AuthModule,
    EmployeeSyncModule,
    FamilyModule,
    DocumentsModule,
    EligibilityModule,
    AuditModule,
    ReportingModule,
  ],
})
export class AppModule {}
