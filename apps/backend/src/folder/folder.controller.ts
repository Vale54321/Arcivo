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
  createFolderRequestSchema,
  idParamsSchema,
  updateFolderRequestSchema,
  type CreateFolderRequest,
  type IdParams,
  type FolderResponse,
  type UpdateFolderRequest,
} from '@arcivo/api-contracts';
import { CurrentUser } from 'auth/decorators/current-user.decorator';
import { JwtAuthGuard } from 'auth/guards/jwt-auth.guard';
import type { AuthenticatedUser } from 'auth/interfaces/authenticated-user.interface';
import { ZodValidationPipe } from 'common/pipes/zod-validation.pipe';
import { FolderService } from './folder.service';

@Controller('folders')
@ApiTags('folders')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
export class FolderController {
  constructor(private readonly folderService: FolderService) {}

  @Get()
  @ApiOperation({ summary: 'List all folders of the user' })
  @ApiOkResponse({ description: 'Folders returned' })
  async findAll(@CurrentUser() user: AuthenticatedUser): Promise<FolderResponse[]> {
    return await this.folderService.findAll(user.id);
  }

  @Post()
  @ApiOperation({ summary: 'Create a folder' })
  @ApiCreatedResponse({ description: 'Folder created' })
  @ApiBadRequestResponse({ description: 'Invalid folder data' })
  @ApiConflictResponse({ description: 'A folder with this name already exists there' })
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createFolderRequestSchema)) dto: CreateFolderRequest,
  ): Promise<FolderResponse> {
    return await this.folderService.create(user.id, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Change a folder' })
  @ApiParam({ name: 'id', description: 'Folder UUID' })
  @ApiOkResponse({ description: 'Folder changed' })
  @ApiBadRequestResponse({ description: 'Invalid folder data' })
  @ApiNotFoundResponse({ description: 'Folder not found' })
  @ApiConflictResponse({ description: 'A folder with this name already exists there' })
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(idParamsSchema)) params: IdParams,
    @Body(new ZodValidationPipe(updateFolderRequestSchema)) dto: UpdateFolderRequest,
  ): Promise<FolderResponse> {
    return await this.folderService.update(user.id, params.id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a folder and the folders in it, but keep the documents' })
  @ApiParam({ name: 'id', description: 'Folder UUID' })
  @ApiNoContentResponse({ description: 'Folder deleted' })
  @ApiNotFoundResponse({ description: 'Folder not found' })
  @HttpCode(204)
  async delete(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(idParamsSchema)) params: IdParams,
  ): Promise<void> {
    await this.folderService.delete(user.id, params.id);
  }
}
