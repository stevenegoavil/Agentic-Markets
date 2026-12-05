import json, sys
from slither import Slither

TRANSFER_NAMES = ("transfer", "safeTransfer", "call", "send")

def calls_transfer(f):
    names = set()
    for group in (f.all_internal_calls(), f.all_high_level_calls(), f.all_library_calls()):
        for c in group:
            n = getattr(c, "name", None) or str(c)
            names.add(n.split(".")[-1].split("(")[0])
    return any(n in TRANSFER_NAMES for n in names)

def reads_msg_sender(f):
    return any(v.name == "msg.sender" for v in f.all_solidity_variables_read())

def main(path):
    sl = Slither(path)
    out = []
    for c in sl.contracts_derived:
        for f in c.functions_declared:
            if f.visibility not in ("public", "external"): continue
            if f.is_constructor or not f.is_implemented: continue
            if f.is_protected() or reads_msg_sender(f): continue
            if not calls_transfer(f): continue
            out.append({
                "detector": "unprotected-transfer",
                "contract": c.name,
                "function": f.full_name,
                "lines": sorted(f.source_mapping.lines),
                "file": f.source_mapping.filename.relative,
                "description": f"{f.full_name} moves tokens with no access check on msg.sender",
            })
    print(json.dumps(out, indent=2))

main(sys.argv[1])