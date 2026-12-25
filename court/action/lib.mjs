// Pure logic of the clerk: jurisdiction, hashing, comment text. No network, no secrets.
import { createHash } from "node:crypto";

export const MAX_DIFF = 60000;
export const MAX_DESCRIPTION = 4000;
export const MAX_TITLE = 300;
export const MAX_FILES = 100;
export const MARKER = "<!-- merge-court -->";

const FILE_NAME = /^(?:LICENSE|NOTICE|[A-Za-z0-9_][A-Za-z0-9_.-]*\.(?:md|txt|json|ya?ml))$/;
const FOLDER_NAME = /^[A-Za-z0-9_][A-Za-z0-9_-]*$/;

const chars = (text) => [...text].length;

/** Why `path` is outside `author`'s own skill folders, or null. */
export function pathProblem(path, author) {
  const parts = path.split("/");
  const owner = author.toLowerCase();
  if (parts[0] !== "skills" || parts[1] !== owner || parts.length < 4) {
    return `is not inside \`skills/${owner}/<skill>/\``;
  }
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(parts[2])) return "has a skill folder name that is not lowercase-with-dashes";
  if (!parts.slice(3, -1).every((p) => FOLDER_NAME.test(p)) || !FILE_NAME.test(parts.at(-1))) {
    return "is not an allowed text file (.md, .txt, .json, .yaml, LICENSE, NOTICE)";
  }
  return null;
}

/**
 * Reasons the court cannot hear this PR; empty means it can. `files` is GitHub's PR file list,
 * `modes` maps each path at the head commit to its git mode, `diff` is null when GitHub would not serve it.
 */
export function jurisdiction({ author, files, modes, diff }) {
  const problems = [];
  if (files.length === 0) problems.push("The pull request changes no files.");
  if (files.length > MAX_FILES) problems.push(`More than ${MAX_FILES} files changed.`);
  for (const f of files) {
    for (const path of new Set([f.filename, f.previous_filename].filter(Boolean))) {
      const problem = pathProblem(path, author);
      if (problem) problems.push(`${code(path)} ${problem}.`);
    }
    if (f.status === "removed") continue;
    if (modes[f.filename] !== "100644") problems.push(`${code(f.filename)} is not a plain, non-executable file.`);
    if (f.changes > 0 ? !f.patch : f.status !== "renamed") {
      problems.push(`${code(f.filename)} has no readable text diff (empty, binary or too large).`);
    }
  }
  if (diff === null || chars(diff) > MAX_DIFF) problems.push(`The diff is over ${MAX_DIFF} characters. Split the pull request.`);
  else if (/^(?:Binary files |GIT binary patch)/m.test(diff)) problems.push("The diff contains binary files.");
  return problems;
}

/** The exact arguments filed with the contract. */
export function buildCase({ pr, headSha, author, title, body, diff }) {
  const clip = (text, max) => {
    const all = [...text.toWellFormed()];
    const note = " [cut by the clerk]";
    return all.length <= max ? all.join("") : all.slice(0, max - note.length).join("") + note;
  };
  return {
    pr,
    headSha,
    author,
    title: clip(title, MAX_TITLE),
    description: clip(body || "", MAX_DESCRIPTION),
    diff: diff.toWellFormed(),
  };
}

/** Same bytes as `_content_hash` in merge_court.py (Python json.dumps, ensure_ascii). */
export function contentHash(c) {
  const json = JSON.stringify([c.pr, c.headSha, c.author, c.title, c.description, c.diff]);
  const ascii = json.replace(/[\u007f-\uffff]/g, (ch) => "\\u" + ch.charCodeAt(0).toString(16).padStart(4, "0"));
  return createHash("sha256").update(ascii).digest("hex");
}

/** Untrusted text as an inline code span: no mentions, links or HTML. */
export function code(text) {
  return "`" + String(text).replace(/[`\s\p{Cc}\p{Cf}]+/gu, " ").trim() + "`";
}

/** Untrusted text as a fenced block. */
export function fenced(text) {
  return "```text\n" + String(text).replace(/`/g, "'").replace(/[\p{Cc}\p{Cf}]/gu, " ") + "\n```";
}

/** The pending tx the clerk recorded for this commit in its own comment, or null. */
export function recordedTx(comment, headSha) {
  const m = /<!-- tx=(0x[0-9a-f]{64}) sha=([0-9a-f]{40}) -->/.exec(comment || "");
  return m && m[2] === headSha ? m[1] : null;
}

const HEADLINE = {
  MERGE: "The court rules: MERGE",
  REJECT: "The court rules: REJECT",
  NEEDS_CHANGES: "The court rules: NEEDS CHANGES",
};

const footer = (d) =>
  `\n---\nRulings come from [an Internet Court contract](${d.explorer}/address/${d.address}) on GenLayer Testnet Bradbury, ` +
  "not by the Internet Court consortium. MERGE means the published rules were met. It is not a security audit. " +
  "[How this works](https://github.com/internet-court/internet-court-community/blob/main/CONTRIBUTING.md)";

const compose = (d, lines) => [MARKER, ...lines, footer(d)].join("\n");

export function outOfScopeComment(d, problems) {
  return compose(d, [
    "### Outside the court's jurisdiction",
    "",
    "The court only rules on text files in the author's own skill folder. A maintainer has to look at this one:",
    "",
    ...problems.slice(0, 20).map((p) => `- ${p}`),
    ...(problems.length > 20 ? [`- and ${problems.length - 20} more`] : []),
  ]);
}

export function dryRunComment(d, c) {
  return compose(d, [
    "### Dry run: no case was filed",
    "",
    "The clerk has no signing key in this repository yet, so nothing was sent to the court and nothing will be merged.",
    "This pull request is within the court's jurisdiction. The clerk would file:",
    "",
    `- Commit: \`${c.headSha}\``,
    `- Diff: ${chars(c.diff)} characters (limit ${MAX_DIFF})`,
    `- Content hash: \`${contentHash(c)}\``,
  ]);
}

export function filedComment(d, headSha, tx) {
  return compose(d, [
    `<!-- tx=${tx} sha=${headSha} -->`,
    "### Case filed",
    "",
    `GenLayer validators are reviewing commit \`${headSha.slice(0, 7)}\`. [Transaction](${d.explorer}/tx/${tx})`,
  ]);
}

export function rulingComment(d, ruling, tx, final, dryRun = false) {
  const lines = [
    ...(tx ? [`<!-- tx=${tx} sha=${ruling.head_sha} -->`] : []),
    `### ${HEADLINE[ruling.verdict]}${final ? "" : " (provisional)"}`,
    "",
    `Commit \`${ruling.head_sha.slice(0, 7)}\`, rules ${ruling.rules_version}` + (tx ? `, [transaction](${d.explorer}/tx/${tx})` : ""),
  ];
  if (ruling.failed_rules.length) lines.push("", `Failed rules: ${ruling.failed_rules.join(", ")}`);
  lines.push("", "Reasoning (written by the lead validator's model):", "", fenced(ruling.reasoning));
  if (!final) {
    lines.push(
      "",
      "Nothing happens until this ruling is final. Until then anyone can appeal it by posting a bond in testnet GEN, " +
        "which brings in a larger group of validators:",
      "",
      "```bash",
      "npx genlayer@0.40.5 network set testnet-bradbury",
      `npx genlayer@0.40.5 appeal ${tx}`,
      "```",
    );
  } else if (ruling.verdict === "MERGE") {
    if (dryRun) lines.push("", "Dry run: the clerk has no signing key in this repository yet, so this is not merged.");
  } else {
    lines.push("", "This ruling is final for this commit. Push a new commit to open a new case.");
  }
  return compose(d, lines);
}

export function noRulingComment(d, tx, why) {
  return compose(d, [
    "### No ruling",
    "",
    `${why} Nothing was merged. A maintainer can re-run the check to file again. [Transaction](${d.explorer}/tx/${tx})`,
  ]);
}

export function staleComment(d) {
  return compose(d, [
    "### Ruling does not match",
    "",
    "The title or description changed after the court ruled on this commit, so the ruling cannot be used. Push a new commit to open a new case.",
  ]);
}

export const LABELS = {
  MERGE: "court: merge",
  REJECT: "court: reject",
  NEEDS_CHANGES: "court: needs changes",
  OUT_OF_SCOPE: "court: needs a human",
  DRY_RUN: "court: dry run",
};
