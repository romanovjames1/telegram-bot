import { Module } from '@nestjs/common';
import { BotModule } from './bot/bot.module';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from './prisma/prisma.module';
import { RedisService } from './redis/redis.service';
import { RedisModule } from './redis/redis.module';
import { APP_FILTER } from '@nestjs/core';
import { GlobalFilter } from './filter/global.exception.filter';
import { GlobalExceptionFilter } from './filters/global.exception.filter';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    BotModule,
    PrismaModule,
    RedisModule,
  ],
  providers: [RedisService, { provide: APP_FILTER, useClass: GlobalFilter }],
})
export class AppModule {}
