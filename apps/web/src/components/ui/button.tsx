import { Slot } from "@radix-ui/react-slot";
import { cva } from "class-variance-authority";
import { twMerge } from "tailwind-merge";
import type { ComponentProps } from "react";
const styles = cva(
  "inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium cursor-pointer transition hover:brightness-115 focus-visible:outline-2 outline-offset-4 outline-violet-300",
  {
    variants: {
      variant: {
        default: "bg-violet-600 text-white",
        outline: "bg-white/5 border border-white/15 text-white",
      },
    },
  },
);
export function Button({
  asChild,
  variant = "default",
  className,
  ...props
}: ComponentProps<"button"> & {
  asChild?: boolean;
  variant?: "default" | "outline";
}) {
  const Tag = asChild ? Slot : "button";
  return <Tag className={twMerge(styles({ variant }), className)} {...props} />;
}
