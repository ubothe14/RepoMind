import { draft, formats } from "../apps/api/src/drafts";
import { Octokit } from "@octokit/rest";
import assert from "node:assert/strict";
const gh = new Octokit();
const { data } = await gh.repos.get({ owner: "ubothe14", repo: "RepoMind" });
const config = {
  fullName: data.full_name,
  githubId: data.id,
  commitSha: "34a4bd66bf30cf98f34496e4a30a146782bb86a3",
};
const files = [
  {
    path: "app.ts",
    text: "app.get('/status', (req,res)=>res.json({ready:true}))",
  },
  {
    path: "package.json",
    text: '{"scripts":{"test":"vitest","dev":"tsx app.ts"},"dependencies":{"express":"5"}}',
  },
];
for (const kind of Object.keys(formats).filter(
  (k) => !process.argv.includes("--pr") || k === "pr",
) as (keyof typeof formats)[]) {
  const isPR = kind === "pr";
  const result = await draft(
    gh,
    isPR
      ? {
          fullName: "octocat/Hello-World",
          githubId: 1296269,
          commitSha: "unused",
        }
      : config,
    files,
    kind,
    isPR ? 12030 : "app.ts",
  );
  assert.ok(result.references.length && result.markdown.length > 100);
  console.log(kind, result.markdown.length, result.references.length);
}
