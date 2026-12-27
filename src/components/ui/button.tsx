import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-medium transition-[opacity,transform,color,background-color,border-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne focus-visible:ring-offset-2 focus-visible:ring-offset-obsidian disabled:pointer-events-none disabled:opacity-45 active:scale-[0.98] cursor-pointer',
  {
    variants: {
      variant: {
        default: 'bg-champagne text-obsidian hover:bg-champagne-hover font-medium shadow-sm',
        outline:
          'border border-stone-border bg-transparent text-alabaster hover:bg-stone hover:border-[#433e38]',
        ghost: 'bg-transparent text-sand hover:bg-stone hover:text-alabaster',
        destructive:
          'bg-terracotta/15 text-[#e69a7f] border border-terracotta/40 hover:bg-terracotta/25',
        secondary: 'bg-stone text-alabaster border border-stone-border hover:bg-[#2a2723]',
        gold: 'bg-champagne text-obsidian hover:bg-champagne-hover font-semibold shadow-sm',
      },
      size: {
        default: 'min-h-10 px-4 py-2',
        sm: 'min-h-8 px-3 py-1.5 text-xs',
        lg: 'min-h-11 px-5 py-2.5 text-sm',
        icon: 'h-9 w-9 shrink-0',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type = 'button', ...props }, ref) => {
    return (
      <button
        type={type}
        className={cn(buttonVariants({ variant, size }), className)}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';

export { buttonVariants };
