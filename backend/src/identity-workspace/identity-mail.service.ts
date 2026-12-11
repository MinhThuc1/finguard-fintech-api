import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';

export interface MailDeliveryResult {
  delivered: boolean;
  transport: 'smtp' | 'console-dev' | 'smtp-error';
}

@Injectable()
export class IdentityMailService {
  private readonly logger = new Logger(IdentityMailService.name);
  private transporter: Transporter | null = null;

  constructor(private readonly configService: ConfigService) {}

  private isNonProd(): boolean {
    const appEnv = (
      this.configService.get<string>('APP_ENV') ??
      this.configService.get<string>('NODE_ENV', 'development')
    )
      .trim()
      .toLowerCase();
    return appEnv !== 'production';
  }

  private getAppPublicUrl(): string {
    const raw =
      this.configService.get<string>('APP_PUBLIC_URL') ??
      this.configService.get<string>('FRONTEND_URL') ??
      'http://localhost:5173';
    return raw.replace(/\/+$/, '');
  }

  private getTransporter(): Transporter | null {
    if (this.transporter) return this.transporter;

    const host = this.configService.get<string>('SMTP_HOST')?.trim();
    if (!host) return null;

    const portRaw = this.configService.get<string>('SMTP_PORT', '587');
    const port = Number.parseInt(String(portRaw), 10) || 587;
    const secureRaw = this.configService.get<string>('SMTP_SECURE', '');
    const secure =
      secureRaw.trim().toLowerCase() === 'true' || port === 465;

    const user = this.configService.get<string>('SMTP_USER')?.trim();
    const pass = this.configService.get<string>('SMTP_PASS')?.trim();

    this.transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      ...(user && pass ? { auth: { user, pass } } : {}),
    });

    return this.transporter;
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  async sendVerificationEmail(params: {
    to: string;
    fullName: string;
    token: string;
    expiresAt: Date;
  }): Promise<MailDeliveryResult> {
    const verifyUrl = `${this.getAppPublicUrl()}/verify-email?token=${encodeURIComponent(params.token)}`;
    const from =
      this.configService.get<string>('SMTP_FROM')?.trim() ||
      'FinGuard <no-reply@finguard.local>';

    const transporter = this.getTransporter();
    if (!transporter) {
      if (this.isNonProd()) {
        this.logger.log(
          `[DEV MAIL] Verification email for ${params.to} -> ${verifyUrl}`,
        );
      } else {
        this.logger.warn(
          `SMTP_HOST is not configured; verification email for ${params.to} was queued in IdentityOutbox only.`,
        );
      }
      return { delivered: false, transport: 'console-dev' };
    }

    const safeName = this.escapeHtml(params.fullName);
    const safeUrl = this.escapeHtml(verifyUrl);
    const safeToken = this.escapeHtml(params.token);

    try {
      await transporter.sendMail({
        from,
        to: params.to,
        subject: 'Verify your FinGuard account email',
        text: [
          `Hi ${params.fullName},`,
          '',
          'Please verify your email address to activate your FinGuard account.',
          `Verification link: ${verifyUrl}`,
          `Verification token: ${params.token}`,
          '',
          `This link expires at ${params.expiresAt.toISOString()}.`,
        ].join('\n'),
        html: [
          `<p>Hi ${safeName},</p>`,
          '<p>Please verify your email address to activate your FinGuard account.</p>',
          `<p><a href="${safeUrl}">Verify my email</a></p>`,
          `<p>Or paste this verification token in the app:</p>`,
          `<p><code>${safeToken}</code></p>`,
          `<p>This link expires at ${this.escapeHtml(params.expiresAt.toISOString())}.</p>`,
        ].join('\n'),
      });
      return { delivered: true, transport: 'smtp' };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown SMTP error';
      this.logger.error(`Failed to send verification email to ${params.to}: ${message}`);
      return { delivered: false, transport: 'smtp-error' };
    }
  }
}
