# ALAP assessment design

ALAP compares what the same learner achieves under different conditions. The useful result is a change the learner can try in a real task. Activity labels describe the immediate goal. They stay the same across the two conditions. The learner sees the comparison and the evidence after the cards are complete.

## Coverage

The first visit has seven activities and ten comparisons. Each comparison has four pairs of distinct cards. There are three decisions per card, except for four in the sorting task. Two pairs run with each condition first. The assignment of forms to conditions is balanced independently of order, and a saved session restores its seed and current card. The cards give no correctness feedback during the comparisons.

| Activity | What varies | Evidence used |
| --- | --- | --- |
| Read a note | System sans-serif and Atkinson Hyperlegible | Three details, note reopenings and optional active time |
| Read a note | Neutral and warm backgrounds | Three details, note reopenings and optional active time |
| Listen for details | Quiet recording and background voices | Three details and replays |
| Listen for details | Original pace and 82% pace with pitch preserved | Three details and replays |
| Follow a plan | Steps together and one step at a time | Three deliveries and reference reopenings |
| Follow a plan | Plan on request and plan kept in view | Three deliveries, revisions and optional active time |
| Sort the cards | Grouped and alternating shape or texture decisions | Four classifications, revisions and optional active time |
| Crack the pattern | Written rule and a worked example | Three applications to new inputs, reference reopenings and optional active time |
| Build new words | Text meanings and words shown with pictures | Two word meanings and a new use of an ending, reference reopenings and optional active time |
| Repair the route | General reminder and a specific hint | Three repairs, revisions and optional active time |
| Recall the patterns | Rule and example from the first visit | Three new inputs using the same rules |
| Recall the words | Text and pictures from the first visit | Three recall decisions with the original words and a different question format |

The optional return visit opens after 24 hours. The learner can open the first profile immediately. At return, ALAP uses the first visit’s assignments and starts with the conditions presented last on the first visit. Only forms the learner completed are eligible, and the report uses only pairs with both conditions. This measures recall and near transfer on a later visit. Day-to-day repeatability of the first visit’s access findings calls for a separate pilot with fresh forms.

## What counts as evidence

- A pair contributes only when the learner completes both cards in the assigned conditions. Reading instead of listening, skipping, a changed reading display or an audio clip that never finished leaves that card out of the listening or display comparison. The learner can still use those controls at any time.
- Outcome findings require a consistent direction in at least three of four pairs, no reversal, at least two thirds of available details in the stronger condition, and an advantage of at least five details across twelve opportunities or six across sixteen. These are deliberately conservative design thresholds for the current item bank.
- An action finding requires identical outcomes in each pair. Three pairs must have enough successful picks and fewer recorded actions in the same condition. Actions are capped at three per card. A replay, reopening or correction contributes only as part of a matched comparison.
- Optional timing needs usable time on all eight cards. On at least three comparable pairs, the active duration must differ in the same direction by at least two seconds and 25% of the shorter duration. A time finding requires equal outcomes, adequate successful picks and no opposing action difference. Audio and tasks with inherently different numbers of navigation steps exclude timing. A pause or loss of focus excludes that card’s timing.
- The profile shows coverage, outcomes and action totals for each condition. If the differences are small or mixed, if both conditions were hard, or if too many cards are missing, the corresponding finding describes that evidence. Each recommendation applies to the conditions used in that activity.

## Privacy and sharing

The browser handles all responses. A learner can save their place or save a return visit locally. A version 2 profile link contains coverage, paired outcome totals, capped action counts and each result category. Raw answers and raw timing stay off the link. The version 2 payload is 39 bytes and fits a Version 6 QR code at the GitHub Pages address. Version 1 links still open as earlier profiles, and a saved version 1 draft can be opened as a snapshot of those earlier answers.

## Validation in use

The authored pairs control the number of decisions, use equivalent prompts and balance order. Their difficulty and individual repeatability still need adult learner data. Useful pilot evidence includes how learners interpret the instructions, whether seemingly equivalent cards turn out to differ in difficulty, whether an advantage repeats on fresh cards another day, and whether applying it improves a real task. Include learners using screen readers, keyboards and varied display settings. The profile should report uncertainty and coverage while those questions are being answered.
