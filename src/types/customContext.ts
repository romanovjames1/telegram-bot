import { Question, Test } from '@prisma/client';
import { Context } from 'telegraf';

export type MyContext = Context & {
  session: {
    step?:
      | 'WAITING_FOR_RESPONSE_TO_ADMIN'
      | 'WAITING_FOR_CATEGORY'
      | 'WAITING_FOR_CATEGORY_START'
      | 'WAITING_FOR_TEST'
      | 'WAITING_FOR_QUESTIONS'
      | 'WAITING_FOR_RESPONSE_ADMIN'
      | 'WAITING_FOR_TEST_ADMIN'
      | 'WAITING_FOR_TEST_DESCRIPTION_ADMIN'
      | 'WAITING_FOR_TEST_CATEGORY_ADMIN'
      | 'WAITING_FOR_QUESTION_TEXT'
      | 'WAITING_FOR_QUESTION_TEST'
      | 'WAITING_FOR_QUESTION'
      | 'WAITIING_FOR_VARIANT_A'
      | 'WAITIING_FOR_VARIANT_B'
      | 'WAITIING_FOR_VARIANT_C'
      | 'WAITIING_FOR_VARIANT_D'
      | 'WAITING_FOR_CORRECT_ANSWER'
      | 'TEST_ADDING'
      | 'QUESTION_ADDING';
  };
};
