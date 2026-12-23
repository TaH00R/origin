import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { join } from "node:path";

await rm("dist", { recursive: true, force: true });
await cp("public", "dist", { recursive: true });
await mkdir("dist", { recursive: true });
for (const file of await readdir("src")) {
  if (!file.endsWith(".ts") || file.endsWith(".d.ts")) continue;
  const code = await readFile(join("src", file), "utf8");
  await writeFile(join("dist", file.replace(/\.ts$/, ".js")), stripTypeScriptTypes(code));
}
console.log("Built static site in dist/");
