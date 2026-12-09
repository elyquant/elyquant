// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {ElyquantBeacon} from "../../src/ElyquantBeacon.sol";
import {ElyquantRaffle, IElyquantBeacon} from "../../src/ElyquantRaffle.sol";

/// Shared setup: a beacon with the deployment parameters used on Elysium and helpers that hold each contributor's hash chain.
abstract contract ElyquantBase is Test {
    uint256 internal constant MIN_STAKE = 0.05 ether;
    uint256 internal constant SLASH = 0.005 ether;
    uint64 internal constant WINDOW = 600;
    uint16 internal constant K = 2;
    uint256 internal constant CHAIN_LEN = 400;

    ElyquantBeacon internal beacon;
    ElyquantRaffle internal raffle;

    struct Holder {
        address who;
        bytes32[] chain; // chain[0] = seed, chain[i] = keccak256(chain[i-1]); tip = chain[len]
        uint256 used; // values revealed so far
    }

    mapping(address => Holder) internal holders;

    function setUp() public virtual {
        vm.warp(1_800_000_000);
        beacon = new ElyquantBeacon(MIN_STAKE, SLASH, WINDOW, K);
        raffle = new ElyquantRaffle(IElyquantBeacon(address(beacon)));
    }

    function hashChain(bytes32 seed, uint256 len) internal pure returns (bytes32[] memory c) {
        c = new bytes32[](len + 1);
        c[0] = seed;
        for (uint256 i = 1; i <= len; ++i) {
            c[i] = keccak256(abi.encodePacked(c[i - 1]));
        }
    }

    function tipOf(address who) internal view returns (bytes32) {
        Holder storage h = holders[who];
        return h.chain[h.chain.length - 1];
    }

    /// The value `who` must reveal next.
    function nextValue(address who) internal view returns (bytes32) {
        Holder storage h = holders[who];
        return h.chain[h.chain.length - 2 - h.used];
    }

    function makeContributor(string memory label) internal returns (address who) {
        who = makeAddr(label);
        vm.deal(who, 10 ether);
        Holder storage h = holders[who];
        h.who = who;
        bytes32[] memory c = hashChain(keccak256(abi.encodePacked("seed", label)), CHAIN_LEN);
        for (uint256 i; i < c.length; ++i) h.chain.push(c[i]);
    }

    function joinAs(address who, uint256 stake) internal {
        vm.prank(who);
        beacon.join{value: stake}(tipOf(who));
    }

    function revealAs(address who) internal returns (bytes32 v) {
        v = nextValue(who);
        uint64 r = beacon.currentRound();
        vm.prank(who);
        beacon.reveal(r, v);
        holders[who].used += 1;
    }

    function closeAndFinalize() internal returns (uint64 r) {
        r = beacon.currentRound();
        ElyquantBeacon.Round memory info = beacon.roundInfo(r);
        if (block.timestamp < info.closesAt) vm.warp(info.closesAt);
        beacon.finalize(r);
    }

    /// Three contributors joined in round 1, round 1 finalized (failed, nobody expected yet): round 2 is open and all three are expected.
    function threeReady() internal returns (address a, address b, address c) {
        a = makeContributor("alice");
        b = makeContributor("bob");
        c = makeContributor("carol");
        joinAs(a, MIN_STAKE);
        joinAs(b, MIN_STAKE);
        joinAs(c, MIN_STAKE);
        closeAndFinalize();
    }

    /// Output computed the way the site recomputes it: keccak256(uint256 round || (address, value) sorted by address).
    function expectedOutput(uint64 round, address[] memory who, bytes32[] memory vals) internal pure returns (bytes32) {
        uint256 n = who.length;
        for (uint256 i = 1; i < n; ++i) {
            for (uint256 j = i; j > 0 && who[j - 1] > who[j]; --j) {
                (who[j - 1], who[j]) = (who[j], who[j - 1]);
                (vals[j - 1], vals[j]) = (vals[j], vals[j - 1]);
            }
        }
        bytes memory p = abi.encodePacked(uint256(round));
        for (uint256 i; i < n; ++i) p = abi.encodePacked(p, who[i], vals[i]);
        return keccak256(p);
    }
}
