import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors',
  {
    variants: {
      variant: {
        default: 'border-champagne/35 bg-champagne/12 text-champagne',
        neutral: 'border-stone-border bg-stone text-sand',
        gold: 'border-amber-sand/40 bg-amber-sand/12 text-amber-sand',
        rose: 'border-terracotta/40 bg-terracotta/12 text-[#e69a7f]',
        sage: 'border-eucalyptus/40 bg-eucalyptus/12 text-[#86b5a7]',
      },
    },
    defaultVariants: {
      variant: 'neutral',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
