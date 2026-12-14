import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { TaskType } from 'shared';

/** FR-E1: той самий набір фільтрів, що на екрані списку клієнтів — «що бачить, те й отримує». */
export class ExportClientsQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  statusId?: string;

  @ApiPropertyOptional({ description: 'LEAD | IN_WORK | WON | LOST' })
  @IsOptional()
  @IsIn(['LEAD', 'IN_WORK', 'WON', 'LOST'])
  stage?: string;

  @ApiPropertyOptional({ description: 'leads — усі статуси, включно з CLIENT; clients — лише CLIENT' })
  @IsOptional()
  @IsIn(['leads', 'clients'])
  segment?: string;

  @ApiPropertyOptional({ description: 'true — усе, крім статусу CLIENT (вкладка «Ліди»)' })
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  excludeClients?: boolean;

  @ApiPropertyOptional({ description: 'uuid або "none"' })
  @IsOptional()
  @IsString()
  assigneeId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  sourceId?: string;

  @ApiPropertyOptional({ description: 'Точний utm_source без урахування регістру; "none" — без жодної мітки' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  utmSource?: string;

  @ApiPropertyOptional({ description: 'Точний utm_campaign без урахування регістру' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  utmCampaign?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  tagId?: string;
}

export class ExportTasksQueryDto {
  @ApiPropertyOptional({ description: 'uuid або "none"' })
  @IsOptional()
  @IsString()
  assigneeId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  clientId?: string;

  @ApiPropertyOptional({ enum: Object.values(TaskType) })
  @IsOptional()
  @IsIn(Object.values(TaskType))
  type?: string;

  @ApiPropertyOptional({ description: 'OPEN | IN_PROGRESS | DONE | CANCELLED' })
  @IsOptional()
  @IsIn(['OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED'])
  status?: string;
}
