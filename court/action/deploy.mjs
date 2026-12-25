// Deploys the court and writes court/deployment.json. Maintainers only, testnet only.
//   DEPLOY_KEY=0x... CLERK=0x... node deploy.mjs
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { REPO, connect, deploy, deployedAddress } from "./chain.mjs";

const { DEPLOY_KEY, CLERK } = process.env;
if (!DEPLOY_KEY || !CLERK) throw new Error("DEPLOY_KEY and CLERK are required");
const file = (p) => new URL(`../${p}`, import.meta.url);
const sha256 = (text) => createHash("sha256").update(text).digest("hex");
const client = connect(DEPLOY_KEY.trim());
const code = readFileSync(file("contract/merge_court.py"), "utf8");

const deployTx = await deploy(client, code, CLERK);
console.log(`deploy tx ${deployTx}`);
const address = await deployedAddress(client, deployTx);
writeFileSync(file("deployment.json"), JSON.stringify({
  network: "testnet-bradbury",
  chainId: 4221,
  address,
  deployTx,
  owner: client.account.address,
  clerk: CLERK,
  repo: REPO,
  rulesVersion: "v1",
  rulesSha256: sha256(readFileSync(file("rules/v1.md"))),
  codeSha256: sha256(code),
  explorer: "https://scan.bradbury.genlayer.com",
}, null, 2) + "\n");
console.log(address);
