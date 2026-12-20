import { readdir, readFile, writeFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
const folder = "apps/web/dist/assets/";
for (const filename of await readdir(folder)) {
  if (!/\.(js|css)$/.test(filename)) continue;
  const bytes = await readFile(folder + filename);
  if (bytes.length > 1024)
    await writeFile(folder + filename + ".gz", gzipSync(bytes, { level: 9 }));
}
