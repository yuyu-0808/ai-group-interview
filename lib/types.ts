// ============================================================================
// 共享类型定义 —— 诊断 / 看板 / 训练记录
// 与 interview 核心逻辑解耦，仅承载「数据结构」约定
// ============================================================================

// 维度得分：key 用 string 而非固定 union，未来新增测评维度只需改维度配置，
// 无需改动表结构与类型定义（呼应「留扩展位」要求）
export type DimensionScores = Record<string, number>;

// 失分标签：大模型在评估时输出的结构化标签（关联到具体维度）
export type LossTag = {
  label: string; // 失分标签，如 "控场不足" / "逻辑跳跃"
  dimension: string; // 关联维度 key
};

// 典型问题：候选人在本场中暴露问题的原文片段 + 简短点评
export type TypicalIssue = {
  dimension: string; // 关联维度 key
  quote: string; // 候选人原话片段
  note?: string; // 一句话点评（可选）
};

// 高光时刻（优势项）：point + 实证原话
export type AdvantageItem = { point: string; evidence?: string };

// 风险短板（劣势项）：point + 实证 + 可选满分话术
export type DisadvantageItem = { point: string; evidence?: string; better_answer_demo?: string };

// 对话回放条目
export type TranscriptItem = { speaker: string; text: string; isUser: boolean };

// 训练模式：standard=常规群面，targeted=专项补差训练
export type TrainingMode = 'standard' | 'targeted';

// 前端上报的单场训练数据（报告生成后由主页面提交给 growth API 入库）
export type TrainingRecordInput = {
  session_id: string;
  position_id: string;
  position_label: string;
  question: string;
  mode: TrainingMode;
  target_dimension?: string | null; // 专项训练时的目标短板维度
  started_at: string; // ISO 时间
  duration_seconds: number; // 实际训练时长（秒）
  total_score: number; // 总分 0-100
  role_tag: string;
  dimensions: DimensionScores;
  loss_tags: LossTag[];
  typical_issues: TypicalIssue[];
  actionable_advice: string;
  // 完整报告内容（用于历史回看 + 下载 HTML）
  advantages: AdvantageItem[];
  disadvantages: DisadvantageItem[];
  transcript: TranscriptItem[];
};

// 数据库中的完整记录（在 input 基础上增加主键与落库时间）
export type TrainingRecord = TrainingRecordInput & {
  id: number;
  created_at: string;
};

// 评估报告扩展字段（evaluate 接口在原有四维基础上新增的部分）
export type EvaluationReport = {
  score: number;
  role_tag: string;
  dimensions: DimensionScores;
  advantages: { point: string; evidence: string }[];
  disadvantages: { point: string; evidence: string; better_answer_demo?: string }[];
  actionable_advice: string;
  // 新增：结构化失分标签 + 典型问题原文（短板诊断的数据来源）
  loss_tags?: LossTag[];
  typical_issues?: TypicalIssue[];
};
