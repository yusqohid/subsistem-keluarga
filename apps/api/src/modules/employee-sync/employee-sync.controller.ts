import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@pt-abc/shared';
import { Roles } from '../auth/roles.decorator';
import { ServiceTokenGuard } from '../auth/service-token.guard';
import { SyncEmployeesBatchDto } from './employee-sync.dto';
import { EmployeeSyncService } from './employee-sync.service';

@ApiTags('Integration - Employee Sync')
@ApiBearerAuth()
@ApiHeader({
  name: 'X-Subsystem-Client',
  required: false,
  description: 'Identitas subsistem pemanggil (misal: kepegawaian) untuk autentikasi service-to-service',
})
@UseGuards(ServiceTokenGuard)
@Controller('integration/employees')
export class EmployeeSyncController {
  constructor(private readonly syncService: EmployeeSyncService) {}

  @Post('sync')
  @Roles(UserRole.INTEGRATION, UserRole.ADMIN)
  @ApiOperation({ summary: 'Sinkronisasi batch data induk pegawai dari Sub-Sistem Kepegawaian' })
  @ApiResponse({ status: 200, description: 'Batch sinkronisasi berhasil diproses (idempoten)' })
  async syncBatch(@Body() dto: SyncEmployeesBatchDto) {
    return this.syncService.syncBatch(dto);
  }

  @Get('pending')
  @Roles(UserRole.INTEGRATION, UserRole.HRD, UserRole.ADMIN)
  @ApiOperation({ summary: 'Daftar pegawai baru yang belum melengkapi data pernikahan/KK' })
  @ApiResponse({ status: 200, description: 'Daftar pegawai berstatus Pending' })
  async getPending() {
    return this.syncService.getPendingEmployees();
  }
}
