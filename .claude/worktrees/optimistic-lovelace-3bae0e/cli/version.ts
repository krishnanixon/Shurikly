declare const __SHURIKLY_VERSION__: string | undefined

/** Set from package.json when the command line is bundled; `dev` when run from source (tests). */
export const VERSION = typeof __SHURIKLY_VERSION__ === 'string' ? __SHURIKLY_VERSION__ : 'dev'
