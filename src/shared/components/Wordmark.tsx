import { PRODUCT_NAME } from '@shared/constants/product'
import { cn } from '@/shared/lib/utils'

/** The product name as brand lettering. Sized by font size; styles live in index.html so the boot screen has them too. */
export function Wordmark({ className }: { className?: string }) {
  return <span role="img" aria-label={PRODUCT_NAME} className={cn('wordmark', className)} />
}
