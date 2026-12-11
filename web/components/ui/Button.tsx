"use client";
import { motion, type HTMLMotionProps } from "motion/react";
import { forwardRef } from "react";

type Props = HTMLMotionProps<"button"> & { variant?: "primary" | "go" | "ghost" | "danger" | "default"; size?: "sm" | "lg" | "md"; icon?: boolean };

/** Every button presses in (scale .97, 100 ms) on pointer-down. */
export const Button = forwardRef<HTMLButtonElement, Props>(function Button({ variant = "default", size = "md", icon, className = "", type = "button", ...rest }, ref) {
  const cls = ["btn", variant !== "default" && variant, size !== "md" && size, icon && "icon", className].filter(Boolean).join(" ");
  return <motion.button ref={ref} type={type} className={cls} whileTap={rest.disabled ? undefined : { scale: 0.97 }} transition={{ duration: 0.1 }} {...rest} />;
});
