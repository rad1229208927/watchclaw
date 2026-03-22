/**
 * @file index.ts - WatchClaw 主入口
 * @description 个人智能监控助手 - 监控网站/GitHub/API 变化，AI 分析并微信通知
 */

import * as fs from 'fs';
import * as path from 'path';
import * as winston from 'winston';
import * as cron from 'node-cron';
import { WebsiteConfig, MonitorManager } from './monitor';
import { GitHubConfig, GitHubMonitorManager } from './github';
import { Notifier, NotifierConfig, NotificationMessage } from './notifier';

/**
 * 完整配置接口
 */
interface AppConfig {
  monitor: {
    interval: number;
    timeout: number;
    userAgent: string;
  };
  github: {
    token: string;
    interval: number;
    apiBaseUrl: string;
  };
  notifier: NotifierConfig;
  targets: {
    websites: WebsiteConfig[];
    github: GitHubConfig[];
    apis: any[];
  };
  logging: {
    level: string;
    file: string;
    maxSize: string;
    maxFiles: string;
  };
}

/**
 * WatchClaw 主应用类
 */
class WatchClaw {
  private config: AppConfig;
  private logger: winston.Logger;
  private websiteMonitor: MonitorManager;
  private githubMonitor: GitHubMonitorManager;
  private notifier: Notifier;
  private jobs: cron.ScheduledTask[] = [];

  constructor(configPath: string) {
    // 加载配置
    this.config = this.loadConfig(configPath);
    
    // 初始化日志
    this.logger = this.initializeLogger();
    
    // 初始化监控管理器
    this.websiteMonitor = new MonitorManager(this.logger);
    this.githubMonitor = new GitHubMonitorManager(this.logger);
    
    // 初始化通知器
    this.notifier = new Notifier(this.config.notifier, this.logger);
    
    this.logger.info('WatchClaw 初始化完成');
  }

  /**
   * 加载配置文件
   * @param configPath - 配置文件路径
   * @returns 配置对象
   */
  private loadConfig(configPath: string): AppConfig {
    const absolutePath = path.resolve(configPath);
    
    if (!fs.existsSync(absolutePath)) {
      throw new Error(`配置文件不存在：${absolutePath}`);
    }

    const configContent = fs.readFileSync(absolutePath, 'utf-8');
    return JSON.parse(configContent);
  }

  /**
   * 初始化日志系统
   * @returns Winston 日志实例
   */
  private initializeLogger(): winston.Logger {
    const logDir = path.dirname(this.config.logging.file);
    
    // 确保日志目录存在
    if (!fs.existsSync(logDir)) {
      fs.mkdirSync(logDir, { recursive: true });
    }

    return winston.createLogger({
      level: this.config.logging.level,
      format: winston.format.combine(
        winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
        winston.format.errors({ stack: true }),
        winston.format.splat(),
        winston.format.json()
      ),
      defaultMeta: { service: 'watchclaw' },
      transports: [
        new winston.transports.File({
          filename: this.config.logging.file,
          maxsize: 10 * 1024 * 1024, // 10MB
          maxFiles: 5
        }),
        new winston.transports.Console({
          format: winston.format.combine(
            winston.format.colorize(),
            winston.format.simple()
          )
        })
      ]
    });
  }

  /**
   * 启动应用
   */
  async start(): Promise<void> {
    this.logger.info('启动 WatchClaw...');

    // 添加网站监控任务
    for (const website of this.config.targets.websites) {
      if (website.enabled) {
        this.websiteMonitor.addMonitor({
          ...website,
          checkInterval: website.checkInterval || this.config.monitor.interval
        });
      }
    }

    // 添加 GitHub 监控任务
    for (const github of this.config.targets.github) {
      if (github.enabled) {
        this.githubMonitor.addMonitor({
          ...github,
          token: github.token || this.config.github.token,
          checkInterval: github.checkInterval || this.config.github.interval
        });
      }
    }

    // 设置定时任务：定期检查并发送汇总通知
    this.setupScheduledJobs();

    this.logger.info('WatchClaw 启动完成，监控任务已就绪');
  }

  /**
   * 设置定时任务
   */
  private setupScheduledJobs(): void {
    // 每小时发送一次汇总报告（如果需要）
    const hourlyJob = cron.schedule('0 * * * *', async () => {
      this.logger.info('执行每小时定时任务');
      // 可以在这里添加汇总逻辑
    });

    this.jobs.push(hourlyJob);
  }

  /**
   * 停止应用
   */
  stop(): void {
    this.logger.info('停止 WatchClaw...');

    // 停止所有监控任务
    this.websiteMonitor.stopAll();
    this.githubMonitor.stopAll();

    // 停止定时任务
    this.jobs.forEach(job => job.stop());
    this.jobs = [];

    this.logger.info('WatchClaw 已停止');
  }

  /**
   * 发送通知
   * @param message - 通知消息
   */
  async notify(message: NotificationMessage): Promise<void> {
    await this.notifier.send(message);
  }

  /**
   * 测试通知
   */
  async testNotification(): Promise<void> {
    this.logger.info('发送测试通知...');
    const result = await this.notifier.testConnection();
    this.logger.info(`测试结果：${result.message}`);
  }

  /**
   * 获取监控状态
   * @returns 状态信息
   */
  getStatus(): {
    websiteMonitors: number;
    githubMonitors: number;
    active: boolean;
  } {
    return {
      websiteMonitors: this.websiteMonitor.getAllMonitors().length,
      githubMonitors: 0, // GitHub monitor manager doesn't expose this
      active: true
    };
  }
}

/**
 * 主函数
 */
async function main(): Promise<void> {
  // 获取配置文件路径
  const configPath = process.env.WATCHCLAW_CONFIG || 
                    path.join(__dirname, '..', 'config.json');

  try {
    const app = new WatchClaw(configPath);
    
    // 处理进程信号
    process.on('SIGINT', () => {
      console.log('\n收到中断信号，正在关闭...');
      app.stop();
      process.exit(0);
    });

    process.on('SIGTERM', () => {
      console.log('\n收到终止信号，正在关闭...');
      app.stop();
      process.exit(0);
    });

    // 启动应用
    await app.start();

    // 如果命令行参数包含 --test，发送测试通知
    if (process.argv.includes('--test')) {
      await app.testNotification();
    }

  } catch (error) {
    console.error('启动失败:', error instanceof Error ? error.message : error);
    process.exit(1);
  }
}

// 导出主要类供其他模块使用
export { WatchClaw, AppConfig };

// 运行主函数
if (require.main === module) {
  main();
}
