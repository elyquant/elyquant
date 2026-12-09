// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ElyquantBase} from "./utils/ElyquantBase.sol";
import {ElyquantRaffle} from "../src/ElyquantRaffle.sol";

contract RefusesHype {
    receive() external payable {
        revert("no");
    }

    function claim(ElyquantRaffle r, address payable to) external {
        r.claimOwed(to);
    }
}

contract BurnsGas {
    receive() external payable {
        uint256 x;
        while (true) ++x;
    }
}

contract ElyquantRaffleTest is ElyquantBase {
    address internal creator = makeAddr("creator");
    address internal a;
    address internal b;
    address internal c;

    function setUp() public override {
        super.setUp();
        vm.deal(creator, 100 ether);
        (a, b, c) = threeReady(); // round 2 open
    }

    function entrants(uint256 n) internal returns (address[] memory e) {
        e = new address[](n);
        for (uint256 i; i < n; ++i) e[i] = makeAddr(string(abi.encodePacked("entrant", vm.toString(i))));
    }

    function fullRound() internal returns (uint64) {
        revealAs(a);
        revealAs(b);
        revealAs(c);
        return closeAndFinalize();
    }

    function failedRound() internal returns (uint64) {
        revealAs(a);
        return closeAndFinalize();
    }

    function create(address[] memory e, uint16 w, uint64 target, uint256 prize) internal returns (uint256 id) {
        vm.prank(creator);
        id = raffle.create{value: prize}(e, w, target, "team raffle");
    }

    function test_createStoresHashAndEmitsList() public {
        address[] memory e = entrants(5);
        vm.expectEmit(true, true, false, true);
        emit ElyquantRaffle.RaffleCreated(1, creator, 1 ether, 2, 3, keccak256(abi.encodePacked(e)), "team raffle", e);
        uint256 id = create(e, 2, 3, 1 ether);
        ElyquantRaffle.Raffle memory f = raffle.raffleInfo(id);
        assertEq(f.creator, creator);
        assertEq(f.prize, 1 ether);
        assertEq(f.entrantCount, 5);
        assertEq(f.state, 1);
        assertEq(raffle.totalEscrow(), 1 ether);
    }

    function test_createRejects() public {
        address[] memory e = entrants(3);
        vm.startPrank(creator);
        vm.expectRevert(ElyquantRaffle.TargetNotFuture.selector);
        raffle.create{value: 1 ether}(e, 1, 2, "open round is not allowed");
        vm.expectRevert(ElyquantRaffle.TargetNotFuture.selector);
        raffle.create{value: 1 ether}(e, 1, 1, "past round");
        vm.expectRevert(ElyquantRaffle.BadParams.selector);
        raffle.create{value: 1 ether}(e, 4, 3, "more winners than entrants");
        vm.expectRevert(ElyquantRaffle.BadParams.selector);
        raffle.create{value: 1 ether}(e, 0, 3, "no winners");
        vm.expectRevert(ElyquantRaffle.BadParams.selector);
        raffle.create{value: 1}(e, 2, 3, "prize below one wei each");
        e[1] = address(0);
        vm.expectRevert(ElyquantRaffle.BadParams.selector);
        raffle.create{value: 1 ether}(e, 1, 3, "zero entrant");
        vm.expectRevert(ElyquantRaffle.BadParams.selector);
        raffle.create{value: 1 ether}(new address[](0), 1, 3, "empty");
        vm.stopPrank();
    }

    function test_drawPaysWinnersFromFinalRound() public {
        address[] memory e = entrants(10);
        uint256 id = create(e, 3, 3, 1 ether + 2);
        fullRound(); // 2
        uint64 r = fullRound(); // 3
        bytes32 seed = beacon.getRandom(r);
        uint256[] memory picks = raffle.previewWinners(seed, id, 10, 3);
        uint256 share = (1 ether + 2) / 3;
        uint256 rest = (1 ether + 2) - share * 3;
        uint256[3] memory before;
        for (uint256 k; k < 3; ++k) before[k] = e[picks[k]].balance;
        raffle.draw(id, r, e);
        assertEq(e[picks[0]].balance - before[0], share + rest);
        assertEq(e[picks[1]].balance - before[1], share);
        assertEq(e[picks[2]].balance - before[2], share);
        assertTrue(picks[0] != picks[1] && picks[1] != picks[2] && picks[0] != picks[2]);
        assertEq(raffle.raffleInfo(id).state, 2);
        assertEq(raffle.raffleInfo(id).drawnRound, r);
        assertEq(address(raffle).balance, 0);
        assertEq(raffle.totalEscrow(), 0);
    }

    function test_drawMatchesIndependentShuffle() public {
        address[] memory e = entrants(7);
        uint256 id = create(e, 7, 3, 7 ether);
        fullRound();
        uint64 r = fullRound();
        bytes32 seed = beacon.getRandom(r);
        // Independent Fisher-Yates over a plain array.
        uint256[] memory idx = new uint256[](7);
        for (uint256 i; i < 7; ++i) idx[i] = i;
        for (uint256 k; k < 7; ++k) {
            uint256 j = k + uint256(keccak256(abi.encode(seed, id, k))) % (7 - k);
            (idx[k], idx[j]) = (idx[j], idx[k]);
        }
        uint256[] memory picks = raffle.previewWinners(seed, id, 7, 7);
        for (uint256 k; k < 7; ++k) assertEq(picks[k], idx[k]);
    }

    function test_drawRefusesOpenRound() public {
        address[] memory e = entrants(4);
        uint256 id = create(e, 1, 3, 1 ether);
        fullRound(); // 2 final, 3 open
        vm.expectRevert(ElyquantRaffle.RoundNotFinal.selector);
        raffle.draw(id, 3, e);
    }

    function test_drawRefusesFailedRoundAndSkipsToNextFinal() public {
        address[] memory e = entrants(4);
        uint256 id = create(e, 1, 3, 1 ether);
        // b and c withhold in round 3; extra stake keeps them in after one slash.
        vm.prank(b);
        beacon.topUp{value: 1 ether}();
        vm.prank(c);
        beacon.topUp{value: 1 ether}();
        fullRound(); // 2
        uint64 failed = failedRound(); // 3 failed
        vm.expectRevert(ElyquantRaffle.RoundNotFinal.selector);
        raffle.draw(id, failed, e);
        uint64 good = fullRound(); // 4 final
        fullRound(); // 5 final
        // Picking a later final round than the first one is refused.
        vm.expectRevert(abi.encodeWithSelector(ElyquantRaffle.EarlierRoundUsable.selector, uint64(4)));
        raffle.draw(id, 5, e);
        raffle.draw(id, good, e);
        assertEq(raffle.raffleInfo(id).drawnRound, 4);
    }

    function test_drawRefusesRoundBeforeTarget() public {
        address[] memory e = entrants(4);
        uint256 id = create(e, 1, 4, 1 ether);
        fullRound(); // 2
        fullRound(); // 3
        vm.expectRevert(ElyquantRaffle.RoundTooEarly.selector);
        raffle.draw(id, 3, e);
    }

    function test_drawRefusesWrongEntrants() public {
        address[] memory e = entrants(4);
        uint256 id = create(e, 1, 3, 1 ether);
        fullRound();
        uint64 r = fullRound();
        address[] memory swapped = new address[](4);
        (swapped[0], swapped[1], swapped[2], swapped[3]) = (e[1], e[0], e[2], e[3]);
        vm.expectRevert(ElyquantRaffle.WrongEntrants.selector);
        raffle.draw(id, r, swapped);
        address[] memory shorter = new address[](3);
        (shorter[0], shorter[1], shorter[2]) = (e[0], e[1], e[2]);
        vm.expectRevert(ElyquantRaffle.WrongEntrants.selector);
        raffle.draw(id, r, shorter);
    }

    function test_drawTwiceReverts() public {
        address[] memory e = entrants(4);
        uint256 id = create(e, 1, 3, 1 ether);
        fullRound();
        uint64 r = fullRound();
        raffle.draw(id, r, e);
        vm.expectRevert(ElyquantRaffle.NotOpen.selector);
        raffle.draw(id, r, e);
        vm.prank(creator);
        vm.expectRevert(ElyquantRaffle.NotOpen.selector);
        raffle.refund(id);
    }

    function test_refusingWinnerIsOwedAndCanPull() public {
        RefusesHype bad = new RefusesHype();
        address[] memory e = new address[](1);
        e[0] = address(bad);
        uint256 id = create(e, 1, 3, 1 ether);
        fullRound();
        uint64 r = fullRound();
        raffle.draw(id, r, e);
        assertEq(raffle.owed(address(bad)), 1 ether);
        assertEq(raffle.totalOwed(), 1 ether);
        assertEq(address(raffle).balance, 1 ether);
        address payable to = payable(makeAddr("bad-owner-wallet"));
        bad.claim(raffle, to);
        assertEq(to.balance, 1 ether);
        assertEq(raffle.totalOwed(), 0);
        vm.expectRevert(ElyquantRaffle.NothingOwed.selector);
        bad.claim(raffle, to);
    }

    function test_gasBurningWinnerCannotStallTheDraw() public {
        BurnsGas g = new BurnsGas();
        address[] memory e = new address[](2);
        e[0] = address(g);
        e[1] = address(g);
        uint256 id = create(e, 2, 3, 2 ether);
        fullRound();
        uint64 r = fullRound();
        raffle.draw(id, r, e);
        assertEq(raffle.owed(address(g)), 2 ether);
    }

    function test_refundOnlyWhenNoUsableRound() public {
        address[] memory e = entrants(4);
        uint256 id = create(e, 1, 3, 1 ether);
        vm.prank(creator);
        vm.expectRevert(ElyquantRaffle.TooSoon.selector);
        raffle.refund(id);
        // The beacon reaches the target round: refund is closed while it is open or final.
        fullRound(); // 2 → 3 open
        vm.prank(creator);
        vm.expectRevert(ElyquantRaffle.TooSoon.selector);
        raffle.refund(id);
        fullRound(); // 3 final
        vm.warp(block.timestamp + 7 days);
        vm.prank(a);
        vm.expectRevert(ElyquantRaffle.NotCreator.selector);
        raffle.refund(id);
        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(ElyquantRaffle.UsableRoundExists.selector, uint64(4)));
        raffle.refund(id);
        // The draw is still open to anyone.
        raffle.draw(id, 3, e);
    }

    function test_refundWhenBeaconStalledBeforeTarget() public {
        address[] memory e = entrants(4);
        uint256 id = create(e, 1, 3, 1 ether);
        vm.warp(block.timestamp + 7 days);
        uint256 before = creator.balance;
        vm.prank(creator);
        raffle.refund(id);
        assertEq(creator.balance - before, 1 ether);
        assertEq(raffle.raffleInfo(id).state, 3);
        assertEq(address(raffle).balance, 0);
    }

    function test_refundAfterSixtyFourFailedRounds() public {
        address[] memory e = entrants(4);
        uint256 id = create(e, 1, 3, 1 ether);
        fullRound(); // 2
        // Keep two contributors alive with top-ups so rounds can keep failing on one reveal.
        vm.prank(a);
        beacon.topUp{value: 5 ether}();
        for (uint256 i; i < 64; ++i) failedRound(); // 3..66 failed
        vm.expectRevert(ElyquantRaffle.TooManySkipped.selector);
        raffle.draw(id, 67, e);
        vm.warp(block.timestamp + 7 days);
        vm.prank(creator);
        raffle.refund(id);
        assertEq(raffle.raffleInfo(id).state, 3);
    }

    function testFuzz_winnersAreDistinctIndexes(bytes32 seed, uint16 n, uint16 w, uint256 id) public view {
        uint256 nn = bound(uint256(n), 1, 300);
        uint16 ww = uint16(bound(uint256(w), 1, nn < 50 ? nn : 50));
        uint256[] memory picks = raffle.previewWinners(seed, id, nn, ww);
        bool[] memory seen = new bool[](nn);
        for (uint256 k; k < ww; ++k) {
            assertLt(picks[k], nn);
            assertFalse(seen[picks[k]]);
            seen[picks[k]] = true;
        }
    }

    function testFuzz_prizeSplitAddsUp(uint96 prize, uint8 w) public {
        uint16 ww = uint16(bound(uint256(w), 1, 10));
        uint256 p = bound(uint256(prize), ww, 50 ether);
        address[] memory e = entrants(12);
        uint256 id = create(e, ww, 3, p);
        fullRound();
        uint64 r = fullRound();
        uint256 sum;
        for (uint256 i; i < 12; ++i) sum += e[i].balance;
        raffle.draw(id, r, e);
        uint256 after_;
        for (uint256 i; i < 12; ++i) after_ += e[i].balance;
        assertEq(after_ - sum, p);
        assertEq(address(raffle).balance, 0);
    }
}
