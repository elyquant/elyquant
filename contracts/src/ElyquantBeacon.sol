// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/**
 * @title ElyquantBeacon
 * @notice A public random number per round, built only from keccak256 hash chains. No curves, no signatures, no oracle.
 *
 * How a contributor works:
 *   1. Off chain, pick a secret seed and hash it n times: x0 = seed, x(i+1) = keccak256(x(i)). The tip x(n) is public.
 *   2. join(tip) with a HYPE stake. The contributor is expected in every round from the NEXT round on.
 *   3. In each round, reveal the next value down the chain: the first reveal is x(n-1), then x(n-2), ... The contract checks
 *      keccak256(value) == previous value (the tip for the first reveal). Nobody else can compute the next value: that would
 *      mean finding a keccak256 preimage.
 *
 * How a round works:
 *   - Rounds follow each other: round r opens when round r-1 is finalized and accepts reveals for `revealWindow` seconds.
 *   - After the window, anyone calls finalize(r). Output = keccak256(abi.encodePacked(uint256 r, contributor_1, value_1,
 *     contributor_2, value_2, ...)) over the contributors who revealed in r, sorted by address (ascending).
 *   - With fewer than `minReveals` reveals the round is marked Failed and has NO output. getRandom() refuses it; nothing is
 *     ever filled in from an older round.
 *   - finalize() slashes every contributor who was expected in the round and did not reveal: `slashAmount` (or what is left of
 *     the stake) is locked: it stays in this contract forever (counted in `locked`) and no function can move it.
 *   - A contributor whose exit takes effect (requested, or removed for a stake below minStake) leaves the member list in the
 *     same finalize() that closes its last expected round, so its slot is free for a new contributor at once. Its remaining
 *     stake stays withdrawable with withdraw().
 *
 * Known limit (written on the site too): the last contributor to reveal can see everyone else's values and choose not to
 * reveal. That changes the output (one bit of choice per withholding contributor) and costs that contributor the slash.
 * The output cannot be predicted before the round as long as at least one revealing contributor kept its seed secret.
 *
 * Powers: there is no owner, admin, fee, pause or upgrade. A contributor controls only its own stake (top up, exit,
 * withdraw after the exit takes effect). Anyone can finalize. Parameters are fixed at deployment.
 */
contract ElyquantBeacon {
    // ---------------------------------------------------------------- constants and parameters

    /// Most contributors at once. Bounds the gas of finalize().
    uint256 public constant MAX_CONTRIBUTORS = 16;

    uint8 public constant STATUS_OPEN = 0;
    uint8 public constant STATUS_FINAL = 1;
    uint8 public constant STATUS_FAILED = 2;

    /// Smallest stake accepted by join(); a contributor whose stake falls below it after a slash is removed at the next round.
    uint256 public immutable minStake;
    /// HYPE locked from a contributor for each round it was expected in and did not reveal.
    uint256 public immutable slashAmount;
    /// Seconds a round accepts reveals after it opens.
    uint64 public immutable revealWindow;
    /// Reveals a round needs to produce an output (k).
    uint16 public immutable minReveals;

    // ---------------------------------------------------------------- state

    struct Contributor {
        uint128 stake; // HYPE held for this contributor (slashes already taken off)
        uint64 activeFrom; // first round the contributor must reveal in
        uint64 exitRound; // first round the contributor is no longer expected in; 0 = no exit
        bytes32 lastValue; // the committed tip, then the most recent revealed value
        uint64 reveals; // values revealed so far (position on the hash chain)
        uint64 missed; // rounds slashed
        uint64 joinedAt; // timestamp of join()
        bool member; // has a record here (stake not withdrawn yet); in members() only until its exit takes effect
    }

    struct Round {
        uint64 openedAt;
        uint64 closesAt;
        uint8 status;
        uint16 reveals;
        uint16 expected;
        bytes32 output;
    }

    /// The round that is open now (accepting reveals until its window closes, then waiting for finalize).
    uint64 public currentRound;
    /// Most recent round with status Final (0 = none yet).
    uint64 public lastFinalRound;
    /// Total HYPE taken by slashing. Locked here forever: balance == totalStake + locked.
    uint256 public locked;
    /// Sum of all contributors' stakes, including contributors that left the member list and have not withdrawn yet.
    uint256 public totalStake;

    mapping(address => Contributor) internal _contributors;
    mapping(uint64 => Round) internal _rounds;
    mapping(uint64 => mapping(address => bytes32)) internal _revealed;
    /// Current members (expected now or from a coming round), sorted by address ascending (the order used for the output).
    /// A contributor leaves this list in the finalize() after which it is no longer expected.
    address[] internal _members;

    uint256 private _lock = 1;

    // ---------------------------------------------------------------- events

    event Joined(address indexed contributor, bytes32 tip, uint256 stake, uint64 activeFrom);
    event ToppedUp(address indexed contributor, uint256 amount, uint256 stake);
    event Revealed(uint64 indexed round, address indexed contributor, uint64 seq, bytes32 value, bytes32 prev);
    event RoundOpened(uint64 indexed round, uint64 openedAt, uint64 closesAt);
    event RoundFinalized(uint64 indexed round, uint8 status, bytes32 output, uint16 reveals, uint16 expected, address finalizer);
    event Slashed(address indexed contributor, uint64 indexed round, uint256 amount, uint256 stakeLeft);
    event ExitRequested(address indexed contributor, uint64 exitRound, bool removedForLowStake);
    event Withdrawn(address indexed contributor, address to, uint256 amount);

    // ---------------------------------------------------------------- errors

    error BadParams();
    error ZeroTip();
    error StakeTooLow();
    error AlreadyMember();
    error Full();
    error NotMember();
    error Exiting();
    error WrongRound();
    error RevealClosed();
    error NotExpected();
    error AlreadyRevealed();
    error ZeroValue();
    error BadPreimage();
    error RoundStillOpen();
    error ExitPending();
    error NotFinal();
    error RoundFailed();
    error TransferFailed();
    error Reentrancy();

    modifier nonReentrant() {
        if (_lock != 1) revert Reentrancy();
        _lock = 2;
        _;
        _lock = 1;
    }

    constructor(uint256 minStake_, uint256 slashAmount_, uint64 revealWindow_, uint16 minReveals_) {
        if (
            minStake_ == 0 || slashAmount_ == 0 || slashAmount_ > minStake_ || minStake_ > type(uint128).max || revealWindow_ < 30
                || revealWindow_ > 1 days || minReveals_ == 0 || minReveals_ > MAX_CONTRIBUTORS
        ) revert BadParams();
        minStake = minStake_;
        slashAmount = slashAmount_;
        revealWindow = revealWindow_;
        minReveals = minReveals_;
        _open(1);
    }

    // ---------------------------------------------------------------- contributors

    /// Join with the tip of your hash chain and a stake. You are expected from the next round on.
    function join(bytes32 tip) external payable nonReentrant {
        if (tip == bytes32(0)) revert ZeroTip();
        if (msg.value < minStake || msg.value > type(uint128).max) revert StakeTooLow();
        Contributor storage c = _contributors[msg.sender];
        if (c.member) revert AlreadyMember();
        if (_members.length >= MAX_CONTRIBUTORS) revert Full();

        uint64 from = currentRound + 1;
        _contributors[msg.sender] = Contributor({
            stake: uint128(msg.value),
            activeFrom: from,
            exitRound: 0,
            lastValue: tip,
            reveals: 0,
            missed: 0,
            joinedAt: uint64(block.timestamp),
            member: true
        });
        totalStake += msg.value;
        _insertSorted(msg.sender);
        emit Joined(msg.sender, tip, msg.value, from);
    }

    /// Add HYPE to your own stake (not while an exit is pending).
    function topUp() external payable nonReentrant {
        Contributor storage c = _contributors[msg.sender];
        if (!c.member) revert NotMember();
        if (c.exitRound != 0) revert Exiting();
        uint256 next = uint256(c.stake) + msg.value;
        if (msg.value == 0 || next > type(uint128).max) revert StakeTooLow();
        c.stake = uint128(next);
        totalStake += msg.value;
        emit ToppedUp(msg.sender, msg.value, next);
    }

    /// Reveal the next value of your hash chain for the open round.
    function reveal(uint64 round, bytes32 value) external {
        if (round != currentRound) revert WrongRound();
        Round storage r = _rounds[round];
        if (block.timestamp >= r.closesAt) revert RevealClosed();
        Contributor storage c = _contributors[msg.sender];
        if (!_expected(c, round)) revert NotExpected();
        if (_revealed[round][msg.sender] != bytes32(0)) revert AlreadyRevealed();
        if (value == bytes32(0)) revert ZeroValue();
        bytes32 prev = c.lastValue;
        if (keccak256(abi.encodePacked(value)) != prev) revert BadPreimage();

        c.lastValue = value;
        uint64 seq = c.reveals + 1;
        c.reveals = seq;
        _revealed[round][msg.sender] = value;
        r.reveals += 1;
        emit Revealed(round, msg.sender, seq, value, prev);
    }

    /// Stop being expected from the next round on. Your stake can be withdrawn once the current round is finalized.
    function requestExit() external {
        Contributor storage c = _contributors[msg.sender];
        if (!c.member) revert NotMember();
        if (c.exitRound != 0) revert Exiting();
        uint64 exitAt = currentRound + 1;
        c.exitRound = exitAt;
        emit ExitRequested(msg.sender, exitAt, false);
    }

    /// Withdraw your whole remaining stake after your exit took effect. You already left the member list in that finalize().
    function withdraw(address payable to) external nonReentrant {
        Contributor storage c = _contributors[msg.sender];
        if (!c.member) revert NotMember();
        if (c.exitRound == 0 || currentRound < c.exitRound) revert ExitPending();
        if (to == address(0)) revert TransferFailed();
        uint256 amount = c.stake;
        totalStake -= amount;
        delete _contributors[msg.sender];
        emit Withdrawn(msg.sender, to, amount);
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }

    // ---------------------------------------------------------------- rounds

    /**
     * Closes the open round once its reveal window has passed: computes the output (or marks it Failed), slashes every
     * expected contributor who did not reveal, drops every contributor that is not expected from the next round on from
     * the member list (its stake stays withdrawable), and opens the next round. Anyone can call it.
     */
    function finalize(uint64 round) external nonReentrant {
        if (round != currentRound) revert WrongRound();
        Round storage r = _rounds[round];
        if (block.timestamp < r.closesAt) revert RoundStillOpen();

        bytes memory packed = abi.encodePacked(uint256(round));
        uint16 expected;
        uint16 reveals;
        uint256 n = _members.length;
        uint256 kept;
        for (uint256 i; i < n; ++i) {
            address m = _members[i];
            Contributor storage c = _contributors[m];
            if (_expected(c, round)) {
                ++expected;
                bytes32 v = _revealed[round][m];
                if (v != bytes32(0)) {
                    ++reveals;
                    packed = abi.encodePacked(packed, m, v);
                } else {
                    _slash(m, c, round);
                }
            }
            // Keep the member only if it can still be expected in a later round; the list stays sorted.
            if (c.exitRound == 0 || c.exitRound > round + 1) {
                if (kept != i) _members[kept] = m;
                ++kept;
            }
        }
        for (uint256 i = kept; i < n; ++i) _members.pop();

        bool ok = reveals >= minReveals;
        r.status = ok ? STATUS_FINAL : STATUS_FAILED;
        r.expected = expected;
        bytes32 out;
        if (ok) {
            out = keccak256(packed);
            r.output = out;
            lastFinalRound = round;
        }
        emit RoundFinalized(round, r.status, out, reveals, expected, msg.sender);
        _open(round + 1);
    }

    /// The random output of a finalized round. Reverts for an open round and for a failed round.
    function getRandom(uint64 round) external view returns (bytes32) {
        Round storage r = _rounds[round];
        if (r.status == STATUS_FAILED) revert RoundFailed();
        if (r.status != STATUS_FINAL) revert NotFinal();
        return r.output;
    }

    // ---------------------------------------------------------------- reads

    function roundStatus(uint64 round) external view returns (uint8) {
        return _rounds[round].status;
    }

    function roundInfo(uint64 round) external view returns (Round memory) {
        return _rounds[round];
    }

    function contributorInfo(address who) external view returns (Contributor memory) {
        return _contributors[who];
    }

    function revealOf(uint64 round, address who) external view returns (bytes32) {
        return _revealed[round][who];
    }

    function members() external view returns (address[] memory) {
        return _members;
    }

    /// True when `who` must reveal in `round` (or must have, for a past round it was a member during).
    function isExpected(address who, uint64 round) external view returns (bool) {
        return _expected(_contributors[who], round);
    }

    // ---------------------------------------------------------------- internals

    function _expected(Contributor storage c, uint64 round) private view returns (bool) {
        return c.member && c.activeFrom <= round && (c.exitRound == 0 || round < c.exitRound);
    }

    function _slash(address m, Contributor storage c, uint64 round) private {
        uint256 amount = c.stake < slashAmount ? c.stake : slashAmount;
        uint256 left = c.stake - amount;
        c.stake = uint128(left);
        c.missed += 1;
        totalStake -= amount;
        locked += amount;
        emit Slashed(m, round, amount, left);
        if (left < minStake && c.exitRound == 0) {
            // Not enough stake left to stand behind the next reveal: no longer expected from the next round.
            c.exitRound = round + 1;
            emit ExitRequested(m, round + 1, true);
        }
    }

    function _open(uint64 round) private {
        currentRound = round;
        uint64 at = uint64(block.timestamp);
        Round storage r = _rounds[round];
        r.openedAt = at;
        r.closesAt = at + revealWindow;
        emit RoundOpened(round, at, at + revealWindow);
    }

    function _insertSorted(address who) private {
        _members.push(who);
        uint256 i = _members.length - 1;
        while (i > 0 && _members[i - 1] > who) {
            _members[i] = _members[i - 1];
            --i;
        }
        _members[i] = who;
    }
}
