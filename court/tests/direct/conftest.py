import json
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
CONTRACT = str(ROOT / "contract" / "merge_court.py")
RULES = ("S1", "S2", "S3", "S4", "S5", "Q1", "Q2", "Q3")
SHA = "a" * 40
DIFF = "diff --git a/skills/alice/x/SKILL.md b/skills/alice/x/SKILL.md\n+---\n+name: x\n+description: y\n+---\n"


def reply(*failed, reasoning="Checked every rule."):
    return {"rules": {r: "fail" if r in failed else "pass" for r in RULES}, "reasoning": reasoning}


def as_llm(payload):
    # The direct host decodes one JSON layer before the SDK parses the model's text.
    return json.dumps(json.dumps(payload))


def to_hex(address):
    return address.as_hex if hasattr(address, "as_hex") else "0x" + bytes(address).hex()


@pytest.fixture
def court(direct_vm, direct_deploy, direct_owner, direct_bob):
    direct_vm.sender = direct_owner
    contract = direct_deploy(CONTRACT, "internet-court/internet-court-community", to_hex(direct_bob))
    direct_vm.sender = direct_bob
    return contract


@pytest.fixture
def file(court, direct_vm):
    def _file(llm=None, pr=1, sha=SHA, author="alice", title="Add x", description="A skill", diff=DIFF, pattern=r"(?s).*THE RULES.*"):
        if llm is not None:
            direct_vm.clear_mocks()
            direct_vm.mock_llm(pattern, llm if isinstance(llm, str) else as_llm(llm))
        court.file_case(pr, sha, author, title, description, diff)
        return court.get_ruling(pr, sha)

    return _file
