import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { UserRole } from '@pt-abc/shared';

export interface JwtPayload {
  sub: number;
  username: string;
  role: UserRole;
  idPegawai: number | null;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor() {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: process.env.JWT_SECRET || 'dev_secret_change_in_production',
    });
  }

  validate(payload: JwtPayload): JwtPayload {
    return payload;
  }
}
