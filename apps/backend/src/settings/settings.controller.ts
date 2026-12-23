import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  updateSettingsRequestSchema,
  type SettingsResponse,
  type UpdateSettingsRequest,
} from '@arcivo/api-contracts';
import { ApiAdminOnly } from 'auth/decorators/api-access.decorator';
import { JwtAuthGuard } from 'auth/guards/jwt-auth.guard';
import { ZodValidationPipe } from 'common/pipes/zod-validation.pipe';
import { SettingsService } from './settings.service';

@Controller('settings')
@ApiTags('settings')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get()
  @ApiAdminOnly()
  @ApiOperation({
    summary: 'Get the server settings',
    description: 'Secrets are never returned, only whether they are set.',
  })
  @ApiOkResponse({ description: 'Settings returned' })
  getSettings(): SettingsResponse {
    return this.settingsService.describe();
  }

  @Patch()
  @ApiAdminOnly()
  @ApiOperation({
    summary: 'Change server settings',
    description: 'Changes apply immediately. `null` removes a saved value.',
  })
  @ApiOkResponse({ description: 'Settings changed' })
  @ApiBadRequestResponse({ description: 'Invalid settings. Nothing was changed.' })
  @ApiConflictResponse({ description: 'The settings are managed with environment variables' })
  async updateSettings(
    @Body(new ZodValidationPipe(updateSettingsRequestSchema)) dto: UpdateSettingsRequest,
  ): Promise<SettingsResponse> {
    await this.settingsService.update(dto.changes);
    return this.settingsService.describe();
  }
}
