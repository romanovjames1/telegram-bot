import { Action, Command, Ctx, Hears, Start, Update } from 'nestjs-telegraf';
import { PrismaService } from 'src/prisma/prisma.service';
import { MyContext } from 'src/types/customContext';
import { Format } from 'telegraf';
import {
  pagination,
  paginationAnswers,
  paginationQuestions,
} from './pagination';
import { RedisService } from 'src/redis/redis.service';
import { Answer, Question, Test } from '@prisma/client';
import { Options } from 'src/types/options.enum';
import { createContext } from 'vm';
import { off } from 'process';
import { triggerAsyncId } from 'async_hooks';
import { RedisModule } from 'src/redis/redis.module';

@Update()
export class BotService {
  constructor(
    private readonly prisma: PrismaService,
    private redis: RedisService,
  ) {}

  @Start()
  async sayHello(@Ctx() ctx: MyContext) {
    // checking if the user exist in our db
    const userExists = await this.prisma.user.findMany({
      where: {
        userId: ctx.from?.id.toString(),
      },
    });
    if (userExists.length === 0)
      await this.prisma.user.create({
        data: {
          userId: (ctx.from?.id as number).toString(),
          username: ctx.from?.username,
        },
      });
    ctx.reply(
      `Assalomu alaykum <b>${ctx.from?.first_name || 'hurmatli foydalanuvchi'}!</b> botga hush kelibsiz! bu botda siz test yechish orqali biliminigizni oshirishingiz mumkin Botdan foydalanish uchun quyidagi tugmalardan birini tanlang:`,
      {
        parse_mode: 'HTML',
      },
    );
  }

  // '/adminAdd /adminGet /adminUpdate /adminDelete';

  @Command('help')
  async getHelp(@Ctx() ctx: MyContext) {
    if (this.isAdmin(ctx)) {
      ctx.reply(`Quyidagilardan birini tanlang: 

/test_start - test yechishni boshlash
/testlar - barcha testlarni olish 
/tavsiya - natijalarga qarab tavsiya berish
/adminAdd - test yoki savol qo'shish
/addInfo - ma'lumot qo'shish uchun
/kalit_sozlar - admin uchun kalit so'zlar

Bu amallar adminlar uchun.

/support - admin uchun habar jo'natish (shikoyat yoki taklif)
        `);
    } else {
      ctx.reply(`Quyidagilardan birini tanlang:

/test_start - test yechishni boshlash
/testlar - barcha testlarni olish 
/tavsiya - natijalarga qarab tavsiya berish
/malumotlar - ma'lum bir mavzu uchun ma'lumot olish
/support - admin uchun habar jo'natish (shikoyat yoki taklif)
        `);
    }
  }
  @Command('kalit_sozlar')
  async getAllKeywords(@Ctx() ctx: MyContext) {
    console.log(this.isAdmin(ctx));
    if (this.isAdmin(ctx)) {
      const allKeywords: string[] = [];
      const tests = await this.prisma.test.findMany();
      if (tests.length === 0) {
        ctx.reply("Hech qanday kalit so'zlar topilmadi :(");
        return;
      }
      for (const key in tests) {
        allKeywords.push(tests[key].keyword);
      }
      ctx.reply(`<b>${allKeywords.join(' ')}</b>`, {
        parse_mode: 'HTML',
      });
    }
  }

  @Command('addInfo')
  async addInfo(@Ctx() ctx: MyContext) {
    if (this.isAdmin(ctx)) {
      ctx.reply("Ma'lumot uchun kalit so'zni kiriting:");
      await this.setStep(ctx, 'WAITING_FOR_INFO_ADMIN');
    }
  }

  // [RESULTS]
  @Command('natijalar')
  async showResults(@Ctx() ctx: MyContext) {
    const userId = ctx.from?.id;
    if (userId) {
      const userExists = (
        await this.prisma.user.findMany({
          where: { userId: userId.toString() },
        })
      )[0];

      const data = await this.getAnswersDb(ctx, 1, userExists.id);

      console.log(data?.answers);
      if (data)
        paginationAnswers(ctx, 1, data?.totalPages as number, data?.answers);
      await this.setStep(ctx, 'RESULTS');
    }
  }

  async getAnswersDb(
    ctx: MyContext,
    page: number,
    userId: number,
    limit: number = 8,
  ) {
    const offset = (page - 1) * limit;

    console.log(offset, 'offset');

    let answers: Answer[];
    let answerCount: number;

    const answersCache = (await this.redis.get(
      `answers:fiqh:${page}`,
    )) as string;
    const countCache = (await this.redis.get(
      `answers:fiqh:count:${page}`,
    )) as string;

    const [coundDb, answersDb] = await this.prisma.$transaction([
      this.prisma.answer.count({ where: { user_id: userId } }),
      this.prisma.answer.findMany({
        where: { user_id: userId },
        include: { question: true, option: true },

        take: limit,
        orderBy: { createdAt: 'asc' },
        skip: offset,
      }),
    ]);

    if (answersDb.length === 0) {
      ctx.reply(
        'Hech qanday javoblar topiladi. Test ishlash uchun /test_start tugmasiga bosing!',
      );
      return;
    }

    if (answersCache && countCache) {
      answers = JSON.parse(answersCache);
      answerCount = JSON.parse(countCache);
    } else {
      answers = answersDb;
      answerCount = coundDb;

      // redis save to the base
      await this.redis.set(`answers:fiqh:${page}`, answersDb, 60);
      await this.redis.set(`answers:fiqh:count:${page}`, coundDb, 60);
    }
    const totalPages = Math.ceil(answerCount / 8);

    return { totalPages, answers, answerCount };
  }

  // [ANSWER]
  @Action(['A', 'B', 'C', 'D'])
  async getAnswers(@Ctx() ctx: MyContext) {
    const step = await this.getStep(ctx);
    ctx.answerCbQuery();
    ctx.deleteMessage();
    if (
      step == 'WAITING_FOR_ANSWER' &&
      ctx.callbackQuery &&
      ctx.from?.id &&
      'data' in ctx.callbackQuery &&
      ctx?.callbackQuery?.message &&
      'reply_markup' in ctx.callbackQuery?.message
    ) {
      const answer = ctx.callbackQuery['data'];

      const questionId = Number(
        ctx.callbackQuery.message.reply_markup?.inline_keyboard[0][1].text,
      );
      const [question, option, user] = await Promise.all([
        this.prisma.question.findUnique({ where: { id: questionId } }),
        this.prisma.option.findMany({
          where: { question_id: questionId, option_label: Options[answer] },
        }),
        this.prisma.user.findMany({
          where: { userId: ctx.from?.id.toString() },
        }),
      ]);
      if (option.length === 0) {
        ctx.reply("Xatolik sodir bo'ldi. /help");
        return;
      }
      const testId = Number(
        ctx.callbackQuery.message.reply_markup?.inline_keyboard[0][0].text,
      );
      const testExists = await this.prisma.test.findUnique({
        where: { id: testId },
      });
      if (!testExists) {
        ctx.reply("Xatolik sodir bo'ldi. /help");
        return;
      }
      await this.prisma.answer.create({
        data: {
          question_id: question?.id as number,
          user_id: user[0].id as number,
          test_id: testExists?.id,
          option_id: option[0].id,
          is_correct:
            question?.correct_option_id === option[0].id ? true : false,
        },
      });

      const order = await this.getOrder(ctx);
      const data = await this.getAllQuestions(ctx, testExists.id);
      await this.setStep(ctx, 'WAITING_FOR_ANSWER');
      if (!data[order] || order > 30) {
        await this.setStep(ctx, 'TEST_DONE');
        ctx.reply(
          'Testlar tugadi. Natijalarni /natijalar commandi orqali korishingiz mumkin!',
        );
        return;
      }

      const options = await this.prisma.option.findMany({
        where: { question_id: data[order].id },
      });
      if (options.length === 0) {
        ctx.reply("Xatolik sodir bo'ldi. /help");
        return;
      }

      this.sendTest(ctx, data, options, order, testId);

      await this.setOrder(ctx, order + 1);
    }
  }
  @Command('testlar')
  async getAllForAdmins(@Ctx() ctx: MyContext) {
    this.setStep(ctx, 'WAITING_FOR_CATEGORY');
    ctx.reply('Test turini tanlang:', {
      reply_markup: {
        resize_keyboard: true,
        one_time_keyboard: true,
        keyboard: [['FIQH']],
      },
    });
  }

  @Command('test_start')
  async startTests(@Ctx() ctx: MyContext) {
    await this.setStep(ctx, 'WAITING_FOR_CATEGORY_START');
    ctx.reply('Test turini tanlang:', {
      reply_markup: {
        resize_keyboard: true,
        one_time_keyboard: true,
        keyboard: [['FIQH']],
      },
    });
  }
  @Hears(['FIQH', 'ISLOMIY', 'ASD'])
  async getCategories(@Ctx() ctx: MyContext) {
    const step = await this.getStep(ctx);
    if (
      ctx.message &&
      'text' in ctx.message &&
      step == 'WAITING_FOR_CATEGORY'
    ) {
      const text = ctx.message.text;
      if (text === 'FIQH') {
        const page = 1;
        const data = await this.getTests(ctx, page);
        this.setStep(ctx, 'WAITING_FOR_TEST');
        if (data)
          pagination(ctx, page, data?.totalPages as number, data?.tests);
      }
    }
    if (
      ctx.message &&
      'text' in ctx.message &&
      step == 'WAITING_FOR_CATEGORY_START'
    ) {
      const text = ctx.message.text;
      if (text === 'FIQH') {
        const page = 1;
        const data = await this.getTests(ctx, page);
        await this.setStep(ctx, 'WAITING_FOR_TEST_START');
        if (data)
          pagination(ctx, page, data?.totalPages as number, data?.tests);
      }
    }
  }

  @Action('cancel')
  async cancelTestsAdding(@Ctx() ctx: MyContext) {
    const step = await this.getStep(ctx);
    if (step == 'TEST_ADDING') {
      ctx.answerCbQuery();

      await this.redis.delete('adminAdd:test:title');
      await this.redis.delete('adminAdd:test:des');
      await this.redis.delete('adminAdd:test:cat');

      await ctx.deleteMessage();

      await ctx.reply('Bekor qilindi✅');
    }
    if (step == 'QUESTION_ADDING') {
      ctx.answerCbQuery();
      await this.redis.delete('questions:correct:answer');
      await this.redis.delete('question:text');
      await this.redis.delete('questions:correct:answer');
      await this.redis.delete('questions:A');
      await this.redis.delete('questions:B');
      await this.redis.delete('questions:C');
      await this.redis.delete('questions:D');
      const questionId = Number(
        (await this.redis.get('question:id')) as string,
      );
      await this.prisma.question.delete({ where: { id: questionId } });

      await ctx.deleteMessage();

      await ctx.reply('Bekor qilindi✅');
    }
  }

  // [ADVICE]
  @Command('tavsiya')
  async giveAdvice(@Ctx() ctx: MyContext) {
    const userExists = await this.prisma.user.findMany({
      where: { userId: ctx.from?.id.toString() },
    });
    if (userExists.length === 0) {
      ctx.reply("Xatolik sodir bo'ldi. /help");
      return;
    }
    const answers = await this.prisma.answer.findMany({
      where: { user_id: userExists[0].id, is_correct: false },
      include: { test: true },
    });
    if (answers.length === 0) {
      ctx.reply('Siz tavsiya olish uchun test yechishingiz zaruz! /test_start');
      return;
    }

    const keywords: string[] = [];
    for (const answer in answers) {
      keywords.push(answers[answer].test.keyword);
    }

    const selectedKeywords = Array.from(new Set(keywords));

    ctx.reply(
      `Siz <b>${selectedKeywords.join()}</b> mavzularida ko'proq ma'lumot topishingiz yoki o'rganishingiz kerak. Unutmang bu shunchaki tavsiya! Ma'lumotlarni bizning bot orqali ham olishingiz mumkin.Iltimos qidirmoqchi bo'lgan paytingiz (<b>${selectedKeywords.join()}</b>) qidiruv so'zlaridan dan foydalaning . Buning uchun /malumotlar kamandasiga boshing.`,
      { parse_mode: 'HTML' },
    );
  }

  // [INFO]

  @Command('malumotlar')
  async getInfo(@Ctx() ctx: MyContext) {
    ctx.reply("Qanday turdagi ma'lumot olmoqchisiz:");
    await this.setStep(ctx, 'WAITING_FOR_INFO');
  }

  @Action('forward')
  async forward(@Ctx() ctx: MyContext) {
    const step = await this.getStep(ctx);

    await ctx.answerCbQuery();
    if (
      ctx.callbackQuery?.message &&
      'reply_markup' in ctx.callbackQuery?.message &&
      step === 'WAITING_FOR_TEST_START'
    ) {
      const inlineButtons = ctx.callbackQuery?.message?.reply_markup
        ?.inline_keyboard as any;

      const nextPage = Number(inlineButtons.at(-1).at(-1).text.split('')[0]);
      const data = await this.getTests(ctx, nextPage);

      pagination(ctx, nextPage, Number(data?.totalPages), data?.tests);
    }
    if (
      ctx.callbackQuery?.message &&
      'reply_markup' in ctx.callbackQuery?.message &&
      step === 'WAITING_FOR_TEST'
    ) {
      const inlineButtons = ctx.callbackQuery?.message?.reply_markup
        ?.inline_keyboard as any;

      const nextPage = Number(inlineButtons.at(-1).at(-1).text.split('')[0]);
      const data = await this.getTests(ctx, nextPage);

      pagination(ctx, nextPage, Number(data?.totalPages), data?.tests);
    }
    if (
      ctx.callbackQuery?.message &&
      'reply_markup' in ctx.callbackQuery?.message &&
      step === 'WAITING_FOR_QUESTIONS'
    ) {
      // Inline buttons that comes from the message
      const inlineButtons = ctx.callbackQuery?.message?.reply_markup
        ?.inline_keyboard as any;
      const testId = Number(inlineButtons[0][1].text);

      const nextPage = Number(inlineButtons[1].at(-1).text.split('')[0]);

      const data = await this.getQuestions(ctx, nextPage, testId);

      paginationQuestions(
        ctx,
        nextPage,
        Number(data?.totalPages),
        data?.questions,
        testId,
      );
    }
    if (
      ctx.callbackQuery?.message &&
      'reply_markup' in ctx.callbackQuery?.message &&
      step === 'RESULTS'
    ) {
      console.log(
        ctx.callbackQuery?.message?.reply_markup?.inline_keyboard,
        'asdasdasadasasdasdasdasdasdasd',
      );

      const nextPage = Number(
        ctx.callbackQuery?.message?.reply_markup?.inline_keyboard[0]
          .at(-1)
          ?.text.split('')[0],
      );

      const userExists = (
        await this.prisma.user.findMany({
          where: { userId: ctx.from?.id.toString() },
        })
      )[0];

      console.log(ctx.callbackQuery?.message?.reply_markup?.inline_keyboard[1]);

      const data = await this.getAnswersDb(ctx, nextPage, userExists.id);
      if (data)
        paginationAnswers(
          ctx,
          nextPage,
          data?.totalPages as number,
          data?.answers,
        );
    }
  }
  // previous for the button
  @Action('previous')
  async previous(@Ctx() ctx: MyContext) {
    await ctx.answerCbQuery();
    const step = await this.getStep(ctx);
    if (
      ctx.callbackQuery?.message &&
      'reply_markup' in ctx.callbackQuery?.message &&
      step === 'WAITING_FOR_TEST_START'
    ) {
      // Inline buttons that comes from the message
      const inlineButtons = ctx.callbackQuery?.message?.reply_markup
        ?.inline_keyboard as any;

      const previousPage = Number(inlineButtons.at(-1)[0].text.split('')[2]);

      const data = await this.getTests(ctx, previousPage);

      pagination(ctx, previousPage, Number(data?.totalPages), data?.tests);
    }
    if (
      ctx.callbackQuery?.message &&
      'reply_markup' in ctx.callbackQuery?.message &&
      step === 'WAITING_FOR_TEST'
    ) {
      // Inline buttons that comes from the message
      const inlineButtons = ctx.callbackQuery?.message?.reply_markup
        ?.inline_keyboard as any;

      const previousPage = Number(inlineButtons.at(-1)[0].text.split('')[2]);

      const data = await this.getTests(ctx, previousPage);

      pagination(ctx, previousPage, Number(data?.totalPages), data?.tests);
    }
    if (
      ctx.callbackQuery?.message &&
      'reply_markup' in ctx.callbackQuery?.message &&
      step === 'WAITING_FOR_QUESTIONS'
    ) {
      // Inline buttons that comes from the message
      const inlineButtons = ctx.callbackQuery?.message?.reply_markup
        ?.inline_keyboard as any;

      const testId = Number(inlineButtons[0][1].text);
      const previousPage = Number(inlineButtons[1][0].text.split('')[2]);

      const data = await this.getQuestions(ctx, previousPage, testId);

      paginationQuestions(
        ctx,
        previousPage,
        Number(data?.totalPages),
        data?.questions,
        testId,
      );
    }
    if (
      ctx.callbackQuery?.message &&
      'reply_markup' in ctx.callbackQuery?.message &&
      step === 'RESULTS'
    ) {
      console.log(
        ctx.callbackQuery?.message?.reply_markup?.inline_keyboard[0][0]?.text.split(
          '',
        )[2],
        '-------------',
      );
      const previousPage = Number(
        ctx.callbackQuery?.message?.reply_markup?.inline_keyboard[0][0]?.text.split(
          '',
        )[2],
      );

      const userExists = (
        await this.prisma.user.findMany({
          where: { userId: ctx.from?.id.toString() },
        })
      )[0];

      const data = await this.getAnswersDb(ctx, previousPage, userExists.id);
      if (data)
        paginationAnswers(
          ctx,
          previousPage,
          data?.totalPages as number,
          data?.answers,
        );
    }
  }

  @Action('current')
  async answerCallbackQuery(@Ctx() ctx: MyContext) {
    ctx.answerCbQuery();
  }
  @Command('adminAdd')
  async addOptions(@Ctx() ctx: MyContext) {
    if (this.isAdmin(ctx)) {
      ctx.reply("Qo'shmoqchi bolgan narsangizni tanlang:", {
        reply_markup: {
          inline_keyboard: [
            [
              { text: 'Testlar', callback_data: 'tests' },
              { text: 'Savollar', callback_data: 'questions' },
            ],
          ],
        },
      });

      await this.setStep(ctx, 'WAITING_FOR_RESPONSE_ADMIN');
    }
  }

  @Action('questions')
  async addQuestion(@Ctx() ctx: MyContext) {
    ctx.answerCbQuery();
    await this.setStep(ctx, 'WAITING_FOR_QUESTION');
    ctx.reply('Qaysi testga savol qoshmoqchisiz?');

    const page = 1;
    const data = await this.getTests(ctx, page);
    if (data)
      pagination(ctx, page, data?.totalPages as number, data?.tests, true);
  }

  @Action('tests')
  async addTests(@Ctx() ctx: MyContext) {
    const step = await this.getStep(ctx);
    ctx.answerCbQuery();
    if (!this.isAdmin(ctx) && step !== 'WAITING_FOR_RESPONSE_ADMIN') return;
    ctx.reply('Test sarlavhasini kiriting:');
    await this.setStep(ctx, 'WAITING_FOR_TEST_ADMIN');
  }

  @Command('support')
  async sendMessageToAdmin(@Ctx() ctx: MyContext) {
    await this.setStep(ctx, 'WAITING_FOR_RESPONSE_TO_ADMIN');
    ctx.reply('Adminga nimadir yozing:');
  }

  @Hears(/.*/)
  async adminMessaging(@Ctx() ctx: MyContext) {
    const step = await this.getStep(ctx);
    if (ctx.message && 'text' in ctx.message) {
      const text = ctx.message.text;

      switch (step) {
        case 'WAITING_FOR_RESPONSE_TO_ADMIN':
          await this.setStep(ctx, 'none');
          await ctx.telegram.sendMessage(
            process.env.ADMIN_ID as string,
            `message: <b>${text}</b>\nusername: <b>${ctx.from?.username || 'none'}</b>\nname: <b>${ctx.from?.first_name}</b>\nid: <b>${ctx.from?.id}</b>`,
            { parse_mode: 'HTML' },
          );
          return;
        case 'WAITING_FOR_TEST_ADMIN':
          await this.redis.set('adminAdd:test:title', text);
          ctx.telegram.sendMessage(
            process.env.ADMIN_ID as string,
            `Test uchun muhim so'z qo'shing:`,
          );
          await this.setStep(ctx, 'WAITING_FOR_TEST_KEYWORD');

          return;

        case 'WAITING_FOR_TEST_KEYWORD':
          await this.redis.set('adminAdd:test:keyword', text.toLowerCase());
          ctx.telegram.sendMessage(
            process.env.ADMIN_ID as string,
            `Test uchun izoh qo'shing:`,
          );
          await this.setStep(ctx, 'WAITING_FOR_TEST_DESCRIPTION_ADMIN');
          return;
        case 'WAITING_FOR_TEST_DESCRIPTION_ADMIN':
          await this.redis.set('adminAdd:test:des', text);

          ctx.telegram.sendMessage(
            process.env.ADMIN_ID as string,
            'Test turini kiriting:',
          );
          await this.setStep(ctx, 'WAITING_FOR_TEST_CATEGORY_ADMIN');

          return;

        case 'WAITING_FOR_TEST_CATEGORY_ADMIN':
          if (text !== 'fiqh') {
            ctx.reply("Xato tur kiritildi: <b>fiqh</b> bo'lishi kerak", {
              parse_mode: 'HTML',
            });
            return;
          }
          await this.redis.set('adminAdd:test:cat', text.toUpperCase());
          const keyword = JSON.parse(
            (await this.redis.get('adminAdd:test:keyword')) as string,
          );
          const testTitle = JSON.parse(
            (await this.redis.get('adminAdd:test:title')) as string,
          );
          const testDes = JSON.parse(
            (await this.redis.get('adminAdd:test:des')) as string,
          );
          const testCategory = JSON.parse(
            (await this.redis.get('adminAdd:test:cat')) as string,
          );
          await this.setStep(ctx, 'TEST_ADDING');

          await ctx.telegram.sendMessage(
            process.env.ADMIN_ID as string,
            `Testsning ko'rinishi:\n<b>1.${testTitle} </b>\n So'z: ${keyword} <i>(${testDes})</i>\n Test turi: <b>${testCategory}</b>`,
            {
              parse_mode: 'HTML',
              reply_markup: {
                inline_keyboard: [
                  [
                    { text: 'Tasdiqlash✅', callback_data: 'confirm' },
                    { text: 'Bekor qilish❌', callback_data: 'cancel' },
                  ],
                ],
              },
            },
          );
          return;

        case 'WAITING_FOR_QUESTION_TEXT':
          await this.redis.set('question:text', text);
          const testId = (await this.redis.get('test:id')) as string;
          const question = await this.prisma.question.create({
            data: {
              text: text,
              test_id: +testId,
            },
          });
          await this.redis.set('question:id', question.id);
          ctx.reply('A variantni kiriting:');
          await this.setStep(ctx, 'WAITIING_FOR_VARIANT_A');
          return;
        case 'WAITIING_FOR_VARIANT_A':
          await this.redis.set('questions:A', text);
          ctx.reply('B variantni kiriting:');
          await this.setStep(ctx, 'WAITIING_FOR_VARIANT_B');

          return;
        case 'WAITIING_FOR_VARIANT_B':
          await this.redis.set('questions:B', text);
          ctx.reply('C variantni kiriting:');
          await this.setStep(ctx, 'WAITIING_FOR_VARIANT_C');

          return;
        case 'WAITIING_FOR_VARIANT_C':
          await this.redis.set('questions:C', text);
          ctx.reply('D variantni kiriting:');
          await this.setStep(ctx, 'WAITIING_FOR_VARIANT_D');

          return;
        case 'WAITIING_FOR_VARIANT_D':
          await this.redis.set('questions:D', text);
          ctx.reply(`Tog'ri javobni kiriting:`);
          await this.setStep(ctx, 'WAITING_FOR_CORRECT_ANSWER');

          return;
        case 'WAITING_FOR_CORRECT_ANSWER':
          const questionId = Number(
            (await this.redis.get('question:id')) as string,
          );
          if (!questionId || Number.isNaN(questionId)) {
            ctx.reply('Test topilmadi!');
            return;
          }

          if (!Options[text]) {
            ctx.reply("Xato variant kiritildi! A B C yoki D bo'lishi kerak");
            return;
          }
          await this.redis.set('questions:correct:answer', text);
          const questionText = JSON.parse(
            (await this.redis.get('question:text')) as string,
          );
          const correctOption = JSON.parse(
            (await this.redis.get('questions:correct:answer')) as string,
          );
          const A = JSON.parse((await this.redis.get('questions:A')) as string);
          const B = JSON.parse((await this.redis.get('questions:B')) as string);
          const C = JSON.parse((await this.redis.get('questions:C')) as string);
          const D = JSON.parse((await this.redis.get('questions:D')) as string);

          ctx.reply(
            `Ma'lumot to'g'riligini tekshiring\n Savol: <b>${questionText}</b>\nA: ${A}\nB: ${B}\nC: ${C}\nD: ${D}\nTo'g'ri javob: <b>${correctOption}</b>`,
            {
              parse_mode: 'HTML',
              reply_markup: {
                inline_keyboard: [
                  [
                    { text: 'Tasdiqlash✅', callback_data: 'confirm' },
                    { text: 'Bekor qilish❌', callback_data: 'cancel' },
                  ],
                ],
              },
            },
          );
          await this.setStep(ctx, 'QUESTION_ADDING');

          return;
        case 'WAITING_FOR_INFO':
          const infoExists = await this.prisma.info.findMany({
            where: { keyword: text.toLowerCase() },
          });

          if (infoExists.length === 0) {
            ctx.reply(
              "Uzur bunday turdagi ma'lumot topilmadi. Tez orada qo'shamiz :)",
            );
            return;
          }

          ctx.reply(
            `Siz izlagan ${text.toLowerCase()} haqida ma'lumot:\n <blockquote>${infoExists[0].text}</blockquote>\n\n<b>UNUTMANG MA'LUMOTLAR CHEKLANGAN BO'LISHI MUMKIN</b>`,
            { parse_mode: 'HTML' },
          );
          await this.setStep(ctx, 'none');
          return;
        case 'WAITING_FOR_INFO_ADMIN':
          if (this.isAdmin(ctx)) {
            const testExists = await this.prisma.test.findMany({
              where: { keyword: text.toLowerCase() },
            });

            if (testExists.length === 0) {
              ctx.reply("Uzur bunday turdagi kalit so'z topilmadi.");
              return;
            }
            await this.redis.set('ADMIN:info:KEYWORD', text.toLowerCase());
            ctx.reply("Endi ma'lumot matnini kiriting:");

            await this.setStep(ctx, 'WAITING_FOR_INFO_TEXT_ADMIN');
          }
          return;
        case 'WAITING_FOR_INFO_TEXT_ADMIN':
          if (this.isAdmin(ctx)) {
            const keyword = JSON.parse(
              (await this.redis.get('ADMIN:info:KEYWORD')) as string,
            );
            await this.redis.set('ADMIN:info:TEXT', text);
            ctx.reply(
              `Ma'lumot to'g'ri kiritildimi:\n Siz izlagan ${keyword.toLowerCase()} haqida ma'lumot: <blockquote>${text}</blockquote>`,
              {
                parse_mode: 'HTML',
                reply_markup: {
                  inline_keyboard: [
                    [
                      { text: 'Tasdiqlash✅', callback_data: 'confirm' },
                      { text: 'Bekor qilish❌', callback_data: 'cancel' },
                    ],
                  ],
                },
              },
            );

            await this.setStep(ctx, 'WAITING_FOR_APPROVE_ADMIN_INFO');
          }
          return;
      }
    }
  }

  @Action('confirm')
  async confirmTest(@Ctx() ctx: MyContext) {
    const step = await this.getStep(ctx);
    ctx.editMessageReplyMarkup({ inline_keyboard: [] });
    if (step == 'TEST_ADDING') {
      const keyword = await this.redis.get('adminAdd:test:keyword');

      const testTitle = await this.redis.get('adminAdd:test:title');
      const testDes = await this.redis.get('adminAdd:test:des');
      const testCategory = await this.redis.get('adminAdd:test:cat');

      try {
        await this.prisma.test.create({
          data: {
            title: JSON.parse(testTitle as string),
            description: JSON.parse(testDes as string),
            keyword: JSON.parse(keyword as string),
            category: JSON.parse(testCategory as string),
          },
        });
        await this.redis.delete('adminAdd:test:des');
        await this.redis.delete('adminAdd:test:title');
        await this.redis.delete('adminAdd:test:keyword');
        await this.redis.delete('adminAdd:test:cat');
        // setting step
        await this.setStep(ctx, 'WAITING_FOR_RESPONSE_ADMIN');

        await ctx.reply(
          "Muvaffaqiyatli qo'shildi✅ Yana nimadir qo'shishni istaysizmi:",
          {
            reply_markup: {
              inline_keyboard: [
                [
                  { text: 'Testlar', callback_data: 'tests' },
                  { text: 'Savollar', callback_data: 'questions' },
                ],
              ],
            },
          },
        );
      } catch (err) {
        ctx.reply("Qandaydir hatolik sodir bo'ldi. Iltimos qaytadan urining:");
      }
    } else if (step == 'QUESTION_ADDING') {
      const correctOption = JSON.parse(
        (await this.redis.get('questions:correct:answer')) as string,
      );
      const A = JSON.parse((await this.redis.get('questions:A')) as string);
      const B = JSON.parse((await this.redis.get('questions:B')) as string);
      const C = JSON.parse((await this.redis.get('questions:C')) as string);
      const D = JSON.parse((await this.redis.get('questions:D')) as string);

      const questionId = Number(
        (await this.redis.get('question:id')) as string,
      );
      try {
        await this.prisma.option.createMany({
          data: [
            {
              question_id: questionId,
              option_label: Options.A,
              option_text: A,
            },
            {
              question_id: questionId,
              option_label: Options.B,
              option_text: B,
            },
            {
              question_id: questionId,
              option_label: Options.C,
              option_text: C,
            },
            {
              question_id: questionId,
              option_label: Options.D,
              option_text: D,
            },
          ],
        });

        const correctAnswer = await this.prisma.option.findMany({
          where: { option_label: correctOption, question_id: questionId },
        });
        if (correctAnswer.length === 0) {
          ctx.reply("Xatolik sodir bo'ldi. Iltimos qayta urining!");
          await this.setStep(ctx, 'WAITING_FOR_QUESTION');

          ctx.reply('Qaysi testga savol qoshmoqchisiz?');

          const page = 1;
          const data = await this.getTests(ctx, page);
          if (data)
            pagination(
              ctx,
              page,
              data?.totalPages as number,
              data?.tests,
              true,
            );
        }

        await this.prisma.question.update({
          where: { id: questionId },
          data: {
            correct_option_id: correctAnswer[0].id,
          },
        });

        // deleting caching datas
        await this.redis.delete('questions:correct:answer');
        await this.redis.delete('question:text');
        await this.redis.delete('questions:correct:answer');
        await this.redis.delete('questions:A');
        await this.redis.delete('questions:B');
        await this.redis.delete('questions:C');
        await this.redis.delete('questions:D');
        await this.setStep(ctx, 'WAITING_FOR_RESPONSE_ADMIN');

        await ctx.reply(
          "Muvaffaqiyatli qo'shildi✅ Yana nimadir qo'shishni istaysizmi:",
          {
            reply_markup: {
              inline_keyboard: [
                [
                  { text: 'Testlar', callback_data: 'tests' },
                  { text: 'Savollar', callback_data: 'questions' },
                ],
              ],
            },
          },
        );
      } catch (error) {
        ctx.reply("Xatolik sodir bo'ldi. Iltimos qayta urining!");
        await this.setStep(ctx, 'WAITING_FOR_QUESTION');

        ctx.reply('Qaysi testga savol qoshmoqchisiz?');

        const page = 1;
        const data = await this.getTests(ctx, page);
        if (data)
          pagination(ctx, page, data?.totalPages as number, data?.tests, true);
      }
    } else if (step === 'WAITING_FOR_APPROVE_ADMIN_INFO' && this.isAdmin(ctx)) {
      try {
        const infoKeyword = JSON.parse(
          (await this.redis.get('ADMIN:info:KEYWORD')) as string,
        );
        const infoText = JSON.parse(
          (await this.redis.get('ADMIN:info:TEXT')) as string,
        );

        await this.prisma.info.create({
          data: { text: infoText, keyword: infoKeyword },
        });

        await this.redis.delete('ADMIN:info:TEXT');
        await this.redis.delete('ADMIN:info:KEYWORD');

        ctx.reply('Muvaffaqiyatli saqlandi✅');
        await this.setStep(ctx, 'none');
      } catch (error) {
        ctx.reply("Xatolik sodir bo'ldi. Iltimos qayta urining! /addInfo");
      }
    }
  }

  async getTests(
    ctx: MyContext,
    page: number,
    category: string = 'FIQH',
    limit: number = 8,
  ) {
    const offset = (page - 1) * limit;

    let tests: Test[];
    let testsCount: number;

    const testCache = (await this.redis.get(`tests:fiqh:${page}`)) as string;
    const countCache = (await this.redis.get(
      `tests:fiqh:count:${page}`,
    )) as string;

    const [coundDb, testsDb] = await this.prisma.$transaction([
      this.prisma.test.count({ where: { category } }),
      this.prisma.test.findMany({
        where: { category },
        take: limit,
        orderBy: { createdAt: 'asc' },
        skip: offset,
        include: { Question: true },
      }),
    ]);

    if (testsDb.length === 0 || coundDb == 0) {
      ctx.reply('Hozirda bu turdagi test mavjud emas!');
      return;
    }
    if (testCache && countCache) {
      tests = JSON.parse(testCache);
      testsCount = JSON.parse(countCache);
    } else {
      tests = testsDb;
      testsCount = coundDb;

      // redis save to the base
      await this.redis.set(`tests:fiqh:${page}`, testsDb, 60);
      await this.redis.set(`tests:fiqh:count:${page}`, coundDb, 60);
    }
    const totalPages = Math.ceil(testsCount / 8);

    return { totalPages, tests, testsCount };
  }
  async getAllQuestions(ctx: MyContext, testId: number) {
    const questionsCache = await this.redis.get('questions:all');
    if (questionsCache) return JSON.parse(questionsCache);
    const questions = await this.prisma.question.findMany({
      where: { test_id: testId },
    });
    if (questions.length === 0) {
      ctx.reply('Hech qanday savol topilmadi');
      return;
    }
    await this.redis.set('questions:all', questions, 60);
    return questions;
  }
  async getQuestions(
    ctx: MyContext,
    page: number,
    testId: number,
    limit: number = 8,
  ) {
    const offset = (page - 1) * limit;

    let questions: Question[];
    let questionCount: number;

    const questionsCache = (await this.redis.get(
      `questions:fiqh:${page}:${testId}`,
    )) as string;
    const countCache = (await this.redis.get(
      `questions:fiqh:count:${page}:${testId}`,
    )) as string;

    const [coundDb, questionsDb] = await this.prisma.$transaction([
      this.prisma.question.count({ where: { test_id: testId } }),
      this.prisma.question.findMany({
        where: { test_id: testId },
        take: limit,
        orderBy: { createdAt: 'asc' },
        skip: offset,
      }),
    ]);

    if (questionsDb.length === 0 || coundDb == 0) {
      ctx.reply('Hozirda bu turdagi savol mavjud emas!');
      return;
    }
    if (questionsCache && countCache) {
      questions = JSON.parse(questionsCache);
      questionCount = JSON.parse(countCache);
    } else {
      questions = questionsDb;
      questionCount = coundDb;

      // redis save to the base
      await this.redis.set(`questions:fiqh:${page}:${testId}`, questionsDb, 60);
      await this.redis.set(
        `questions:fiqh:count:${page}:${testId}`,
        coundDb,
        60,
      );
    }
    const totalPages = Math.ceil(questionCount / 8);

    return { totalPages, questions, questionCount };
  }
  async sendTest(
    @Ctx() ctx: MyContext,
    data: any,
    options: any,
    order: number,
    testId: number,
  ) {
    try {
      ctx.reply(
        `${order}. <b>${data[order].text}</b>\n<b>${options[0].option_label}</b>: ${options[0].option_text}\n<b>${options[1].option_label}</b>: ${options[1].option_text}\n<b>${options[2].option_label}</b>: ${options[2].option_text}\n<b>${options[3].option_label}</b>: ${options[3].option_text}\n`,
        {
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: [
              [
                { text: `${testId}`, callback_data: `${testId}` },
                {
                  text: `${data[order].id}`,
                  callback_data: `${data[order].id}`,
                },
              ],
              [
                {
                  text: `${options[0].option_label}`,
                  callback_data: `${options[0].option_label}`,
                },
                {
                  text: `${options[1].option_label}`,
                  callback_data: `${options[1].option_label}`,
                },
                {
                  text: `${options[2].option_label}`,
                  callback_data: `${options[2].option_label}`,
                },
                {
                  text: `${options[3].option_label}`,
                  callback_data: `${options[3].option_label}`,
                },
              ],
            ],
          },
        },
      );
    } catch (error) {}
  }

  @Action('orqaga')
  async returnTests(@Ctx() ctx: MyContext) {
    ctx.answerCbQuery();
    const page = 1;
    const data = await this.getTests(ctx, page);
    await this.setStep(ctx, 'WAITING_FOR_TEST');
    pagination(ctx, page, data?.totalPages as number, data?.tests);
  }
  async getOrder(ctx: MyContext) {
    return Number(
      JSON.parse((await this.redis.get(`order:${ctx.from?.id}`)) as string),
    );
  }
  async setOrder(ctx: MyContext, order: number) {
    return await this.redis.set(`order:${ctx.from?.id}`, order);
  }
  @Action(/\d+/)
  async questions(@Ctx() ctx: MyContext) {
    const step = await this.getStep(ctx);
    ctx.answerCbQuery();
    console.log(step);

    if (
      step === 'WAITING_FOR_TEST_START' &&
      ctx.callbackQuery &&
      'data' in ctx.callbackQuery
    ) {
      await this.setOrder(ctx, 0);
      const order = await this.getOrder(ctx);
      const testId = ctx.callbackQuery['data'];

      const testExists = await this.prisma.test.findUnique({
        where: { id: +testId },
      });
      if (!testExists) {
        ctx.reply('Test topilmadi!');
        return;
      }

      const data = await this.getAllQuestions(ctx, testExists.id);
      await this.setStep(ctx, 'WAITING_FOR_ANSWER');

      const options = await this.prisma.option.findMany({
        where: { question_id: data[order].id },
      });
      if (options.length === 0) {
        ctx.reply("Xatolik sodir bo'ldi. /help");
        return;
      }

      this.sendTest(ctx, data, options, order, +testId);
      ctx.deleteMessage();
      await this.setOrder(ctx, order + 1);
    }
    if (
      step === 'WAITING_FOR_TEST' &&
      ctx.callbackQuery &&
      'data' in ctx.callbackQuery
    ) {
      const testId = ctx.callbackQuery['data'];
      const testExists = await this.prisma.test.findUnique({
        where: { id: +testId },
      });
      console.log(testExists);
      if (!testExists) {
        ctx.reply('Test topilmadi!');
        return;
      }

      const data = await this.getQuestions(ctx, 1, testExists.id);
      if (data?.questionCount === 0 || !data?.totalPages) return;
      await this.setStep(ctx, 'WAITING_FOR_QUESTIONS');
      paginationQuestions(
        ctx,
        1,
        data?.totalPages as number,
        data?.questions,
        testExists.id,
      );
    }
    if (
      step === 'WAITING_FOR_QUESTION' &&
      ctx.callbackQuery &&
      'data' in ctx.callbackQuery &&
      this.isAdmin(ctx)
    ) {
      const testId = ctx.callbackQuery['data'];
      const testExists = await this.prisma.test.findUnique({
        where: { id: +testId },
      });
      if (!testExists) {
        ctx.reply('Test topilmadi!');
        return;
      }
      await this.redis.set('test:id', testExists.id);
      ctx.reply('Savolni kiriting:');

      await this.setStep(ctx, 'WAITING_FOR_QUESTION_TEXT');
    }
  }

  isAdmin(ctx: MyContext) {
    if (ctx.from?.id === Number(process.env.ADMIN_ID)) {
      return true;
    } else {
      return false;
    }
  }

  async setStep(ctx: MyContext, step: string) {
    return await this.redis.set(`step:${ctx.from?.id}`, step);
  }
  async getStep(ctx: MyContext) {
    return JSON.parse((await this.redis.get(`step:${ctx.from?.id}`)) as string);
  }
}
