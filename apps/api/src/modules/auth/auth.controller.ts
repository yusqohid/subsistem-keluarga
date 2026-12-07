import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@pt-abc/shared';
import { randomBytes } from 'crypto';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import {
  CSRF_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  isSecureCookieRequest,
} from './cookie.util';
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
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Login pengguna (ESS, HRD, Pimpinan, Admin) dengan HttpOnly cookie' })
  @ApiResponse({ status: 200, description: 'Berhasil login dan mengatur sesi cookie HttpOnly' })
  @ApiResponse({ status: 401, description: 'Kredensial tidak valid' })
  @ApiResponse({ status: 429, description: 'Terlalu banyak percobaan login' })
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const clientIp =
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0]?.trim()
        : undefined) ||
      req.ip ||
      'unknown';

    const result = await this.authService.login(dto.username, dto.password, clientIp);
    const csrfToken = randomBytes(24).toString('hex');
    const secure = isSecureCookieRequest(req);
    const maxAgeMs = 24 * 60 * 60 * 1000;

    res.cookie(SESSION_COOKIE_NAME, result.access_token, {
      httpOnly: true,
      secure,
      sameSite: 'strict',
      path: '/',
      maxAge: maxAgeMs,
    });

    res.cookie(CSRF_COOKIE_NAME, csrfToken, {
      httpOnly: false,
      secure,
      sameSite: 'strict',
      path: '/',
      maxAge: maxAgeMs,
    });

    return {
      ...result,
      csrf_token: csrfToken,
    };
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Logout dan hapus sesi cookie HttpOnly' })
  @ApiResponse({ status: 200, description: 'Sesi berhasil dihapus' })
  logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const secure = isSecureCookieRequest(req);
    res.clearCookie(SESSION_COOKIE_NAME, {
      httpOnly: true,
      secure,
      sameSite: 'strict',
      path: '/',
    });
    res.clearCookie(CSRF_COOKIE_NAME, {
      httpOnly: false,
      secure,
      sameSite: 'strict',
      path: '/',
    });
    return { status: 'ok', message: 'Berhasil keluar dari sesi.' };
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
