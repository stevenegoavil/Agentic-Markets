// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20, SafeToken} from "./Common.sol";

/// @notice Holds auditor stake per bounty. Only the BountyEscrow can lock,
/// release or slash. Each bond settles exactly once.
contract AuditorBond {
    using SafeToken for IERC20;

    struct Bond {
        address auditor;
        uint256 amount;
        bool settled;
    }

    IERC20 public immutable token;
    address public immutable deployer;
    address public escrow;

    mapping(uint256 bountyId => Bond) public bonds;

    event BondLocked(uint256 indexed bountyId, address indexed auditor, uint256 amount);
    event BondReleased(uint256 indexed bountyId, address indexed auditor, uint256 amount);
    event BondSlashed(uint256 indexed bountyId, address indexed auditor, address indexed to, uint256 amount);

    error NotEscrow();
    error EscrowAlreadySet();
    error NotDeployer();
    error BondExists();
    error NoActiveBond();

    constructor(IERC20 _token) {
        token = _token;
        deployer = msg.sender;
    }

    /// @notice One-time wiring, needed because escrow and bond reference each other.
    function setEscrow(address _escrow) external {
        if (msg.sender != deployer) revert NotDeployer();
        if (escrow != address(0)) revert EscrowAlreadySet();
        escrow = _escrow;
    }

    modifier onlyEscrow() {
        if (msg.sender != escrow) revert NotEscrow();
        _;
    }

    /// @dev Auditor must have approved this contract for `amount`.
    function lock(uint256 bountyId, address auditor, uint256 amount) external onlyEscrow {
        if (bonds[bountyId].auditor != address(0)) revert BondExists();
        bonds[bountyId] = Bond(auditor, amount, false);
        token.safeTransferFrom(auditor, address(this), amount);
        emit BondLocked(bountyId, auditor, amount);
    }

    function release(uint256 bountyId) external onlyEscrow {
        Bond storage b = bonds[bountyId];
        if (b.auditor == address(0) || b.settled) revert NoActiveBond();
        b.settled = true;
        token.safeTransfer(b.auditor, b.amount);
        emit BondReleased(bountyId, b.auditor, b.amount);
    }

    function slash(uint256 bountyId, address to) external onlyEscrow {
        Bond storage b = bonds[bountyId];
        if (b.auditor == address(0) || b.settled) revert NoActiveBond();
        b.settled = true;
        token.safeTransfer(to, b.amount);
        emit BondSlashed(bountyId, b.auditor, to, b.amount);
    }
}
