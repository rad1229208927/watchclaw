/**
 * @file diff.ts - 变化检测模块
 * @description 负责检测和比较内容变化，支持文本和结构化数据对比
 */

import * as diff from 'diff';

/**
 * 变化结果接口
 */
export interface ChangeResult {
  hasChanged: boolean;
  changes: Change[];
  summary: string;
  timestamp: number;
}

/**
 * 单个变化记录
 */
export interface Change {
  type: 'added' | 'removed' | 'modified';
  before?: string;
  after?: string;
  line?: number;
}

/**
 * 变化检测器类
 * 提供多种变化检测策略
 */
export class DiffChecker {
  private history: Map<string, string> = new Map();

  /**
   * 比较两个文本内容
   * @param previous - 之前的内容
   * @param current - 当前的内容
   * @returns 变化结果
   */
  compareText(previous: string, current: string): ChangeResult {
    const changes: Change[] = [];
    
    // 使用 diff 库进行详细对比
    const differences = diff.diffLines(previous, current, {
      ignoreWhitespace: false,
      newlineIsToken: true
    });

    let lineNumber = 1;
    for (const part of differences) {
      if (part.added) {
        changes.push({
          type: 'added',
          after: part.value.trim(),
          line: lineNumber
        });
      } else if (part.removed) {
        changes.push({
          type: 'removed',
          before: part.value.trim(),
          line: lineNumber
        });
      } else {
        lineNumber += part.count || 1;
      }
    }

    return {
      hasChanged: changes.length > 0,
      changes,
      summary: this.generateSummary(changes),
      timestamp: Date.now()
    };
  }

  /**
   * 检查内容是否发生变化（简单哈希比较）
   * @param id - 内容标识符
   * @param content - 当前内容
   * @returns 是否有变化
   */
  hasChanged(id: string, content: string): boolean {
    const previous = this.history.get(id);
    if (previous === undefined) {
      // 首次检查，保存内容
      this.history.set(id, content);
      return false;
    }
    
    return previous !== content;
  }

  /**
   * 更新历史记录
   * @param id - 内容标识符
   * @param content - 新内容
   */
  updateHistory(id: string, content: string): void {
    this.history.set(id, content);
  }

  /**
   * 获取历史记录
   * @param id - 内容标识符
   * @returns 历史内容或 undefined
   */
  getHistory(id: string): string | undefined {
    return this.history.get(id);
  }

  /**
   * 清除历史记录
   * @param id - 可选，指定清除的标识符，不传则清除全部
   */
  clearHistory(id?: string): void {
    if (id) {
      this.history.delete(id);
    } else {
      this.history.clear();
    }
  }

  /**
   * 生成变化摘要
   * @param changes - 变化列表
   * @returns 摘要字符串
   */
  private generateSummary(changes: Change[]): string {
    const added = changes.filter(c => c.type === 'added').length;
    const removed = changes.filter(c => c.type === 'removed').length;
    const modified = changes.filter(c => c.type === 'modified').length;

    const parts: string[] = [];
    if (added > 0) parts.push(`新增 ${added} 处`);
    if (removed > 0) parts.push(`删除 ${removed} 处`);
    if (modified > 0) parts.push(`修改 ${modified} 处`);

    return parts.length > 0 ? parts.join('，') : '无变化';
  }

  /**
   * 智能检测变化（忽略空白字符和格式）
   * @param previous - 之前的内容
   * @param current - 当前的内容
   * @returns 变化结果
   */
  compareSmart(previous: string, current: string): ChangeResult {
    // 规范化内容：移除多余空白、统一换行符
    const normalize = (text: string) => 
      text.replace(/\s+/g, ' ').trim().toLowerCase();
    
    const prevNormalized = normalize(previous);
    const currNormalized = normalize(current);

    // 如果规范化后相同，认为无实质性变化
    if (prevNormalized === currNormalized) {
      return {
        hasChanged: false,
        changes: [],
        summary: '无实质性变化',
        timestamp: Date.now()
      };
    }

    // 否则进行详细对比
    return this.compareText(previous, current);
  }
}

// 导出单例实例
export const diffChecker = new DiffChecker();
