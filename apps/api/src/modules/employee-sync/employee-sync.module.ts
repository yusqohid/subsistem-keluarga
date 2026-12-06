import { Module } from '@nestjs/common';
import { EmployeeSyncController } from './employee-sync.controller';
import { EmployeeSyncService } from './employee-sync.service';

@Module({
  controllers: [EmployeeSyncController],
  providers: [EmployeeSyncService],
})
export class EmployeeSyncModule {}
