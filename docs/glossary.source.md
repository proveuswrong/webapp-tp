# Glossary

{{text SITE_NAME}} uses one word for each thing and each act. This page lists them, what each means, the words it replaces and the label that shows it on the page. The labels, the reasons for a challenge and the states of rounds and appeals are filled in from the website's code. Where the contracts or the code use another word, they keep it and this page names it. Documents that are fixed once published, such as a newspaper's policies, keep their own words too.

To change a term, change its row in `docs/glossary.source.md` and the labels it links to, then run `pnpm glossary:render`.

## Newspapers and people

The home page introduces {{text SITE_NAME}} as “{{text A_FACTORY_OF_NEWSPAPERS}}”: one set of rules that prints many of them. A newspaper has no editor, and nobody checks the names that founders give.

| Term | Meaning | Not | Shown as |
|---|---|---|---|
| newspaper | A publication with its own topic, rules, budget and curators. Anyone can start one, and its rules never change. | pool (the contracts' word), paper, channel, section | {{label PAGE_TITLE.directory}}, {{label START_A_NEWSPAPER}} |
| founder | The account that started a newspaper. It can mark the newspaper as no longer recommended or suggest a successor, but cannot moderate claims. | creator (the contracts' word), editor, owner, moderator | |
| no longer recommended | Said of a newspaper whose founder advises readers to look elsewhere. Everything in it keeps working, and it can name a successor. | deprecated (the contracts' word), closed, inactive | {{label NO_LONGER_RECOMMENDED}} |
| author | The account that publishes a claim and puts a bond behind it. | publisher, owner | |
| challenger | The account that files a challenge. | disputer | |
| curator | An account that stakes tokens in a newspaper, so that its juries can include it. Curators score how relevant a claim is. | juror, voter | {{label CURATE}} |
| jury | The curators drawn for one round. | committee (the contracts' word), panel | |
| court juror | Someone who decides cases at the court. Court jurors are not curators. | juror on its own, curator | |
| backer | An account that contributes to a proposed score in an appeal. | funder, sponsor | |
| reporter | The account that reports a curator for a leak. | accuser | |
| operator | Whoever can change the contracts, pause deposits and stop everything until that power ends. | admin, owner and guardian (the contracts' words) | |

## Claims

| Term | Meaning | Not | Shown as |
|---|---|---|---|
| claim | What an author publishes: the claim text, the article and its first evidence, with a bond behind them. The word is never a verb for money. | post, submission, item (the contracts' word) | {{label PUBLISH_A_CLAIM}}, {{label PUBLISH_CLAIM}} |
| claim text | The headline, summary, language, timeframe and statements of a claim. | manifest (the code's word) | {{label CLAIM_TEXT}} |
| article | The full text published with a claim. | body, story, report | {{label ARTICLE}} |
| statement | One testable sentence of a claim. Debunking one debunks the whole claim. | proposition (the code's word), assertion | {{label STATEMENTS}} |
| what would prove it false | What would disprove a statement, in its author's words. | falsifiability criteria (the code's words) | {{label WHAT_WOULD_PROVE_IT_FALSE}} |
| publish | The author's act of putting a new claim or a revision before readers. | post, submit, create | {{label PUBLISH_CLAIM}}, {{label PUBLISH_REVISION}} |
| revise | The author's act of replacing the current revision with a new one. Starting it pauses confidence, and publishing the new revision ends it. | amend (the contracts' word), edit, update | {{label REVISE_CLAIM}}, {{label PUBLISH_REVISION}} |
| revision | One published state of a claim, numbered from 1. Scores, challenges and evidence belong to one revision. | version (policies have versions), amendment, edition | {{label REVISION_HISTORY}} |
| author's bond | The ether an author locks behind a claim. A court ruling against the claim gives it to the challenger. | stake (curators have stakes), deposit | {{label AUTHORS_BOND}} |
| bond adjustment | A change of the author's bond. Once its grace period has passed, anyone can apply it. | | {{label ADJUST_BOND}}, {{label APPLY_BOND_ADJUSTMENT}} |
| grace period | The wait between asking for a bond adjustment and applying it. | | {{label PARAMETER_LABEL.protocolGracePeriodSeconds}} |
| withdrawal | The author's way to end a claim and get the bond back. After a cooldown in which the claim can still be challenged, anyone can complete it. | deletion, cancellation | {{label REQUEST_WITHDRAWAL}}, {{label COMPLETE_WITHDRAWAL}} |
| debunked | Said of a claim against which the court upheld a challenge, with the reason of that challenge where it is recorded. The claim closes. | false, refuted | {{label CLAIM_STATUS_LABEL.debunked}} |
| confidence | The author's bond multiplied by the blocks the claim spent live. It measures exposure to challenge, not accuracy. | confidence score, trust, credibility | {{label CONFIDENCE}} |

A claim's status is one of:

| Status | Meaning |
|---|---|
| {{text CLAIM_STATUS_LABEL.unchallenged}} | The court has decided no challenge to the current revision. |
| {{text CLAIM_STATUS_LABEL.underChallenge}} | A challenge is before the court or in the queue. |
| {{text CLAIM_STATUS_LABEL.challengeFailed}} | The court rejected the last challenge to this revision. |
| {{text CLAIM_STATUS_LABEL.challengeFailedByDeadline}} | The court missed its deadline, so the last challenge failed without a verdict. |
| {{text CLAIM_STATUS_LABEL.challengeFailedWithoutVerdict}} | The court refused to decide or its vote was tied. |
| {{text CLAIM_STATUS_LABEL.debunked}} | The court upheld a challenge, and the claim is closed. The reason of the challenge follows where it is recorded. |
| {{text CLAIM_STATUS_LABEL.beingRevised}} | The author started a revision and has not published it. |
| {{text CLAIM_STATUS_LABEL.withdrawalPending}} | The cooldown of a withdrawal is running or over, and nobody has completed it yet. |
| {{text CLAIM_STATUS_LABEL.withdrawn}} | The author has the bond back, and the claim is a historical record. |
| {{text CLAIM_STATUS_LABEL.closed}} | The claim ended for another reason and is a historical record. |
| {{text CLAIM_STATUS_LABEL.draft}} | Not published onchain yet. |

## Challenges and the court

| Term | Meaning | Not | Shown as |
|---|---|---|---|
| challenge | A paid objection to one revision of a claim, for one of the reasons below. | report, flag | {{label FILE_CHALLENGE}} |
| file | The act of making a challenge. | open, submit | {{label FILE_CHALLENGE}} |
| challenger's bond | The ether a challenger risks. It returns unless the court rejects the challenge. | counter-stake, challenge stake (the contracts' words) | {{label CHALLENGERS_BOND}} |
| challenge tax | The part of a challenge's price that goes to the newspaper's budget. | | {{label CHALLENGE_TAX}} |
| court fee | The court's price for a case. | arbitration fee (the contracts' word) | {{label COURT_FEE}}, {{label TOP_UP_COURT_FEE}} |
| queue | The challenges of one claim that wait while another is before the court. | round order (see below) | {{label CHALLENGE_STATUS_LABEL.Queued}}, {{label END_THE_WHOLE_QUEUE}} |
| cancellation window | The time the first challenge in the queue has to be cancelled by its challenger once no other is before the court. | | {{label CANCELLATION_WINDOW}}, {{label CANCEL_QUEUED_CHALLENGE}} |
| activate | To bring a queued challenge before the court. | open, start | {{label ACTIVATE_QUEUED_CHALLENGE}}, {{label CHALLENGE_STATUS_LABEL.Active}} |
| court | The outside service whose jurors decide cases. In full, the external court. | arbitrator (the contracts' word), dispute provider | {{label COURT}}, {{label COURT_ADDRESS}} |
| case | The court's handling of one challenge. | dispute (the contracts' word), trial | {{label COURT_CASE}}, {{label UPDATE_CASE_STATUS}} |
| ruling | The court's decision of a case. Juries of curators issue scores, not rulings. | score, judgment | |
| court appeal | The way to contest a ruling, under the court's own rules. | appeal on its own (that is of a score) | |
| without a verdict | How a challenge fails when the court refuses to decide, ties or misses its deadline. Nobody is punished. | | {{label CLAIM_STATUS_LABEL.challengeFailedWithoutVerdict}}, {{label CLAIM_STATUS_LABEL.challengeFailedByDeadline}} |
| court deadline | The time the court has to rule. Once it has passed without a ruling, author or challenger can end the challenge. | timeout (the contracts' word) | {{label PARAMETER_LABEL.ddrTimeoutSeconds}}, {{label END_OVERDUE_CHALLENGE}} |

The reasons for a challenge:

| Reason | What the challenger says |
|---|---|
{{rows CHALLENGE_REASON_LABEL CHALLENGE_REASON_EXPLANATION}}

## Evidence

| Term | Meaning | Not | Shown as |
|---|---|---|---|
| evidence | A source, or a party's own words, filed for or against a claim. | proof (of a leak) | {{label EVIDENCE}}, {{label INITIAL_EVIDENCE}} |
| own words | Evidence that is what its party says and points to no source. | own statement (a claim has statements) | {{label OWN_WORDS_LABEL}} |
| submit | The act of adding evidence after publication. | file, attach | {{label SUBMIT_AUTHOR_EVIDENCE}}, {{label SUBMIT_CHALLENGE_EVIDENCE}} |
| counter-evidence | The evidence a challenge is filed with. | | {{label COUNTER_EVIDENCE}} |
| source class | What a piece of evidence is, such as an official record. | kind of source, type | {{label SOURCE_CLASS}} |
| accepted source | A source class the newspaper's evidence policy lets prove a claim. | admissible source (the code's word) | {{label ACCEPTED_SOURCES}} |
| supporting source | A source class that may support either side but is not enough alone. | | {{label SUPPORTING_SOURCES}} |
| quoted passage | The words of a source that concern the claim, copied exactly. | excerpt | {{label QUOTED_PASSAGE}} |

## Staking and rounds

| Term | Meaning | Not | Shown as |
|---|---|---|---|
| token | What curators stake. | utility token (the contracts' word) | |
| stake | The tokens a curator deposits in a newspaper. | bond | {{label DEPOSIT_STAKE}}, {{label WITHDRAW_STAKE}}, {{label WITHDRAW_ALL_STAKE}} |
| ticket | One chance in the draw for each seat's worth of stake. | eligible seat | {{label TICKETS}} |
| seat | One place on a jury. A curator can hold several. | | {{label PARAMETER_LABEL.seatSize}} |
| waiting, activate | New stake that gives no tickets yet, and the step that lets it count once it has waited long enough. | pending | {{label WAITING_STAKE}}, {{label ACTIVATE_STAKE}} |
| locked, unlocked | Stake held for the seats of a round, and stake that is free. | available | {{label LOCKED}}, {{label UNLOCKED}} |
| round | One jury's scoring of one revision, from its schedule to its score. An appeal jury that fails is retried in a new round. | attempt | {{label PAGE_TITLE.round}} |
| round order | The claims of a newspaper in the order their next round is due. | round queue, queue | {{label RETURN_TO_ROUND_ORDER}} |
| schedule | The act of creating a round. | open | {{label SCHEDULE_DUE_ROUND}}, {{label SCHEDULE_APPEAL_JURY}} |
| draw | To pick a jury's seats at random. | draft (the contracts' word) | {{label DRAW_JURY}} |
| assignment | A curator's seats in one round. | | {{label ASSIGNMENTS}} |
| quorum | The seats that must reveal for a score to count: {{text QUORUM}} of those drawn. | | |
| issue | To complete a round so that its jury's score counts. | rule | {{label ISSUE_SCORE}} |
| settle | To hand out what a finished round or appeal level leaves. Seats settle first, and the jury once all appeals have ended. | grade | {{label SETTLE_SEATS}}, {{label SETTLE_JURY}}, {{label SETTLE_APPEAL_LEVEL}} |
| coherent | Said of a curator whose vote came close enough to the final score. | correct | |
| kept tokens | The lost stake a newspaper keeps and never pays out, because the jury did not share it. | burned, lost to the pool | |

A round's status is one of:

| Status | Meaning |
|---|---|
{{rows ROUND_STATUS}}

## Votes

| Term | Meaning | Not | Shown as |
|---|---|---|---|
| vote | One curator's relevance score in a round, from 0 to 1, counted once for each of their seats. | ballot, report (the contracts' word) | |
| commit | The act of sending a vote sealed. It cannot be changed afterwards. | seal (as an act), submit | {{label COMMIT_VOTE}} |
| sealed | The state of a committed vote that is not revealed. Only its hash is public. | | |
| secret | The random value that seals a vote, needed to reveal it. | salt (the code's word), opening | |
| reveal | The act of publishing a committed vote and its secret, so that it counts. | open, unseal | {{label REVEAL_VOTE}} |
| commit window, reveal window | The times in which votes can be committed, then revealed. | | {{label PARAMETER_LABEL.commitWindowSeconds}}, {{label PARAMETER_LABEL.revealWindowSeconds}} |
| backup | An encrypted file with a vote and its secret, for revealing from another browser. | recovery file | {{label EXPORT_BACKUP}}, {{label RESTORE_BACKUP}} |

## Leak reports

| Term | Meaning | Not | Shown as |
|---|---|---|---|
| leak | A curator's sharing of a vote and its secret before reveals begin. | | {{label REPORT_A_LEAKED_VOTE}} |
| register | The act of recording a leak report while votes can still be committed, without showing what leaked. | submit, seal | {{label REGISTER_LEAK_REPORT}} |
| prove | The act of showing the leaked vote and its secret. The earliest registered report that is proved wins. | open | {{label PROVE_LEAK_REPORT}} |
| proof window | The time after reveals end in which registered reports can still be proved. | proof cutoff (its end) | {{label PARAMETER_LABEL.proofWindowSeconds}} |
| seal | The hash that registers a leak report. Only leak reports have a seal. Votes are said to be sealed. | | {{label SAVED_SEAL}} |
| report secret | The random value that hides what a registered report contains. | nonce (the code's word) | {{label REPORT_SECRET}} |

## Scores and appeals

| Term | Meaning | Not | Shown as |
|---|---|---|---|
| relevance score | How relevant a revision is, from 0 to 1: the median of its jury's votes, or the score an appeal settles on. | rating, ruling | {{label NO_RELEVANCE_ASSESSMENT}} where there is none |
| appeal | The way to contest a jury's score by proposing and funding another. | challenge (of accuracy), court appeal | |
| appeal chain | All appeals that follow from one round. Its end fixes the final score. | | {{label FINAL_SCORE}} |
| level | One step of an appeal chain, about one jury's score. | | {{label RECORD_APPEAL_OUTCOME}} |
| proposed score | A score that backers fund against the one under appeal. | position (the contracts' word), proposal | {{label PROPOSE_SCORE}}, {{label PROPOSED_SCORE}} |
| contribution | Ether a backer adds to a proposed score. | donation, bet | {{label CONTRIBUTE}} |
| contested | Said of an appeal with two or more fully funded scores. A larger jury then scores the claim again. | | {{label APPEAL_LEVEL_STATUS.ContestedAwaitingJury.label}} |
| only fully funded score | The one proposed score that reached its target, when no other did. It is adopted without another jury. | forfeiture (the contracts' word) | {{label APPEAL_LEVEL_STATUS.FinalForfeiture.label}} |

The status of an appeal level is one of:

| Status | Meaning |
|---|---|
{{rows APPEAL_LEVEL_STATUS}}

## Money

| Term | Meaning | Not | Shown as |
|---|---|---|---|
| curator pay | The ether paid for each seat whose vote counted. It goes to the curator, or to the reporter of a leak proved against them. | service fee (the contracts' word), jury fee, reward | {{label PARAMETER_LABEL.ethFeePerSeatWei}} |
| budget | A newspaper's ether for curator pay and random numbers. | service budget (the contracts' word), treasury | {{label BUDGET}}, {{label TOP_UP_BUDGET}} |
| sponsor | An account that topped up a newspaper's budget and can take back what rounds have neither spent nor reserved, after announcing it. | donor, backer | {{label YOUR_SPONSORSHIP}}, {{label ANNOUNCE_WITHDRAWAL}}, {{label WITHDRAW_SPONSORSHIP}} |
| tax on curator pay | What a newspaper pays on top of its curators' pay, except for appeals. New tokens are created for it. | curator tax (the contracts' word), challenge tax | |
| new tokens | Tokens created for the pay of a jury that is not an appeal jury, when it reaches a score. Its curators share them like lost stake. | minted tokens | |
| token reward | The tokens a curator gains from others' penalties and from new tokens. | curator pay | {{label TOKEN_REWARD}}, {{label COLLECT_TOKEN_REWARD}} |
| bonds and challenge refunds | Ether owed from bonds and challenges, which its owner collects. | accuracy credit (the contracts' word), balance | {{label BONDS_AND_CHALLENGE_REFUNDS}}, {{label COLLECT_BONDS_AND_CHALLENGE_REFUNDS}} |
| collect | To have money that is owed paid out. Withdrawing is for a claim, your own stake or a sponsorship. | claim, withdraw | {{label COLLECT_CURATOR_PAY}}, {{label COLLECT_REFUND}}, {{label COLLECT_PAYOUT}} |
| receiving address | Where collected money goes. Only the account it is owed to can change it. | receiver, standing address | {{label CURATOR_PAY_RECEIVING_ADDRESS}}, {{label APPEAL_RECEIVING_ADDRESS}} |
| allowance | The tokens a wallet lets the staking contract take. Approving moves none. | deposit | {{label APPROVE_AMOUNT}}, {{label APPROVED_FOR_STAKING}} |

## Pages

| Term | Meaning | Not | Shown as |
|---|---|---|---|
| front page | The ranked list of a newspaper's live claims with a score for their current revision. A claim that is challenged, revised or being withdrawn is not live. Its order is {{text FEED_ORDER_LABELS.relevance_weighted_by_confidence}} or {{text FEED_ORDER_LABELS.relevance_only}}. | main feed | {{label PAGE_TITLE.feed}} |
| waiting | The list of live claims without a score for their current revision, and of claims being revised or withdrawn. | awaiting relevance, pending | {{label PAGE_TITLE.pending}} |
| under challenge | The list of claims with a challenge before the court or in the queue. | under dispute | {{label PAGE_TITLE.dispute}} |
| archive | The list of claims that were closed or withdrawn. | history | {{label PAGE_TITLE.archive}} |
| policies | A newspaper's claim template, evidence policy and relevance policy. | terms | {{label PAGE_TITLE.policies}} |
| budget and curators | The page with a newspaper's budget, its curators and whether its next rounds are paid for. | health | {{label PAGE_TITLE.health}} |
| onchain | Recorded on the blockchain. | on chain, on-chain | |
