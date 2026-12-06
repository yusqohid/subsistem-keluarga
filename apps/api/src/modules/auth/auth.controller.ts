import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@pt-abc/shared';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { JwtPayload } from './jwt.strategy';
import { LoginDto } from './login.dto';
import { Roles } from './roles.decorator';
import { RolesGuard } from './roles.guard';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  @ApiOperation({ summary: 'Login pengguna (ESS, HRD, Pimpinan, Admin)' })
  @ApiResponse({ status: 200, description: 'Berhasil login dan mengembalikan JWT token' })
  @ApiResponse({ status: 401, description: 'Kredensial tidak valid' })
  async login(@Body() dto: LoginDto) {
    return this.authService.login(dto.username, dto.password);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(
    UserRole.ADMIN,
    UserRole.HRD,
    UserRole.PEGAWAI,
    UserRole.PIMPINAN,
    UserRole.INTEGRATION,
  )
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Mendapatkan profil akun & peran RBAC yang sedang login' })
  @ApiResponse({ status: 200, description: 'Profil pengguna terautentikasi' })
  me(@Req() req: { user: JwtPayload }) {
    return req.user;
  }
}
