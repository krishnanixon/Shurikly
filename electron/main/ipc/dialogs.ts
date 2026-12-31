import { dirname, join } from 'node:path'
import { dialog, type BrowserWindow, type OpenDialogOptions, type OpenDialogReturnValue, type SaveDialogOptions, type SaveDialogReturnValue } from 'electron'

/** Electron opens every dialog in Downloads; continue where the last one ended instead. */
let lastFolder: string | undefined

export async function showOpenDialog(win: BrowserWindow, options: OpenDialogOptions): Promise<OpenDialogReturnValue> {
  const result = await dialog.showOpenDialog(win, { defaultPath: lastFolder, ...options })
  if (result.filePaths[0]) lastFolder = dirname(result.filePaths[0])
  return result
}

export async function showSaveDialog(win: BrowserWindow, name: string, options: SaveDialogOptions): Promise<SaveDialogReturnValue> {
  const result = await dialog.showSaveDialog(win, { ...options, defaultPath: lastFolder ? join(lastFolder, name) : name })
  if (result.filePath) lastFolder = dirname(result.filePath)
  return result
}
