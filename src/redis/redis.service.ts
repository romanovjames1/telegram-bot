import { Injectable, OnModuleInit } from '@nestjs/common';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleInit {
  private redis: Redis;
  onModuleInit() {
    this.redis = new Redis({
      host: process.env.REDIS_HOST,
      port: Number(process.env.REDIS_PORT),
      password: process.env.REDIS_PASSWORD,
    });

    this.redis.on('connect', () => {
      console.log('Redis connected successfully✅');
    });

    this.redis.on('error', (err) => {
      console.log('Redis connection error❌:', err);
    });
  }

  async get(key: string) {
    return this.redis.get(key);
  }

  async set(key: string, value: any, expire?: number) {
    if (expire) return this.redis.set(key, JSON.stringify(value), 'EX', expire);
    else return this.redis.set(key, JSON.stringify(value));
  }

  async delete(key: string) {
    return this.redis.del(key);
  }
}
