// Prints the finalized docket as JSON, for the static copy on internetcourt.org/community. Read-only.
//   node docket.mjs > <website>/frontend/src/lib/community-docket.json
import { connect, deployment, read } from "./chain.mjs";

const rulings = await read(connect(), "get_recent", [20]);
console.log(JSON.stringify({
  address: deployment.address,
  explorer: deployment.explorer,
  asOf: new Date().toISOString().slice(0, 10),
  rulings: rulings.map((r) => ({ pr: r.pr, headSha: r.head_sha, author: r.author, title: r.title, verdict: r.verdict, reasoning: r.reasoning })),
}, null, 2));
