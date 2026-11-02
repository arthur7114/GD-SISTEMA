import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

// Deslocamento só para quem não pediu menos movimento no sistema.
const pressMotion =
  "relative overflow-hidden select-none transition-[translate,scale,box-shadow,background,filter] duration-250 ease-[cubic-bezier(.2,.8,.2,1)] hover:shadow-sm motion-safe:hover:-translate-y-0.5 motion-safe:active:translate-y-0 motion-safe:active:scale-[0.985] motion-safe:focus-visible:-translate-y-0.5";

const inkRipple =
  "after:content-[''] after:absolute after:inset-0 after:rounded-[inherit] after:bg-black/10 after:opacity-0 after:scale-95 after:transition-all after:duration-200 active:after:opacity-100 active:after:scale-100 motion-reduce:after:transition-none";

// Anel sólido com folga: 12,7:1 no branco, visível em qualquer variante.
const baseA11y =
  "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 " +
    baseA11y +
    " " +
    pressMotion +
    " " +
    inkRipple,
  {
    variants: {
      variant: {
  default: "bg-marromEscuro text-white shadow-xs hover:bg-marromEscuro/90",
  destructive:
    "bg-destructive text-white shadow-xs hover:bg-destructive/90 dark:focus-visible:ring-destructive/40 dark:bg-destructive/60",
  // Texto escuro: o marrom sobre o bege dava 3,5:1 em todo "Cancelar".
  outline: "bg-bege border text-foreground shadow-xs hover:bg-bege/80",
  secondary: "border text-marromEscuro shadow-xs bg-white hover:bg-bege/40",
  ghost: "text-marromEscuro hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50",
  "ghost-green":
    "text-[#376139] hover:bg-[#376139]/10 hover:text-[#376139] dark:hover:bg-[#376139]/20",
  link: "text-primary underline-offset-4 hover:underline",
  success: "bg-[#376139] text-white shadow-xs hover:bg-[#376139]/90",
  "outlined-bege":
    "bg-transparent border border-marromEscuro text-marromEscuro hover:bg-bege/10 focus-visible:ring-bege/30",
  "outlined-green":
    "bg-transparent border border-[#376139] text-[#376139] hover:bg-[#376139]/10 focus-visible:ring-[#376139]/30",
},

      size: {
        default: "h-9 px-4 py-2 has-[>svg]:px-3",
        sm: "h-8 rounded-lg gap-1.5 px-3 has-[>svg]:px-2.5",
        lg: "h-10 rounded-lg px-6 has-[>svg]:px-4",
        icon: "size-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  glow?: boolean;
}

function Button({
  className,
  variant,
  size,
  asChild = false,
  glow = false,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      data-slot="button"
      className={cn(
        buttonVariants({ variant, size }),
        glow && "hover:brightness-105 hover:saturate-110",
        className
      )}
      {...props}
    />
  );
}

export { Button, buttonVariants };
