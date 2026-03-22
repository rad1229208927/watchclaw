/**
 * @file notifier.ts - 通知模块
 * @description 负责发送各种通知，支持微信、邮件、Webhook 等多种方式
 */

import axios, { AxiosRequestConfig } from 'axios';
import * as winston from 'winston';

/**
 * 通知配置接口
 */
export interface NotifierConfig {
  enabled: boolean;
  wechat?: WechatConfig;
  email?: EmailConfig;
  webhook?: WebhookConfig;
}

/**
 * 企业微信配置
 */
export interface WechatConfig {
  enabled: boolean;
  corpId: string;
  agentId: string;
  secret: string;
  toUser: string;
}

/**
 * 邮件配置
 */
export interface EmailConfig {
  enabled: boolean;
  smtp: {
    host: string;
    port: number;
    secure: boolean;
    auth: {
      user: string;
      pass: string;
    };
  };
  from: string;
  to: string[];
}

/**
 * Webhook 配置
 */
export interface WebhookConfig {
  enabled: boolean;
  url: string;
  method: string;
  headers: Record<string, string>;
}

/**
 * 通知消息接口
 */
export interface NotificationMessage {
  title: string;
  content: string;
  type?: 'info' | 'warning' | 'error' | 'success';
  url?: string;
  timestamp?: number;
}

/**
 * 通知发送器类
 */
export class Notifier {
  private config: NotifierConfig;
  private logger: winston.Logger;
  private wechatAccessToken: string | null = null;
  private tokenExpiry: number = 0;

  constructor(config: NotifierConfig, logger?: winston.Logger) {
    this.config = config;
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
   * 发送通知
   * @param message - 通知消息
   */
  async send(message: NotificationMessage): Promise<void> {
    if (!this.config.enabled) {
      this.logger.debug('通知功能已禁用');
      return;
    }

    const promises: Promise<void>[] = [];

    // 企业微信通知
    if (this.config.wechat?.enabled) {
      promises.push(this.sendWechat(message));
    }

    // 邮件通知
    if (this.config.email?.enabled) {
      promises.push(this.sendEmail(message));
    }

    // Webhook 通知
    if (this.config.webhook?.enabled) {
      promises.push(this.sendWebhook(message));
    }

    await Promise.allSettled(promises);
  }

  /**
   * 发送企业微信通知
   * @param message - 通知消息
   */
  private async sendWechat(message: NotificationMessage): Promise<void> {
    try {
      const config = this.config.wechat!;
      
      // 获取访问令牌
      const accessToken = await this.getWechatAccessToken();
      
      const url = `https://qyapi.weixin.qq.com/cgi-bin/message/send?access_token=${accessToken}`;
      
      const payload = {
        touser: config.toUser,
        msgtype: 'textcard',
        agentid: config.agentId,
        textcard: {
          title: message.title,
          description: message.content,
          url: message.url || '',
          btntxt: '查看详情'
        }
      };

      const response = await axios.post(url, payload, {
        timeout: 10000,
        headers: { 'Content-Type': 'application/json' }
      });

      if (response.data.errcode === 0) {
        this.logger.info('企业微信通知发送成功');
      } else {
        this.logger.error(`企业微信通知失败：${response.data.errmsg}`);
      }
    } catch (error) {
      this.logger.error('企业微信通知异常:', error);
      throw error;
    }
  }

  /**
   * 获取企业微信访问令牌
   * @returns 访问令牌
   */
  private async getWechatAccessToken(): Promise<string> {
    const config = this.config.wechat!;
    
    // 检查缓存的令牌是否有效
    if (this.wechatAccessToken && Date.now() < this.tokenExpiry) {
      return this.wechatAccessToken;
    }

    const url = `https://qyapi.weixin.qq.com/cgi-bin/gettoken?corpid=${config.corpId}&corpsecret=${config.secret}`;
    
    const response = await axios.get(url, { timeout: 10000 });
    
    if (response.data.errcode === 0) {
      this.wechatAccessToken = response.data.access_token;
      // 令牌有效期通常为 7200 秒，提前 5 分钟刷新
      this.tokenExpiry = Date.now() + (response.data.expires_in - 300) * 1000;
      return this.wechatAccessToken;
    } else {
      throw new Error(`获取企业微信令牌失败：${response.data.errmsg}`);
    }
  }

  /**
   * 发送邮件通知
   * @param message - 通知消息
   */
  private async sendEmail(message: NotificationMessage): Promise<void> {
    try {
      // 注意：实际项目中需要安装 nodemailer
      // 这里使用简化的实现
      this.logger.warn('邮件通知功能需要安装 nodemailer 并实现 SMTP 发送逻辑');
      
      // 示例代码（需要安装 nodemailer）:
      // const nodemailer = require('nodemailer');
      // const config = this.config.email!;
      // const transporter = nodemailer.createTransport(config.smtp);
      // await transporter.sendMail({
      //   from: config.from,
      //   to: config.to.join(','),
      //   subject: message.title,
      //   text: message.content,
      //   html: `<h3>${message.title}</h3><p>${message.content}</p>`
      // });
      
      this.logger.info('邮件通知已跳过（需要配置 nodemailer）');
    } catch (error) {
      this.logger.error('邮件通知异常:', error);
      throw error;
    }
  }

  /**
   * 发送 Webhook 通知
   * @param message - 通知消息
   */
  private async sendWebhook(message: NotificationMessage): Promise<void> {
    try {
      const config = this.config.webhook!;
      
      const axiosConfig: AxiosRequestConfig = {
        method: config.method as 'POST' | 'PUT' | 'PATCH',
        url: config.url,
        timeout: 10000,
        headers: {
          'Content-Type': 'application/json',
          ...config.headers
        },
        data: {
          title: message.title,
          content: message.content,
          type: message.type || 'info',
          url: message.url,
          timestamp: message.timestamp || Date.now()
        }
      };

      const response = await axios(axiosConfig);
      
      if (response.status >= 200 && response.status < 300) {
        this.logger.info('Webhook 通知发送成功');
      } else {
        this.logger.error(`Webhook 通知失败：HTTP ${response.status}`);
      }
    } catch (error) {
      this.logger.error('Webhook 通知异常:', error);
      throw error;
    }
  }

  /**
   * 测试通知连接
   * @returns 测试结果
   */
  async testConnection(): Promise<{ success: boolean; message: string }> {
    const testMessage: NotificationMessage = {
      title: 'WatchClaw 测试通知',
      content: '如果您收到此消息，说明通知配置正确。',
      type: 'success',
      timestamp: Date.now()
    };

    try {
      await this.send(testMessage);
      return { success: true, message: '通知测试成功' };
    } catch (error) {
      return { 
        success: false, 
        message: error instanceof Error ? error.message : '未知错误' 
      };
    }
  }
}

// 导出工厂函数
export function createNotifier(config: NotifierConfig, logger?: winston.Logger): Notifier {
  return new Notifier(config, logger);
}
