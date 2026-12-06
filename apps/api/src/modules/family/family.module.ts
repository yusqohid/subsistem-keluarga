import { Module } from '@nestjs/common';
import { EligibilityModule } from '../eligibility/eligibility.module';
import { EssController } from './ess.controller';
import { FamilyService } from './family.service';
import { HrdController } from './hrd.controller';

@Module({
  imports: [EligibilityModule],
  controllers: [EssController, HrdController],
  providers: [FamilyService],
})
export class FamilyModule {}
