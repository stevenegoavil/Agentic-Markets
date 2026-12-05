// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Finding} from "./Common.sol";
import {BountyEscrow} from "./BountyEscrow.sol";
import {FindingsCommitReveal} from "./FindingsCommitReveal.sol";

/// @notice The trusted evaluator role. It is the address BountyEscrow accepts
/// verdicts from. Verdicts come from two paths:
///  1. `evaluate`: deterministic. A finding is valid iff its (target, selector)
///     pair was registered by the owner as a known vulnerability of that target,
///     and it names the bounty's own target. Anyone may trigger it.
///  2. `manualResolve`: owner override for findings the registry does not cover.
/// Trust assumption: the owner decides what counts as a real vulnerability.
contract Evaluator {
    address public immutable owner;
    address public escrow;

    mapping(address target => mapping(bytes4 selector => uint8 minSeverity)) public knownVuln;

    event VulnRegistered(address indexed target, bytes4 indexed selector, uint8 minSeverity);
    event Evaluated(uint256 indexed bountyId, bool valid, bool manual);

    error NotOwner();
    error EscrowAlreadySet();
    error WrongStatus();

    constructor() {
        owner = msg.sender;
    }

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    function setEscrow(address _escrow) external onlyOwner {
        if (escrow != address(0)) revert EscrowAlreadySet();
        escrow = _escrow;
    }

    /// @param minSeverity lowest severity the auditor may claim and still be paid (0 = unregistered).
    function registerVuln(address target, bytes4 selector, uint8 minSeverity) external onlyOwner {
        knownVuln[target][selector] = minSeverity;
        emit VulnRegistered(target, selector, minSeverity);
    }

    /// @notice Deterministic verdict from the registry. Permissionless trigger.
    function evaluate(uint256 bountyId) external {
        BountyEscrow e = BountyEscrow(escrow);
        (, address bTarget,, BountyEscrow.Status st,,,) = e.info(bountyId);
        if (st != BountyEscrow.Status.Revealed) revert WrongStatus();

        Finding memory f = FindingsCommitReveal(e.commitReveal()).getFinding(bountyId);
        uint8 minSev = knownVuln[bTarget][f.selector];
        bool valid = f.target == bTarget && minSev != 0 && f.severity >= minSev;

        e.resolve(bountyId, valid);
        emit Evaluated(bountyId, valid, false);
    }

    /// @notice Owner override for findings outside the registry.
    function manualResolve(uint256 bountyId, bool valid) external onlyOwner {
        BountyEscrow(escrow).resolve(bountyId, valid);
        emit Evaluated(bountyId, valid, true);
    }
}
