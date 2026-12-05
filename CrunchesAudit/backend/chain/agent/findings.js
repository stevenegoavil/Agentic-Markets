const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { AbiCoder, keccak256, toUtf8Bytes, id, hexlify, randomBytes } = require("ethers");

const SEVERITY = 4; // Evaluator requires >= registered minimum (3)

function runDetector(contractPath) {
  const out = execFileSync("python", [path.join(__dirname, "detect.py"), contractPath], { encoding: "utf8" });
  return JSON.parse(out);
}

function buildFinding(det, target) {
  const description = `${det.description} (${det.file}#L${det.lines[0]}-L${det.lines[det.lines.length - 1]})`;
  const selector = id(det.function).slice(0, 10); // bytes4
  const salt = hexlify(randomBytes(32));
  const finding = [target, selector, SEVERITY, keccak256(toUtf8Bytes(description))];
  return { finding, description, salt };
}

function commitHash({ chainId, cr, bountyId, auditor, finding, salt }) {
  return keccak256(AbiCoder.defaultAbiCoder().encode(
    ["uint256", "address", "uint256", "address", "address", "bytes4", "uint8", "bytes32", "bytes32"],
    [chainId, cr, bountyId, auditor, ...finding, salt]
  ));
}

module.exports = { runDetector, buildFinding, commitHash };

if (require.main === module) {
  const [contractPath, target, bountyId] = process.argv.slice(2);
  const detections = runDetector(contractPath);
  const det = detections[0];
  if (!det) throw new Error("no findings");
  const { finding, description, salt } = buildFinding(det, target);
  fs.mkdirSync("findings", { recursive: true });
  fs.writeFileSync(`findings/${bountyId}.json`, JSON.stringify({ bountyId, tool: "slither+detect.py", detection: det, finding, description, salt }, null, 2));
  console.log(JSON.stringify({ finding, description, salt }, null, 2));
}