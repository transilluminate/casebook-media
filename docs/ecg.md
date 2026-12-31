# ECGs

[Back to the start](../README.md)

## Finding one

**Find an ECG** goes through [PTB-XL](https://physionet.org/content/ptb-xl/1.0.3/): 21,799 ten-second 12-lead ECGs, CC BY 4.0. Choose a rhythm, diagnosis or shape, narrow it by rate, PR, QRS or QTc, and go through what's left with the arrow keys. **Mark up** puts one in your library.

What's fetched from PhysioNet is kept in `.cache/ptb-xl`: a 7 MB index the first time, an 89 MB file of measurements (kept as 1 MB), and each ECG when it's first looked at. An ECG is titled by its rate, never its diagnosis; what PTB-XL says is in the panel about it.

## Marking it up

- **Beat detection** shows the beats it finds on every lead. Click a lead to take them all, or drag along part of one; drag the ends of its box to change that. Drag one arrow to move that beat, press Delete to take it away, or double-click to add one.
- **Box** and **Arrow** mark anything else, on any lead. **Several shapes, one label**: choose the label, then draw. So "No P waves" can be in three leads and still be one thing.
- **To place an arrow exactly**, hold the button down and drag: it goes where you let go. To move one, drag it, whichever tool you have.
- **12-lead** and **Rhythm strip**, at the top, are two views of the same ECG. A mark shows in both, wherever its lead is.

Everything else is as in [Drawing](drawing.md).
