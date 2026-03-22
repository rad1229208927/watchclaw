/**
 * @file github.ts - GitHub 监控模块
 * @description 负责监控 GitHub 仓库变化，包括 Releases、Issues、PRs、Commits 等
 */

import axios, { AxiosRequestConfig } from 'axios';
import * as winston from 'winston';
import { DiffChecker, ChangeResult } from './diff';

/**
 * GitHub 监控类型
 */
export type GitHubWatchType = 'releases' | 'issues' | 'pulls' | 'commits' | 'discussions';

/**
 * GitHub 监控配置接口
 */
export interface GitHubConfig {
  id: string;
  name: string;
  owner: string;
  repo: string;
  watchType: GitHubWatchType;
  checkInterval: number;
  enabled: boolean;
  token?: string;
  filters?: {
    labels?: string[];
    state?: 'open' | 'closed' | 'all';
    author?: string;
  };
}

/**
 * GitHub 项目信息
 */
export interface GitHubItem {
  id: number | string;
  title: string;
  url: string;
  author: string;
  createdAt: string;
  updatedAt?: string;
  body?: string;
  labels?: string[];
  state?: string;
}

/**
 * 监控结果接口
 */
export interface GitHubMonitorResult {
  id: string;
  name: string;
  repo: string;
  watchType: GitHubWatchType;
  success: boolean;
  hasChanged: boolean;
  newItems: GitHubItem[];
  changeResult?: ChangeResult;
  error?: string;
  timestamp: number;
}

/**
 * GitHub 监控器类
 */
export class GitHubMonitor {
  private config: GitHubConfig;
  private logger: winston.Logger;
  private diffChecker: DiffChecker;
  private apiBaseUrl: string;
  private headers: Record<string, string>;

  constructor(config: GitHubConfig, logger?: winston.Logger) {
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
    this.apiBaseUrl = 'https://api.github.com';
    
    // 构建请求头
    this.headers = {
      'Accept': 'application/vnd.github.v3+json',
      'User-Agent': 'WatchClaw/1.0 (GitHub Monitor)'
    };

    // 如果提供了 token，添加认证
    if (config.token) {
      this.headers['Authorization'] = `token ${config.token}`;
    }
  }

  /**
   * 执行一次监控检查
   * @returns 监控结果
   */
  async check(): Promise<GitHubMonitorResult> {
    try {
      this.logger.info(`开始检查 GitHub：${this.config.name} (${this.config.owner}/${this.config.repo})`);

      // 获取最新项目列表
      const items = await this.fetchItems();
      
      // 转换为字符串用于对比
      const currentData = JSON.stringify(items.map(item => item.id));
      const previousData = this.diffChecker.getHistory(this.config.id);
      
      let hasChanged = false;
      let newItems: GitHubItem[] = [];
      let changeResult: ChangeResult | undefined;

      if (previousData) {
        // 检测 ID 列表变化
        const previousIds = new Set(JSON.parse(previousData));
        const currentIds = new Set(items.map(item => item.id));
        
        // 找出新增的项目
        newItems = items.filter(item => !previousIds.has(item.id));
        hasChanged = newItems.length > 0;

        if (hasChanged) {
          changeResult = {
            hasChanged: true,
            changes: [],
            summary: `新增 ${newItems.length} 个项目`,
            timestamp: Date.now()
          };
        }
      } else {
        // 首次检查，记录所有项目
        hasChanged = false;
      }

      // 更新历史记录
      this.diffChecker.updateHistory(this.config.id, currentData);

      const result: GitHubMonitorResult = {
        id: this.config.id,
        name: this.config.name,
        repo: `${this.config.owner}/${this.config.repo}`,
        watchType: this.config.watchType,
        success: true,
        hasChanged,
        newItems,
        changeResult,
        timestamp: Date.now()
      };

      if (hasChanged) {
        this.logger.warn(`检测到变化：${this.config.name} - 新增 ${newItems.length} 个项目`);
        newItems.forEach(item => {
          this.logger.debug(`  - ${item.title}: ${item.url}`);
        });
      } else {
        this.logger.debug(`无变化：${this.config.name}`);
      }

      return result;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '未知错误';
      this.logger.error(`GitHub 监控失败：${this.config.name} - ${errorMessage}`);
      
      return {
        id: this.config.id,
        name: this.config.name,
        repo: `${this.config.owner}/${this.config.repo}`,
        watchType: this.config.watchType,
        success: false,
        hasChanged: false,
        newItems: [],
        error: errorMessage,
        timestamp: Date.now()
      };
    }
  }

  /**
   * 获取项目列表
   * @returns 项目列表
   */
  private async fetchItems(): Promise<GitHubItem[]> {
    const endpoint = this.getApiEndpoint();
    const params = this.getQueryParams();

    const requestConfig: AxiosRequestConfig = {
      url: endpoint,
      method: 'GET',
      timeout: 10000,
      headers: this.headers,
      params
    };

    const response = await axios(requestConfig);
    
    // 处理不同类型的响应
    switch (this.config.watchType) {
      case 'releases':
        return this.parseReleases(response.data);
      case 'issues':
        return this.parseIssues(response.data);
      case 'pulls':
        return this.parsePulls(response.data);
      case 'commits':
        return this.parseCommits(response.data);
      case 'discussions':
        return this.parseDiscussions(response.data);
      default:
        return [];
    }
  }

  /**
   * 获取 API 端点
   * @returns API 端点 URL
   */
  private getApiEndpoint(): string {
    const { owner, repo, watchType } = this.config;
    
    switch (watchType) {
      case 'releases':
        return `${this.apiBaseUrl}/repos/${owner}/${repo}/releases`;
      case 'issues':
        return `${this.apiBaseUrl}/repos/${owner}/${repo}/issues`;
      case 'pulls':
        return `${this.apiBaseUrl}/repos/${owner}/${repo}/pulls`;
      case 'commits':
        return `${this.apiBaseUrl}/repos/${owner}/${repo}/commits`;
      case 'discussions':
        // Discussions 需要 GraphQL API
        return `${this.apiBaseUrl}/graphql`;
      default:
        throw new Error(`不支持的监控类型：${watchType}`);
    }
  }

  /**
   * 获取查询参数
   * @returns 查询参数对象
   */
  private getQueryParams(): Record<string, any> {
    const params: Record<string, any> = {
      per_page: 30,
      sort: 'created',
      direction: 'desc'
    };

    if (this.config.filters) {
      if (this.config.filters.state) {
        params.state = this.config.filters.state;
      }
      if (this.config.filters.labels && this.config.filters.labels.length > 0) {
        params.labels = this.config.filters.labels.join(',');
      }
    }

    return params;
  }

  /**
   * 解析 Releases 数据
   */
  private parseReleases(data: any[]): GitHubItem[] {
    return data.map(release => ({
      id: release.id,
      title: release.name || release.tag_name,
      url: release.html_url,
      author: release.author?.login || 'unknown',
      createdAt: release.created_at,
      updatedAt: release.published_at,
      body: release.body,
      state: release.draft ? 'draft' : 'published'
    }));
  }

  /**
   * 解析 Issues 数据
   */
  private parseIssues(data: any[]): GitHubItem[] {
    return data
      .filter(item => !item.pull_request) // 排除 PR
      .map(issue => ({
        id: issue.id,
        title: issue.title,
        url: issue.html_url,
        author: issue.user?.login || 'unknown',
        createdAt: issue.created_at,
        updatedAt: issue.updated_at,
        body: issue.body,
        labels: issue.labels?.map((l: any) => l.name) || [],
        state: issue.state
      }));
  }

  /**
   * 解析 Pull Requests 数据
   */
  private parsePulls(data: any[]): GitHubItem[] {
    return data.map(pr => ({
      id: pr.id,
      title: pr.title,
      url: pr.html_url,
      author: pr.user?.login || 'unknown',
      createdAt: pr.created_at,
      updatedAt: pr.updated_at,
      body: pr.body,
      labels: pr.labels?.map((l: any) => l.name) || [],
      state: pr.state
    }));
  }

  /**
   * 解析 Commits 数据
   */
  private parseCommits(data: any[]): GitHubItem[] {
    return data.map(commit => ({
      id: commit.sha,
      title: commit.commit?.message || 'No message',
      url: commit.html_url,
      author: commit.commit?.author?.name || 'unknown',
      createdAt: commit.commit?.author?.date,
      body: commit.commit?.message
    }));
  }

  /**
   * 解析 Discussions 数据（需要 GraphQL）
   */
  private parseDiscussions(data: any): GitHubItem[] {
    // Discussions 需要 GraphQL API，这里简化处理
    this.logger.warn('Discussions 监控需要 GraphQL API 支持，当前版本暂不支持');
    return [];
  }

  /**
   * 获取监控配置
   * @returns 配置对象
   */
  getConfig(): GitHubConfig {
    return { ...this.config };
  }

  /**
   * 更新监控配置
   * @param config - 新配置
   */
  updateConfig(config: Partial<GitHubConfig>): void {
    this.config = { ...this.config, ...config };
    
    // 更新 token
    if (config.token) {
      this.headers['Authorization'] = `token ${config.token}`;
    }
  }

  /**
   * 清除历史记录
   */
  clearHistory(): void {
    this.diffChecker.clearHistory(this.config.id);
    this.logger.info(`已清除 GitHub 历史记录：${this.config.id}`);
  }
}

/**
 * GitHub 监控管理器类
 */
export class GitHubMonitorManager {
  private monitors: Map<string, GitHubMonitor> = new Map();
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
   * @param config - GitHub 配置
   */
  addMonitor(config: GitHubConfig): void {
    if (!config.enabled) {
      this.logger.debug(`跳过禁用的 GitHub 监控：${config.name}`);
      return;
    }

    const monitor = new GitHubMonitor(config, this.logger);
    this.monitors.set(config.id, monitor);
    this.startMonitor(config.id);
    
    this.logger.info(`添加 GitHub 监控任务：${config.name}`);
  }

  /**
   * 启动监控任务
   * @param id - 监控任务 ID
   */
  startMonitor(id: string): void {
    const monitor = this.monitors.get(id);
    if (!monitor) {
      this.logger.error(`GitHub 监控任务不存在：${id}`);
      return;
    }

    this.stopMonitor(id);

    const config = monitor.getConfig();
    
    // 立即执行一次
    monitor.check();

    // 设置定时检查
    const timer = setInterval(async () => {
      await monitor.check();
    }, config.checkInterval);

    this.timers.set(id, timer);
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
    }
  }

  /**
   * 移除监控任务
   * @param id - 监控任务 ID
   */
  removeMonitor(id: string): void {
    this.stopMonitor(id);
    this.monitors.delete(id);
    this.logger.info(`移除 GitHub 监控任务：${id}`);
  }

  /**
   * 停止所有监控任务
   */
  stopAll(): void {
    for (const id of this.monitors.keys()) {
      this.stopMonitor(id);
    }
    this.monitors.clear();
    this.logger.info('已停止所有 GitHub 监控任务');
  }
}
