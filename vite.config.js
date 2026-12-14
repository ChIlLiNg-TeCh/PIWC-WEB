// Vite development server and frontend API proxy configuration.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    // Keep the launch URL stable and forward API calls to the Express server.
    port: 5174,
    strictPort: true,
    proxy: {
      "/api": "http://localhost:3001",
    },
  },
});
