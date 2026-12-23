/**
 * Logging utility for the application
 * Provides consistent logging across the codebase with environment-aware behavior.
 * In production, errors and warnings are forwarded to Sentry through
 * report-error.ts, which loads the SDK on first use.
 */

import { captureException, captureMessage } from './report-error'

interface LogContext {
  [key: string]: unknown
}

class Logger {
  private isDevelopment = process.env.NODE_ENV === 'development'

  /**
   * Log informational messages (only in development)
   */
  info(message: string, context?: LogContext): void {
    if (this.isDevelopment) {
      console.log(`[INFO] ${message}`, context || '')
    }
  }

  /**
   * Log warnings (always logged, sent to Sentry in production)
   */
  warn(message: string, context?: LogContext): void {
    if (this.isDevelopment) {
      console.warn(`[WARN] ${message}`, context || '')
    } else {
      this.sendToMonitoring('warn', message, context)
    }
  }

  /**
   * Log errors (always logged, sent to Sentry in production)
   */
  error(message: string, error?: Error | unknown, context?: LogContext): void {
    const errorInfo =
      error instanceof Error
        ? {
            name: error.name,
            message: error.message,
            stack: error.stack,
          }
        : { error }

    if (this.isDevelopment) {
      console.error(`[ERROR] ${message}`, { ...errorInfo, ...context })
    } else {
      this.sendToMonitoring('error', message, { ...errorInfo, ...context }, error)
    }
  }

  /**
   * Send logs to Sentry in production. Errors are reported as the original
   * object, so Sentry shows where they were thrown rather than this file; the
   * log message goes along as `logMessage`.
   */
  private sendToMonitoring(
    level: 'warn' | 'error',
    message: string,
    context?: LogContext,
    error: unknown = context?.error,
  ): void {
    if (level === 'error') {
      captureException(error instanceof Error ? error : new Error(message), {
        extra: { ...context, logMessage: message },
        tags: { logLevel: level },
      })
    } else {
      captureMessage(message, {
        level: 'warning',
        extra: context,
      })
    }

    // Also log to console for server log aggregation
    console[level](`[${level.toUpperCase()}] ${message}`, context || '')
  }
}

// Export singleton instance
export const logger = new Logger()

// Export default for convenience
export default logger
