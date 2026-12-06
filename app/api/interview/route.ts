import { NextResponse } from 'next/server';
import { getDimensionMeta } from '@/lib/dimensions';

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

// 专项补差训练：短板维度 → 调度施压策略
// 核心思路：把该维度的「救场」压力交还给候选人，逼其在讨论中主动补位
const PRESSURE_RULES: Record<string, string> = {
  leadership: '减少控场与整合类角色的救场，把推进讨论、拍板决策、打破冷场的压力留给候选人；更多让 Challenger 抛出质疑与分歧，逼候选人站出来主导。',
  logic: '让 Challenger 持续追问候选人论证中的逻辑漏洞、概念跳跃与因果断裂，要求其给出更严谨的推理链条。',
  teamwork: '刻意制造观点分歧与冲突，让候选人去倾听、协调、整合各方意见；必要时 Challenger 与 Peacemaker 交替发难。',
  business_sense: '让 Challenger 反复追问成本、ROI、定价与商业化落地的可行性，逼候选人把方案落到商业闭环。',
};

function getPressureRule(dim?: string | null): string {
  if (!dim) return '';
  return PRESSURE_RULES[dim] || PRESSURE_RULES.leadership;
}

// === 关键新增：每个角色的应急话术库 ===
// LLM 解析/调用失败时，从对应角色的池子里随机抽一句，保证不会反复复读同一句话
const FALLBACK_LINES: Record<string, string[]> = {
  timer: [
    '好的，我先帮大家拢一下目前的进度，咱们对齐一下再继续。',
    '时间过得挺快，我想先把节奏拉回来，咱们定一下下一阶段要锁的核心指标。',
    '我观察到论点有些分散，要不我先把大家目前已经达成共识的部分梳理一下？',
    '我来推进一下，按目前的讨论进展，下一步我们重点确认 MVP 的衡量口径。'
  ],
  challenger: [
    '我这边补充一个可能的风险点，刚才大家的方案我有一个疑问。',
    '我想追问一下这个落地路径，如果成本压不下来，咱们怎么收场？',
    '目前大家的方案都比较理想化，我抛一个真实场景，大家想想怎么应对。',
    '我想确认一下这个结论有没有考虑过用户侧的接受度和渠道分发的摩擦成本？'
  ],
  peacemaker: [
    '我先帮大家归纳一下：目前共识在 X，分歧集中在 Y。',
    '我试着把两位同学的观点做个融合，大家看一下这样是否更平衡？',
    '我感觉大家其实各有侧重，要不我们先把一致认可的部分锁下来？',
    '我理解大家的关切都各有道理，要不我们分两段：先收敛共识，再处理分歧。'
  ]
};

// 模块级状态：每个角色上一次用过的兜底句下标，防止连续两次撞同一句
// 注意：Next.js 生产环境冷启动会重置，但最多只会撞一次，可接受
const lastFallbackIdx: Record<string, number> = { timer: -1, challenger: -1, peacemaker: -1 };
let lastFallbackSpeakerId: string | null = null;

function pickFallback(speakerId: string): string {
  const pool = FALLBACK_LINES[speakerId] || FALLBACK_LINES.timer;
  let idx = Math.floor(Math.random() * pool.length);
  // 优先避开与上一次同角色同 idx；若恰好撞到，下标顺移一位
  if (idx === lastFallbackIdx[speakerId]) {
    idx = (idx + 1) % pool.length;
  }
  lastFallbackIdx[speakerId] = idx;
  lastFallbackSpeakerId = speakerId;
  return pool[idx];
}

function pickRandomSpeakerId(): string {
  // 三角色等概率；保证不会偏袒任何一方
  const choices = ['timer', 'challenger', 'peacemaker'];
  let pick = choices[Math.floor(Math.random() * choices.length)];
  // 强制不能连续两次落到同一个角色（即使随机）
  if (pick === lastFallbackSpeakerId) {
    pick = choices[(choices.indexOf(pick) + 1) % choices.length];
  }
  lastFallbackSpeakerId = pick;
  return pick;
}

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
  // 使用非贪婪匹配，避免误把尾部说明文字一起吞进来
  const jsonMatch = cleaned.match(/\{[\s\S]*?\}/);
  return JSON.parse(jsonMatch ? jsonMatch[0] : cleaned);
}

// 去掉 LLM 偶尔会学歪的 "XX: " 前缀（最常见是模仿历史格式误写"王蕾: ..."）
// 限制前缀长度 1-25 字符，避免误伤正文中的"我有一个问题: ..."这种正常用法
function stripSpeakerPrefix(content: string): string {
  return content.replace(/^[^:：\n]{1,25}[:：]\s*/, '').trim();
}

// 尝试修复被 max_tokens 截断的不完整 JSON（最常见：字符串未闭合、对象/数组未闭合）
// 严格按 JSON 字符串规则数括号，跳过转义和字符串内的括号
function repairTruncatedJson(text: string): string {
  // 先剥掉可能漏出来的尾巴（说明文字、Markdown 等），只保留从首个 { 到末尾
  const firstBrace = text.indexOf('{');
  if (firstBrace === -1) throw new Error('no json object found');
  let core = text.slice(firstBrace);

  let openBraces = 0, openBrackets = 0, inString = false, escape = false;
  for (const c of core) {
    if (escape) { escape = false; continue; }
    if (c === '\\') { escape = true; continue; }
    if (c === '"') { inString = !inString; continue; }
    if (inString) continue;
    if (c === '{') openBraces++;
    else if (c === '}') openBraces--;
    else if (c === '[') openBrackets++;
    else if (c === ']') openBrackets--;
  }
  // 若在字符串里被掐断，先闭合字符串
  if (inString) core += '"';
  // 把没闭合的数组/对象补上
  core += ']'.repeat(Math.max(0, openBrackets));
  core += '}'.repeat(Math.max(0, openBraces));
  return core;
}

// 调用 LLM，返回解析后的 choices[0].message.content 文本
// timeoutMs：单次请求超时（毫秒），默认 45s。防止第三方网关挂起时拖垮整个 dev server
async function callLLM(
  baseUrl: string,
  apiKey: string,
  model: string,
  body: Record<string, unknown>,
  timeoutMs: number = 45000
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const responseText = await res.text();
    if (!res.ok) throw new Error(`LLM 请求失败 ${res.status}: ${responseText.slice(0, 200)}`);

    const data = JSON.parse(responseText);
    return data.choices?.[0]?.message?.content || '';
  } catch (err) {
    // 区分超时和其它错误，便于排查
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`LLM 请求超时（超过 ${timeoutMs / 1000}s 未响应），请检查网关连通性或模型是否卡住`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(request: Request) {
  try {
    const { action, history, currentQuestion, jdText, prompt, targetDimension } = await request.json();
    const { apiKey, baseUrl, model } = getEnvConfig();

    // 动作 1：两阶段 AI 队友接话 —— 先选人，再让人以自己人设说话
    if (action === 'next_speaker') {
      // 只取最近 8 条记录，避免 prompt 过长导致模型失焦
      const recentHistory = Array.isArray(history) ? history.slice(-8) : [];

      // ===== Stage 1：路由选人 =====
      const routerSystemPrompt = `# Role: 无领导小组群面调度大脑

你只做一件事：根据下面的讨论实录，决定下一位接话人是谁。

## 调度规则（互斥，命中即停）
- 候选人方案没考虑成本/落地风险 → \`challenger\` (李锐)
- 队友之间产生分歧 / 需要整合共识 → \`peacemaker\` (王萌)
- 讨论偏题 / 节奏失控 / 需要推进流程 → \`timer\` (张哲)
- 候选人刚发言还没人接话 → 默认 \`challenger\` 或 \`peacemaker\`

## 候选人称呼规范
- 文本里提到候选人必须用"候选人"或"你"，严禁用任何 AI 队友名字。

## 输出（只允许返回一个 JSON 对象，无任何额外文字）
{
  "speakerId": "challenger"
}`;

      // 专项补差：动态注入短板施压策略（常规场次 targetDimension 为空，不改变原逻辑）
      const pressurePrompt = targetDimension
        ? `\n\n## 本场为「专项补差训练」\n候选人的目标短板是「${getDimensionMeta(String(targetDimension)).label}」，调度时请刻意强化对该维度的施压：${getPressureRule(targetDimension)}`
        : '';

      let selectedId = 'challenger';
      try {
        const rawRouting = await callLLM(baseUrl, apiKey, model, {
          model,
          messages: [
            { role: 'system', content: `当前群面题目：【${currentQuestion}】\n\n${routerSystemPrompt}${pressurePrompt}` },
            ...recentHistory,
          ],
          temperature: 0.4,
          response_format: { type: 'json_object' },
        });
        const parsed = parseLLMJson(rawRouting);
        const candidate = String((parsed as { speakerId?: unknown }).speakerId || '').trim();
        selectedId = AGENT_NAMES[candidate] ? candidate : pickRandomSpeakerId();
      } catch {
        // 第一阶段失败：随机选人，不再默认张哲，避免"复读机"现象
        selectedId = pickRandomSpeakerId();
      }

      // ===== Stage 2：以选中角色的人设生成发言正文 =====
      // 关键：切换为单轮 prompt 而非多轮对话，避免 LLM 模仿历史里"张哲: ..."这种
      // "发言人: 内容"的多轮格式，产出幻觉前缀（如上一轮李锐误写"王蕾 (你): ..."）。
      const baseRolePrompt = AGENT_PROMPTS[selectedId as keyof typeof AGENT_PROMPTS];
      // 专项补差：给当前角色人设追加「对短板施压」指令
      const rolePrompt = targetDimension
        ? `${baseRolePrompt}\n\n【本场为专项补差训练，候选人的目标短板是「${getDimensionMeta(String(targetDimension)).label}」】\n请在发言中针对这一短板刻意施压：${getPressureRule(targetDimension)}`
        : baseRolePrompt;
      let spokenText = '';
      try {
        const historyText = (Array.isArray(recentHistory) ? recentHistory : [])
          .map((h: { role?: string; content?: unknown }) =>
            stripSpeakerPrefix(String(h.content ?? ''))
          )
          .filter((line: string) => line.length > 0)
          .join('\n');

        const userPrompt = `当前群面题目：【${currentQuestion}】

以下是刚才的群面讨论记录（已去除发言人前缀）：

${historyText || '（暂无历史发言）'}

---

现在轮到你（${AGENT_NAMES[selectedId]}）发言。请严格遵守：

1. **第一人称"我"**：以"我"开头，全程不要自报家门、不要复述"我是张哲/李锐/王萌"；
2. **不要捏造名字**：称呼候选人只用"候选人"或"你"，**严禁**捏造其他姓名（包括编造队友名、随机人名）；
3. **关键 — 不要输出前缀**：直接输出你的发言正文，**严禁**用 "XX: ..."、"（XX）: ..." 这种带名字前缀的格式（李锐上一轮就因为这一点输出了"王蕾 (你): ..."，是 bug）；
4. **不要 JSON、不要 Markdown 代码块**（不要 \`\`\` 包裹、不要加粗列表）；
5. 字数控制在 80-120 字，简明扼要；
6. 必须直接针对候选人的最新发言或队友最近的观点做出反应，不要泛泛而谈"大家说得都很好"。`;

        const rawSpeech = await callLLM(baseUrl, apiKey, model, {
          model,
          messages: [
            { role: 'system', content: rolePrompt },
            { role: 'user', content: userPrompt },
          ],
          temperature: 0.7,
        });
        spokenText = rawSpeech.trim();
        if (!spokenText) throw new Error('empty response');
      } catch {
        // 第二阶段失败 / 空响应：从该角色的应急池里抽一句
        spokenText = pickFallback(selectedId);
      }

      // 兜底再剥一层"XX: "前缀，防止 LLM 顽固还是输出了幻觉式前缀
      spokenText = stripSpeakerPrefix(spokenText);
      // 万一剥完后是空的，再回退一次
      if (!spokenText) spokenText = pickFallback(selectedId);

      return NextResponse.json({
        speakerId: selectedId,
        speakerName: AGENT_NAMES[selectedId],
        text: spokenText,
      });
    }

    // 动作 2：BEI 行为实证测评，生成四维胜任力评估报告
    if (action === 'evaluate') {
      const beiSystemPrompt = `# Role: 大厂资深 HRG / BEI 行为实证测评引擎

## 1. 核心规则
- **唯一评估靶心**：你只能且必须专门对名为"候选人 (你)"的发言进行打分和诊断！严禁在报告中评价AI队友。
- **言语锚点规则**：必须严格引述"候选人 (你)"发言稿中的原话作为行为锚点。

## 2. 严格输出 Schema
必须严格返回一个合法的 JSON 对象（不要带有任何 Markdown 标记或解释文字），格式如下：
{
  "score": 86,
  "role_tag": "框架推进者 / 冷静破局手",
  "dimensions": { "logic": 23, "leadership": 20, "teamwork": 22, "business_sense": 21 },
  "advantages": [ { "point": "逻辑严密", "evidence": "候选人说了..." } ],
  "disadvantages": [ { "point": "把控滞后", "evidence": "候选人...", "better_answer_demo": "建议话术：..." } ],
  "actionable_advice": "下次遭遇挑战顺势借机上位。",
  "loss_tags": [ { "label": "控场不足", "dimension": "leadership" } ],
  "typical_issues": [ { "dimension": "logic", "quote": "候选人原话片段...", "note": "一句话点评" } ]
}

## 3. 新增字段说明
- "loss_tags"：数组，2-4 个，每个元素含 "label"(精炼失分标签) 和 "dimension"(必须取值 logic/leadership/teamwork/business_sense 之一)。
- "typical_issues"：数组，1-3 个，每个元素含 "dimension"(同上取值)、"quote"(必须逐字引述候选人原话)、"note"(一句话点评问题所在)。`;

      // 截断到最近 16 条，避免 prompt 过长挤占输出空间
      const recentHistory = Array.isArray(history) ? history.slice(-16) : [];

      const rawContent = await callLLM(baseUrl, apiKey, model, {
        model,
        temperature: 0.3,
        // 关键：显式提高 token 上限。默认 2048 不够写完一份完整评估（advantages + disadvantages + 4 个维度 + 角色 + 建议话术）
        max_tokens: 6000,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: beiSystemPrompt },
          {
            role: 'user',
            content: `请按标准以纯 JSON 格式评估以下实录（只评估候选人！）：\n${JSON.stringify(recentHistory)}`,
          },
        ],
      });

      let resultJson: Record<string, unknown>;
      try {
        resultJson = parseLLMJson(rawContent);
      } catch (parseErr) {
        // 兜底：尝试修复被截断的 JSON
        try {
          resultJson = JSON.parse(repairTruncatedJson(rawContent));
        } catch {
          // 实在修不了：抛出带诊断信息的错误（前端弹窗会显示）
          throw new Error(
            `评估报告 JSON 解析失败: ${parseErr instanceof Error ? parseErr.message : String(parseErr)}\n响应长度 ${rawContent.length} 字符，前 200 字符: ${rawContent.substring(0, 200)}`
          );
        }
      }

      return NextResponse.json(resultJson);
    }

    // 动作 3 & 4：AI 随机出题 & JD 靶向出题
    if (action === 'generate_question' || action === 'generate_from_jd') {
      const prompts: Record<string, string> = {
        // 盲盒出题：前端按岗位传入 prompt；未传则用通用兜底
        generate_question: (prompt as string)?.trim() || '你是一位顶级面试官。请针对应届生出一道全新的群面讨论题。明确业务冲突，80-130字，直接输出文本，不要废话。',
        generate_from_jd: `你是一位顶级面试官。这是候选人的【招聘 JD】:\n${jdText?.slice(0, 1500)}\n请根据JD精准定制一道群面真题，要有明确业务冲突，80-130字，直接输出文本，不要废话。`,
      };

      const rawContent = await callLLM(baseUrl, apiKey, model, {
        model,
        messages: [{ role: 'system', content: prompts[action] }],
        temperature: 0.8,
      });

      return NextResponse.json({
        question: rawContent || '【通用群面】请结合目标岗位的核心职责与常见业务场景，讨论一个典型的工作难题与解决方案。',
      });
    }

    // 动作 5：专项补差出题 —— 根据短板维度生成定向题目（易暴露该短板的场景）
    if (action === 'generate_targeted_question') {
      const dimKey = String(targetDimension || '');
      const meta = getDimensionMeta(dimKey);
      const targetedPrompt = `你是一位顶级群面面试官。候选人当前最薄弱的胜任力维度是「${meta.label}」（${meta.labelEn}）。
请针对这一短板出一道全新的群面讨论题，题目场景要偏向「${meta.weakQuestionDirection}」，让候选人必须在讨论中暴露并锻炼该维度。
要求：明确业务冲突，80-130字，直接输出题目文本，不要解释出题意图、不要说废话。`;

      const rawContent = await callLLM(baseUrl, apiKey, model, {
        model,
        messages: [{ role: 'system', content: targetedPrompt }],
        temperature: 0.8,
      });

      return NextResponse.json({
        question: rawContent?.trim() || `【专项补差·${meta.label}】请围绕「${meta.weakQuestionDirection}」展开一场群面讨论，并形成可落地的团队方案。`,
        dimension: dimKey,
        targetLabel: meta.label,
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
