// Static build: copies public/ to dist/ (used by the games repo's GitHub Pages workflow).
import { cpSync, rmSync, writeFileSync } from "node:fs";

rmSync("dist", { recursive: true, force: true });
cpSync("public", "dist", { recursive: true });
writeFileSync("dist/.nojekyll", "");
console.log("Apex Lane built → dist/");
