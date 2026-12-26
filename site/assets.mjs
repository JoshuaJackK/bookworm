import { cpSync } from "node:fs";
cpSync("public", "site/public", { recursive: true });
