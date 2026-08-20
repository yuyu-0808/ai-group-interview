// ============================================================================
// 测评维度元数据配置 —— 扩展新维度的唯一入口
// 未来要加新维度：在这里加一项 + 在 evaluate prompt 的 Schema 里加对应 key 即可，
// 数据库（JSON 字段）与诊断算法无需改动。
// ============================================================================

export type DimensionMeta = {
  key: string;
  label: string; // 中文名
  labelEn: string; // 英文名
  color: string; // 图表 / 标签主色
  max: number; // 该维度满分
  // 短板时专项出题的「场景方向」：出题 prompt 会据此生成易暴露该短板的问题
  weakQuestionDirection: string;
  // 通用提升建议（诊断结论里引用）
  coachTip: string;
};

export const DIMENSIONS: DimensionMeta[] = [
  {
    key: 'logic',
    label: '逻辑思维',
    labelEn: 'Logic',
    color: '#3b82f6',
    max: 25,
    weakQuestionDirection: '信息量大、要素多、需要快速搭框架、容易跑题绕晕的复杂业务问题',
    coachTip: '发言前先给「结论 + 三点论据」的骨架，再展开细节，避免想到哪说到哪。',
  },
  {
    key: 'leadership',
    label: '领导力',
    labelEn: 'Leadership',
    color: '#f43f5e',
    max: 25,
    weakQuestionDirection: '多方观点严重分歧、讨论容易冷场或跑偏、需要有人拍板推进并控场的开放式问题',
    coachTip: '主动认领「推进者」角色：定节奏、拉共识、适时总结并给出下一步，把场子带起来。',
  },
  {
    key: 'teamwork',
    label: '团队协作',
    labelEn: 'Teamwork',
    color: '#f59e0b',
    max: 25,
    weakQuestionDirection: '观点冲突激烈、需要协调妥协、倾听并整合他人意见才能收敛共识的博弈型问题',
    coachTip: '先接住别人的观点（「我认同 XX 的 XX 点」）再补充差异，分歧时找折中而不是硬扛。',
  },
  {
    key: 'business_sense',
    label: '商业敏感度',
    labelEn: 'Business',
    color: '#10b981',
    max: 25,
    weakQuestionDirection: '涉及成本收益、ROI、定价与商业化落地权衡的经营决策类问题',
    coachTip: '习惯性地追问「谁来付费、成本多少、怎么衡量回报」，把方案落到商业闭环上。',
  },
];

export const DIMENSION_MAP: Record<string, DimensionMeta> = Object.fromEntries(
  DIMENSIONS.map((d) => [d.key, d])
);

export function getDimensionMeta(key: string): DimensionMeta {
  return DIMENSION_MAP[key] || { key, label: key, labelEn: key, color: '#6366f1', max: 25, weakQuestionDirection: '', coachTip: '' };
}
