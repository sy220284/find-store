import { readFileSync } from "node:fs";
export default ({ mode }) => ({
  define: {
    __VERSION__: JSON.stringify(
      JSON.parse(readFileSync(new URL("./version.json", import.meta.url)))
        .version,
    ),
    __LOCAL__: JSON.stringify(mode === "standalone"),
  },
  server: { proxy: { "/api": "http://127.0.0.1:8000" } },
});
