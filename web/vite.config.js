export default ({ mode }) => ({
  define: { __LOCAL__: JSON.stringify(mode === "standalone") },
  server: { proxy: { "/api": "http://127.0.0.1:8000" } },
});
