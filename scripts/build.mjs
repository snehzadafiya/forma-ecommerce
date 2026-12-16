import { build } from "esbuild";
import { cp, mkdir, copyFile } from "node:fs/promises";

const out = "dist/client";
await mkdir(out, { recursive: true });
await cp("public", out, { recursive: true });
for (const font of ["dm-sans", "manrope"])
  await copyFile(
    "node_modules/@fontsource-variable/" +
      font +
      "/files/" +
      font +
      "-latin-wght-normal.woff2",
    out + "/" + font + ".woff2",
  );
await build({
  entryPoints: ["client/main.jsx"],
  external: ["/*.woff2"],
  outfile: out + "/app.js",
  bundle: true,
  minify: true,
  jsx: "automatic",
  target: "es2020",
  legalComments: "inline",
  define: { "process.env.NODE_ENV": '"production"' },
});
await copyFile("client/index.html", out + "/index.html");
console.log("Built the Forma storefront.");
