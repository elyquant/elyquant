// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test, console2} from "forge-std/Test.sol";
import {ElyquantBeacon} from "../src/ElyquantBeacon.sol";
import {ElyquantRaffle, IElyquantBeacon} from "../src/ElyquantRaffle.sol";

/**
 * Runs the whole flow on a fork of Elysium mainnet (chain 99901): deploy both contracts with the deployment parameters,
 * three contributors, rounds, a slash, a raffle draw, and prints the gas of each step.
 *   forge test --match-contract Fork --fork-url https://rpc.elysium.kinetiq.xyz -vv
 * Without --fork-url the test returns early (it needs chain 99901).
 */
contract ElyquantForkTest is Test {
    function chainOf(bytes32 seed, uint256 len) internal pure returns (bytes32[] memory c) {
        c = new bytes32[](len + 1);
        c[0] = seed;
        for (uint256 i = 1; i <= len; ++i) c[i] = keccak256(abi.encodePacked(c[i - 1]));
    }

    function test_forkFullFlowAndGas() public {
        if (block.chainid != 99901) return;
        assertGt(block.number, 0);
        // via-IR may reuse an earlier block.timestamp read, so the test keeps its own clock.
        uint256 t = block.timestamp;
        uint256 g = gasleft();
        ElyquantBeacon beacon = new ElyquantBeacon(0.05 ether, 0.005 ether, 600, 2);
        console2.log("deploy ElyquantBeacon gas (in-test)", g - gasleft());
        g = gasleft();
        ElyquantRaffle raffle = new ElyquantRaffle(IElyquantBeacon(address(beacon)));
        console2.log("deploy ElyquantRaffle gas (in-test)", g - gasleft());

        address[3] memory who = [makeAddr("fork-a"), makeAddr("fork-b"), makeAddr("fork-c")];
        bytes32[][3] memory chains;
        for (uint256 i; i < 3; ++i) {
            vm.deal(who[i], 1 ether);
            chains[i] = chainOf(keccak256(abi.encode("fork", i)), 20);
            vm.prank(who[i]);
            g = gasleft();
            beacon.join{value: 0.05 ether}(chains[i][20]);
            if (i == 0) console2.log("join gas", g - gasleft());
        }
        t += 600;
        vm.warp(t);
        beacon.finalize(1);

        // Round 2: all three reveal.
        for (uint256 i; i < 3; ++i) {
            vm.prank(who[i]);
            g = gasleft();
            beacon.reveal(2, chains[i][19]);
            console2.log("reveal gas", g - gasleft());
        }
        t += 600;
        vm.warp(t);
        g = gasleft();
        beacon.finalize(2);
        console2.log("finalize gas (3 of 3 revealed)", g - gasleft());
        assertEq(beacon.roundStatus(2), 1);

        // Round 3: c withholds and is slashed in finalize.
        vm.prank(who[0]);
        beacon.reveal(3, chains[0][18]);
        vm.prank(who[1]);
        beacon.reveal(3, chains[1][18]);
        t += 600;
        vm.warp(t);
        g = gasleft();
        beacon.finalize(3);
        console2.log("finalize gas (2 of 3, one slash)", g - gasleft());
        assertEq(beacon.burned(), 0.005 ether);

        // Raffle on round 5.
        address[] memory e = new address[](50);
        for (uint256 i; i < 50; ++i) e[i] = address(uint160(0x1000 + i));
        address creator = makeAddr("fork-creator");
        vm.deal(creator, 1 ether);
        vm.prank(creator);
        g = gasleft();
        uint256 id = raffle.create{value: 0.01 ether}(e, 3, 5, "fork raffle");
        console2.log("create raffle gas (50 entrants)", g - gasleft());
        // Round 4 (a, b) → final; round 5 (a, b) → final.
        for (uint64 r = 4; r <= 5; ++r) {
            vm.prank(who[0]);
            beacon.reveal(r, chains[0][21 - r]);
            vm.prank(who[1]);
            beacon.reveal(r, chains[1][21 - r]);
            t += 600;
        vm.warp(t);
            beacon.finalize(r);
        }
        g = gasleft();
        raffle.draw(id, 5, e);
        console2.log("draw gas (50 entrants, 3 winners)", g - gasleft());
        assertEq(raffle.raffleInfo(id).state, 2);
        assertEq(address(raffle).balance, 0);
        assertEq(address(beacon).balance, beacon.totalStake() + beacon.burned());
    }
}
