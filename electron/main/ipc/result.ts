import type { IpcResult } from '@shared/types'
import { logger } from '../infra/logger.service'

export function success<T>(data?: T): IpcResult<T> {
  return { success: true, data }
}

/** Logs the problem and passes it on: a message, or a caught error with the text to use when it carries none. */
export function failure<T>(error: unknown, fallback = 'Something went wrong'): IpcResult<T> {
  const message = error instanceof Error ? error.message : typeof error === 'string' && error ? error : fallback
  logger.error(message, 'IPC')
  return { success: false, error: message }
}
