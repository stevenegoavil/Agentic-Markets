// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Minimal ERC-20 interface. Tachi has no native BTC inside contracts,
/// so bounties and bonds are denominated in an ERC-20 token.
interface IERC20 {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function balanceOf(address owner) external view returns (uint256);
}

/// @dev Transfer helpers that revert when the token returns false or reverts.
/// Assumes a standard ERC-20 that returns a bool (the demo token does).
/// Tokens that return nothing (e.g. USDT) are not supported; see the security note.
library SafeToken {
    error TransferFailed();

    function safeTransfer(IERC20 token, address to, uint256 amount) internal {
        if (!token.transfer(to, amount)) revert TransferFailed();
    }

    function safeTransferFrom(IERC20 token, address from, address to, uint256 amount) internal {
        if (!token.transferFrom(from, to, amount)) revert TransferFailed();
    }
}

/// @notice Shape of a finding. Committed as a hash first, revealed later.
struct Finding {
    address target;   // contract the bug lives in
    bytes4 selector;  // vulnerable function selector
    uint8 severity;   // 1 = low .. 4 = critical
    bytes32 descriptionHash; // keccak256 of the human-readable description
}
