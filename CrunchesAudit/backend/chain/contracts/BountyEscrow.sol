// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20, SafeToken} from "./Common.sol";
import {AuditorBond} from "./AuditorBond.sol";

/// @notice Holds bounty funds and drives the audit lifecycle:
/// Open -> Claimed -> Committed -> Revealed -> Paid | Rejected,
/// with timeouts to Expired / EvalTimeout so no party's funds can be stuck.
///
/// Every phase (claim, commit, reveal, evaluate) gets the same `window` of
/// seconds, set by the poster. Deployment size is kept small on purpose:
/// Tachi caps a transaction at 1,000,000 gas.
contract BountyEscrow {
    using SafeToken for IERC20;

    enum Status { None, Open, Claimed, Committed, Revealed, Paid, Rejected, Cancelled, Expired, EvalTimeout }

    struct Bounty {
        address poster;
        address target;
        address auditor;
        uint64 window;    // seconds granted to each phase
        uint64 deadline;  // deadline of the current phase
        Status status;
        uint256 reward;
        uint256 bondAmount;
    }

    IERC20 public immutable token;
    AuditorBond public immutable bond;
    /// @notice Only this contract may advance a bounty through commit and reveal.
    address public immutable commitReveal;
    /// @notice The trusted role that decides whether a revealed finding is valid.
    address public immutable evaluator;

    /// @notice Number of bounties created; the latest bounty id equals this (ids start at 1).
    uint256 public bountyCount;
    mapping(uint256 => Bounty) private _b;

    event BountyCreated(uint256 indexed id, address indexed poster, address indexed target, uint256 reward, uint256 bondAmount, uint64 window);
    event PhaseAdvanced(uint256 indexed id, Status status, address auditor, uint64 deadline);
    event BountyResolved(uint256 indexed id, Status status);

    error NotAllowed();
    error BadStatus();
    error PastDeadline();
    error NotExpired();
    error BadParams();

    constructor(IERC20 _token, AuditorBond _bond, address _cr, address _evaluator) {
        token = _token;
        bond = _bond;
        commitReveal = _cr;
        evaluator = _evaluator;
    }

    // ---------------------------------------------------------------- poster

    /// @notice Post a bounty. Poster must approve this contract for `reward`.
    function createBounty(address target, uint256 reward, uint256 bondAmount, uint64 window) external returns (uint256 id) {
        if (reward == 0 || bondAmount == 0 || window == 0) revert BadParams();
        id = ++bountyCount;
        Bounty storage b = _b[id];
        b.poster = msg.sender;
        b.target = target;
        b.window = window;
        b.deadline = uint64(block.timestamp + window);
        b.status = Status.Open;
        b.reward = reward;
        b.bondAmount = bondAmount;
        token.safeTransferFrom(msg.sender, address(this), reward);
        emit BountyCreated(id, msg.sender, target, reward, bondAmount, window);
    }

    /// @notice Poster can withdraw an unclaimed bounty.
    function cancel(uint256 id) external {
        Bounty storage b = _b[id];
        if (b.status != Status.Open) revert BadStatus();
        if (msg.sender != b.poster) revert NotAllowed();
        _finish(id, b, Status.Cancelled);
    }

    // --------------------------------------------------------------- auditor

    /// @notice Take the job. Locks the auditor's bond (auditor must approve AuditorBond).
    function claim(uint256 id) external {
        Bounty storage b = _b[id];
        if (b.status != Status.Open) revert BadStatus();
        if (block.timestamp > b.deadline || msg.sender == b.poster) revert NotAllowed();
        _advance(id, b, Status.Claimed, msg.sender);
        bond.lock(id, msg.sender, b.bondAmount);
    }

    /// @dev Called by FindingsCommitReveal after a commit (Claimed -> Committed) or a
    /// verified reveal (Committed -> Revealed). FindingsCommitReveal itself rejects a
    /// second commit and a reveal without a prior commit, so the two calls cannot be mixed up.
    function onStep(uint256 id, address auditor) external {
        Bounty storage b = _b[id];
        Status s = b.status;
        if (msg.sender != commitReveal || auditor != b.auditor) revert NotAllowed();
        if (s != Status.Claimed && s != Status.Committed) revert BadStatus();
        if (block.timestamp > b.deadline) revert PastDeadline();
        _advance(id, b, Status(uint8(s) + 1), auditor);
    }

    // ------------------------------------------------------------- evaluator

    /// @notice Evaluator verdict. Valid: reward to auditor, bond returned.
    /// Invalid: bond slashed to the poster, reward refunded to the poster.
    function resolve(uint256 id, bool valid) external {
        Bounty storage b = _b[id];
        if (msg.sender != evaluator) revert NotAllowed();
        if (b.status != Status.Revealed) revert BadStatus();
        if (block.timestamp > b.deadline) revert PastDeadline(); // late verdicts go through expire()
        if (valid) {
            b.status = Status.Paid;
            bond.release(id);
            token.safeTransfer(b.auditor, b.reward);
            emit BountyResolved(id, Status.Paid);
        } else {
            bond.slash(id, b.poster);
            _finish(id, b, Status.Rejected);
        }
    }

    // --------------------------------------------------------------- timeouts

    /// @notice Anyone can settle a stalled bounty once its phase deadline has passed.
    /// - Open past deadline: poster refunded.
    /// - Claimed/Committed past deadline (auditor went silent): bond slashed to poster, reward refunded.
    /// - Revealed past deadline (evaluator went silent): bond returned to auditor, reward refunded.
    function expire(uint256 id) external {
        Bounty storage b = _b[id];
        Status s = b.status;
        if (s == Status.None || s > Status.Revealed) revert BadStatus();
        if (block.timestamp <= b.deadline) revert NotExpired();
        if (s == Status.Revealed) {
            bond.release(id);
            _finish(id, b, Status.EvalTimeout);
        } else {
            if (s != Status.Open) bond.slash(id, b.poster);
            _finish(id, b, Status.Expired);
        }
    }

    // ------------------------------------------------------------------ views

    function info(uint256 id)
        external
        view
        returns (address poster, address target, address auditor, Status status, uint64 deadline, uint256 reward, uint256 bondAmount)
    {
        Bounty storage b = _b[id];
        return (b.poster, b.target, b.auditor, b.status, b.deadline, b.reward, b.bondAmount);
    }

    // --------------------------------------------------------------- internals

    function _advance(uint256 id, Bounty storage b, Status next, address auditor) private {
        b.status = next;
        b.auditor = auditor;
        b.deadline = uint64(block.timestamp + b.window);
        emit PhaseAdvanced(id, next, auditor, b.deadline);
    }

    /// @dev Terminal state that refunds the reward to the poster.
    function _finish(uint256 id, Bounty storage b, Status end) private {
        b.status = end;
        token.safeTransfer(b.poster, b.reward);
        emit BountyResolved(id, end);
    }
}
