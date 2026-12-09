// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

interface IElyquantBeacon {
    function currentRound() external view returns (uint64);
    function roundStatus(uint64 round) external view returns (uint8);
    function getRandom(uint64 round) external view returns (bytes32);
}

/**
 * @title ElyquantRaffle
 * @notice A raffle that draws its winners from one finalized ElyquantBeacon round, so anyone can recompute who won.
 *
 * Flow:
 *   1. create(entrants, winners, targetRound, title) with the prize in HYPE. The full entrant list goes into the event, its
 *      keccak256 is stored. targetRound must be a round that has not opened yet, so nobody can know its output at creation.
 *   2. Once the beacon has finalized rounds, anyone calls draw(id, round, entrants). `round` must be the FIRST round with
 *      status Final at or after targetRound: every round between targetRound and `round` must be Failed. A raffle can
 *      never use an open (unfinalized) round or a failed round, and nobody gets to pick among several final rounds.
 *   3. Winners = a partial Fisher-Yates shuffle of the entrant indexes seeded by the round output:
 *        for k in 0..winners-1: j = k + uint256(keccak256(abi.encode(output, id, k))) % (n - k); swap(idx[k], idx[j])
 *      winner k = entrants[idx[k]]. The prize is split equally; the remainder of the division goes to winner 0.
 *   4. Each share is sent in the draw transaction. If a winner address does not accept HYPE, its share is kept for it
 *      and it can pull it later with claimOwed(). Nobody else can touch that share.
 *
 * Powers: no owner, admin, fee or upgrade. The creator's only power: refund() returns the prize to the creator, and only if
 * the raffle has not been drawn, REFUND_DELAY has passed since creation, and no usable round exists (the beacon has not
 * opened targetRound yet, or MAX_SKIP rounds from targetRound on all failed). Repeated entrants are allowed and count
 * as separate tickets; the site flags them.
 */
contract ElyquantRaffle {
    uint256 public constant MAX_ENTRANTS = 2000;
    uint256 public constant MAX_WINNERS = 50;
    /// Failed rounds a draw may step over before the raffle becomes refundable.
    uint64 public constant MAX_SKIP = 64;
    uint64 public constant REFUND_DELAY = 7 days;

    uint8 public constant STATE_OPEN = 1;
    uint8 public constant STATE_DRAWN = 2;
    uint8 public constant STATE_REFUNDED = 3;

    uint8 private constant ROUND_FINAL = 1;
    uint8 private constant ROUND_FAILED = 2;

    IElyquantBeacon public immutable beacon;

    struct Raffle {
        address creator;
        uint128 prize;
        uint64 targetRound;
        uint64 drawnRound;
        uint64 createdAt;
        uint32 entrantCount;
        uint16 winners;
        uint8 state;
        bytes32 entrantsHash;
    }

    uint256 public raffleCount;
    /// HYPE held for raffles that are still open.
    uint256 public totalEscrow;
    /// HYPE held for winners whose address refused the transfer.
    uint256 public totalOwed;
    mapping(uint256 => Raffle) internal _raffles;
    mapping(address => uint256) public owed;

    uint256 private _lock = 1;

    event RaffleCreated(
        uint256 indexed id,
        address indexed creator,
        uint256 prize,
        uint16 winners,
        uint64 targetRound,
        bytes32 entrantsHash,
        string title,
        address[] entrants
    );
    event WinnerDrawn(uint256 indexed id, uint16 indexed place, uint32 entrantIndex, address winner, uint256 amount, bool paid);
    event RaffleDrawn(uint256 indexed id, uint64 round, bytes32 seed);
    event RaffleRefunded(uint256 indexed id, address creator, uint256 amount);
    event OwedClaimed(address indexed winner, address to, uint256 amount);

    error BadParams();
    error TargetNotFuture();
    error NotOpen();
    error RoundTooEarly();
    error RoundNotFinal();
    error EarlierRoundUsable(uint64 round);
    error TooManySkipped();
    error WrongEntrants();
    error NotCreator();
    error TooSoon();
    error UsableRoundExists(uint64 round);
    error NothingOwed();
    error TransferFailed();
    error Reentrancy();

    modifier nonReentrant() {
        if (_lock != 1) revert Reentrancy();
        _lock = 2;
        _;
        _lock = 1;
    }

    constructor(IElyquantBeacon beacon_) {
        if (address(beacon_) == address(0)) revert BadParams();
        beacon = beacon_;
    }

    function create(address[] calldata entrants, uint16 winners, uint64 targetRound, string calldata title)
        external
        payable
        nonReentrant
        returns (uint256 id)
    {
        uint256 n = entrants.length;
        if (n == 0 || n > MAX_ENTRANTS || winners == 0 || winners > MAX_WINNERS || winners > n) revert BadParams();
        if (msg.value < winners || msg.value > type(uint128).max || bytes(title).length > 120) revert BadParams();
        if (targetRound <= beacon.currentRound()) revert TargetNotFuture();
        for (uint256 i; i < n; ++i) {
            if (entrants[i] == address(0)) revert BadParams();
        }
        bytes32 h = keccak256(abi.encodePacked(entrants));
        id = ++raffleCount;
        _raffles[id] = Raffle({
            creator: msg.sender,
            prize: uint128(msg.value),
            targetRound: targetRound,
            drawnRound: 0,
            createdAt: uint64(block.timestamp),
            entrantCount: uint32(n),
            winners: winners,
            state: STATE_OPEN,
            entrantsHash: h
        });
        totalEscrow += msg.value;
        emit RaffleCreated(id, msg.sender, msg.value, winners, targetRound, h, title, entrants);
    }

    /// Draws the winners from `round`, the first Final beacon round at or after the raffle's target round. Anyone can call.
    function draw(uint256 id, uint64 round, address[] calldata entrants) external nonReentrant {
        Raffle storage f = _raffles[id];
        if (f.state != STATE_OPEN) revert NotOpen();
        if (round < f.targetRound) revert RoundTooEarly();
        if (round - f.targetRound >= MAX_SKIP) revert TooManySkipped();
        if (beacon.roundStatus(round) != ROUND_FINAL) revert RoundNotFinal();
        for (uint64 r = f.targetRound; r < round; ++r) {
            if (beacon.roundStatus(r) != ROUND_FAILED) revert EarlierRoundUsable(r);
        }
        if (entrants.length != f.entrantCount || keccak256(abi.encodePacked(entrants)) != f.entrantsHash) revert WrongEntrants();

        bytes32 seed = beacon.getRandom(round);
        uint256 prize = f.prize;
        uint16 w = f.winners;
        f.state = STATE_DRAWN;
        f.drawnRound = round;
        totalEscrow -= prize;
        emit RaffleDrawn(id, round, seed);

        uint256 n = entrants.length;
        uint256[] memory slot = new uint256[](n); // 0 = untouched (index i), else index + 1
        uint256 share = prize / w;
        for (uint256 k; k < w; ++k) {
            uint256 j = k + uint256(keccak256(abi.encode(seed, id, k))) % (n - k);
            uint256 atK = slot[k] == 0 ? k : slot[k] - 1;
            uint256 atJ = slot[j] == 0 ? j : slot[j] - 1;
            slot[j] = atK + 1;
            slot[k] = atJ + 1;
            address winner = entrants[atJ];
            uint256 amount = k == 0 ? share + (prize - share * w) : share;
            // A fixed gas allowance: a winner contract cannot stall the draw; a refused transfer is kept for it instead.
            (bool ok,) = winner.call{value: amount, gas: 30_000}("");
            if (!ok) {
                owed[winner] += amount;
                totalOwed += amount;
            }
            emit WinnerDrawn(id, uint16(k), uint32(atJ), winner, amount, ok);
        }
    }

    /// Pulls a prize share that could not be sent during the draw.
    function claimOwed(address payable to) external nonReentrant {
        uint256 amount = owed[msg.sender];
        if (amount == 0) revert NothingOwed();
        if (to == address(0)) revert TransferFailed();
        owed[msg.sender] = 0;
        totalOwed -= amount;
        emit OwedClaimed(msg.sender, to, amount);
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }

    /**
     * Returns the prize to the creator when the raffle cannot be drawn: REFUND_DELAY after creation, and either the beacon
     * has not opened targetRound yet, or the MAX_SKIP rounds from targetRound on are all finalized as Failed.
     */
    function refund(uint256 id) external nonReentrant {
        Raffle storage f = _raffles[id];
        if (f.state != STATE_OPEN) revert NotOpen();
        if (msg.sender != f.creator) revert NotCreator();
        if (block.timestamp < f.createdAt + REFUND_DELAY) revert TooSoon();
        uint64 cur = beacon.currentRound();
        if (cur >= f.targetRound) {
            // The target round has opened: refund only after MAX_SKIP rounds from it all failed.
            uint64 last = f.targetRound + MAX_SKIP - 1;
            if (cur <= last) revert UsableRoundExists(cur);
            for (uint64 r = f.targetRound; r <= last; ++r) {
                if (beacon.roundStatus(r) != ROUND_FAILED) revert UsableRoundExists(r);
            }
        }
        uint256 amount = f.prize;
        f.state = STATE_REFUNDED;
        totalEscrow -= amount;
        emit RaffleRefunded(id, f.creator, amount);
        (bool ok,) = payable(f.creator).call{value: amount}("");
        if (!ok) revert TransferFailed();
    }

    function raffleInfo(uint256 id) external view returns (Raffle memory) {
        return _raffles[id];
    }

    /// The winners `draw` would pick from `seed` (pure; the site and tests use it to cross-check their own computation).
    function previewWinners(bytes32 seed, uint256 id, uint256 n, uint16 winners) external pure returns (uint256[] memory picks) {
        if (winners == 0 || winners > n || n > MAX_ENTRANTS) revert BadParams();
        uint256[] memory slot = new uint256[](n);
        picks = new uint256[](winners);
        for (uint256 k; k < winners; ++k) {
            uint256 j = k + uint256(keccak256(abi.encode(seed, id, k))) % (n - k);
            uint256 atK = slot[k] == 0 ? k : slot[k] - 1;
            uint256 atJ = slot[j] == 0 ? j : slot[j] - 1;
            slot[j] = atK + 1;
            slot[k] = atJ + 1;
            picks[k] = atJ;
        }
    }
}
