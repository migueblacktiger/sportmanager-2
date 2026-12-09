import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsString } from 'class-validator';
import { RequireChatDelegation } from './chat-directory.guard';
import { ChatDirectoryService, type ChatProfileEligibility } from './chat-directory.service';

export class ChatEligibilityRequestDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(2)
  @ArrayUnique()
  @IsString({ each: true })
  userIds!: string[];
}

@Controller('internal/chat/profiles')
export class ChatDirectoryController {
  constructor(private readonly directory: ChatDirectoryService) {}

  @Post('eligibility')
  @HttpCode(HttpStatus.OK)
  @RequireChatDelegation()
  async eligibility(@Body() request: ChatEligibilityRequestDto): Promise<{ profiles: ChatProfileEligibility[] }> {
    return { profiles: await this.directory.eligibility(request.userIds) };
  }
}
