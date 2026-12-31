/**
 * Environment-aware logging. Outside development, warnings and errors also go
 * through report-error.ts, which loads Sentry only when needed.
 */
import { captureException, captureMessage } from './report-error'

type LogContext = Record<string, unknown>

const isDevelopment = process.env.NODE_ENV === 'development'

function sendToMonitoring(
  level: 'warn' | 'error',
  message: string,
  context?: LogContext,
  error: unknown = context?.error,
): void {
  if (level === 'error') {
    // Preserve the original error's stack and grouping.
    captureException(error instanceof Error ? error : new Error(message), {
      extra: { ...context, logMessage: message },
      tags: { logLevel: level },
    })
  } else {
    captureMessage(message, { level: 'warning', extra: context })
  }

  console[level](`[${level.toUpperCase()}] ${message}`, context || '')
}

export const logger = {
  info(message: string, context?: LogContext): void {
    if (isDevelopment) console.log(`[INFO] ${message}`, context || '')
  },

  warn(message: string, context?: LogContext): void {
    if (isDevelopment) {
      console.warn(`[WARN] ${message}`, context || '')
    } else {
      sendToMonitoring('warn', message, context)
    }
  },

  error(message: string, error?: unknown, context?: LogContext): void {
    const errorInfo =
      error instanceof Error
        ? { name: error.name, message: error.message, stack: error.stack }
        : { error }
    const details = { ...errorInfo, ...context }

    if (isDevelopment) {
      console.error(`[ERROR] ${message}`, details)
    } else {
      sendToMonitoring('error', message, details, error)
    }
  },
}
