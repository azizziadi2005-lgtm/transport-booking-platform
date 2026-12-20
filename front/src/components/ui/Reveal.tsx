"use client";
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import gsap from "gsap";

export function Reveal({ children, className, delay = 0, stagger = 0, style }: { children: ReactNode; className?: string; delay?: number; stagger?: number; style?: CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const context = gsap.context(() => {
      const targets = node.children.length > 1 && stagger ? Array.from(node.children) : node;
      gsap.fromTo(targets, { opacity: 0, y: 14 }, {
        opacity: 1,
        y: 0,
        duration: 0.58,
        delay,
        stagger,
        ease: "power2.out",
        clearProps: "transform,opacity",
      });
    }, node);
    return () => context.revert();
  }, [delay, stagger]);
  return <div ref={ref} className={className} style={style}>{children}</div>;
}
