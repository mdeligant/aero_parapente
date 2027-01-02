# Contributing

Feedback is welcome, in English or in French: errors, comparisons with a weather station, impressions in flight (place, wind, height). Do not attach flight tracks or personal data of other people without their consent.

## Before you propose code

The project is published under a non-commercial licence, and the author wishes to be able to offer it under a commercial licence or in a partnership as well. By proposing a change:

- you confirm that you are its author, or that you have the right to propose it;
- you remain its author, and will be credited as a contributor;
- you grant Michael DELIGANT the non-exclusive, free, worldwide and transferable right, for the whole legal duration of the rights, to use, modify and distribute this contribution, in any medium and under any licence, commercial licences included.

If you used an AI tool to write a significant part of your contribution, say so, and check the result yourself before you propose it.

Write in your proposal: "I accept the terms of CONTRIBUTING.md".

## Code style

- Names and comments are in English. Comments say why, or what a quantity means with its unit, rather than what the line does.
- No build step and no dependency: plain scripts, loaded in the order of `docs/index.html`.
- Two spaces, single quotes, lines of about 110 characters (Prettier, `--print-width 110 --single-quote`).
- Run `node --test tests/*.test.mjs` before you propose a change (Node.js 20 or later).
- Any change to the physics must come with the comparison that supports it, and must not be tuned on the sites kept as checks (see the README).
