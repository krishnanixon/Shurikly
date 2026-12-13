import { MAIN_HELP, parseArgs, RUN_HELP, UsageError } from './args'
import { ConfigError, EXIT_USAGE, runCommand, type CliIo } from './run'
import { VERSION } from './version'

/** Runs one command line and returns the exit code. Never throws. */
export async function main(argv: string[], io: CliIo): Promise<number> {
  let parsed
  try {
    parsed = parseArgs(argv)
  } catch (error) {
    if (error instanceof UsageError) {
      io.stderr(`error: ${error.message}\n`)
      return EXIT_USAGE
    }
    throw error
  }

  if (parsed.command === 'help') {
    io.stdout(parsed.topic === 'run' ? RUN_HELP : MAIN_HELP)
    return 0
  }
  if (parsed.command === 'version') {
    io.stdout(`${VERSION}\n`)
    return 0
  }

  try {
    return await runCommand(parsed.options, io)
  } catch (error) {
    if (error instanceof ConfigError) {
      io.stderr(`error: ${error.message}\n`)
      return EXIT_USAGE
    }
    io.stderr(`error: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`)
    return EXIT_USAGE
  }
}
