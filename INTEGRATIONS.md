# Integrations

| System | Direction | Auth (name only) | Endpoint | When | If it fails | Where |
|---|---|---|---|---|---|---|
| GitHub REST API | outbound | `GITHUB_TOKEN` (workflow token) | `https://api.github.com` | every PR event: read PR, files, tree and diff; write comment and label | the job fails, nothing is merged | `court/action/court.mjs` (`gh`) |
| GitHub merge | outbound | `GITHUB_TOKEN`, `enforce` job only | `PUT /pulls/{n}/merge` with `sha` | after a finalized `MERGE` | the PR stays open | `.github/workflows/court.yml` (`enforce`) |
| GenLayer Testnet Bradbury | outbound | `GENLAYER_CI_PRIVATE_KEY` (repo secret, testnet only) | `https://rpc.bradbury.genlayer.com` (genlayer-js `testnetBradbury`) | per commit: one `file_case`, then polling every 10 s for up to 100 minutes | no key: dry run. Not final in time: the job fails, and a re-run resumes the same transaction | `court/action/chain.mjs` |
| Merge court contract | on-chain | owner and clerk addresses | `court/deployment.json` | `file_case` (write), `get_ruling` (read) | no ruling, nothing is merged | `court/contract/merge_court.py` |

Inbound: `pull_request_target` and `workflow_dispatch` (`.github/workflows/court.yml`). internetcourt.org/community links here and
shows a static copy of rulings.
