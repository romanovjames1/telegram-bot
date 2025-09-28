import { MyContext } from 'src/types/customContext';

// pagination data for the test show up
export async function pagination(
  ctx: MyContext,
  page: number,
  totalPages: number,
  data: any,
  sendFirstTime: boolean = false,
) {
  try {
    const currentPage = page;
    const testButtons: any[] = [];

    let dataAll = '';

    for (const test in data) {
      dataAll += `${data[test].id}. <b>${data[+test].title}</b> \n <i>(${data[+test].description || 'test'}) ${data[+test].Question.length || 0}/30</i>\n`;
      testButtons.push({
        text: `${data[test].id}`,
        callback_data: `${data[test].id}`,
      });
    }
    const newButtons: any[] = [];

    while (testButtons.length > 0) {
      newButtons.push(testButtons.splice(0, 4));
    }

    dataAll += `SAHIFA (${page + '|' + totalPages})`;

    const buttons: any[] = [];

    if (currentPage > 1)
      buttons.push({ text: `⬅️${currentPage - 1}`, callback_data: `previous` });
    buttons.push({ text: `--${currentPage}--`, callback_data: 'current' });
    if (currentPage < totalPages - 1)
      buttons.push({ text: `${currentPage + 1}➡️`, callback_data: 'forward' });
    if (currentPage + 1 == totalPages)
      buttons.push({
        text: `${currentPage + 1}➡️`,
        callback_data: `forward`,
      });

    try {
      if (sendFirstTime == false)
        await ctx.editMessageText(dataAll, {
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: [...newButtons, buttons],
          },
        });
      else
        await ctx.reply(dataAll, {
          parse_mode: 'HTML',
          reply_markup: {
            resize_keyboard: true,
            inline_keyboard: [...newButtons, buttons],
          },
        });
    } catch (error) {
      await ctx.reply(dataAll, {
        parse_mode: 'HTML',
        reply_markup: {
          resize_keyboard: true,
          inline_keyboard: [...newButtons, buttons],
        },
      });
    }
  } catch (error) {
    ctx.reply('Xatolik sodir boldi');
  }
}

// pagination data for the test show up
export async function paginationQuestions(
  ctx: MyContext,
  page: number,
  totalPages: number,
  data: any,
  testId: number,

  sendFirstTime: boolean = false,
) {
  try {
    const currentPage = page;
    const questionButtons: any[] = [];

    let dataAll = '';

    for (const q in data) {
      dataAll += `${data[q].id}. <b>${data[+q].text}</b> \n`;
      questionButtons.push({
        text: `${data[q].id}`,
        callback_data: `${data[q].id}`,
      });
    }

    dataAll += `\nSAHIFA (${page + '|' + totalPages})`;

    const buttons: any[] = [];

    if (currentPage > 1)
      buttons.push({ text: `⬅️${currentPage - 1}`, callback_data: `previous` });
    buttons.push({ text: `--${currentPage}--`, callback_data: 'current' });
    if (currentPage < totalPages - 1)
      buttons.push({ text: `${currentPage + 1}➡️`, callback_data: 'forward' });
    if (currentPage + 1 == totalPages)
      buttons.push({
        text: `${currentPage + 1}➡️`,
        callback_data: `forward`,
      });

    try {
      if (sendFirstTime == false)
        await ctx.editMessageText(dataAll, {
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: [
              [
                { text: 'orqaga◀️', callback_data: 'orqaga' },
                { text: `${testId}`, callback_data: `${testId}` },
              ],
              buttons,
            ],
          },
        });
      else
        await ctx.reply(dataAll, {
          parse_mode: 'HTML',
          reply_markup: {
            resize_keyboard: true,
            inline_keyboard: [
              [
                { text: 'orqaga◀️', callback_data: 'orqaga' },
                { text: `${testId}`, callback_data: `${testId}` },
              ],
              buttons,
            ],
          },
        });
    } catch (error) {
      await ctx.reply(dataAll, {
        parse_mode: 'HTML',
        reply_markup: {
          resize_keyboard: true,
          inline_keyboard: [
            [
              { text: 'orqaga◀️', callback_data: 'orqaga' },
              { text: `${testId}`, callback_data: `${testId}` },
            ],
            buttons,
          ],
        },
      });
    }
  } catch (error) {
    ctx.reply('Xatolik sodir boldi');
  }
}

export async function paginationAnswers(
  ctx: MyContext,
  page: number,
  totalPages: number,
  data: any,
  sendFirstTime: boolean = false,
) {
  try {
    const currentPage = page;

    let dataAll = '';

    for (const a in data) {
      dataAll += `${data[a]['question'].id}. <b>${data[a]['question'].text}</b>\n javobingiz: ${data[a].option.option_text} ${data[a].is_correct == true ? '✅' : '❌'}\n`;
    }

    dataAll += `\nSAHIFA (${page + '|' + totalPages})`;

    const buttons: any[] = [];

    if (currentPage > 1)
      buttons.push({ text: `⬅️${currentPage - 1}`, callback_data: `previous` });
    buttons.push({ text: `--${currentPage}--`, callback_data: 'current' });
    if (currentPage < totalPages - 1)
      buttons.push({ text: `${currentPage + 1}➡️`, callback_data: 'forward' });
    if (currentPage + 1 == totalPages)
      buttons.push({
        text: `${currentPage + 1}➡️`,
        callback_data: `forward`,
      });

    try {
      if (sendFirstTime == false)
        await ctx.editMessageText(dataAll, {
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: [buttons],
          },
        });
      else
        await ctx.reply(dataAll, {
          parse_mode: 'HTML',
          reply_markup: {
            resize_keyboard: true,
            inline_keyboard: [buttons],
          },
        });
    } catch (error) {
      await ctx.reply(dataAll, {
        parse_mode: 'HTML',
        reply_markup: {
          resize_keyboard: true,
          inline_keyboard: [buttons],
        },
      });
    }
  } catch (error) {
    ctx.reply('Xatolik sodir boldi');
  }
}
