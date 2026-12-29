import daisyui from "daisyui";

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      container:{
        center:true,
      },
      fontFamily: {
        sans: ["Archivo", '"Segoe UI"', "Roboto", "sans-serif"],
      },
      colors: {
        muted: "#A9AFBF",
      },
    },
  },
  plugins: [
    daisyui
  ],
  // the colors of the app
  daisyui: {
    logs: false,
    themes: [
      {
        flix: {
          "color-scheme": "dark",
          "primary": "#FF7A00",
          "primary-content": "#0B0D12",
          "secondary": "#FFA040",
          "accent": "#FFA040",
          "neutral": "#1B1F2A",
          "neutral-content": "#F2F3F7",
          "base-100": "#0B0D12",
          "base-200": "#12151D",
          "base-300": "#1B1F2A",
          "base-content": "#F2F3F7",
          "info": "#66A9FF",
          "success": "#4ADE80",
          "warning": "#FFB45E",
          "error": "#F87171",
          "--rounded-box": "1rem",
          "--rounded-btn": "0.625rem",
        },
      },
    ],
  },
}

