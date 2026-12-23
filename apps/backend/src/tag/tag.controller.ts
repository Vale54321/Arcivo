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
  createTagRequestSchema,
  idParamsSchema,
  updateTagRequestSchema,
  type CreateTagRequest,
  type IdParams,
  type TagResponse,
  type UpdateTagRequest,
} from '@arcivo/api-contracts';
import { CurrentUser } from 'auth/decorators/current-user.decorator';
import { JwtAuthGuard } from 'auth/guards/jwt-auth.guard';
import type { AuthenticatedUser } from 'auth/interfaces/authenticated-user.interface';
import { ZodValidationPipe } from 'common/pipes/zod-validation.pipe';
import { TagService } from './tag.service';

@Controller('tags')
@ApiTags('tags')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
export class TagController {
  constructor(private readonly tagService: TagService) {}

  @Get()
  @ApiOperation({ summary: 'List all tags of the user' })
  @ApiOkResponse({ description: 'Tags returned' })
  async findAll(@CurrentUser() user: AuthenticatedUser): Promise<TagResponse[]> {
    return await this.tagService.findAll(user.id);
  }

  @Post()
  @ApiOperation({ summary: 'Create a tag' })
  @ApiCreatedResponse({ description: 'Tag created' })
  @ApiBadRequestResponse({ description: 'Invalid tag data' })
  @ApiConflictResponse({ description: 'A tag with this name already exists' })
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createTagRequestSchema)) dto: CreateTagRequest,
  ): Promise<TagResponse> {
    return await this.tagService.create(user.id, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Change a tag' })
  @ApiParam({ name: 'id', description: 'Tag UUID' })
  @ApiOkResponse({ description: 'Tag changed' })
  @ApiBadRequestResponse({ description: 'Invalid tag data' })
  @ApiNotFoundResponse({ description: 'Tag not found' })
  @ApiConflictResponse({ description: 'A tag with this name already exists' })
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(idParamsSchema)) params: IdParams,
    @Body(new ZodValidationPipe(updateTagRequestSchema)) dto: UpdateTagRequest,
  ): Promise<TagResponse> {
    return await this.tagService.update(user.id, params.id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a tag and remove it from all documents' })
  @ApiParam({ name: 'id', description: 'Tag UUID' })
  @ApiNoContentResponse({ description: 'Tag deleted' })
  @ApiNotFoundResponse({ description: 'Tag not found' })
  @HttpCode(204)
  async delete(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(idParamsSchema)) params: IdParams,
  ): Promise<void> {
    await this.tagService.delete(user.id, params.id);
  }
}
