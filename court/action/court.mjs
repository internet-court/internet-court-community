// The clerk. Checks jurisdiction, files the PR with the court, reports the ruling.
// It reads the PR only as text through GitHub's API: nothing from the PR is checked out or run.
// It never merges: it writes `verdict` and `sha` for the enforce job.
import { appendFileSync } from "node:fs";
import { NO_RULING, connect, deployment, file, getRuling, waitFinal } from "./chain.mjs";
import {
  LABELS, MARKER, buildCase, contentHash, dryRunComment, filedComment, jurisdiction, noRulingComment,
  outOfScopeComment, recordedTx, rulingComment, staleComment,
} from "./lib.mjs";

const repo = process.env.GITHUB_REPOSITORY;
const pr = Number(process.env.PR_NUMBER);
const key = process.env.GENLAYER_CI_PRIVATE_KEY?.trim();
// On this testnet about half of the filings time out on the validators' side, within a minute or so.
const MAX_FILINGS = 8;
const CLERK_LOGIN = process.env.CLERK_LOGIN || "github-actions[bot]";
if (!repo || !Number.isSafeInteger(pr) || pr < 1) throw new Error("GITHUB_REPOSITORY and PR_NUMBER are required");

async function gh(path, { method = "GET", body, accept = "application/vnd.github+json" } = {}) {
  const res = await fetch(`https://api.github.com/repos/${repo}${path}`, {
    method,
    headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, accept, "x-github-api-version": "2022-11-28" },
    body: body && JSON.stringify(body),
  });
  if (!res.ok) throw Object.assign(new Error(`GitHub ${method} ${path}: ${res.status}`), { status: res.status });
  if (accept.endsWith("diff")) return res.text();
  return res.status === 204 ? null : res.json();
}

async function pages(path) {
  const all = [];
  for (let page = 1; page <= 30; page++) {
    const batch = await gh(`${path}?per_page=100&page=${page}`);
    all.push(...batch);
    if (batch.length < 100) break;
  }
  return all;
}

const findComment = async () =>
  (await pages(`/issues/${pr}/comments`)).find((c) => c.user?.login === CLERK_LOGIN && c.body?.startsWith(MARKER));

async function comment(body) {
  const old = await findComment();
  if (old) await gh(`/issues/comments/${old.id}`, { method: "PATCH", body: { body } });
  else await gh(`/issues/${pr}/comments`, { method: "POST", body: { body } });
}

async function label(name) {
  const current = (await gh(`/issues/${pr}/labels`)).map((l) => l.name);
  for (const l of current) {
    if (Object.values(LABELS).includes(l) && l !== name) {
      await gh(`/issues/${pr}/labels/${encodeURIComponent(l)}`, { method: "DELETE" });
    }
  }
  if (!current.includes(name)) await gh(`/issues/${pr}/labels`, { method: "POST", body: { labels: [name] } });
}

function output(values) {
  const text = Object.entries(values).map(([k, v]) => `${k}=${v}\n`).join("");
  process.stdout.write(text);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, text);
}

async function loadCase() {
  const pull = await gh(`/pulls/${pr}`);
  if (pull.state !== "open") throw new Error("the pull request is not open");
  if (pull.base.ref !== pull.base.repo.default_branch) throw new Error("the pull request does not target the default branch");
  const headSha = pull.head.sha;
  const files = await pages(`/pulls/${pr}/files`);
  const tree = await gh(`/git/trees/${headSha}?recursive=1`);
  if (tree.truncated) throw new Error("the file tree is too large to check");
  const modes = Object.fromEntries(tree.tree.map((t) => [t.path, t.mode]));
  // 406: GitHub refuses to serve a very large diff.
  const diff = await gh(`/pulls/${pr}`, { accept: "application/vnd.github.diff" }).catch((e) => {
    if (e.status === 406) return null;
    throw e;
  });
  // The list, tree and diff must all describe the same commit.
  if ((await gh(`/pulls/${pr}`)).head.sha !== headSha) throw new Error("the pull request changed while it was being read; a new run will follow");
  const author = pull.user.login;
  const problems = jurisdiction({ author, files, modes, diff });
  if (pull.changed_files !== files.length) problems.push("GitHub did not list every changed file.");
  return { problems, filing: problems.length ? null : buildCase({ pr, headSha, author, title: pull.title, body: pull.body, diff }) };
}

async function conclude(ruling, filing, tx) {
  if (ruling.content_hash !== contentHash(filing)) {
    await comment(staleComment(deployment));
    await label(LABELS.NEEDS_CHANGES);
    return;
  }
  await comment(rulingComment(deployment, ruling, tx, true, !key));
  await label(LABELS[ruling.verdict]);
  // Without the key this is a dry run: the ruling is shown, not enforced.
  if (key) output({ verdict: ruling.verdict, sha: filing.headSha });
}

const { problems, filing } = await loadCase();
const client = connect(key);
// Anyone can read a ruling, so this needs no key. A re-run never pays for a ruling that exists.
const existing = problems.length ? null : await getRuling(client, pr, filing.headSha);
const oldTx = problems.length ? null : recordedTx((await findComment())?.body, filing.headSha);
if (problems.length) {
  await comment(outOfScopeComment(deployment, problems));
  await label(LABELS.OUT_OF_SCOPE);
  console.log("Outside the court's jurisdiction.");
} else if (existing) {
  await conclude(existing, filing, oldTx);
} else if (!key) {
  await comment(dryRunComment(deployment, filing));
  await label(LABELS.DRY_RUN);
  console.log("Dry run: GENLAYER_CI_PRIVATE_KEY is not set.");
} else {
  // A re-run picks up a pending transaction instead of paying twice.
  let tx = oldTx;
  const status = tx && (await client.getTransaction({ hash: tx }).catch(() => null))?.statusName;
  if (status === "FINALIZED" || NO_RULING.includes(status)) tx = null;
  const onAccepted = async () => {
    const ruling = await getRuling(client, pr, filing.headSha, false);
    if (ruling) await comment(rulingComment(deployment, ruling, tx, false));
  };
  // One ruling per commit is enforced by the contract, so a second filing can never overturn a first.
  let ruling = null;
  for (let attempt = 1; attempt <= MAX_FILINGS && !ruling; attempt++) {
    if (!tx || attempt > 1) {
      tx = await file(client, filing);
      await comment(filedComment(deployment, filing.headSha, tx));
    }
    console.log(`filing ${attempt}: ${tx}`);
    const done = await waitFinal(client, tx, { onAccepted });
    if (!done) throw new Error("the transaction is not final yet; re-run this job to keep waiting");
    // The node can take a moment to serve the state it has just finalized.
    for (let i = 0; done.statusName === "FINALIZED" && i < 6 && !ruling; i++) {
      if (i) await new Promise((r) => setTimeout(r, 10_000));
      ruling = await getRuling(client, pr, filing.headSha);
    }
  }
  if (ruling) {
    await conclude(ruling, filing, tx);
  } else {
    await comment(noRulingComment(deployment, tx, `The validators did not reach a ruling in ${MAX_FILINGS} filings.`));
    process.exitCode = 1;
  }
}
