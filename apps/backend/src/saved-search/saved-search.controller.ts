import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import {
  createSavedSearchRequestSchema,
  idParamsSchema,
  updateSavedSearchRequestSchema,
  type CreateSavedSearchRequest,
  type IdParams,
  type SavedSearchResponse,
  type UpdateSavedSearchRequest,
} from '@arcivo/api-contracts';
import { CurrentUser } from 'auth/decorators/current-user.decorator';
import { JwtAuthGuard } from 'auth/guards/jwt-auth.guard';
import type { AuthenticatedUser } from 'auth/interfaces/authenticated-user.interface';
import { ZodValidationPipe } from 'common/pipes/zod-validation.pipe';
import { SavedSearchService } from './saved-search.service';

@Controller('saved-searches')
@ApiTags('saved searches')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
export class SavedSearchController {
  constructor(private readonly savedSearchService: SavedSearchService) {}

  @Get()
  @ApiOperation({ summary: 'List all saved searches of the user' })
  @ApiOkResponse({ description: 'Saved searches returned' })
  async findAll(@CurrentUser() user: AuthenticatedUser): Promise<SavedSearchResponse[]> {
    return await this.savedSearchService.findAll(user.id);
  }

  @Post()
  @ApiOperation({ summary: 'Save a search' })
  @ApiCreatedResponse({ description: 'Search saved' })
  @ApiBadRequestResponse({ description: 'Invalid name or filter' })
  @ApiConflictResponse({ description: 'A saved search with this name already exists' })
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createSavedSearchRequestSchema)) dto: CreateSavedSearchRequest,
  ): Promise<SavedSearchResponse> {
    return await this.savedSearchService.create(user.id, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Rename, pin or change a saved search' })
  @ApiParam({ name: 'id', description: 'Saved search UUID' })
  @ApiOkResponse({ description: 'Saved search changed' })
  @ApiBadRequestResponse({ description: 'Invalid name or filter' })
  @ApiNotFoundResponse({ description: 'Saved search not found' })
  @ApiConflictResponse({ description: 'A saved search with this name already exists' })
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(idParamsSchema)) params: IdParams,
    @Body(new ZodValidationPipe(updateSavedSearchRequestSchema)) dto: UpdateSavedSearchRequest,
  ): Promise<SavedSearchResponse> {
    return await this.savedSearchService.update(user.id, params.id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a saved search' })
  @ApiParam({ name: 'id', description: 'Saved search UUID' })
  @ApiNoContentResponse({ description: 'Saved search deleted' })
  @ApiNotFoundResponse({ description: 'Saved search not found' })
  @HttpCode(204)
  async delete(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(idParamsSchema)) params: IdParams,
  ): Promise<void> {
    await this.savedSearchService.delete(user.id, params.id);
  }
}
