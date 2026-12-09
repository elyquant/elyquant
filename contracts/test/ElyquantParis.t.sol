// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {ElyquantBeacon} from "../src/ElyquantBeacon.sol";
import {ElyquantRaffle, IElyquantBeacon} from "../src/ElyquantRaffle.sol";

/// The bytecode targets the Paris EVM: no PUSH0 (0x5f), MCOPY (0x5e), TLOAD (0x5c) or TSTORE (0x5d) as executable opcodes.
contract ElyquantParisTest is Test {
    function scan(bytes memory code) internal pure returns (uint256 bad) {
        for (uint256 i; i < code.length; ++i) {
            uint8 op = uint8(code[i]);
            if (op >= 0x60 && op <= 0x7f) {
                i += op - 0x5f; // skip PUSH1..PUSH32 data
                continue;
            }
            if (op == 0x5f || op == 0x5e || op == 0x5c || op == 0x5d) ++bad;
        }
    }

    function test_creationAndRuntimeCodeAreParis() public {
        ElyquantBeacon b = new ElyquantBeacon(0.05 ether, 0.005 ether, 600, 2);
        ElyquantRaffle r = new ElyquantRaffle(IElyquantBeacon(address(b)));
        assertEq(scan(type(ElyquantBeacon).creationCode), 0, "beacon creation");
        assertEq(scan(type(ElyquantRaffle).creationCode), 0, "raffle creation");
        assertEq(scan(address(b).code), 0, "beacon runtime");
        assertEq(scan(address(r).code), 0, "raffle runtime");
    }
}
