import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          "-apple-system",
          "BlinkMacSystemFont",
          '"SF Pro Display"',
          '"SF Pro Text"',
          '"Inter"',
          "system-ui",
          "sans-serif",
        ],
      },
      colors: {
        finder: {
          backdrop: "#141416",
          sidebar: "#F7F7F8",
          canvas: "#EAEAEF",
          blue: "#48BCFF",
          blueDark: "#2EA3F2",
          ink: "#111114",
          muted: "#95959E",
        },
      },
      boxShadow: {
        finder: "0 30px 90px -15px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(255, 255, 255, 0.08)",
        sidebarEdge: "inset -14px 0 18px -16px rgba(0, 0, 0, 0.16)",
        folder: "0 6px 14px -4px rgba(46, 163, 242, 0.35)",
        sheet: "0 24px 70px -12px rgba(0, 0, 0, 0.35), 0 0 0 1px rgba(0, 0, 0, 0.06)",
      },
    },
  },
  plugins: [],
};

export default config;
