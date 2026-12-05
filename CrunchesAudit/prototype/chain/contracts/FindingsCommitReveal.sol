// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Finding} from "./Common.sol";

interface IBountyEscrow {
    function onStep(uint256 bountyId, address auditor) external;
}

/// @notice Commit-reveal store for audit findings. Auditors call it directly;
/// it then advances the bounty in BountyEscrow. The commitment binds the
/// chain, this contract, the bounty and the auditor, so a copied hash is
/// useless to anyone else and cannot be replayed across bounties.
contract FindingsCommitReveal {
    struct Commitment {
        bytes32 hash;
        uint64 blockNumber;
        bool revealed;
    }

    address public immutable deployer;
    address public escrow;

    mapping(uint256 bountyId => Commitment) public commitments;
    mapping(uint256 bountyId => Finding) private _findings;

    event FindingCommitted(uint256 indexed bountyId, address indexed auditor, bytes32 commitment);
    event FindingRevealed(
        uint256 indexed bountyId,
        address indexed auditor,
        address target,
        bytes4 selector,
        uint8 severity,
        string description
    );

    error NotDeployer();
    error EscrowAlreadySet();
    error AlreadyCommitted();
    error EmptyCommitment();
    error NothingCommitted();
    error AlreadyRevealed();
    error SameBlockReveal();
    error HashMismatch();

    constructor() {
        deployer = msg.sender;
    }

    function setEscrow(address _escrow) external {
        if (msg.sender != deployer) revert NotDeployer();
        if (escrow != address(0)) revert EscrowAlreadySet();
        escrow = _escrow;
    }

    /// @notice Off-chain helper that the agent and tests share. Must match `reveal`.
    function hashFinding(
        uint256 bountyId,
        address auditor,
        Finding calldata f,
        bytes32 salt
    ) public view returns (bytes32) {
        return keccak256(
            abi.encode(block.chainid, address(this), bountyId, auditor, f.target, f.selector, f.severity, f.descriptionHash, salt)
        );
    }

    /// @notice Assigned auditor commits the hash. The escrow enforces auditor identity,
    /// phase and deadline in `onStep`.
    function commit(uint256 bountyId, bytes32 commitment) external {
        if (commitment == bytes32(0)) revert EmptyCommitment();
        if (commitments[bountyId].hash != bytes32(0)) revert AlreadyCommitted();
        commitments[bountyId] = Commitment(commitment, uint64(block.number), false);
        emit FindingCommitted(bountyId, msg.sender, commitment);
        IBountyEscrow(escrow).onStep(bountyId, msg.sender);
    }

    function reveal(
        uint256 bountyId,
        Finding calldata f,
        string calldata description,
        bytes32 salt
    ) external {
        address auditor = msg.sender;
        Commitment storage c = commitments[bountyId];
        if (c.hash == bytes32(0)) revert NothingCommitted();
        if (c.revealed) revert AlreadyRevealed();
        if (block.number <= c.blockNumber) revert SameBlockReveal();
        if (keccak256(bytes(description)) != f.descriptionHash) revert HashMismatch();
        if (hashFinding(bountyId, auditor, f, salt) != c.hash) revert HashMismatch();

        c.revealed = true;
        _findings[bountyId] = f;
        emit FindingRevealed(bountyId, auditor, f.target, f.selector, f.severity, description);
        IBountyEscrow(escrow).onStep(bountyId, auditor);
    }

    function getFinding(uint256 bountyId) external view returns (Finding memory) {
        return _findings[bountyId];
    }
}
