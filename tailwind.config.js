/** @type {import('tailwindcss').Config} */
// Project theme tokens used by the church membership interface.
export default {
  // Scan application markup so Tailwind can generate only used classes.
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        // Shared church branding colors.
        church: {
          blue: "#0A1A5C",
          navy: "#06123F",
          gold: "#D4AF37",
          cream: "#F8F7F2",
        },
      },
      fontFamily: {
        // Match the interface's modern text and traditional headings.
        sans: ["Inter", "ui-sans-serif", "system-ui"],
        serif: ["Georgia", "serif"],
      },
      boxShadow: {
        // Consistent elevation for cards and containers.
        card: "0 12px 35px rgba(10,26,92,.08)",
      },
    },
  },
  plugins: [],
};
