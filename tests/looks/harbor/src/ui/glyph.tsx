import { Canvas, Path2D, token } from "nsh";

const PATHS = {
  truck: "M3 6h11v10H3zM14 9h4l3 4v3h-7M7.5 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4M17 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4",
  list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  person: "M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M4.5 20c.8-3.6 3.7-5.5 7.5-5.5s6.700 1.900 7.500 5.500",
  bars: "M4 20V4M4 20h16M8.500 16v-5M13 16V7M17.500 16v-3",
  dial: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M5.600 18.400l2.100-2.100M16.300 7.700l2.100-2.100",
} as const;
export type GlyphName = keyof typeof PATHS;
const made = new Map<GlyphName, Path2D>();
const pathOf = (name: GlyphName) => made.get(name) ?? made.set(name, new Path2D(PATHS[name])).get(name)!;

/** A line drawing of 24 points, in the colour of the places. */
export function Glyph(props: { name: GlyphName }) {
  return (
    <Canvas
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: 22, height: 22 }}
      draw={(cx) => {
        cx.scale(22 / 24, 22 / 24);
        cx.strokeStyle = token("sidebar-foreground");
        cx.lineWidth = 1.9;
        cx.lineCap = "round";
        cx.lineJoin = "round";
        cx.stroke(pathOf(props.name));
      }}
    />
  );
}
