// The clerk's connection to the contract on GenLayer Testnet Bradbury.
import { readFileSync } from "node:fs";
import { createAccount, createClient } from "genlayer-js";
import { testnetBradbury } from "genlayer-js/chains";

export const REPO = "internet-court/internet-court-community";
export const deployment = JSON.parse(readFileSync(new URL("../deployment.json", import.meta.url), "utf8"));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function connect(privateKey) {
  const account = privateKey ? createAccount(privateKey.startsWith("0x") ? privateKey : `0x${privateKey}`) : undefined;
  return createClient({ chain: testnetBradbury, account });
}

/**
 * Maximum time per model call, three leader rotations (testnet validators do time out), and one
 * appeal round paid up front. Unused deposit is refunded.
 */
export async function fees(client) {
  const e = await client.estimateTransactionFees({
    leaderTimeunitsAllocation: 600n,
    validatorTimeunitsAllocation: 600n,
    totalMessageFees: 0n,
    appealRounds: 1n,
    rotations: [3n, 3n],
  });
  return { distribution: e.distribution, feeValue: e.feeValue };
}

export async function retry(fn, tries = 5, wait = 4000) {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= tries) throw e;
      await sleep(wait * i);
    }
  }
}

/** Sends once. Only a rate-limit refusal is retried, since then nothing was sent. */
async function sendOnce(fn) {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= 8 || !/rate limit/i.test(`${e?.message} ${e?.details}`)) throw e;
      await sleep(3000 * i);
    }
  }
}

const plain = (v) =>
  v instanceof Map ? Object.fromEntries([...v].map(([k, x]) => [k, plain(x)]))
  : Array.isArray(v) ? v.map(plain)
  : typeof v === "bigint" ? Number(v)
  : v;

/** `final` reads only finalized state, the only state a merge may rely on. */
export async function read(client, functionName, args = [], final = true, address = deployment.address) {
  return plain(await retry(() => client.readContract({
    address,
    functionName,
    args,
    transactionHashVariant: final ? "latest-final" : "latest-nonfinal",
  })));
}

export async function getRuling(client, pr, headSha, final = true, address = deployment.address) {
  const r = await read(client, "get_ruling", [pr, headSha], final, address);
  return r?.verdict ? r : null;
}

/** Deploys the court and returns its transaction hash. */
export async function deploy(client, code, clerk) {
  const deposit = await retry(() => fees(client));
  return sendOnce(() => client.deployContract({ code, args: [REPO, clerk], fees: deposit }));
}

/** The address of an accepted deploy. Throws if it failed. */
export async function deployedAddress(client, hash) {
  const r = await client.waitForTransactionReceipt({ hash, waitUntil: "decided", retries: 60, interval: 3000 });
  const address = r?.txDataDecoded?.contractAddress || r?.recipient;
  if (r?.txExecutionResultName !== "FINISHED_WITH_RETURN" || !address) throw new Error(`deploy ${hash} did not succeed`);
  return address;
}

/** Files a case and returns its transaction hash. */
export async function file(client, c, address = deployment.address) {
  const deposit = await retry(() => fees(client));
  return sendOnce(() => client.writeContract({
    address,
    functionName: "file_case",
    args: [c.pr, c.headSha, c.author, c.title, c.description, c.diff],
    value: 0n,
    fees: deposit,
  }));
}

/** Decided without a ruling: validators timed out or disagreed. Nothing was stored, so filing again is safe. */
export const NO_RULING = ["UNDETERMINED", "LEADER_TIMEOUT", "VALIDATORS_TIMEOUT", "CANCELED"];

/** Polls until the transaction is final or ends without a ruling. `onAccepted` runs on each new decision. */
export async function waitFinal(client, hash, { onAccepted = async () => {}, minutes = 100, log = console.log } = {}) {
  const deadline = Date.now() + minutes * 60_000;
  let last = "";
  while (Date.now() < deadline) {
    const tx = await client.getTransaction({ hash }).catch(() => null);
    const status = tx?.statusName ?? "";
    if (status && status !== last) {
      log(`${new Date().toISOString()} ${status}`);
      if (status === "FINALIZED" || NO_RULING.includes(status)) return tx;
      if (status === "ACCEPTED") await onAccepted(tx);
      last = status;
    }
    await sleep(10_000);
  }
  return null;
}
