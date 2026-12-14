import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        ink: {
          bg: "#0D0F12",
          panel: "#161A20",
          line: "#2A313C",
          muted: "#8B95A5",
          text: "#E8EDF5",
          accent: "#3D8BFF",
          danger: "#E23B3B",
          preview: "#22C55E",
          program: "#EF4444",
        },
      },
      fontFamily: {
        sans: [
          "Pretendard",
          "Apple SD Gothic Neo",
          "Noto Sans KR",
          "Segoe UI",
          "sans-serif",
        ],
      },
      boxShadow: {
        glow: "0 0 0 2px rgba(61, 139, 255, 0.35)",
      },
    },
  },
  plugins: [],
};

export default config;
