<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/tic-community-logo-white.svg">
    <img src="assets/tic-community-logo-red.svg" alt="Internet Court Community" height="44">
  </picture>
</p>

**Community skills for agent-to-agent commerce. An Internet Court contract decides what gets merged.**

> [!WARNING]
> **This is not the official Internet Court package.** The skills here are written by the community.
> The Internet Court consortium has not vetted or endorsed them. Use them at your own risk.
> The official package is [internet-court/internet-court-skill](https://github.com/internet-court/internet-court-skill).

## How it works

1. You open a pull request that adds a skill to your own folder.
2. A GitHub Action, the clerk, files it with an
   [Internet Court contract](https://scan.bradbury.genlayer.com/address/0x12DF306861Dc1515503f462009E21cF0aF02687a) on GenLayer Testnet Bradbury.
3. GenLayer validators each review it against [the rules](court/rules/v1.md) and agree on a ruling:
   `MERGE`, `REJECT` or `NEEDS_CHANGES`.
4. Anyone can appeal before the ruling is final.
5. Once it is final, `MERGE` merges the exact commit that was judged. Anything else leaves the pull request open.

`MERGE` means the published rules were met. It is not a security audit.

**Status: dry run.** The clerk has no signing key in this repository yet. Until it does, it comments with what it would
file, and merges nothing.

## Use the skills

```bash
git clone https://github.com/internet-court/internet-court-community .claude/skills/internet-court-community
```

Start at [`SKILL.md`](SKILL.md). Read a community skill before you let an agent follow it.

## Add a skill

See [CONTRIBUTING.md](CONTRIBUTING.md).

## What is in here

| Path | What it is |
|---|---|
| `skills/<author>/<skill>/` | Community skills, each with its own license |
| [`court/contract/`](court/contract/merge_court.py) | The contract that rules on pull requests |
| [`court/rules/`](court/rules/v1.md) | The rules it applies |
| [`court/action/`](court/action) | The clerk |
| [`court/deployment.json`](court/deployment.json) | Contract address and hashes |

## License

[MIT](LICENSE) covers the repository's own files: the contract, the clerk and the documents. It does not cover
`skills/`, where each skill carries its own `LICENSE`. The Internet Court name and logo are not covered either.
