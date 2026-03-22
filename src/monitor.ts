/**
 * @file monitor.ts - 网页监控模块
 * @description 负责监控网页内容变化，支持 CSS 选择器提取和智能对比
 */

import axios, { AxiosRequestConfig } from 'axios';
import * as cheerio from 'cheerio';
import * as winston from 'winston';
import { DiffChecker, ChangeResult } from './diff';

/**
 * 网站监控配置接口
 */
export interface WebsiteConfig {
  id: string;
  name: string;
  url: string;
  selector?: string;
  checkInterval: number;
  enabled: boolean;
  headers?: Record<string, string>;
}

/**
 * 监控结果接口
 */
export interface MonitorResult {
  id: string;
  name: string;
  url: string;
  success: boolean;
  hasChanged: boolean;
  changeResult?: ChangeResult;
  content?: string;
  error?: string;
  timestamp: number;
  statusCode?: number;
}

/**
 * 网页监控器类
 */
export class WebsiteMonitor {
  private config: WebsiteConfig;
  private logger: winston.Logger;
  private diffChecker: DiffChecker;
  private defaultHeaders: Record<string, string>;

  constructor(config: WebsiteConfig, logger?: winston.Logger) {
    this.config = config;
    this.logger = logger || winston.createLogger({
      level: 'info',
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.simple()
      ),
      transports: [new winston.transports.Console()]
    });
    this.diffChecker = new DiffChecker();
    
    // 默认请求头
    this.defaultHeaders = {
      'User-Agent': 'WatchClaw/1.0 (Website Monitor)',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
      ...config.headers
    };
  }

  /**
   * 执行一次监控检查
   * @returns 监控结果
   */
  async check(): Promise<MonitorResult> {
    const startTime = Date.now();
    
    try {
      this.logger.info(`开始检查网站：${this.config.name} (${this.config.url})`);

      // 配置请求选项
      const requestConfig: AxiosRequestConfig = {
        url: this.config.url,
        method: 'GET',
        timeout: 10000,
        headers: this.defaultHeaders,
        maxRedirects: 5,
        validateStatus: (status) => status >= 200 && status < 400
      };

      // 发送 HTTP 请求
      const response = await axios(requestConfig);
      
      if (response.status >= 400) {
        return {
          id: this.config.id,
          name: this.config.name,
          url: this.config.url,
          success: false,
          hasChanged: false,
          error: `HTTP 错误：${response.status}`,
          timestamp: Date.now(),
          statusCode: response.status
        };
      }

      // 提取内容
      const content = this.extractContent(response.data);
      
      // 检查变化
      const previousContent = this.diffChecker.getHistory(this.config.id);
      let changeResult: ChangeResult | undefined;
      let hasChanged = false;

      if (previousContent) {
        changeResult = this.diffChecker.compareSmart(previousContent, content);
        hasChanged = changeResult.hasChanged;
      }

      // 更新历史记录
      this.diffChecker.updateHistory(this.config.id, content);

      const result: MonitorResult = {
        id: this.config.id,
        name: this.config.name,
        url: this.config.url,
        success: true,
        hasChanged,
        changeResult,
        content: hasChanged ? content : undefined,
        timestamp: Date.now(),
        statusCode: response.status
      };

      if (hasChanged) {
        this.logger.warn(`检测到变化：${this.config.name} - ${changeResult?.summary}`);
      } else {
        this.logger.debug(`无变化：${this.config.name}`);
      }

      return result;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '未知错误';
      this.logger.error(`监控失败：${this.config.name} - ${errorMessage}`);
      
      return {
        id: this.config.id,
        name: this.config.name,
        url: this.config.url,
        success: false,
        hasChanged: false,
        error: errorMessage,
        timestamp: Date.now()
      };
    }
  }

  /**
   * 从 HTML 中提取内容
   * @param html - HTML 内容
   * @returns 提取的文本内容
   */
  private extractContent(html: string): string {
    const $ = cheerio.load(html);

    // 如果指定了选择器，只提取该部分内容
    if (this.config.selector) {
      const element = $(this.config.selector);
      if (element.length > 0) {
        return element.text().trim();
      }
      this.logger.warn(`选择器未匹配到元素：${this.config.selector}`);
    }

    // 默认提取 body 内容
    return $('body').text().trim();
  }

  /**
   * 获取监控配置
   * @returns 配置对象
   */
  getConfig(): WebsiteConfig {
    return { ...this.config };
  }

  /**
   * 更新监控配置
   * @param config - 新配置
   */
  updateConfig(config: Partial<WebsiteConfig>): void {
    this.config = { ...this.config, ...config };
  }

  /**
   * 清除历史记录
   */
  clearHistory(): void {
    this.diffChecker.clearHistory(this.config.id);
    this.logger.info(`已清除历史记录：${this.config.id}`);
  }
}

/**
 * 监控管理器类
 * 管理多个网站监控任务
 */
export class MonitorManager {
  private monitors: Map<string, WebsiteMonitor> = new Map();
  private timers: Map<string, NodeJS.Timeout> = new Map();
  private logger: winston.Logger;

  constructor(logger?: winston.Logger) {
    this.logger = logger || winston.createLogger({
      level: 'info',
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.simple()
      ),
      transports: [new winston.transports.Console()]
    });
  }

  /**
   * 添加监控任务
   * @param config - 网站配置
   */
  addMonitor(config: WebsiteConfig): void {
    if (!config.enabled) {
      this.logger.debug(`跳过禁用的监控：${config.name}`);
      return;
    }

    const monitor = new WebsiteMonitor(config, this.logger);
    this.monitors.set(config.id, monitor);
    this.startMonitor(config.id);
    
    this.logger.info(`添加监控任务：${config.name}`);
  }

  /**
   * 启动监控任务
   * @param id - 监控任务 ID
   */
  startMonitor(id: string): void {
    const monitor = this.monitors.get(id);
    if (!monitor) {
      this.logger.error(`监控任务不存在：${id}`);
      return;
    }

    // 清除现有的定时器
    this.stopMonitor(id);

    const config = monitor.getConfig();
    
    // 立即执行一次
    monitor.check();

    // 设置定时检查
    const timer = setInterval(async () => {
      await monitor.check();
    }, config.checkInterval);

    this.timers.set(id, timer);
    this.logger.debug(`启动监控定时器：${config.name}, 间隔：${config.checkInterval}ms`);
  }

  /**
   * 停止监控任务
   * @param id - 监控任务 ID
   */
  stopMonitor(id: string): void {
    const timer = this.timers.get(id);
    if (timer) {
      clearInterval(timer);
      this.timers.delete(id);
      this.logger.debug(`停止监控定时器：${id}`);
    }
  }

  /**
   * 移除监控任务
   * @param id - 监控任务 ID
   */
  removeMonitor(id: string): void {
    this.stopMonitor(id);
    this.monitors.delete(id);
    this.logger.info(`移除监控任务：${id}`);
  }

  /**
   * 获取所有监控任务
   * @returns 监控任务列表
   */
  getAllMonitors(): WebsiteMonitor[] {
    return Array.from(this.monitors.values());
  }

  /**
   * 停止所有监控任务
   */
  stopAll(): void {
    for (const id of this.monitors.keys()) {
      this.stopMonitor(id);
    }
    this.monitors.clear();
    this.logger.info('已停止所有监控任务');
  }
}
