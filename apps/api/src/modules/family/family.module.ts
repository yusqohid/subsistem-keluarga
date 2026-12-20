import { Module } from '@nestjs/common';
import { EssController } from './ess.controller';
import { FamilyService } from './family.service';
import { HrdController } from './hrd.controller';

@Module({
  controllers: [EssController, HrdController],
  providers: [FamilyService],
})
export class FamilyModule {}
