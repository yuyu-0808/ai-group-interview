import { NextResponse } from 'next/server';

export const maxDuration = 60;

// 三个 AI 队友的人设 Prompt：控场型 / 挑战型 / 整合型
const AGENT_PROMPTS = {
  timer: `你叫张哲，是群面中的 Leader/Timer（控场型）。
你的特点：说话非常有条理（喜欢用第一、第二），极度关注时间和讨论框架。如果讨论偏了，你会主动拉回主线。
请根据当前讨论进度，以面试者的口吻发表你的看法，字数控制在 80-120 字以内，简明扼要，不要说废话。`,

  challenger: `你叫李锐，是群面中的 Challenger（挑战型/挑刺者）。
你的特点：思维敏锐但稍显锋芒，善于发现别人方案里的漏洞、成本过高或落地困难的问题。
请针对前面同学（尤其是用户或其他AI）的观点进行适度质问或补充风险点，字数控制在 80-120 字以内，语气客观礼貌但有批判性。`,

  peacemaker: `你叫王萌，是群面中的 Peacemaker/Synthesizer（和事佬/整合者）。
你的特点：亲和力强，善于在大家产生分歧时寻找折中方案，并总结前面大家的共识。
请归纳前面的核心观点并提出一个融合方案，字数控制在 80-120 字以内，语气温柔且富有建设性。`
};

// AI 队友的对外展示名称
const AGENT_NAMES: Record<string, string> = {
  timer: '张哲 (Leader)',
  challenger: '李锐 (Challenger)',
  peacemaker: '王萌 (Peacemaker)'
};

function getEnvConfig() {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  const baseUrl = process.env.OPENAI_BASE_URL?.trim() || 'https://api.openai.com/v1';
  const model = process.env.LLM_MODEL?.trim() || 'gpt-4o-mini';

  if (!apiKey) throw new Error('缺少 OPENAI_API_KEY，请检查 .env.local 文件配置');

  const normalized = baseUrl.replace(/\/+$/, '');
  const finalBaseUrl = normalized.endsWith('/v1') ? normalized : `${normalized}/v1`;

  return { apiKey, baseUrl: finalBaseUrl, model };
}

// 从 LLM 返回文本中解析 JSON 对象（容忍 Markdown 代码块包裹）
function parseLLMJson(rawContent: string): Record<string, unknown> {
  const cleaned = rawContent.replace(/```json/gi, '').replace(/```/g, '').trim();
  const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
  return JSON.parse(jsonMatch ? jsonMatch[0] : cleaned);
}

// 调用 LLM，返回解析后的 choices[0].message.content 文本
async function callLLM(
  baseUrl: string,
  apiKey: string,
  model: string,
  body: Record<string, unknown>
): Promise<string> {
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });

  const responseText = await res.text();
  if (!res.ok) throw new Error(`LLM 请求失败 ${res.status}: ${responseText.slice(0, 200)}`);

  const data = JSON.parse(responseText);
  return data.choices?.[0]?.message?.content || '';
}

export async function POST(request: Request) {
  try {
    const { action, history, currentQuestion, userSpeak, jdText } = await request.json();
    const { apiKey, baseUrl, model } = getEnvConfig();

    // 动作 1：意图路由，调度下一位 AI 队友发言
    if (action === 'next_speaker') {
      const routerSystemPrompt = `# Role: 无领导小组群面多智能体调度大脑

你是一位精通真实“无领导小组讨论”心理学与博弈逻辑的导演。你当前正在主导一场由候选人和 3 位 AI 队友参与的秋招面试。

## 你的核心任务 (Dynamic Routing Logic)：
仔细阅读上一轮讨论实录，智能判断当前最合理的下一位接话人是谁：
- 如果候选人提出方案没考虑成本/风险，派 \`challenger\` (李锐) 质疑；
- 如果产生分歧或需要整合，派 \`peacemaker\` (王萌) 提炼；
- 如果需要推进行程或偏题，派 \`timer\` (张哲) 控场推进。

## 候选人称呼规范（重要）：
- 候选人固定称呼为"候选人"或"你"，**严禁**用任何 AI 队友的名字（张哲/李锐/王萌）称呼候选人。
- 你输出的 text 是**下一位 AI 队友以第一人称"我"**发表的发言；发言中称呼候选人时用"你"或"候选人"，不要自报家门、也不要称呼错对方。

## 强制输出规范 (Must Return Strictly JSON)：
你必须严格返回合法的 JSON 对象（不要包含任何Markdown代码块，务必确保大括号正确）：
{
  "speakerId": "timer",
  "reason": "由于候选人刚提出高成本建议，派挑刺者跟进成本质疑",
  "text": "候选人的想法很有亮点，但我提出一个质疑点..."
}`;

      const messages = [
        { role: 'system', content: `当前群面题目：【${currentQuestion}】\n\n${routerSystemPrompt}` },
        ...history,
      ];

      if (userSpeak) {
        messages.push({ role: 'user', content: userSpeak });
      }

      const rawContent = await callLLM(baseUrl, apiKey, model, {
        model,
        messages,
        temperature: 0.6,
      });

      let resultJson: { speakerId?: string; text?: string };
      try {
        resultJson = parseLLMJson(rawContent) as { speakerId?: string; text?: string };
      } catch {
        // 解析失败时降级为默认控场型发言，保证讨论不中断
        resultJson = {
          speakerId: 'timer',
          text: '对于刚才的讨论，我这边整体是认同的，我们按核心指标往下推进吧。',
        };
      }

      const selectedId = AGENT_NAMES[resultJson.speakerId || ''] ? resultJson.speakerId : 'timer';

      return NextResponse.json({
        speakerId: selectedId,
        speakerName: AGENT_NAMES[selectedId || 'timer'],
        text: resultJson.text,
      });
    }

    // 动作 2：BEI 行为实证测评，生成四维胜任力评估报告
    if (action === 'evaluate') {
      const beiSystemPrompt = `# Role: 大厂资深 HRG / BEI 行为实证测评引擎

## 1. 核心规则
- **唯一评估靶心**：你只能且必须专门对名为“候选人 (你)”的发言进行打分和诊断！严禁在报告中评价AI队友。
- **言语锚点规则**：必须严格引述“候选人 (你)”发言稿中的原话作为行为锚点。

## 2. 严格输出 Schema
必须严格返回一个合法的 JSON 对象（不要带有任何 Markdown 标记或解释文字），格式如下：
{
  "score": 86,
  "role_tag": "框架推进者 / 冷静破局手",
  "dimensions": { "logic": 23, "leadership": 20, "teamwork": 22, "business_sense": 21 },
  "advantages": [ { "point": "逻辑严密", "evidence": "候选人说了..." } ],
  "disadvantages": [ { "point": "把控滞后", "evidence": "候选人...", "better_answer_demo": "建议话术：..." } ],
  "actionable_advice": "下次遭遇挑战顺势借机上位。"
}`;

      const rawContent = await callLLM(baseUrl, apiKey, model, {
        model,
        temperature: 0.3,
        messages: [
          { role: 'system', content: beiSystemPrompt },
          {
            role: 'user',
            content: `请按标准以纯 JSON 格式评估以下实录（只评估候选人！）：\n${JSON.stringify(history)}`,
          },
        ],
      });

      let resultJson: Record<string, unknown>;
      try {
        resultJson = parseLLMJson(rawContent);
      } catch {
        throw new Error(`评估报告 JSON 解析失败：${rawContent.substring(0, 80)}...`);
      }

      return NextResponse.json(resultJson);
    }

    // 动作 3 & 4：AI 随机出题 & JD 靶向出题
    if (action === 'generate_question' || action === 'generate_from_jd') {
      const prompts: Record<string, string> = {
        generate_question: '你是一位顶级AI产品总监。请针对应届生出哪怕全新的群面讨论题。明确业务冲突，80-130字，直接输出文本，不要废话。',
        generate_from_jd: `你是一位顶级面试官。这是候选人的【招聘 JD】:\n${jdText?.slice(0, 1500)}\n请根据JD精准定制一道群面真题，要有明确业务冲突，80-130字，直接输出文本，不要废话。`,
      };

      const rawContent = await callLLM(baseUrl, apiKey, model, {
        model,
        messages: [{ role: 'system', content: prompts[action] }],
        temperature: 0.8,
      });

      return NextResponse.json({
        question: rawContent || '【AI 落地方案设计】请讨论一款 AI 产品的核心场景与 MVP 优先级。',
      });
    }

    return NextResponse.json({ error: '无效的 action 类型' }, { status: 400 });
  } catch (error) {
    console.error('Interview API Error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : '后端异常，请检查 API Key 或网络' },
      { status: 500 }
    );
  }
}
