// Start the Express application with production safety checks enabled.
process.env.NODE_ENV = "production";
await import("./index.js");
