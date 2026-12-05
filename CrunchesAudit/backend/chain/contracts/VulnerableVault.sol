// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20, SafeToken} from "./Common.sol";

/// @notice INTENTIONALLY VULNERABLE. Demo audit target. Do not use in production.
/// Bug: `emergencySweep` is missing an access-control check, so anyone can
/// drain every deposited token to an address of their choice.
contract VulnerableVault {
    using SafeToken for IERC20;

    IERC20 public immutable token;
    address public owner;
    mapping(address => uint256) public deposits;

    event Deposited(address indexed user, uint256 amount);
    event Withdrawn(address indexed user, uint256 amount);
    event Swept(address indexed to, uint256 amount);

    constructor(IERC20 _token) {
        token = _token;
        owner = msg.sender;
    }

    function deposit(uint256 amount) external {
        deposits[msg.sender] += amount;
        token.safeTransferFrom(msg.sender, address(this), amount);
        emit Deposited(msg.sender, amount);
    }

    function withdraw(uint256 amount) external {
        deposits[msg.sender] -= amount;
        token.safeTransfer(msg.sender, amount);
        emit Withdrawn(msg.sender, amount);
    }

    /// @dev VULNERABILITY: intended to be owner-only, but the check is missing.
    function emergencySweep(address to) external {
        uint256 bal = token.balanceOf(address(this));
        token.safeTransfer(to, bal);
        emit Swept(to, bal);
    }
}
