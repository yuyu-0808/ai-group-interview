// ============================================================================
// 成长数据 API —— 训练记录的 SQLite 存取 + 本地诊断计算
// 与 interview（LLM 交互）完全解耦：本路由只做「数据 + 纯本地统计」，不碰大模型
// ============================================================================

import { NextResponse } from 'next/server';
import { insertRecord, getAllRecords, clearRecords } from '@/lib/db';
import { diagnose } from '@/lib/diagnosis';
import type { TrainingRecordInput } from '@/lib/types';

// node:sqlite 依赖 Node runtime，禁用 Edge
export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET() {
  try {
    const records = getAllRecords();
    const diagnosis = diagnose(records);
    return NextResponse.json({ records, diagnosis });
  } catch (error) {
    console.error('Growth API Error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : '获取成长数据失败' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const { action, record } = await request.json();

    // 保存单场训练记录（幂等：同 session_id 重复上报会被忽略）
    if (action === 'save_record') {
      const rec = record as TrainingRecordInput;
      if (!rec?.session_id || !rec?.dimensions) {
        return NextResponse.json({ error: '缺少必要字段 session_id / dimensions' }, { status: 400 });
      }
      insertRecord(rec);
      const total = getAllRecords().length;
      return NextResponse.json({ ok: true, total });
    }

    // 拉取看板全部数据 + 诊断结果
    if (action === 'get_dashboard') {
      const records = getAllRecords();
      const diagnosis = diagnose(records);
      return NextResponse.json({ records, diagnosis });
    }

    // 清空训练记录（供重置 / 测试）
    if (action === 'clear_records') {
      const removed = clearRecords();
      return NextResponse.json({ ok: true, removed });
    }

    return NextResponse.json({ error: '无效的 action 类型' }, { status: 400 });
  } catch (error) {
    console.error('Growth API Error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : '后端异常' },
      { status: 500 }
    );
  }
}
