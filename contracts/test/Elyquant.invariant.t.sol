// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {ElyquantBeacon} from "../src/ElyquantBeacon.sol";
import {ElyquantRaffle, IElyquantBeacon} from "../src/ElyquantRaffle.sol";

/// Random sequences of joins, honest and wrong reveals, withholding, exits, withdrawals, finalizes and raffles.
contract ElyquantHandler is Test {
    ElyquantBeacon public beacon;
    ElyquantRaffle public raffle;
    address[] public actors;
    mapping(address => bytes32[]) internal chains;
    mapping(address => uint256) internal used;
    mapping(address => uint256) internal generation;
    address[] internal pool;
    uint256[] public openRaffles;
    mapping(uint256 => address[]) internal raffleEntrants;

    uint256 public wrongAccepted;

    constructor(ElyquantBeacon b, ElyquantRaffle r) {
        beacon = b;
        raffle = r;
        for (uint256 i; i < 6; ++i) {
            address w = makeAddr(string(abi.encodePacked("actor", vm.toString(i))));
            actors.push(w);
            vm.deal(w, 1_000 ether);
        }
        for (uint256 i; i < 8; ++i) pool.push(makeAddr(string(abi.encodePacked("pool", vm.toString(i)))));
    }

    function _actor(uint256 s) internal view returns (address) {
        return actors[s % actors.length];
    }

    function join(uint256 s, uint96 stake) external {
        address w = _actor(s);
        if (beacon.contributorInfo(w).member) return;
        generation[w] += 1;
        bytes32[] storage ch = chains[w];
        delete chains[w];
        bytes32 x = keccak256(abi.encode(w, generation[w]));
        ch.push(x);
        for (uint256 i; i < 80; ++i) {
            x = keccak256(abi.encodePacked(x));
            ch.push(x);
        }
        used[w] = 0;
        uint256 amt = bound(uint256(stake), beacon.minStake(), 3 ether);
        vm.prank(w);
        try beacon.join{value: amt}(ch[ch.length - 1]) {} catch {}
    }

    function revealHonest(uint256 s) external {
        address w = _actor(s);
        bytes32[] storage ch = chains[w];
        if (ch.length < 2 + used[w]) return;
        bytes32 v = ch[ch.length - 2 - used[w]];
        uint64 r = beacon.currentRound();
        vm.prank(w);
        try beacon.reveal(r, v) {
            used[w] += 1;
        } catch {}
    }

    function revealWrong(uint256 s, bytes32 v) external {
        address w = _actor(s);
        uint64 r = beacon.currentRound();
        bytes32[] storage ch = chains[w];
        if (ch.length >= 2 + used[w] && v == ch[ch.length - 2 - used[w]]) return;
        vm.prank(w);
        try beacon.reveal(r, v) {
            wrongAccepted += 1;
        } catch {}
    }

    function warp(uint16 secs) external {
        vm.warp(block.timestamp + bound(uint256(secs), 1, 900));
    }

    function finalize() external {
        uint64 r = beacon.currentRound();
        if (block.timestamp < beacon.roundInfo(r).closesAt) vm.warp(beacon.roundInfo(r).closesAt);
        beacon.finalize(r);
    }

    function exit(uint256 s) external {
        address w = _actor(s);
        vm.prank(w);
        try beacon.requestExit() {} catch {}
    }

    function withdraw(uint256 s) external {
        address w = _actor(s);
        vm.prank(w);
        try beacon.withdraw(payable(w)) {} catch {}
    }

    function topUp(uint256 s, uint64 amt) external {
        address w = _actor(s);
        vm.prank(w);
        try beacon.topUp{value: bound(uint256(amt), 1, 1 ether)}() {} catch {}
    }

    function createRaffle(uint256 s, uint8 n, uint8 w, uint64 prize) external {
        address who = _actor(s);
        uint256 nn = bound(uint256(n), 1, pool.length);
        address[] memory e = new address[](nn);
        for (uint256 i; i < nn; ++i) e[i] = pool[i];
        uint16 ww = uint16(bound(uint256(w), 1, nn));
        uint256 p = bound(uint256(prize), ww, 2 ether);
        vm.prank(who);
        try raffle.create{value: p}(e, ww, beacon.currentRound() + 1, "invariant raffle") returns (uint256 id) {
            openRaffles.push(id);
            raffleEntrants[id] = e;
        } catch {}
    }

    function drawAny(uint256 s) external {
        if (openRaffles.length == 0) return;
        uint256 id = openRaffles[s % openRaffles.length];
        ElyquantRaffle.Raffle memory f = raffle.raffleInfo(id);
        if (f.state != 1) return;
        uint64 cur = beacon.currentRound();
        for (uint64 r = f.targetRound; r < cur && r < f.targetRound + 64; ++r) {
            if (beacon.roundStatus(r) == 1) {
                raffle.draw(id, r, raffleEntrants[id]);
                return;
            }
            if (beacon.roundStatus(r) != 2) return;
        }
    }

    /// Stakes of every actor with a record, listed or already out of the member list and not withdrawn yet.
    function stakeSum() external view returns (uint256 sum) {
        for (uint256 i; i < actors.length; ++i) sum += beacon.contributorInfo(actors[i]).stake;
    }

    /// Every listed member has a record and can still be expected; every record that left the list can withdraw.
    function listMatchesRecords() external view returns (bool) {
        address[] memory m = beacon.members();
        uint64 cur = beacon.currentRound();
        for (uint256 i; i < m.length; ++i) {
            ElyquantBeacon.Contributor memory c = beacon.contributorInfo(m[i]);
            if (!c.member || (c.exitRound != 0 && c.exitRound <= cur)) return false;
        }
        for (uint256 i; i < actors.length; ++i) {
            ElyquantBeacon.Contributor memory c = beacon.contributorInfo(actors[i]);
            bool listed;
            for (uint256 j; j < m.length; ++j) if (m[j] == actors[i]) listed = true;
            if (c.member && !listed && (c.exitRound == 0 || c.exitRound > cur)) return false;
        }
        return true;
    }
}

contract ElyquantInvariantTest is Test {
    ElyquantBeacon internal beacon;
    ElyquantRaffle internal raffle;
    ElyquantHandler internal h;

    function setUp() public {
        vm.warp(1_800_000_000);
        beacon = new ElyquantBeacon(1 ether, 0.05 ether, 600, 2);
        raffle = new ElyquantRaffle(IElyquantBeacon(address(beacon)));
        h = new ElyquantHandler(beacon, raffle);
        targetContract(address(h));
    }

    /// Every wei in the beacon is a member's stake or locked by a slash.
    function invariant_beaconBalanceIsStakesPlusLocked() public view {
        assertEq(address(beacon).balance, beacon.totalStake() + beacon.locked());
        assertEq(beacon.totalStake(), h.stakeSum());
    }

    /// Every wei in the raffle is an undrawn prize or a share owed to a winner.
    function invariant_raffleBalanceIsEscrowPlusOwed() public view {
        assertEq(address(raffle).balance, raffle.totalEscrow() + raffle.totalOwed());
    }

    /// A slot is held only while the contributor can still be expected; whoever left the list can withdraw its stake.
    function invariant_memberListMatchesRecords() public view {
        assertTrue(h.listMatchesRecords());
    }

    function invariant_noWrongPreimageAccepted() public view {
        assertEq(h.wrongAccepted(), 0);
    }

    function invariant_membersSortedAndBounded() public view {
        address[] memory m = beacon.members();
        assertLe(m.length, beacon.MAX_CONTRIBUTORS());
        for (uint256 i = 1; i < m.length; ++i) assertLt(uint160(m[i - 1]), uint160(m[i]));
    }

    /// A final round always has an output and at least k reveals; a failed round never has an output.
    function invariant_roundOutcomes() public view {
        uint64 cur = beacon.currentRound();
        for (uint64 r = 1; r < cur; ++r) {
            ElyquantBeacon.Round memory info = beacon.roundInfo(r);
            if (info.status == 1) {
                assertTrue(info.output != bytes32(0));
                assertGe(info.reveals, beacon.minReveals());
            } else {
                assertEq(info.status, 2);
                assertEq(info.output, bytes32(0));
                assertLt(info.reveals, beacon.minReveals());
            }
        }
        assertEq(beacon.roundInfo(cur).status, 0);
    }
}
