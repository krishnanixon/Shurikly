/** Central product identity — update here for global rebrand. */

export const PRODUCT_NAME = 'Shurikly'
export const PRODUCT_NAME_SHORT = 'Shurikly'

/** The author and owner of the product. */
export const COMPANY_NAME = 'Krishna Vishwakarma'
export const COPYRIGHT = `Copyright © 2026 ${COMPANY_NAME}`

export const PRODUCT_TAGLINE = 'The open-source API client that reads your code'
export const PRODUCT_DESCRIPTION =
  'A local-first API client with built-in AI. No accounts, no cloud.'

/** In-app logo (rounded corners, full bleed). Filename under `public/` and packaged extraResources. */
export const PRODUCT_LOGO_FILE = 'shurikly.png'

/** Dock / window / taskbar icon (rounded, padded to the macOS icon grid). Under `public/` and extraResources. */
export const PRODUCT_APP_ICON_FILE = 'app-icon.png'

/** npm package name */
export const PACKAGE_NAME = 'shurikly'

/** Electron userData directory */
export const USER_DATA_DIR = 'shurikly'

/** Electron appId */
export const APP_ID = 'com.shurikly.app'

/** Public source repository */
export const REPOSITORY_URL = 'https://github.com/krishnanixon/Shurikly'
export const ISSUES_URL = `${REPOSITORY_URL}/issues/new/choose`
export const PORTFOLIO_URL = 'https://captainkrishna.vercel.app'

/**
 * Public address of the Cloudflare R2 `products` bucket that hosts the installers, with no
 * trailing slash (for example `https://pub-xxxx.r2.dev` or `https://downloads.example.com`).
 * Not a dash.cloudflare.com link: those need a Cloudflare login. Empty hides the links.
 */
export const DOWNLOAD_BASE_URL = ''

/** Installer file names in the bucket. They match electron-builder's artifactName. */
export const INSTALLER_FILES = {
  macArm: 'Shurikly-v1.0.0-arm64.dmg',
  macIntel: 'Shurikly-v1.0.0-x64.dmg',
  win: 'Shurikly-Setup-v1.0.0-x64.exe'
} as const

export const DOWNLOADS = [
  { id: 'macArm', label: 'macOS · Apple silicon', file: INSTALLER_FILES.macArm },
  { id: 'macIntel', label: 'macOS · Intel', file: INSTALLER_FILES.macIntel },
  { id: 'win', label: 'Windows 10 / 11 · x64', file: INSTALLER_FILES.win }
].map((d) => ({ ...d, url: DOWNLOAD_BASE_URL ? `${DOWNLOAD_BASE_URL}/${d.file}` : '' }))
