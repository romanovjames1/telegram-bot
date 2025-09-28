import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';

@Catch(TypeError)
export class GlobalFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    return;
  }
}
