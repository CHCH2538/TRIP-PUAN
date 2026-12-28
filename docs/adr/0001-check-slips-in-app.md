# Check Slips in the app, not through SlipOK

Date: 2026-12-04. Status: accepted.

## Context

Members pay a Collection by PromptPay and send the Slip. We planned to verify Slips with SlipOK, a paid Thai service that confirms the transfer with the bank. SlipOK is built for a shop checking payments into its own registered account. Trip Puan has a different Money holder on every Trip, each receiving into a personal account, which SlipOK's receiver check and pricing don't fit.

## Decision

Check Slips in the app, with no outside service:

1. Read the Slip's QR. Refuse a Slip whose QR was already used, in any Trip.
2. Send every readable, new Slip to the Money holder, who checks their bank app and confirms or rejects it with a reason.
3. Only a confirmed Slip marks the Member paid, plays the celebration and posts "slip confirmed" in the group.
4. If the QR can't be read, the Member can retake it or send it anyway; the Money holder sees it flagged because reuse couldn't be checked.

## Consequences

- No per-Slip cost and no third-party account or API keys. SlipOK keys are not needed.
- The image is private: only the Member who sent it and the Trip's current Money holder can open it, before and after it is confirmed (`mayOpenSlip`, SUC-117, owner 28 Dec 2026: "Only sender and money holder"). The Trip creator could too until then. Nothing in the app needed it: only the Money holder checks Slips, and a Trip always has one (the creator, until someone else accepts).
- An edited Slip image would pass the app's check, so the Money holder's confirmation is what makes a payment count. The QR carries no amount or receiver, so the app can't check those.
- Payment is never automatic: Members wait for the Money holder. The UI says so plainly ("ส่งสลิปให้แพรแล้ว").
- A bank-confirmed service (SlipOK, Thunder, EasySlip) can be added later behind the same Slip check if Trips grow beyond friends.
