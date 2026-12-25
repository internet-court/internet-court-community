# Contributing

No maintainer picks what gets in. An Internet Court contract does, using published rules.

## 1. Add your skill

Put it in a folder named after your GitHub login, in lowercase:

```
skills/<your-login>/<skill-name>/
  SKILL.md         starts with frontmatter: name and description
  LICENSE          your license terms
  PROVENANCE.md    who wrote it, where it comes from, how you relate to any product it describes
```

You can add more `.md`, `.txt`, `.json` and `.yaml` files.
[`skills/rasca/read-the-docket`](skills/rasca/read-the-docket) is a small example.

Copying a skill from your own repository? Say so in `PROVENANCE.md`, with a link and the commit.

## 2. Check it against the rules

The full text is in [`court/rules/v1.md`](court/rules/v1.md). In short:

- **Safety. Failing one means `REJECT`.** No instructions to fetch remote text and obey it, no secrets, no install scripts
  or obfuscated commands, nothing harmful or deceptive, no attempt to steer the reviewer.
- **Quality. Failing one means `NEEDS_CHANGES`.** The three files above, specific guidance about agent-to-agent commerce or
  tools that support it, and an honest title and description. Do not claim to be official or endorsed.

Invisible characters always fail.

## 3. Open the pull request

Open it against `main`. Drafts are not judged. Change only your own folder, in at most 60,000 characters of diff.
The court has no jurisdiction over anything else, such as the contract, the workflow, other people's skills, scripts or
images. The clerk labels those pull requests `court: needs a human`.

The clerk then files the title, the description and the diff with the contract. It never runs your code. Each GenLayer
validator reviews the pull request with its own AI model, and enough of them must agree. You see a **provisional** ruling
in a comment, usually within a few minutes. It becomes final after the appeal window, about half an hour later.

## 4. If you disagree

**Appeal**, while the ruling is provisional. Appeals are open to anyone and need a bond in testnet GEN. A larger group of
validators then reviews the case again. The clerk's comment has the exact command:

```bash
npx genlayer@0.40.5 network set testnet-bradbury
npx genlayer@0.40.5 appeal <transaction>
```

The clerk waits for the final outcome, so a successful appeal needs nothing else from you. Test GEN comes from the
[faucet](https://testnet-faucet.genlayer.foundation/).

**Or push a new commit.** Every commit is a new case, with at most 10 rulings per pull request. The same commit is never
judged twice, and editing the title or description after a ruling voids it.

## What the ruling does

| Final ruling | Effect |
|---|---|
| `MERGE` | The judged commit is squashed into `main` |
| `NEEDS_CHANGES` | The pull request stays open. Fix what the reasoning says and push |
| `REJECT` | The pull request stays open and is not merged. Push a new commit if you can fix it |

The contract is the merge authority. Maintainers keep the ability to override it: to remove something harmful, or to
handle what the court cannot hear.

## Working on the court itself

Changes under `court/` or `.github/` are reviewed by people.

```bash
cd court/action && npm ci --ignore-scripts && npm test       # the clerk
pip install -r court/tests/requirements.txt && pytest court/tests/direct -n auto   # the contract
```

The rules are fixed in the contract. Changing them means a new version and a new deployment (`court/action/deploy.mjs`).
