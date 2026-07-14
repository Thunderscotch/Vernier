"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import React from "react";

/**
 * Parse a CSS declaration string (as used verbatim from the source design)
 * into a React style object. Kebab props become camelCase; custom
 * properties (--x) are preserved. Values are kept as-is (colons inside
 * values are safe because we split on the first colon only).
 */
export function sx(css?: string): React.CSSProperties {
  const out: Record<string, string> = {};
  if (!css) return out as React.CSSProperties;
  for (const decl of css.split(";")) {
    const i = decl.indexOf(":");
    if (i < 0) continue;
    let prop = decl.slice(0, i).trim();
    const val = decl.slice(i + 1).trim();
    if (!prop || !val) continue;
    if (prop.startsWith("--")) {
      out[prop] = val;
      continue;
    }
    prop = prop.replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase());
    out[prop] = val;
  }
  return out as React.CSSProperties;
}

type EProps = {
  as?: any;
  /** base style string (design's inline `style="..."`) */
  s?: string;
  /** hover style string (design's `style-hover="..."`) */
  h?: string;
  /** focus style string (design's `style-focus="..."`) */
  f?: string;
  style?: React.CSSProperties;
  children?: React.ReactNode;
} & Record<string, any>;

/**
 * Faithful port of a design element. Copies the exact inline style string,
 * and reproduces `style-hover` / `style-focus` by merging on hover/focus.
 * Dynamic per-render values are passed through the `style` object override.
 */
export const E = React.forwardRef<any, EProps>(function E(
  { as = "div", s, h, f, style, children, ...rest },
  ref,
) {
  const [hover, setHover] = React.useState(false);
  const [focus, setFocus] = React.useState(false);
  const Tag: any = as;

  const merged: React.CSSProperties = {
    ...sx(s),
    ...(hover && h ? sx(h) : null),
    ...(focus && f ? sx(f) : null),
    ...style,
  };

  const handlers: Record<string, any> = {};
  if (h) {
    handlers.onMouseEnter = (e: any) => {
      setHover(true);
      rest.onMouseEnter?.(e);
    };
    handlers.onMouseLeave = (e: any) => {
      setHover(false);
      rest.onMouseLeave?.(e);
    };
  }
  if (f) {
    handlers.onFocus = (e: any) => {
      setFocus(true);
      rest.onFocus?.(e);
    };
    handlers.onBlur = (e: any) => {
      setFocus(false);
      rest.onBlur?.(e);
    };
  }

  return (
    <Tag ref={ref} {...rest} {...handlers} style={merged}>
      {children}
    </Tag>
  );
});

/** Inline SVG icon: outer props in JSX, inner markup injected verbatim. */
export function Svg({
  html,
  ...p
}: { html: string } & React.SVGProps<SVGSVGElement>) {
  return <svg {...p} dangerouslySetInnerHTML={{ __html: html }} />;
}
