import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-full font-semibold whitespace-nowrap transition duration-200 ease-out active:scale-[0.98] disabled:pointer-events-none disabled:opacity-55 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-brand text-white shadow-[0_8px_20px_-10px_rgb(19_27_51/0.7)] hover:bg-brand-dark",
        outline: "bg-paper shadow-[inset_0_0_0_1px_var(--color-line)] hover:bg-ground",
        light: "bg-paper text-ink hover:bg-white/90",
        ghost: "hover:bg-paper",
        link: "rounded-none text-ink underline underline-offset-4 hover:decoration-2 active:scale-100",
      },
      size: { default: "h-11 px-6 text-base", sm: "h-9 px-4 text-sm", lg: "h-14 px-8 text-lg", icon: "size-10", inline: "" },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export function Button({ className, variant, size, asChild, ...props }: ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Component = asChild ? Slot.Root : "button";
  return <Component className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
