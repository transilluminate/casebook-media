# Casebook

[Back to the start](../README.md)

If [Casebook](https://github.com/transilluminate/casebook) is in the folder beside this one, the library says which items it has and which cases show them. If it's somewhere else, say where: `CASEBOOK=~/casebook pnpm start`.

**Put in Casebook** is on the right when nothing's chosen. It writes the picture as learners will see it (cropped, covered, trimmed) and its marks to a folder in Casebook's `content/media/`, and gives the line that shows it in a case, such as `# image: xray-hand`. Commit it there as you would anything else.

- **It's Casebook's own copy.** Change something here and Casebook's stays as it was till you press **Update Casebook**. That replaces everything but `spot:`, the question a case asks about the picture. If that asks for a mark you've since deleted, it says so and changes nothing.
- **Unchecked marks go too**, headed as an unreviewed draft.
- **What can't go:** ECGs that aren't 12-lead ones from PTB-XL or traced from an open paper, and pictures from anywhere but Radiopaedia, Wikimedia Commons, NC Commons, The POCUS Atlas and open papers. A mark on a traced ECG has to be where the paper shows that lead. Shapes with no label still show on a picture, but are left out on an ECG.

**Deleting** an item, with the bin on its card, takes its marks too and can't be undone. One that a case shows can't be deleted till it's taken out of the case.
