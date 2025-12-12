import { useContext } from '@modern-js/runtime/koa';
import OpenAI from 'openai';

const API_KEY = process.env.API_KEY;
const MODEL_ID = process.env.MODEL_ID;
const TAVILY_API_KEY = process.env.TAVILY_API_KEY;

const tools = [
  {
    type: 'function',
    function: {
      name: 'web_search',
      description: '当用户询问实时新闻、天气、或者具体的 factual data 时使用。',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: '用于搜索引擎的关键词',
          },
        },
        required: ['query'],
      },
    },
  },
];

async function runSearch(query: string) {
  try {
    console.log(`正在搜索: ${query}`);
    const response = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: TAVILY_API_KEY,
        query: query,
        search_depth: "basic",
        include_answer: true,
        max_results: 3
      }),
    });
    const data = await response.json();
    // @ts-ignore
    return JSON.stringify(data.results.map(r => ({
        title: r.title,
        content: r.content,
        url: r.url
    })));
  } catch (error) {
    console.error('搜索失败:', error);
    return '搜索失败，请尝试直接回答。';
  }
}

export default async () => {
  const ctx = useContext();
  const { req, res } = ctx;

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
  });

  const rawPrompt = ctx.query.prompt;
  const rawContext = ctx.query.context;
  const userPrompt = Array.isArray(rawPrompt) ? rawPrompt[0] : (rawPrompt || '');

  // 解决金鱼记忆
  let contextMessages = [];
  try {
    if (rawContext && typeof rawContext === 'string') {
      contextMessages = JSON.parse(rawContext);
      // @ts-ignore
      // biome-ignore lint/complexity/useOptionalChain: <explanation>
      contextMessages = contextMessages.filter(msg => msg && msg.role && msg.content);
    }
  } catch (e) {}

  //获取当前北京时间
  const now = new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' });
  const messages = [
    {
      role: 'system',
     content: `你是一个全能助手。当前已知的北京时间是：${now}。
1. 如果用户询问“几点了”、“今天是星期几”等时间日期类问题，请直接使用上述时间回答，**严禁调用搜索工具**。
2. 只有当用户询问天气、新闻、股票等外部实时数据时，才调用 web_search 工具。`
    },
    ...contextMessages,
    { role: 'user', content: userPrompt }
  ];

  const client = new OpenAI({
    apiKey: API_KEY,
    baseURL: 'https://ark.cn-beijing.volces.com/api/v3',
  });

  try {
    const firstResponse = await client.chat.completions.create({
      model: MODEL_ID,
      messages: messages,
      // @ts-ignore
      tools: tools,
      tool_choice: 'auto',
      stream: false,
    });

    const choice = firstResponse.choices[0];
    const toolCalls = choice.message.tool_calls;
    if (toolCalls && toolCalls.length > 0) {
      res.write(`data: ${JSON.stringify({ type: 'thinking', text: '正在联网搜索相关信息...' })}\n\n`);
      // @ts-ignore
      messages.push(choice.message);
      for (const toolCall of toolCalls) {
        // @ts-ignore
        const functionName = toolCall.function?.name;

        if (functionName === 'web_search') {
          // @ts-ignore
          const args = JSON.parse(toolCall.function.arguments);
          const searchResult = await runSearch(args.query);
          messages.push({
            role: 'tool',
            tool_call_id: toolCall.id,
            content: searchResult,
            // biome-ignore lint/suspicious/noExplicitAny: <explanation>
          } as any);
        }
      }

      // 生成最终回答
      const secondStream = await client.chat.completions.create({
        model: MODEL_ID,
        // @ts-ignore
        messages: messages,
        stream: true,
      });

      for await (const chunk of secondStream) {
        const content = chunk.choices[0]?.delta?.content || '';
        if (content) res.write(`data: ${JSON.stringify({ type: 'content', text: content })}\n\n`);
      }

    }
    else {
      const content = choice.message.content || '';
      res.write(`data: ${JSON.stringify({ type: 'thinking', text: '正在整理回答...' })}\n\n`);
      res.write(`data: ${JSON.stringify({ type: 'content', text: content })}\n\n`);
    }

    // biome-ignore lint/suspicious/noExplicitAny: <explanation>
  } catch (error: any) {
    console.error('API Error:', error);
    res.write(`data: ${JSON.stringify({ type: 'content', text: `\n[系统错误] ${error.message}` })}\n\n`);
  }

  res.end();
};
