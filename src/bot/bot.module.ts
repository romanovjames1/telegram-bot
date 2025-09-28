import { Module } from '@nestjs/common';
import { BotService } from './bot.update';
import { TelegrafModule } from 'nestjs-telegraf';
import { session } from 'telegraf';
import * as env from 'dotenv';
import { PrismaService } from 'src/prisma/prisma.service';
import { RedisService } from 'src/redis/redis.service';
env.config();

@Module({
  imports: [
    TelegrafModule.forRoot({
      middlewares: [session()],
      token:
        process.env.BOT_TOKEN ??
        (() => {
          throw new Error('BOT_TOKEN is not set in the environment!');
        })(),
    }),
  ],
  providers: [BotService, RedisService, PrismaService],
})
export class BotModule {}
