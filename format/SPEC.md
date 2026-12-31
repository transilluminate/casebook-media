# The format, version 2

The version is the first line of every item: `format: 2`.

One image, clip or ECG, where it came from, and what's marked on it. On disk it's a folder, `items/<id>/`, with an `item.json` and its files. As YAML (`pnpm give <id>`) it has the same names and the same tree. `schema.ts` is what's enforced; `item.schema.json` is the same for other languages.

It borrows SVG's structure: shapes, groups, a look that passes down, words on anything. It isn't SVG, because an SVG can't say "lead II, 3.58 to 3.88 seconds", follow a wall through a clip, or say who checked it.

## The picture

The root of the tree. Title, interpretation (`alt`), source, licence, credit, who checked the marks, and the crop (`view`) belong to it.

## The marks

`marks` is a list of **nodes**. A node is a shape, or a group of nodes, to any depth.

```yaml
marks:
  - id: ribs
    label: Ribs
    shape: group
    colour: pink
    children:
      - id: 3rd-rib
        label: 3rd rib
        describe: The break is at the angle.
        by: { model: FleXray, part: rib_3, sure: 0.85 }
        shape: area
        points: [[0.31, 0.22], …]
  - id: box
    shape: box
    from: [0.4, 0.5]
    to: [0.6, 0.7]
```

Any node can have:

| | |
|---|---|
| `id` | Its own, in the whole item. It doesn't change when the label does. |
| `label` | What it is. |
| `describe` | What to notice. |
| `colour` | `yellow` `blue` `pink` `green` `orange` `purple` `plain`. Names, not values: each has a shade for paper and one for a scan. |
| `line` | `solid` `dashed` `dotted` `none`. With `none` there's only the fill |
| `fill` | `true` or `false` |
| `tissue` | For colouring anatomy. |

A shape can also have `by`: what drew it, if not a person. `model`, the `part` it took it for, how `sure` it was, and `edited` if it's been changed by hand since.

## The rules

1. **A shape goes by the nearest label**: its own, or that of the closest group above it that has one.
2. **Labels are numbered in the order of the tree**, but only those with a shape to put the number on. The rest are headings.
3. **A shape no label covers is still shown**, without a number. A screen reader has nothing to say for it, so the editor counts them.
4. **The look passes down** until something sets its own. With no colour set anywhere, it goes by the number.
5. **A combined shape is one shape made of others**: a group with `combined: true`. Take its `children` in order. Each is joined to what came before it, unless its `op` says otherwise. Draw the result, not the parts. It counts as one shape of its label.
6. **Only what someone has accepted is here.** What a model has suggested never is. The editor may keep that beside the item, in `detected.json`; readers should ignore it.
7. **Any change to the marks clears `checked`.**

## Combined shapes

```yaml
- id: consolidation
  label: Consolidation
  shape: group
  combined: true
  children:
    - id: area
      shape: area
      points: [[0.31, 0.22], …]
    - id: cut-out
      op: cut
      shape: ellipse
      at: [0.4, 0.5]
      r: [0.03, 0.05]
```

| `op` | |
|---|---|
| none | Joined to what came before |
| `cut` | Cut out of it |
| `overlap` | Only where the two overlap is kept |

Only on a picture. A part is an `area`, a `box`, an `ellipse` or another combined shape. The first part's `op` means nothing. A part goes by the whole's label and look. If it has its own, they're kept for if it's ever taken out: a label there is only a name in the editor. So a reader that only wants the result needs polygon union, difference and intersection; [polygon-clipping](https://github.com/mfogel/polygon-clipping) (MIT) is what the editor uses.

## Curves

`smooth: true` runs a curve through the points: for each point P with neighbours A and B, its handles are at P − (B − A)/6 and P + (B − A)/6, joined by cubic Béziers. `handles` sets some by hand, by the point's place in the list from 0: `"3": [x before, y before, x after, y after]`, as offsets from the point in fractions of the picture. All noughts is a corner. Without `smooth`, a point with no handles is a corner.

## Shapes

On a picture, in fractions of its width and height. On a clip, the same, plus an outline that follows, and the rest can move. On an ECG, in lead, seconds and millivolts.

| | |
|---|---|
| `point` | `at`. `lean`: which way its pin goes from there, in whole degrees clockwise from straight up (0 to 359), or left out for wherever there's room |
| `box` | `from`, `to`, `turn`. On an ECG: `lead`, `from`, `to`, and `mv` if it isn't the whole height |
| `ellipse` | `at`, `r`, `turn` |
| `line`, `area` | `points`, `smooth`, `handles`, `hidden` (points nobody can see). A line can have `heads` |
| `text` | `at`, `text`, `size`, `turn`. Not on an ECG |
| `outline` | On a clip: `closed`, `moves`, `keys` (its points on each frame set by hand, by the frame's number from 0). `heads` if it isn't closed |
| `arrow` | `lead`, `at`, `text` |
| `beats` | `lead`, `from`, `to`, `text`, `gaps`, and `times` once corrected by hand |

## On a clip

Any shape but a `line` or an `area` can move. `keys` says where it is on each frame set by hand. For an `outline`, that's its points. For a `point`, `box`, `ellipse` or `text`, it's whichever of `at`, `r`, `from`, `to` and `turn` it has, and its own are the same as the first of its `keys`. Without `keys` it stays where it is throughout, so a reader that knows nothing of clips can draw that much.

`moves` says how a shape gets from one frame in `keys` to the next. `bend`, for an `outline` only, follows what's under it, part by part. `whole` follows it in one piece. `still` follows nothing: with one frame set it stays there, and with several it goes in a straight line, at a steady pace, from each to the next.

`frames` on any shape on a clip is when it's there, `[first, last]`, counted from 0: something seen only in part of a sweep, say. Left out, it's there throughout. A player draws a shape on those frames and not on the rest. `tracks.json` still has it on all of them.

`view.trim` is the frames that play, `[first, last]`, if not all of them. The file has them all, and frames are always counted from its start. A trimmed clip is meant to be played over and over. If its ends meet, so does what moves: past the last frame set by hand, it's on its way to the first.

`tracks.json` has everything that moves on every frame, worked out, so a player needs none of this: play the frames in `trim`, and draw what's there. `paths` has each outline's curve, by its id, in the clip's pixels. `places`, if there is any, has where each other shape is, as in its `keys`. Outside `trim` they're as they were at the nearer end.

## Arrows and text

An arrow on a picture is a line with a head on it: `heads` is `end`, `start` or `both`. Usually it's `end`, so the last point is what it points at. (On an ECG, `arrow` is a shape of its own: its tip finds the trace.) Its number, if it has one, goes by the other end.

`text` is words drawn on the picture, centred on `at`. `size` is the type's size as a fraction of the picture's height, so it keeps its place and its size whatever size the picture's shown. A new line in it is a new line, 1.2 times the size below the last. It has no number, unless its label has nothing else to put one on. Read it out to anyone who can't see it: it doesn't need a label for that.

## Turned

`turn` turns a `box`, an `ellipse` or `text` on a picture about its middle, in degrees clockwise as it's seen: more than 0, less than 360, and left out if there's none. `from`, `to`, `at` and `r` say what it would be if it weren't turned, so a turned box's `from` and `to` can be off the picture when the box isn't. Turn it in pixels, not in fractions, or it comes out skewed on a picture that isn't square. Any other shape is turned by moving its points.

## Before version 2

The version used to be under `calipers`, the editor's first name. That's still read.

Version 1 had `layers` of labels, each with a list of shapes. It's read as version 2: a label with one shape is that shape with a label, one with several is a group, a layer is a group. Early version 2 kept cut-outs as a list, `holes`, or as `cut` shapes inside an area; they're read as parts of a combined shape. `pnpm convert` rewrites the files.
