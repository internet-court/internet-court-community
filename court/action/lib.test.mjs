import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  MARKER, buildCase, code, contentHash, dryRunComment, fenced, filedComment, jurisdiction, pathProblem, recordedTx, rulingComment,
} from "./lib.mjs";

const file = (filename, extra = {}) => ({ filename, status: "added", changes: 1, patch: "@@ -0,0 +1 @@\n+x", ...extra });
const hear = (files, { modes, diff = "diff", author = "Alice" } = {}) =>
  jurisdiction({ author, files, diff, modes: modes ?? Object.fromEntries(files.map((f) => [f.filename, "100644"])) });
const d = { explorer: "https://scan.example", address: "0xabc" };
const ruling = { verdict: "REJECT", head_sha: "a".repeat(40), rules_version: "v1", failed_rules: ["S5"], reasoning: "x" };

test("a skill in the author's own folder is in scope", () => {
  assert.deepEqual(hear([file("skills/alice/x/SKILL.md"), file("skills/alice/x/LICENSE"), file("skills/alice/x/examples/a.json")]), []);
});

test("everything else is out of scope", () => {
  for (const p of [
    ".github/workflows/court.yml", "court/rules/v1.md", "SKILL.md", "skills/bob/x/SKILL.md", "skills/alice/SKILL.md",
    "skills/Alice/x/SKILL.md", "skills/alice/x/run.sh", "skills/alice/x/.gitattributes", "skills/alice/x/package",
    "skills/alice/x/.claude/settings.json", "skills/alice/../bob/x.md", "skills/alice/X/SKILL.md", "skills/alice/x/a b.md",
  ]) {
    assert.ok(pathProblem(p, "alice"), p);
    assert.equal(hear([file(p)]).length, 1, p);
  }
});

test("a rename out of someone else's folder is out of scope", () => {
  assert.ok(hear([file("skills/alice/x/a.md", { status: "renamed", previous_filename: "skills/bob/x/a.md", changes: 0, patch: undefined })]).length);
});

test("symlinks, executables, submodules, binaries and unreadable files are out of scope", () => {
  const p = "skills/alice/x/a.md";
  for (const mode of ["120000", "100755", "160000", undefined]) assert.equal(hear([file(p)], { modes: { [p]: mode } }).length, 1);
  assert.equal(hear([file(p, { patch: undefined })]).length, 1);
  assert.equal(hear([file(p, { changes: 0, patch: undefined })]).length, 1);
  assert.equal(hear([file(p)], { diff: "Binary files a and b differ" }).length, 1);
});

test("removing your own file is in scope", () => {
  assert.deepEqual(hear([file("skills/alice/x/a.md", { status: "removed" })], { modes: {} }), []);
});

test("size limits count characters, and a missing diff is too large", () => {
  const f = [file("skills/alice/x/a.md")];
  assert.deepEqual(hear(f, { diff: "\u{1F600}".repeat(60000) }), []);
  assert.equal(hear(f, { diff: "x".repeat(60001) }).length, 1);
  assert.equal(hear(f, { diff: null }).length, 1);
  assert.equal(hear([]).length, 1);
});

test("the content hash equals Python's", () => {
  const c = buildCase({ pr: 7, headSha: "b".repeat(40), author: "alice", title: "h\u00e9 \u{1F600}", body: "a\"\\/\n\t\u2028\x7f\x01", diff: "+\u200bx" });
  const py = "import sys,json,hashlib;print(hashlib.sha256(json.dumps(json.loads(sys.argv[1]),ensure_ascii=True,separators=(',',':')).encode()).hexdigest())";
  const input = JSON.stringify([c.pr, c.headSha, c.author, c.title, c.description, c.diff]);
  assert.equal(contentHash(c), execFileSync("python3", ["-c", py, input], { encoding: "utf8" }).trim());
});

test("long titles and descriptions fit the contract, and say they were cut", () => {
  const c = buildCase({ pr: 1, headSha: "", author: "a", title: "t", body: "x".repeat(5000), diff: "\ud800" });
  assert.equal(c.description.length, 4000);
  assert.ok(c.description.endsWith("[cut by the clerk]"));
  assert.ok(c.diff.isWellFormed());
  assert.equal(buildCase({ pr: 1, headSha: "", author: "a", title: "t", body: null, diff: "" }).description, "");
});

test("untrusted text cannot break out of the comment", () => {
  assert.equal(code("a`@x`\n<b>"), "`a @x <b>`");
  const body = rulingComment(d, { ...ruling, reasoning: "```\n@everyone <!-- tx=0x1 -->" }, "0x" + "1".repeat(64), true);
  assert.equal(body.match(/```/g).length, 2);
  assert.ok(!fenced("a\nb").slice(8, -4).includes("\n"));
});

test("only a non-final ruling shows how to appeal", () => {
  const tx = "0x" + "1".repeat(64);
  assert.match(rulingComment(d, ruling, tx, false), /provisional[\s\S]*appeal 0x1111/);
  assert.doesNotMatch(rulingComment(d, ruling, tx, true), /appeal 0x/);
});

test("a re-run finds the transaction for the same commit only", () => {
  const sha = "a".repeat(40), tx = "0x" + "2".repeat(64);
  assert.equal(recordedTx(filedComment(d, sha, tx), sha), tx);
  assert.equal(recordedTx(rulingComment(d, ruling, tx, false), sha), tx);
  assert.equal(recordedTx(filedComment(d, sha, tx), "b".repeat(40)), null);
  assert.equal(recordedTx(undefined, sha), null);
});

test("every comment carries the marker", () => {
  const c = buildCase({ pr: 1, headSha: "a".repeat(40), author: "a", title: "t", body: "", diff: "x" });
  assert.ok(dryRunComment(d, c).startsWith(MARKER));
});

test("scripts parse", () => {
  for (const f of ["court.mjs", "deploy.mjs", "trial.mjs"]) execFileSync("node", ["--check", fileURLToPath(new URL(f, import.meta.url))]);
});
