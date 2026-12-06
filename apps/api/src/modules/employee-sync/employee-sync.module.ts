import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { EmployeeSyncController } from './employee-sync.controller';
import { EmployeeSyncService } from './employee-sync.service';

@Module({
  imports: [AuthModule],
  controllers: [EmployeeSyncController],
  providers: [EmployeeSyncService],
})
export class EmployeeSyncModule {}
