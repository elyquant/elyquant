// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ElyquantBase} from "./utils/ElyquantBase.sol";
import {ElyquantBeacon} from "../src/ElyquantBeacon.sol";

/// Tries to re-enter the beacon while it receives a withdrawal.
contract ReenteringContributor {
    ElyquantBeacon internal immutable b;
    bool internal armed;

    constructor(ElyquantBeacon b_) {
        b = b_;
    }

    function join(bytes32 tip) external payable {
        b.join{value: msg.value}(tip);
    }

    function exitNow() external {
        b.requestExit();
    }

    function pull() external {
        armed = true;
        b.withdraw(payable(address(this)));
    }

    receive() external payable {
        if (armed) {
            armed = false;
            b.withdraw(payable(address(this)));
        }
    }
}

contract ElyquantBeaconTest is ElyquantBase {
    function test_constructorOpensRoundOne() public view {
        assertEq(beacon.currentRound(), 1);
        ElyquantBeacon.Round memory r = beacon.roundInfo(1);
        assertEq(r.openedAt, block.timestamp);
        assertEq(r.closesAt, block.timestamp + WINDOW);
        assertEq(beacon.minStake(), MIN_STAKE);
        assertEq(beacon.slashAmount(), SLASH);
        assertEq(beacon.minReveals(), K);
    }

    function test_constructorRejectsBadParams() public {
        vm.expectRevert(ElyquantBeacon.BadParams.selector);
        new ElyquantBeacon(0, 1, 600, 2);
        vm.expectRevert(ElyquantBeacon.BadParams.selector);
        new ElyquantBeacon(1 ether, 2 ether, 600, 2); // slash above min stake
        vm.expectRevert(ElyquantBeacon.BadParams.selector);
        new ElyquantBeacon(1 ether, 0.1 ether, 10, 2); // window too short
        vm.expectRevert(ElyquantBeacon.BadParams.selector);
        new ElyquantBeacon(1 ether, 0.1 ether, 600, 0);
        vm.expectRevert(ElyquantBeacon.BadParams.selector);
        new ElyquantBeacon(1 ether, 0.1 ether, 600, 17);
    }

    function test_joinStartsNextRoundAndSortsMembers() public {
        address a = makeContributor("alice");
        address b = makeContributor("bob");
        address c = makeContributor("carol");
        vm.expectEmit(true, false, false, true);
        emit ElyquantBeacon.Joined(c, tipOf(c), MIN_STAKE, 2);
        joinAs(c, MIN_STAKE);
        joinAs(a, MIN_STAKE);
        joinAs(b, 2 ether);
        address[] memory m = beacon.members();
        assertEq(m.length, 3);
        for (uint256 i = 1; i < m.length; ++i) assertLt(uint160(m[i - 1]), uint160(m[i]));
        ElyquantBeacon.Contributor memory info = beacon.contributorInfo(b);
        assertEq(info.stake, 2 ether);
        assertEq(info.activeFrom, 2);
        assertEq(info.lastValue, tipOf(b));
        assertFalse(beacon.isExpected(a, 1));
        assertTrue(beacon.isExpected(a, 2));
        assertEq(beacon.totalStake(), 4 ether);
        assertEq(address(beacon).balance, 4 ether);
    }

    function test_joinRejects() public {
        address a = makeContributor("alice");
        vm.prank(a);
        vm.expectRevert(ElyquantBeacon.ZeroTip.selector);
        beacon.join{value: MIN_STAKE}(bytes32(0));
        vm.prank(a);
        vm.expectRevert(ElyquantBeacon.StakeTooLow.selector);
        beacon.join{value: MIN_STAKE - 1}(tipOf(a));
        joinAs(a, MIN_STAKE);
        vm.prank(a);
        vm.expectRevert(ElyquantBeacon.AlreadyMember.selector);
        beacon.join{value: MIN_STAKE}(tipOf(a));
    }

    function test_joinFullAtSixteen() public {
        for (uint256 i; i < 16; ++i) {
            address w = makeContributor(string(abi.encodePacked("m", vm.toString(i))));
            joinAs(w, MIN_STAKE);
        }
        address late = makeContributor("late");
        vm.prank(late);
        vm.expectRevert(ElyquantBeacon.Full.selector);
        beacon.join{value: MIN_STAKE}(tipOf(late));
    }

    /// The squatting case: 16 contributors at the minimum fill every slot and stop revealing. One slash takes each below
    /// the minimum, the finalize that does it frees all 16 slots, an honest contributor joins, and every slashed stake
    /// can still be withdrawn.
    function test_slashedOutContributorsFreeTheirSlots() public {
        address[] memory s = new address[](16);
        for (uint256 i; i < 16; ++i) {
            s[i] = makeContributor(string(abi.encodePacked("sybil", vm.toString(i))));
            joinAs(s[i], MIN_STAKE);
        }
        address honest = makeContributor("honest");
        vm.prank(honest);
        vm.expectRevert(ElyquantBeacon.Full.selector);
        beacon.join{value: MIN_STAKE}(tipOf(honest));
        closeAndFinalize(); // round 1: nobody expected yet
        closeAndFinalize(); // round 2: all 16 silent, each slashed below the minimum
        assertEq(beacon.members().length, 0);
        assertEq(beacon.locked(), 16 * SLASH);
        joinAs(honest, MIN_STAKE);
        assertEq(beacon.members().length, 1);
        for (uint256 i; i < 16; ++i) {
            assertFalse(beacon.isExpected(s[i], beacon.currentRound()));
            uint256 before = s[i].balance;
            vm.prank(s[i]);
            beacon.withdraw(payable(s[i]));
            assertEq(s[i].balance - before, MIN_STAKE - SLASH);
        }
        assertEq(address(beacon).balance, MIN_STAKE + 16 * SLASH);
        assertEq(address(beacon).balance, beacon.totalStake() + beacon.locked());
    }

    /// A requested exit frees the slot in the finalize that closes the contributor's last round, before any withdraw.
    function test_exitFreesTheSlotBeforeWithdraw() public {
        address[] memory s = new address[](16);
        for (uint256 i; i < 16; ++i) {
            s[i] = makeContributor(string(abi.encodePacked("full", vm.toString(i))));
            joinAs(s[i], MIN_STAKE);
        }
        vm.prank(s[3]);
        beacon.requestExit();
        address late = makeContributor("late");
        vm.prank(late);
        vm.expectRevert(ElyquantBeacon.Full.selector);
        beacon.join{value: MIN_STAKE}(tipOf(late));
        closeAndFinalize(); // round 1 closes: s[3] is not expected from round 2, so it leaves the list now
        assertEq(beacon.members().length, 15);
        assertTrue(beacon.contributorInfo(s[3]).member);
        joinAs(late, MIN_STAKE);
        address[] memory m = beacon.members();
        assertEq(m.length, 16);
        for (uint256 i = 1; i < m.length; ++i) assertLt(uint160(m[i - 1]), uint160(m[i]));
        // The exited stake is untouched and withdrawable; the exited address cannot rejoin until it withdraws.
        vm.prank(s[3]);
        vm.expectRevert(ElyquantBeacon.AlreadyMember.selector);
        beacon.join{value: MIN_STAKE}(tipOf(s[3]));
        uint256 before = s[3].balance;
        vm.prank(s[3]);
        beacon.withdraw(payable(s[3]));
        assertEq(s[3].balance - before, MIN_STAKE);
        assertFalse(beacon.contributorInfo(s[3]).member);
        assertEq(beacon.members().length, 16);
        assertEq(address(beacon).balance, beacon.totalStake() + beacon.locked());
    }

    /// A contributor kept above the minimum by its stake stays listed after a slash; a member that has not reached its
    /// first round yet is kept too.
    function test_slashAboveMinimumKeepsTheSlot() public {
        (address a, address b, address c) = threeReady();
        vm.prank(c);
        beacon.topUp{value: 1 ether}();
        address d = makeContributor("dave");
        joinAs(d, MIN_STAKE);
        revealAs(a);
        revealAs(b);
        closeAndFinalize(); // c silent: slashed but still at 1.95 HYPE
        assertEq(beacon.members().length, 4);
        assertTrue(beacon.isExpected(c, beacon.currentRound()));
        assertTrue(beacon.isExpected(d, beacon.currentRound()));
    }

    function test_revealChecksTheHashChain() public {
        (address a,,) = threeReady();
        bytes32 v = nextValue(a);
        vm.expectEmit(true, true, false, true);
        emit ElyquantBeacon.Revealed(2, a, 1, v, tipOf(a));
        revealAs(a);
        assertEq(beacon.contributorInfo(a).lastValue, v);
        assertEq(beacon.revealOf(2, a), v);
        assertEq(beacon.roundInfo(2).reveals, 1);
    }

    function test_revealWrongValueReverts() public {
        (address a,,) = threeReady();
        vm.prank(a);
        vm.expectRevert(ElyquantBeacon.BadPreimage.selector);
        beacon.reveal(2, keccak256("not on my chain"));
        // The tip itself is not a preimage of the tip.
        vm.prank(a);
        vm.expectRevert(ElyquantBeacon.BadPreimage.selector);
        beacon.reveal(2, tipOf(a));
        // Skipping one link of the chain is refused too.
        Holder storage h = holders[a];
        bytes32 skip = h.chain[h.chain.length - 3];
        vm.prank(a);
        vm.expectRevert(ElyquantBeacon.BadPreimage.selector);
        beacon.reveal(2, skip);
    }

    function test_revealZeroValueReverts() public {
        (address a,,) = threeReady();
        vm.prank(a);
        vm.expectRevert(ElyquantBeacon.ZeroValue.selector);
        beacon.reveal(2, bytes32(0));
    }

    function test_revealTwiceReverts() public {
        (address a,,) = threeReady();
        revealAs(a);
        bytes32 next = nextValue(a);
        vm.prank(a);
        vm.expectRevert(ElyquantBeacon.AlreadyRevealed.selector);
        beacon.reveal(2, next);
    }

    function test_revealLateReverts() public {
        (address a,,) = threeReady();
        vm.warp(beacon.roundInfo(2).closesAt);
        bytes32 v = nextValue(a);
        vm.prank(a);
        vm.expectRevert(ElyquantBeacon.RevealClosed.selector);
        beacon.reveal(2, v);
    }

    function test_revealWrongRoundReverts() public {
        (address a,,) = threeReady();
        bytes32 v = nextValue(a);
        vm.prank(a);
        vm.expectRevert(ElyquantBeacon.WrongRound.selector);
        beacon.reveal(3, v);
        vm.prank(a);
        vm.expectRevert(ElyquantBeacon.WrongRound.selector);
        beacon.reveal(1, v);
    }

    function test_revealBeforeActiveReverts() public {
        address a = makeContributor("alice");
        joinAs(a, MIN_STAKE);
        bytes32 v = nextValue(a);
        vm.prank(a);
        vm.expectRevert(ElyquantBeacon.NotExpected.selector);
        beacon.reveal(1, v);
    }

    function test_strangerCannotReveal() public {
        threeReady();
        address s = makeContributor("stranger");
        bytes32 v = nextValue(s);
        vm.prank(s);
        vm.expectRevert(ElyquantBeacon.NotExpected.selector);
        beacon.reveal(2, v);
    }

    function test_finalizeBeforeWindowReverts() public {
        (address a, address b,) = threeReady();
        revealAs(a);
        revealAs(b);
        vm.expectRevert(ElyquantBeacon.RoundStillOpen.selector);
        beacon.finalize(2);
    }

    function test_finalizeTwiceReverts() public {
        (address a, address b, address c) = threeReady();
        revealAs(a);
        revealAs(b);
        revealAs(c);
        closeAndFinalize();
        vm.expectRevert(ElyquantBeacon.WrongRound.selector);
        beacon.finalize(2);
        // Round 3 is open now and cannot be finalized before its window either.
        vm.expectRevert(ElyquantBeacon.RoundStillOpen.selector);
        beacon.finalize(3);
    }

    function test_outputIsKeccakOfSortedReveals() public {
        (address a, address b, address c) = threeReady();
        // Reveal in a different order from the address order.
        bytes32 vc = revealAs(c);
        bytes32 va = revealAs(a);
        bytes32 vb = revealAs(b);
        closeAndFinalize();
        address[] memory who = new address[](3);
        bytes32[] memory vals = new bytes32[](3);
        (who[0], who[1], who[2]) = (c, a, b);
        (vals[0], vals[1], vals[2]) = (vc, va, vb);
        bytes32 want = expectedOutput(2, who, vals);
        assertEq(beacon.getRandom(2), want);
        assertEq(beacon.lastFinalRound(), 2);
        ElyquantBeacon.Round memory r = beacon.roundInfo(2);
        assertEq(r.status, 1);
        assertEq(r.reveals, 3);
        assertEq(r.expected, 3);
        assertEq(beacon.currentRound(), 3);
    }

    function test_roundFailsBelowK() public {
        (address a,,) = threeReady();
        revealAs(a);
        closeAndFinalize();
        ElyquantBeacon.Round memory r = beacon.roundInfo(2);
        assertEq(r.status, 2);
        assertEq(r.output, bytes32(0));
        assertEq(beacon.lastFinalRound(), 0);
        vm.expectRevert(ElyquantBeacon.RoundFailed.selector);
        beacon.getRandom(2);
    }

    function test_failedRoundNeverReusesAnOlderOutput() public {
        (address a, address b, address c) = threeReady();
        revealAs(a);
        revealAs(b);
        revealAs(c);
        closeAndFinalize(); // round 2 final
        bytes32 older = beacon.getRandom(2);
        revealAs(a);
        closeAndFinalize(); // round 3 failed
        assertEq(beacon.roundInfo(3).output, bytes32(0));
        assertTrue(older != bytes32(0));
        vm.expectRevert(ElyquantBeacon.RoundFailed.selector);
        beacon.getRandom(3);
        assertEq(beacon.lastFinalRound(), 2);
    }

    function test_getRandomOpenRoundReverts() public {
        vm.expectRevert(ElyquantBeacon.NotFinal.selector);
        beacon.getRandom(1);
        vm.expectRevert(ElyquantBeacon.NotFinal.selector);
        beacon.getRandom(99);
    }

    function test_withholdingIsSlashedAndLocked() public {
        (address a, address b, address c) = threeReady();
        revealAs(a);
        revealAs(b);
        uint64 r = beacon.currentRound();
        vm.warp(beacon.roundInfo(r).closesAt);
        vm.expectEmit(true, true, false, true);
        emit ElyquantBeacon.Slashed(c, r, SLASH, MIN_STAKE - SLASH);
        beacon.finalize(r);
        ElyquantBeacon.Contributor memory info = beacon.contributorInfo(c);
        assertEq(info.stake, MIN_STAKE - SLASH);
        assertEq(info.missed, 1);
        assertEq(beacon.locked(), SLASH);
        assertEq(beacon.totalStake(), 3 * MIN_STAKE - SLASH);
        assertEq(address(beacon).balance, beacon.totalStake() + beacon.locked());
        // Still final: two reveals meet k = 2.
        assertEq(beacon.roundInfo(r).status, 1);
    }

    function test_lowStakeContributorIsRemovedAfterSlash() public {
        (address a, address b, address c) = threeReady();
        // c withholds round 2: stake 0.95 < 1 → no longer expected from round 3.
        revealAs(a);
        revealAs(b);
        vm.expectEmit(true, false, false, true);
        emit ElyquantBeacon.ExitRequested(c, 3, true);
        closeAndFinalize();
        assertFalse(beacon.isExpected(c, 3));
        // Round 3: only a and b expected; c is not slashed again.
        revealAs(a);
        revealAs(b);
        closeAndFinalize();
        assertEq(beacon.contributorInfo(c).missed, 1);
        assertEq(beacon.roundInfo(3).expected, 2);
        uint256 before = c.balance;
        vm.prank(c);
        beacon.withdraw(payable(c));
        assertEq(c.balance - before, MIN_STAKE - SLASH);
        assertEq(beacon.members().length, 2);
    }

    function test_exitWithStake() public {
        (address a, address b, address c) = threeReady();
        vm.prank(c);
        beacon.requestExit();
        assertEq(beacon.contributorInfo(c).exitRound, 3);
        // Still expected in the open round 2.
        assertTrue(beacon.isExpected(c, 2));
        vm.prank(c);
        vm.expectRevert(ElyquantBeacon.ExitPending.selector);
        beacon.withdraw(payable(c));
        revealAs(a);
        revealAs(b);
        revealAs(c);
        closeAndFinalize();
        assertFalse(beacon.isExpected(c, 3));
        uint256 before = c.balance;
        vm.expectEmit(true, false, false, true);
        emit ElyquantBeacon.Withdrawn(c, c, MIN_STAKE);
        vm.prank(c);
        beacon.withdraw(payable(c));
        assertEq(c.balance - before, MIN_STAKE);
        assertEq(beacon.members().length, 2);
        assertFalse(beacon.contributorInfo(c).member);
        assertEq(address(beacon).balance, beacon.totalStake() + beacon.locked());
        // Can join again later with a fresh chain.
        delete holders[c].chain;
        bytes32[] memory fresh = hashChain(keccak256("fresh"), 50);
        for (uint256 i; i < fresh.length; ++i) holders[c].chain.push(fresh[i]);
        holders[c].used = 0;
        joinAs(c, MIN_STAKE);
        assertEq(beacon.contributorInfo(c).activeFrom, beacon.currentRound() + 1);
    }

    function test_exitWhileWithholdingIsStillSlashed() public {
        (address a, address b, address c) = threeReady();
        revealAs(a);
        revealAs(b);
        // c sees a and b, asks to exit and withholds: the exit only starts next round, so round 2 still slashes c.
        vm.prank(c);
        beacon.requestExit();
        closeAndFinalize();
        assertEq(beacon.contributorInfo(c).missed, 1);
        assertEq(beacon.locked(), SLASH);
    }

    function test_requestExitTwiceAndStrangers() public {
        (address a,,) = threeReady();
        vm.prank(a);
        beacon.requestExit();
        vm.prank(a);
        vm.expectRevert(ElyquantBeacon.Exiting.selector);
        beacon.requestExit();
        vm.prank(a);
        vm.expectRevert(ElyquantBeacon.Exiting.selector);
        beacon.topUp{value: 1 ether}();
        address s = makeAddr("stranger");
        vm.prank(s);
        vm.expectRevert(ElyquantBeacon.NotMember.selector);
        beacon.requestExit();
        vm.prank(s);
        vm.expectRevert(ElyquantBeacon.NotMember.selector);
        beacon.withdraw(payable(s));
    }

    function test_topUp() public {
        (address a,,) = threeReady();
        vm.prank(a);
        beacon.topUp{value: 0.1 ether}();
        assertEq(beacon.contributorInfo(a).stake, MIN_STAKE + 0.1 ether);
        assertEq(address(beacon).balance, beacon.totalStake() + beacon.locked());
    }

    function test_withdrawReentrancyBlocked() public {
        ReenteringContributor r = new ReenteringContributor(beacon);
        bytes32[] memory ch = hashChain(keccak256("re"), 5);
        vm.deal(address(this), 1 ether);
        r.join{value: MIN_STAKE}(ch[5]);
        r.exitNow();
        closeAndFinalize();
        vm.expectRevert(ElyquantBeacon.TransferFailed.selector);
        r.pull();
        assertEq(address(beacon).balance, MIN_STAKE);
    }

    function test_plainTransfersRefused() public {
        (bool ok,) = address(beacon).call{value: 1 ether}("");
        assertFalse(ok);
    }

    function test_noAdminSurface() public {
        // None of the usual admin selectors exist on the beacon or the raffle.
        bytes4[5] memory sels = [bytes4(keccak256("owner()")), bytes4(keccak256("pause()")), bytes4(keccak256("upgradeTo(address)")), bytes4(keccak256("transferOwnership(address)")), bytes4(keccak256("setParams(uint256,uint256)"))];
        for (uint256 i; i < sels.length; ++i) {
            (bool ok1,) = address(beacon).call(abi.encodeWithSelector(sels[i]));
            (bool ok2,) = address(raffle).call(abi.encodeWithSelector(sels[i]));
            assertFalse(ok1);
            assertFalse(ok2);
        }
    }

    function test_lastRevealerBiasCostsTheSlash() public {
        // The documented limit: the last revealer sees the others and can pick between two outputs, paying the slash.
        (address a, address b, address c) = threeReady();
        bytes32 va = revealAs(a);
        bytes32 vb = revealAs(b);
        bytes32 vc = nextValue(c);
        address[] memory w3 = new address[](3);
        bytes32[] memory v3 = new bytes32[](3);
        (w3[0], w3[1], w3[2]) = (a, b, c);
        (v3[0], v3[1], v3[2]) = (va, vb, vc);
        bytes32 ifReveal = expectedOutput(2, w3, v3);
        address[] memory w2 = new address[](2);
        bytes32[] memory v2 = new bytes32[](2);
        (w2[0], w2[1]) = (a, b);
        (v2[0], v2[1]) = (va, vb);
        bytes32 ifWithhold = expectedOutput(2, w2, v2);
        assertTrue(ifReveal != ifWithhold);
        closeAndFinalize(); // c withholds
        assertEq(beacon.getRandom(2), ifWithhold);
        assertEq(beacon.locked(), SLASH);
    }

    function test_hundredConsecutiveFinalRounds() public {
        (address a, address b, address c) = threeReady();
        for (uint256 i; i < 120; ++i) {
            revealAs(a);
            revealAs(b);
            revealAs(c);
            uint64 r = closeAndFinalize();
            assertEq(beacon.roundStatus(r), 1);
        }
        assertEq(beacon.lastFinalRound(), 121);
        assertEq(beacon.contributorInfo(a).reveals, 120);
        assertEq(beacon.locked(), 0);
    }

    function test_idleRoundWithNobodyExpectedFails() public {
        closeAndFinalize();
        ElyquantBeacon.Round memory r = beacon.roundInfo(1);
        assertEq(r.status, 2);
        assertEq(r.expected, 0);
        assertEq(beacon.currentRound(), 2);
    }

    // ---------------------------------------------------------------- fuzz

    function testFuzz_outputDoesNotDependOnRevealOrder(uint256 orderSeed) public {
        (address a, address b, address c) = threeReady();
        address[3] memory order = [a, b, c];
        for (uint256 i = 2; i > 0; --i) {
            uint256 j = uint256(keccak256(abi.encode(orderSeed, i))) % (i + 1);
            (order[i], order[j]) = (order[j], order[i]);
        }
        bytes32[3] memory got;
        for (uint256 i; i < 3; ++i) got[i] = revealAs(order[i]);
        closeAndFinalize();
        address[] memory who = new address[](3);
        bytes32[] memory vals = new bytes32[](3);
        for (uint256 i; i < 3; ++i) (who[i], vals[i]) = (order[i], got[i]);
        assertEq(beacon.getRandom(2), expectedOutput(2, who, vals));
    }

    function testFuzz_onlyThePreimageIsAccepted(bytes32 guess) public {
        (address a,,) = threeReady();
        vm.assume(guess != nextValue(a) && guess != bytes32(0));
        vm.prank(a);
        vm.expectRevert(ElyquantBeacon.BadPreimage.selector);
        beacon.reveal(2, guess);
    }

    function testFuzz_stakeAccounting(uint96 extra, uint8 misses) public {
        (address a, address b, address c) = threeReady();
        uint256 add = bound(uint256(extra), 1, 5 ether);
        vm.prank(c);
        beacon.topUp{value: add}();
        uint256 m = bound(uint256(misses), 0, 30);
        for (uint256 i; i < m; ++i) {
            revealAs(a);
            revealAs(b);
            closeAndFinalize();
        }
        ElyquantBeacon.Contributor memory info = beacon.contributorInfo(c);
        uint256 start = MIN_STAKE + add;
        uint256 expectLocked;
        uint256 left = start;
        for (uint256 i; i < m && left >= MIN_STAKE; ++i) {
            uint256 s = left < SLASH ? left : SLASH;
            left -= s;
            expectLocked += s;
        }
        assertEq(info.stake, left);
        assertEq(beacon.locked(), expectLocked);
        assertEq(address(beacon).balance, beacon.totalStake() + beacon.locked());
    }

    function testFuzz_lateRevealAlwaysRefused(uint32 delay) public {
        (address a,,) = threeReady();
        ElyquantBeacon.Round memory r = beacon.roundInfo(2);
        vm.warp(uint256(r.closesAt) + bound(uint256(delay), 0, 30 days));
        bytes32 v = nextValue(a);
        vm.prank(a);
        vm.expectRevert(ElyquantBeacon.RevealClosed.selector);
        beacon.reveal(2, v);
    }
}
