"use client";
import { AnimatePresence, motion } from "motion/react";
import { useEffect } from "react";
import { spring } from "@/lib/motion";
import { usePip } from "@/lib/store";

export function Toast() {
  const { error, setError } = usePip();
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(""), 7000);
    return () => clearTimeout(t);
  }, [error, setError]);
  return (
    <div aria-live="assertive">
      <AnimatePresence>
        {error && (
          <motion.div className="toast" role="alert" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }} transition={spring}>
            <span>{error}</span>
            <button onClick={() => setError("")} aria-label="Dismiss">Close</button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
