import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** shadcn/ui 同款类名合并（G 参考库 lib/utils.ts 的最小移植） */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
