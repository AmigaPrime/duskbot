import { useEffect, useState, type ReactNode } from "react";

/** A region that opens and closes by easing its height (grid rows, so a reversal mid-way retargets instead of jumping).
 * Its content mounts on first open and stays, so closing animates out rather than vanishing. */
export function Collapse({ open, id, className, children }: { open: boolean; id: string; className?: string; children: ReactNode }) {
  const [mounted, setMounted] = useState(open);
  useEffect(() => { if (open) setMounted(true); }, [open]);
  return (
    <div id={id} className="adv-collapse" data-open={open ? "" : undefined} inert={!open} aria-hidden={open ? undefined : true}>
      <div className={className ? `adv-collapse-inner ${className}` : "adv-collapse-inner"}>{(open || mounted) && children}</div>
    </div>
  );
}
