// ============================================================================
// SQLite 持久化层 —— 使用 Node 22 内置 node:sqlite（零外部依赖）
// 通过 globalThis 缓存连接，避免 Next.js dev 热更新时重复建连接
// ============================================================================

import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import type { TrainingRecord, TrainingRecordInput } from './types';

// 表结构：维度得分 / 失分标签 / 典型问题统一存 JSON 字段，
// 后续新增测评维度无需改表（新增维度只往 JSON 里加 key），天然兼容扩展
const SCHEMA = `
CREATE TABLE IF NOT EXISTS training_records (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id         TEXT NOT NULL UNIQUE,
  position_id        TEXT,
  position_label     TEXT,
  question           TEXT,
  mode               TEXT NOT NULL DEFAULT 'standard',
  target_dimension   TEXT,
  started_at         TEXT,
  duration_seconds   INTEGER NOT NULL DEFAULT 0,
  total_score        INTEGER,
  role_tag           TEXT,
  dimensions_json    TEXT NOT NULL DEFAULT '{}',
  loss_tags_json     TEXT NOT NULL DEFAULT '[]',
  typical_issues_json TEXT NOT NULL DEFAULT '[]',
  actionable_advice  TEXT,
  advantages_json    TEXT NOT NULL DEFAULT '[]',
  disadvantages_json TEXT NOT NULL DEFAULT '[]',
  transcript_json    TEXT NOT NULL DEFAULT '[]',
  created_at         TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_records_created_at ON training_records(created_at);
`;

// 旧库迁移：为已存在的数据库补齐后加的列（advantages / disadvantages / transcript）
function ensureColumns(db: Db): void {
  const cols = db.prepare('PRAGMA table_info(training_records)').all() as { name: string }[];
  const existing = new Set(cols.map((c) => c.name));
  const toAdd: [string, string][] = [
    ['advantages_json', "TEXT NOT NULL DEFAULT '[]'"],
    ['disadvantages_json', "TEXT NOT NULL DEFAULT '[]'"],
    ['transcript_json', "TEXT NOT NULL DEFAULT '[]'"],
  ];
  for (const [name, def] of toAdd) {
    if (!existing.has(name)) {
      db.exec(`ALTER TABLE training_records ADD COLUMN ${name} ${def}`);
    }
  }
}

type Db = DatabaseSync;

function getDb(): Db {
  const g = globalThis as unknown as { __aiInterviewDb?: Db };
  if (g.__aiInterviewDb) return g.__aiInterviewDb;

  const dataDir = path.join(process.cwd(), 'data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  const dbPath = path.join(dataDir, 'interview.db');
  const db = new DatabaseSync(dbPath);
  db.exec(SCHEMA);
  ensureColumns(db); // 旧库迁移：补齐后加的完整报告字段列
  g.__aiInterviewDb = db;
  return db;
}

// 序列化：把结构化字段压缩成 JSON 字符串
function serialize(record: TrainingRecordInput) {
  return {
    session_id: record.session_id,
    position_id: record.position_id,
    position_label: record.position_label,
    question: record.question,
    mode: record.mode,
    target_dimension: record.target_dimension ?? null,
    started_at: record.started_at,
    duration_seconds: record.duration_seconds,
    total_score: record.total_score,
    role_tag: record.role_tag,
    dimensions_json: JSON.stringify(record.dimensions ?? {}),
    loss_tags_json: JSON.stringify(record.loss_tags ?? []),
    typical_issues_json: JSON.stringify(record.typical_issues ?? []),
    actionable_advice: record.actionable_advice,
    advantages_json: JSON.stringify(record.advantages ?? []),
    disadvantages_json: JSON.stringify(record.disadvantages ?? []),
    transcript_json: JSON.stringify(record.transcript ?? []),
  };
}

// 反序列化：把数据库行还原成结构化对象
function deserialize(row: Record<string, unknown>): TrainingRecord {
  return {
    id: row.id as number,
    session_id: row.session_id as string,
    position_id: (row.position_id as string) || '',
    position_label: (row.position_label as string) || '',
    question: (row.question as string) || '',
    mode: (row.mode as TrainingRecord['mode']) || 'standard',
    target_dimension: (row.target_dimension as string | null) ?? null,
    started_at: (row.started_at as string) || '',
    duration_seconds: (row.duration_seconds as number) || 0,
    total_score: (row.total_score as number) || 0,
    role_tag: (row.role_tag as string) || '',
    dimensions: JSON.parse((row.dimensions_json as string) || '{}'),
    loss_tags: JSON.parse((row.loss_tags_json as string) || '[]'),
    typical_issues: JSON.parse((row.typical_issues_json as string) || '[]'),
    actionable_advice: (row.actionable_advice as string) || '',
    advantages: JSON.parse((row.advantages_json as string) || '[]'),
    disadvantages: JSON.parse((row.disadvantages_json as string) || '[]'),
    transcript: JSON.parse((row.transcript_json as string) || '[]'),
    created_at: (row.created_at as string) || '',
  };
}

// 插入一条训练记录
export function insertRecord(record: TrainingRecordInput): number {
  const db = getDb();
  const s = serialize(record);
  const stmt = db.prepare(
    `INSERT INTO training_records
      (session_id, position_id, position_label, question, mode, target_dimension,
       started_at, duration_seconds, total_score, role_tag, dimensions_json,
       loss_tags_json, typical_issues_json, actionable_advice,
       advantages_json, disadvantages_json, transcript_json)
     VALUES
      (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(session_id) DO NOTHING`
  );
  const result = stmt.run(
    s.session_id, s.position_id, s.position_label, s.question, s.mode, s.target_dimension,
    s.started_at, s.duration_seconds, s.total_score, s.role_tag, s.dimensions_json,
    s.loss_tags_json, s.typical_issues_json, s.actionable_advice,
    s.advantages_json, s.disadvantages_json, s.transcript_json
  );
  return Number(result.lastInsertRowid);
}

// 拉取全部训练记录（按时间正序，供诊断与图表按场次展开）
export function getAllRecords(): TrainingRecord[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM training_records ORDER BY created_at ASC, id ASC').all();
  return (rows as Record<string, unknown>[]).map(deserialize);
}

// 清空训练记录（供用户重置数据 / 测试）
export function clearRecords(): number {
  const db = getDb();
  const result = db.prepare('DELETE FROM training_records').run();
  return Number(result.changes);
}
