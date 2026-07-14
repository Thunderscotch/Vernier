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

/**
 * Dev-only guard against the React warning "Removing a style property during
 * rerender (X) when a conflicting property is set (Y)". It fires when a base
 * style (`s`) and a hover/focus style (`h`/`f`) mix a CSS shorthand with one of
 * its longhands for the same property family: on state change React removes the
 * longhand while the shorthand persists (or vice versa). Fix by using the full
 * shorthand in the hover/focus value. Note: `outline-offset` is NOT part of the
 * `outline` shorthand, so `outline` + `outline-offset` never conflicts.
 */
const SHORTHAND_LONGHANDS: Record<string, string[]> = {
  border: ["borderColor", "borderWidth", "borderStyle", "borderTop", "borderRight", "borderBottom", "borderLeft"],
  background: ["backgroundColor", "backgroundImage", "backgroundPosition", "backgroundSize", "backgroundRepeat"],
  font: ["fontSize", "fontWeight", "fontFamily", "fontStyle", "lineHeight"],
  margin: ["marginTop", "marginRight", "marginBottom", "marginLeft"],
  padding: ["paddingTop", "paddingRight", "paddingBottom", "paddingLeft"],
  outline: ["outlineColor", "outlineWidth", "outlineStyle"],
  flex: ["flexGrow", "flexShrink", "flexBasis"],
};

function styleMixConflicts(base?: string, overlay?: string): string[] {
  if (!base || !overlay) return [];
  const b = new Set(Object.keys(sx(base)));
  const o = new Set(Object.keys(sx(overlay)));
  const hits: string[] = [];
  for (const short in SHORTHAND_LONGHANDS) {
    for (const long of SHORTHAND_LONGHANDS[short]) {
      if (b.has(short) && o.has(long)) hits.push(`${short} (base) + ${long} (hover/focus)`);
      if (o.has(short) && b.has(long)) hits.push(`${long} (base) + ${short} (hover/focus)`);
    }
  }
  return hits;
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

  if (process.env.NODE_ENV !== "production") {
    const conflicts = [...styleMixConflicts(s, h), ...styleMixConflicts(s, f)];
    if (conflicts.length) {
      // eslint-disable-next-line no-console
      console.warn(
        `[E] shorthand/longhand style mix will trigger a React rerender warning: ${conflicts.join(", ")}. ` +
          `Use the full shorthand in the hover/focus value instead.`,
      );
    }
  }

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
