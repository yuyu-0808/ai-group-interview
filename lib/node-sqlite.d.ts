// node:sqlite 最小类型声明
// @types/node@20 尚未内置 node:sqlite 的类型（该模块类型在 @types/node@22+ 才提供），
// 这里手动声明本项目用到的 API，运行时由 Node 22 内置模块提供真实实现。
declare module 'node:sqlite' {
  export class StatementSync {
    run(...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint };
    get(...params: unknown[]): unknown;
    all(...params: unknown[]): unknown[];
  }

  export class DatabaseSync {
    constructor(path: string);
    exec(sql: string): void;
    prepare(sql: string): StatementSync;
  }
}
