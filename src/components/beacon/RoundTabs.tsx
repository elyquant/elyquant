"use client";

import { useState } from "react";

const TABS = [
  {
    key: "commit",
    title: "Commit a chain",
    short: "Stake HYPE and publish the tip of a keccak256 hash chain.",
    code: `seed = 32 random bytes            (kept by the contributor)
v[N] = seed
v[i-1] = keccak256(v[i])          for i = N … 1
tip  = v[0]                       (public: join(tip) + stake)`,
    body: "A contributor makes a private seed, hashes it forward N times and joins with the last hash, the tip, plus a HYPE stake. Nobody can run keccak256 backwards, so the tip reveals nothing about the values before it. The contributor counts from the next round on, so it cannot pick its own first round.",
  },
  {
    key: "reveal",
    title: "Reveal one value",
    short: "Each round, every expected contributor reveals the next value down its chain.",
    code: `reveal(round, v)
  require keccak256(v) == lastValue[contributor]
  lastValue[contributor] = v`,
    body: "The value for round r is the pre-image of the value it revealed last. The contract checks keccak256(value) against the stored previous value and refuses anything else, so a contributor has exactly one valid value per step: it can reveal it or stay silent, nothing in between.",
  },
  {
    key: "combine",
    title: "Combine",
    short: "After the window, finalize() hashes the round number and every reveal.",
    code: `output = keccak256(abi.encodePacked(
  uint256(round),
  addr_1, value_1, addr_2, value_2, …   // sorted by address
))`,
    body: "Anyone can call finalize() once the reveal window closes. When at least k contributors revealed, the round is final and its output is the hash above; otherwise it is marked failed and has no number. A failed round is never filled in from an older one.",
  },
  {
    key: "slash",
    title: "Slash silence",
    short: "Every expected contributor that stayed silent loses part of its stake.",
    code: `for each expected contributor without a reveal:
  stake -= slashAmount              (locked in the contract for good)
  if stake < minStake: removed next round`,
    body: "Withholding a value is the only way to influence a round, so it costs stake every time. The slashed HYPE is not paid to anyone (that would reward the finalizer for others failing); it stays locked in the contract with no function that can move it.",
  },
];

export function RoundTabs() {
  const [active, setActive] = useState(0);
  const t = TABS[active];
  return (
    <div className="tabs">
      <div className="tablist" role="tablist" aria-label="How a round works">
        {TABS.map((x, i) => (
          <button key={x.key} type="button" role="tab" id={`tab-${x.key}`} aria-controls={`panel-${x.key}`} aria-selected={i === active} onClick={() => setActive(i)} data-testid={`tab-${x.key}`}>
            <b>
              {i + 1}. {x.title}
            </b>
            <span>{x.short}</span>
          </button>
        ))}
      </div>
      <div className="win" role="tabpanel" id={`panel-${t.key}`} aria-labelledby={`tab-${t.key}`}>
        <div className="win-bar">
          <i />
          <i />
          <i />
          <b>{t.title}</b>
        </div>
        <div className="win-body tabpanel" key={t.key}>
          <pre className="code">{t.code}</pre>
          <p className="muted" style={{ margin: "14px 0 0", fontSize: 15 }}>
            {t.body}
          </p>
        </div>
      </div>
    </div>
  );
}
