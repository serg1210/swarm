#!/usr/bin/env python3
"""Run offline examples from the revised Swarm protocol (Python 3.10+).

    python3 scripts/swarm_protocol_02_checks.py
    python3 scripts/swarm_protocol_02_checks.py --draft docs/PROTOCOL.md --explain
    python3 scripts/swarm_protocol_02_checks.py --vectors

Reads docs/PROTOCOL.md from the repository by default. Requires only
the standard library. It never runs any command from the document. The
14 trace cases are taken directly from Appendix B. Additional examples
illustrate exact paths, input holds, availability and improvement rules.
This is an executable model, not a real adapter or an interoperability test.
"""
import argparse
from datetime import datetime
from pathlib import Path
import hashlib
import json
import re

def require(condition, error):
    if not condition:
        raise AssertionError(error)


def unique(entries):
    obj = dict(entries)
    require(len(obj) == len(entries), "Duplicate object key in fixture")
    return obj


def decode(text):
    return json.loads(text, object_pairs_hook=unique)


class Model:
    def __init__(self, fault=None):
        self.fault = fault
        self.state, self.version, self.epoch, self.holder = "ready", 0, 0, None
        self.now = self.expiry = self.deadline = 0
        self.expired = False
        self.decisions = {}
        self.seq = 0

    def snapshot(self):
        return [self.state, self.version, self.epoch, self.holder]

    def close(self, state, expired=False):
        self.state, self.holder, self.expired = state, None, expired
        self.version += 1

    def expire(self):
        if self.state == "leased" and self.now >= self.expiry:
            self.close("ready", expired=True)
            return True
        return False

    def apply(self, cmd):
        op = cmd[0]
        if op in ("tick", "elapse"):
            require(cmd[1] >= self.now, "Clock moved backwards")
            self.now = cmd[1]
            return "expired" if op == "tick" and self.expire() else "unchanged"

        # All given examples have one key, authority, principal, base, valid
        # evidence and contract. Request IDs alone suffice in this fixed scope.
        _, attempt, rid, version, *args = cmd
        if op != "pulse" and rid in self.decisions:
            prior_cmd, result = self.decisions[rid]
            return result if cmd == prior_cmd else "id_conflict"
        if self.fault != "timer-only":
            self.expire()
        result = self.new_command(op, attempt, version, args)
        if op != "pulse" and not (self.fault == "forget-busy" and result == "busy"):
            self.decisions[rid] = (cmd, result)
        return result

    def new_command(self, op, attempt, version, args):
        if self.version != version and self.fault != "skip-version":
            return "stale_version"
        if op == "claim":
            if self.state != "ready":
                return "busy"
            self.version += 1
            self.epoch += 1
            self.state, self.holder = "leased", attempt
            self.seq, self.expired = 0, False
            self.expiry, self.deadline = self.now + 10, self.now + 20
            return "granted"

        epoch = args[0]
        if self.expired and self.epoch == epoch:
            return "expired"
        if (epoch != self.epoch and self.fault != "skip-epoch") or (
            attempt != self.holder and self.fault != "skip-attempt"
        ):
            return "stale_epoch"
        if self.state != "leased":
            return "busy"
        if op == "release":
            if self.fault != "ignore-release":
                self.close("ready")
            return "released"
        if op == "submit":
            self.close("submitted")
            return "submitted"
        if op == "pulse":
            self.seq = max(self.seq, args[1])
            return "observed"
        if op == "renew":
            requested = args[1]
            if not self.expiry < requested <= self.deadline:
                return "denied"
            self.expiry = requested
            if self.fault == "moving-deadline":
                self.deadline = self.now + 20
            self.version += 1
            return "renewed"
        raise ValueError(op)


def failures(cases, fault=None, verbose=False):
    failed = []
    for name, commands, expected, final in cases:
        model = Model(fault)
        actual = [model.apply(cmd) for cmd in commands]
        if (actual, model.snapshot()) != (expected, final):
            failed.append(name)
            if verbose:
                print(f"  {name} under {fault}")
                print("    expected", expected, final)
                print("    observed", actual, model.snapshot())
            if fault is None:
                raise AssertionError((name, actual, model.snapshot(), expected, final))
    return failed


def test_vectors(cases, verbose=False):
    original, additional = cases[:8], cases[8:]
    failures(original + additional)
    print(f"Appendix B passed {len(cases)}/{len(cases)} cases")
    faults = {
        "skip-attempt": "wrong-attempt",
        "skip-epoch": "wrong-epoch",
        "ignore-release": "release-reclaim",
        "moving-deadline": "late-renewal",
        "forget-busy": "lost-refusal",
        "timer-only": "no-timer",
    }
    print(f"{'Deliberate defect':20} {'Original failures':21} Added failures")
    for fault, witness in faults.items():
        old, new = failures(original, fault), failures(additional, fault, verbose)
        print(f"{fault:20} {','.join(old) or 'none':21} {','.join(new) or 'none'}")
        require(not old and witness in new, (fault, old, new))
    control = failures(original, "skip-version")
    require("race" in control, "Expected the original race case to catch skip-version")
    print("Positive control, skip-version caught by", ", ".join(control))
    print("Six targeted defects escaped the eight original examples. All six were caught by the additions.")
    print("This sample was chosen to probe gaps. It does not estimate a defect rate.")


def digest(obj):
    # This fixture-only serializer deliberately excludes general JCS cases
    # such as floating point, non-ASCII names and lone surrogates.
    def check(x):
        if isinstance(x, dict):
            for k, v in x.items():
                check(k)
                check(v)
        elif isinstance(x, list):
            for item in x:
                check(item)
        elif isinstance(x, str):
            require(x.isascii() and x.isprintable(), "Only printable ASCII supported")
        else:
            require(type(x) is int and 0 <= x < 2**53, "Only small nonnegative integers")
    check(obj)
    data = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("ascii")
    return "sha256:" + hashlib.sha256(data).hexdigest()


def check_examples(text, task, claim, reply):
    require(claim["protocol"] == reply["protocol"] == "swarm-work/0.2", "Wire versions")
    require(claim["key"] == task["key"], "Wrong task")
    h = digest(task)
    require(h == claim["contract"] and "expected canonical digest is `"+h+"`" in text,
            "Contract digest mismatch")
    require(claim["request_id"] == reply["request_id"] and
            claim["attempt"] == reply["attempt"], "Grant binding mismatch")
    require(reply["version"] == claim["expected_version"] + 1, "State version")
    require(reply["result"] == "granted" and reply["state"] == "leased", "Grant status")
    times = [datetime.fromisoformat(reply[k].replace("Z","+00:00"))
             for k in ("server_time","expires_at","deadline")]
    require(times[0] < times[1] <= times[2], "Lease dates")
    pins = claim["body"]["inputs"]
    require(pins == reply["inputs"] and len(pins) == len(task["after"]), "Grant inputs")
    for pin, dep in zip(pins, task["after"]):
        require({k: pin[k] for k in ("key", "contract")} == dep, "Dependency binding")
        require(type(pin["accepted_version"]) is int and pin["accepted_version"] > 0,
                "Acceptance version")
        require(re.fullmatch(r"sha256:[0-9a-f]{64}", pin["artifact_digest"]), "Fixture digest")
    print("Appendix A task, claim, grant and resolved inputs agree")


def path_ok(path):
    return (isinstance(path, str) and not re.match(r"^[A-Za-z]:", path)
            and "\\" not in path and "\x00" not in path
            and all(part not in ("", ".", "..") for part in path.split("/")))


def allowed(paths, touched, excluded=()):
    return all(path_ok(p) for p in paths) and all(
        path_ok(p) and p in paths and p not in excluded for p in touched)


def check_paths():
    main = "src/main.js"
    require(allowed([main], [main]), "Literal path rejected")
    for path in ["src/Main.js", "src/lib/main.js", "src/.hidden.js", "src/other.js"]:
        require(not allowed([main], [path]), path)
    for bad in ["/src/main.js", "C:/main.js", "x\\y", "a//b", "./a", "a/../b", "", "a\x00"]:
        require(not allowed([main, bad], [main]), bad)
    require(not allowed(["src/*.js"], [main]), "Pattern was expanded")
    require(not allowed([main], [main, "src/renamed.js"]), "Rename only checked one end")
    require(not allowed([main], [main], [main]), "Protected file")
    require(not allowed(["a/é"], ["a/e\u0301"]), "Silent Unicode normalization")
    print("Exact paths, rename, exclusions and normalization examples passed")


class Consumer:
    """A single pinned input and a single dependent task. No remote I/O."""
    def __init__(self, state, pin):
        self.state, self.pin, self.original = state, pin, pin
        self.version, self.hold = 5, False

    def invalidate(self, input_key, accepted_version):
        if (self.pin["key"], self.pin["accepted_version"]) != (input_key, accepted_version):
            return
        if self.state == "blocked" or self.hold:
            return
        if self.state == "submitted":
            self.hold = True
        else:
            self.state = "blocked"
        self.version += 1

    def reconcile(self, replacement, remote_resolved, checks_ok):
        require(self.hold, "Expected a hold")
        if not remote_resolved:
            return
        same = all(self.pin[k] == replacement[k] for k in ("key","contract","artifact_digest"))
        if not same or not checks_ok:
            self.state = "blocked"
        else:
            self.pin = replacement
        self.version += 1
        self.hold = False

    def may_accept(self):
        return self.state == "submitted" and not self.hold


def check_dependencies(pin):
    x = (pin["key"], pin["accepted_version"])
    y = dict(pin, accepted_version=pin["accepted_version"]+4)
    for state in ["leased", "ready", "accepted"]:
        task = Consumer(state, pin)
        task.invalidate(*x)
        task.invalidate(*x)
        require(task.state == "blocked" and task.version == 6, state)
    other = Consumer("leased", dict(pin, key=dict(pin["key"], task="unrelated")))
    other.invalidate(*x)
    require(other.state == "leased" and other.version == 5, "Unrelated task blocked")
    for replacement, passing, expected in [
        (y, True, True), (y, False, False),
        (dict(y, artifact_digest="sha256:"+"8"*64), True, False),
        (dict(y, contract="sha256:"+"9"*64), True, False),
    ]:
        task = Consumer("submitted", pin)
        task.invalidate(*x)
        task.invalidate(*x)
        task.reconcile(replacement, False, passing)
        require(task.state == "submitted" and task.version == 6 and
                task.hold and not task.may_accept(), "Premature hold removal")
        task.reconcile(replacement, True, passing)
        require(task.may_accept() == expected and task.version == 7, "Revalidation outcome")
        if expected:
            task.invalidate(*x)
            require(task.may_accept() and task.pin == y and task.original == pin,
                    "Delayed invalidation or lost original receipt")
    print("Input loss, held submission, reconciliation and delayed withdrawal examples passed")


def check_availability():
    # One fixed approved milestone, evaluator, environment, destination and build.
    required = {"login/v1", "export/v2"}
    deployment = ("m1", "web", "production", "b18")
    def available(results, now=12, withdrawn=False, active=deployment, evaluator="E"):
        return (not withdrawn and evaluator == "E" and active == deployment and 10 <= now < 20
                and set(results) == required and
                all(value == ("pass", deployment) for value in results.values()))
    passing = {s: ("pass", deployment) for s in required}
    require(available(passing, now=10), "Valid evidence rejected")
    for reason in ["fail", "skip", "unknown"]:
        require(not available({**passing,"login/v1":(reason,deployment)}), reason)
    require(not available({"login/v1":("pass", deployment)}), "Missing scenario")
    require(not available({**passing, "export/v2":("pass",(*deployment[:3],"b17"))}), "Mixed builds")
    for change in [{"now":9}, {"now":20}, {"withdrawn":True}, {"evaluator":"other"},
                   {"active":("m1","web","staging","b18")}, {"active":(*deployment[:3],"b19")}]:
        require(not available(passing, **change), change)
    print("Availability, missing evidence, expiry and mixed-build examples passed")


def check_learning():
    # Section 11's illustrative decision rule only. No benchmark is run.
    def decide(verified_before, verified_after, *, costs_known=True, independent=False,
               limits_met=True, active=False, criteria_unchanged=True, reviewed=True):
        if not limits_met or not criteria_unchanged:
            return "rollback" if active else "reject"
        if not reviewed or not costs_known or verified_after - verified_before < 1:
            return "no_change"
        return "recommend" if independent else "adopt_local"
    require(decide(6,8) == "adopt_local", "No cross-project confirmation")
    require(decide(7,8, independent=True) == "recommend", "Independent confirmation")
    require(decide(7,9, active=True, limits_met=False) == "rollback", "Review limit")
    require(decide(7,7, independent=True) == "no_change", "Replication failed")
    require(decide(6,9, criteria_unchanged=False) == "reject", "Moved acceptance criteria")
    for flag in ["costs_known","reviewed"]:
        require(decide(6,8, **{flag:False}) == "no_change", flag)
    # Duplicate event deliveries count once. A stopped milestone remains in scope.
    history = {}
    for event, result in [("A","pass"),("A","pass"),("B","abandoned")]:
        history.setdefault(("authority","repo","project","m1",event),result)
    require((list(history.values()).count("pass"),len(history)) == (1,2), "Wrong denominator")
    record = {"decision":"adopt_local","parent_records":[],"rule_digest":"sha256:"+"5"*64}
    require(digest(record) != digest(dict(record, decision="recommend")), "Record substitution")
    print("Illustrative local adoption, replication, rollback and accounting examples passed")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--draft", type=Path,
                        default=Path(__file__).resolve().parents[1] / "docs" / "PROTOCOL.md")
    parser.add_argument("--vectors", action="store_true", help="Print the Appendix B JSON")
    parser.add_argument("--explain", action="store_true", help="Show each mutation's effect")
    opts = parser.parse_args()
    text = opts.draft.read_text(encoding="utf-8")
    a = text.split("## Appendix A. Message format\n",1)[1]
    a,b = a.split("## Appendix B. Conformance cases\n",1)
    fixtures = lambda section: [decode(x) for x in re.findall(r"```json\n(.*?)\n```",section,re.S)]
    task,claim,reply = fixtures(a)
    cases, = fixtures(b)
    require(len(cases) == len(set(c[0] for c in cases)) == 14, "Expected 14 unique cases")
    if opts.vectors:
        print(json.dumps(cases,indent=2))
        return
    check_examples(text,task,claim,reply)
    test_vectors(cases, opts.explain)
    check_paths()
    check_dependencies(reply["inputs"][0])
    check_availability()
    check_learning()
    print("Local model checks complete. The real-adapter integration checks remain separate.")


if __name__ == "__main__":
    main()
