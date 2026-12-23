'use client';

import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/cn';

/**
 * Button 组件按 shadcn/ui 的 cva 结构改写（来源：G 参考库「组件库-shadcn」
 * src/components/ui/button.tsx），variant 取值改为 Console 语言：
 * primary = 近黑实心，outline = 1px 边线，ghost = 无边框悬浮。
 * 不使用阴影与渐变，避免再做一层“卡片感”。
 */
const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-[12px] font-medium transition-colors focus-visible:outline-none disabled:pointer-events-none disabled:opacity-45 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-ink text-surface border border-ink hover:bg-ink-soft hover:border-ink-soft',
        outline:
          'border border-line bg-surface text-ink hover:bg-surface-muted hover:border-line-strong',
        ghost: 'border border-transparent text-ink-muted hover:text-ink hover:bg-surface-sunken',
        danger:
          'border border-danger/25 bg-danger-soft text-danger hover:bg-danger/10 hover:border-danger/40',
        link: 'border border-transparent text-accent-ink hover:underline underline-offset-4',
      },
      size: {
        xs: 'h-6 px-2 text-[11px]',
        sm: 'h-7 px-2.5 text-[11.5px]',
        md: 'h-8 px-3',
        icon: 'h-7 w-7 p-0',
        'icon-sm': 'h-6 w-6 p-0',
      },
    },
    defaultVariants: { variant: 'outline', size: 'sm' },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />
    );
  }
);
Button.displayName = 'Button';

export { buttonVariants };
